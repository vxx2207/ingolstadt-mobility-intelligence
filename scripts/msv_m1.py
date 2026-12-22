"""M1: compare two Mondays within each frozen regional DELFI extract."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
import re

MONDAYS = ("2026-12-07", "2026-12-14")
EDITIONS = ("delfi_nov", "delfi_dec")
FROM, TO = "13086", "14577"
RULE = "AGENCY_ID_MIGRATION_SUSPECTED"
FIELDS = ("parallel", "first_observed", "no_target", "insufficient", "many_old",
          "many_targets", "other_target", "global_two", "target_one", "raw_equal",
          "arrival_equal", "target_id_preexisting")


def seconds(text):
    if not text:
        return None
    h, m, s = map(int, text.split(":"))
    if h < 0 or not 0 <= m < 60 or not 0 <= s < 60:
        raise ValueError("Invalid GTFS time")
    return 3600 * h + 60 * m + s


def family(stop, parent):
    for value in (parent, stop):
        match = re.match(r"(de:\d{5}:\d+)(?::|$)", value or "", re.I)
        if match:
            return match[1].casefold()
    return parent or stop


def profile(agency, line, ordered):
    """Keep raw platforms and arrivals as evidence, outside the matching key."""
    route = (line or "").casefold().strip()
    if route.isdigit():
        route = str(int(route))
    times = tuple((family(stop, parent), seconds(dep)) for stop, parent, dep, _ in ordered)
    ok = route and len({k for k, _ in times}) >= 2 and all(t is not None for _, t in times)
    return (agency, (route, times) if ok else None, tuple(e[0] for e in ordered),
            tuple(seconds(e[3]) for e in ordered))


def classify(before, after):
    """Index the whole district before restricting the starting cohort."""
    prior, later = defaultdict(list), defaultdict(list)
    for day, index in ((before, prior), (after, later)):
        for trip, (_, key, _, _) in day.items():
            if key is not None:
                index[key].append(trip)
    cohort = {k: v for k, v in before.items() if v[0] == FROM}
    counts = Counter(v[1] for v in cohort.values())
    used = set()
    for trip, (_, key, raw, arrivals) in sorted(cohort.items()):
        targets = later.get(key, [])
        old = prior.get(key, [])
        previous = [u for u in old if before[u][0] == TO]
        record = dict(old=trip, old_global=len(old), targets=len(targets),
                      prior_target=len(previous), target=None)
        if key is None:
            label = "insufficient"
        elif counts[key] > 1:
            label = "many_old"
        elif not targets:
            label = "no_target"
        elif len(targets) > 1:
            label = "many_targets"
        elif after[targets[0]][0] != TO:
            label = "other_target"
        else:
            target = targets[0]
            if target in used:
                raise ValueError("Target reused")
            used.add(target)
            label = "parallel" if previous else "first_observed"
            record.update(target=target, raw_equal=raw == after[target][2],
                          arrival_equal=None not in arrivals and arrivals == after[target][3],
                          target_id_preexisting=target in previous)
        yield dict(record, status=label)


def read_days(db, source, root):
    directory = root / source["file"]
    manifest = (directory / "archive.json").read_bytes()
    doc = json.loads(manifest)
    if (sha256(manifest).hexdigest() != source["region_manifest_sha256"]
            or doc["archive_sha256"] != source["archive_sha256"]):
        raise ValueError("DELFI manifest mismatch")
    for table in ("stops", "stop_times", "routes", "calendar", "calendar_dates", "trips"):
        path = directory / (table + ".parquet")
        if sha256(path.read_bytes()).hexdigest() != doc["file_sha256"][path.name]:
            raise ValueError("DELFI parquet mismatch: " + path.name)
        db.read_parquet(str(path)).create_view(table, replace=True)
    # Archived kreis is the spatial assignment. No geometry is regenerated.
    result = []
    for day in MONDAYS:
        date = day.replace("-", "")
        events = defaultdict(list)
        meta = {}
        rows = db.execute("""
            WITH services AS (
              (SELECT service_id FROM calendar WHERE monday='1' AND ? BETWEEN start_date AND end_date
               UNION SELECT service_id FROM calendar_dates WHERE date=? AND exception_type='1')
              EXCEPT SELECT service_id FROM calendar_dates WHERE date=? AND exception_type='2'
            )
            SELECT t.trip_id, r.agency_id, coalesce(nullif(r.route_short_name,''), r.route_long_name),
                   cast(e.stop_sequence as integer), e.stop_id, s.parent_station, e.departure_time, e.arrival_time
            FROM trips t JOIN services USING (service_id) JOIN routes r USING (route_id)
            JOIN stop_times e USING (trip_id) JOIN stops s USING (stop_id)
            WHERE s.kreis='09185' ORDER BY 1,4
        """, [date, date, date])
        last = None
        for trip, agency, line, seq, *event in rows.fetchall():
            if last == (trip, seq) or seq is None:
                raise ValueError("Missing or repeated stop sequence")
            last = (trip, seq)
            events[trip].append(event)
            meta[trip] = (agency, line)
        result.append({k: profile(*meta[k], v) for k, v in events.items()})
    return result


def summarize(rows):
    counts = Counter(r["status"] for r in rows)
    matches = [r for r in rows if r["target"] is not None]
    counts["global_two"] = sum(r["old_global"] == 2 and r["prior_target"] == 1 for r in matches)
    counts["target_one"] = sum(r["targets"] == 1 for r in matches)
    for name in ("raw_equal", "arrival_equal", "target_id_preexisting"):
        counts[name] = sum(r[name] for r in matches)
    return dict(cohort=len(rows), found=len(matches), open=len(rows)-len(matches),
                rate_percent=round(100*len(matches)/len(rows), 1) if rows else None,
                **{k: counts[k] for k in FIELDS})


def enrich(migration, findings, sources, root):
    import duckdb

    def select(data, name):
        hit, = [r for r in data if r.get("comparison") == "cutover"
                and r["left_source"] == r["right_source"] == name
                and (r["left_date"], r["right_date"]) == MONDAYS]
        return hit

    with duckdb.connect(config={"threads": 1, "memory_limit": "128MB"}) as db:
        for name in EDITIONS:
            source, = [s for s in sources if s["id"] == name]
            before, after = read_days(db, source, root)
            cases = list(classify(before, after))
            stats = summarize(cases)
            row = select(migration, name)
            finding = select([r for r in findings if r["rule"] == RULE], name)
            if ((row["left_cohort"], row["exact_omnibus2"], row["no_unique_match"]) !=
                    (stats["cohort"], stats["found"], stats["open"])
                    or (finding["count"], finding["denominator"]) != (stats["found"], stats["cohort"])):
                raise ValueError("M1 disagrees with pilot counts: " + name)
            audit = {k: stats[k] for k in FIELDS}
            audit.update(rate_percent=stats["rate_percent"], district_before=len(before),
                         district_after=len(after), from_agency=FROM, to_agency=TO,
                         region_manifest_sha256=source["region_manifest_sha256"])
            row.update(audit)
            finding.update(audit)
            by_id = {c["old"]: c for c in cases}
            for sample in row["examples"]:
                case = by_id[sample["left_trip"]]
                if case["target"] != sample["right_trip"]:
                    raise ValueError("M1 sample mismatch")
                sample.update(edition=name, prior_listing=case["status"])
