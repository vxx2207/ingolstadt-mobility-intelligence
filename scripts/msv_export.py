"""Export of the Multi-Source Validation pilot (3.4) for the web app: dashboard/msv/msv.json.

The pilot (Desktop\\Ingomobility\\Ingobility-Multi-Source-Validation-Pilot) compared published planned
timetables of six sources for six service days. Only the M1 district cohort is recomputed from
the two archived regional extracts. The other results are verified and reused.
The historical files, regional extracts and dashboard inputs are read-only.

    python -B scripts/msv_export.py --pilot ../Ingobility-Multi-Source-Validation-Pilot

The pilot folder is only read.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dashboard" / "msv" / "msv.json"
FORMAT = "ingobility-msv/1"

# files the export reads; each must match the pilot manifest
USED = ["results/comparison-matrix.json", "results/source-day.json", "results/migration.json",
        "results/case-lines.json", "results/findings.json", "results/feed-metadata.json",
        "results/run.json", "results/tests.txt", "QUELLENREGISTER.csv", "rules.py"]

# rule catalogue of the pilot (PRUEFREGELN.md, rules.py). "executed" is documented in the pilot's
# VALIDIERUNGSBERICHT: all ten rules ran; two had no qualifying hit in this real data set.
RULES = ["SOURCE_MISSING_ROUTE", "SOURCE_MISSING_STOP", "SOURCE_TRIP_COUNT_DEVIATION", "SOURCE_DEPARTURE_TIME_DEVIATION",
         "AGENCY_ID_MIGRATION_SUSPECTED", "CALENDAR_CUTOFF", "CALENDAR_OVERLAP", "DUPLICATE_SERVICE_SUSPECTED",
         "SOURCE_VERSION_MISMATCH", "UNRESOLVED_MATCH"]

# change classes of the module (documented in dashboard/assets/js/msv/model.js). A class is a
# reading aid for the reviewer, not a cause: every finding keeps its rule, severity and evidence.
CHANGE_CLASS = {
    "AGENCY_ID_MIGRATION_SUSPECTED": "operator",        # changed operator / agency assignment
    "SOURCE_DEPARTURE_TIME_DEVIATION": "timing",        # changed timings (secure pairs, same day)
    "SOURCE_MISSING_ROUTE": "gap",                      # possible delivery gap
    "SOURCE_MISSING_STOP": "gap",
    "CALENDAR_CUTOFF": "gap",
    "SOURCE_TRIP_COUNT_DEVIATION": "unresolved",        # deviation without a determined cause
    "DUPLICATE_SERVICE_SUSPECTED": "unresolved",
    "UNRESOLVED_MATCH": "unresolved",
    "SOURCE_VERSION_MISMATCH": "provenance",
    "CALENDAR_OVERLAP": "provenance",
}

SOURCE_FIELDS = ["id", "namespace", "scope", "status", "kind", "window", "window_type", "pickup_available",
                 "region_stops", "archive_sha256"]
REGISTER_FIELDS = ["quelle_id", "anbieter_seite", "http_status", "sha256", "feed_version", "gueltig_von",
                   "gueltig_bis", "gueltigkeit_typ", "format", "lizenz", "lizenz_url", "stichprobe_utc", "technischer_befund"]


def sha256(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def verify(pilot: Path) -> dict:
    manifest = {}
    for line in (pilot / "SHA256SUMS.txt").read_text(encoding="utf-8").splitlines():
        if line.strip():
            digest, name = line.split(None, 1)
            manifest[name.strip().lstrip("*").replace("\\", "/")] = digest
    out = {}
    for name in USED:
        if name not in manifest:
            raise SystemExit(f"{name} fehlt im Pilot-Manifest")
        actual = sha256(pilot / name)
        if actual != manifest[name]:
            raise SystemExit(f"{name}: Prüfsumme weicht vom Pilot-Manifest ab")
        out[name] = actual
    return out


def load(pilot: Path, name: str):
    return json.loads((pilot / name).read_text(encoding="utf-8"))


def tests_summary(text: str) -> dict:
    ran = re.search(r"Ran (\d+) tests?", text)
    return {"ran": int(ran.group(1)) if ran else None, "ok": bool(re.search(r"^OK\s*$", text, re.M)),
            "failed": len(re.findall(r"^(FAIL|ERROR):", text, re.M))}


def build(pilot: Path, schedules: Path | None = None) -> dict:
    digests = verify(pilot)
    run = load(pilot, "results/run.json")
    matrix = load(pilot, "results/comparison-matrix.json")
    findings = load(pilot, "results/findings.json")
    feeds = load(pilot, "results/feed-metadata.json")
    register = list(csv.DictReader(io.StringIO((pilot / "QUELLENREGISTER.csv").read_text(encoding="utf-8-sig"))))
    reg = {r["quelle_id"]: {k: (r.get(k) or None) for k in REGISTER_FIELDS} for r in register}

    sources = []
    for f in feeds:
        s = {k: f.get(k) for k in SOURCE_FIELDS}
        info = f.get("feed_info") or {}
        s["publisher"] = info.get("feed_publisher_name")
        s["feed_version"] = info.get("feed_version")
        s["register"] = reg.get(f["id"])
        sources.append(s)

    # findings: every finding except UNRESOLVED_MATCH is exported in full; the unresolved identity findings
    # are grouped by source pair, dates, comparison type and entity, with up to three example ids
    detailed, groups = [], defaultdict(lambda: {"count": 0, "examples": []})
    for i, x in enumerate(findings):
        if x["rule"] == "UNRESOLVED_MATCH":
            k = (x.get("left_source"), x.get("right_source"), x.get("left_date"), x.get("right_date"), x.get("comparison"), x.get("entity"))
            g = groups[k]
            g["count"] += 1
            if len(g["examples"]) < 3:
                g["examples"].append({"left_id": x.get("left_id"), "options": len(x.get("options") or [])})
        else:
            detailed.append({"n": i + 1, **x})
    unresolved = [{"rule": "UNRESOLVED_MATCH", "severity": "review", "category": "identity_uncertain",
                   "left_source": k[0], "right_source": k[1], "left_date": k[2], "right_date": k[3], "comparison": k[4],
                   "entity": k[5], **v} for k, v in sorted(groups.items(), key=lambda kv: tuple(str(p) for p in kv[0]))]

    hits = Counter(x["rule"] for x in findings)
    rules = [{"id": r, "change_class": CHANGE_CLASS[r], "executed": True, "findings": hits.get(r, 0)} for r in RULES]
    sev = {x["rule"]: (x["severity"], x["category"]) for x in findings}
    for r in rules:
        r["severity"], r["category"] = sev.get(r["id"], (None, None))

    migration = []
    for m in load(pilot, "results/migration.json"):
        m = dict(m)
        m["examples"] = (m.get("examples") or [])[:10]
        m["old_lines"] = sorted((m.get("old_lines") or {}).items())
        migration.append(m)

    if __package__ or __name__ != "__main__":
        from scripts.msv_m1 import enrich
    else:
        from msv_m1 import enrich
    schedules = schedules or pilot.parent / "Ingobility-2.3-Realtime-Audit/.local/schedules"
    enrich(migration, detailed, feeds, schedules)

    case_lines = load(pilot, "results/case-lines.json")
    for c in case_lines:
        c["stop_examples"] = (c.get("stop_examples") or [])[:6]

    return {
        "format": FORMAT,
        "meta": {
            "pilot": "Ingobility Multi-Source Validation Pilot",
            "analysis_dates": run["analysis_dates"],
            "change_date": "2026-12-13",
            "comparisons": run["comparisons"],
            "crosswalk_rows": run["crosswalk_rows"],
            "findings_total": len(findings),
            "findings_per_rule": run["findings_per_rule"],
            "tests": tests_summary((pilot / "results/tests.txt").read_text(encoding="utf-8")),
            "resources": {"wall_seconds": run.get("wall_seconds"), "peak_working_set_mib": run.get("peak_working_set_mib")},
            "boundary_sha256": run.get("boundary_sha256"),
            "input_sha256": digests,
            "evidence": "planned_timetable",
        },
        "sources": sources,
        "source_day": load(pilot, "results/source-day.json"),
        "comparisons": matrix,
        "migration": migration,
        "case_lines": case_lines,
        "rules": rules,
        "findings": detailed,
        "unresolved_groups": unresolved,
    }


# ---- public version ----------------------------------------------------------------------------
# Licence situation (checked 13.12.2026; overview in LICENSE-REVIEW.md):
# DELFI and MVV CC BY, GTFS.de and AVV CC BY 4.0, VGI/INVG CC BY-SA 3.0 DE with the additional wording
# "zur nicht kommerziellen Nutzung" (Nutzungsbedingungen OpenData-Service, section 5(3)). A public file
# that contains values derived from the VGI feed is therefore offered under CC BY-SA 3.0 DE with the
# attributions below, and it carries no raw VGI identifiers or stop names (data minimisation).
ATTRIBUTIONS = [
    {"source": "delfi_nov", "text": "DELFI e.V., Soll-Fahrplandaten (GTFS), Stand 2026-11-21", "licence": "CC BY"},
    {"source": "delfi_dec", "text": "DELFI e.V., Soll-Fahrplandaten (GTFS), Stand 2026-12-05", "licence": "CC BY"},
    {"source": "gtfsde", "text": "gtfs.de – GTFS für Deutschland, Daten bereitgestellt von DELFI e.V.", "licence": "CC BY 4.0"},
    {"source": "vgi", "text": "Verkehrsverbund Großraum Ingolstadt (VGI) / INVG OpenData-Service, GTFS-Stand 2026-12-08, abgerufen 2026-12-12", "licence": "CC BY-SA 3.0 DE, laut Nutzungsbedingungen zur nicht kommerziellen Nutzung"},
    {"source": "mvv", "text": "Münchner Verkehrs- und Tarifverbund GmbH (MVV), Regionalbus-GTFS, Feedversion 20261210, abgerufen 2026-12-12", "licence": "CC BY"},
    {"source": "avv", "text": "Augsburger Verkehrs- und Tarifverbund (AVV), GTFS-Download", "licence": "CC BY 4.0"},
]
VGI_RAW = "vgi"


def _touches(row, source):
    return source in (row.get("source"), row.get("left_source"), row.get("right_source"))


def make_public(data: dict, exclude: list[str]) -> dict:
    """Public version: optional removal of whole sources, no raw identifiers/stop names of the VGI feed,
    licence and attribution block. Counts are recomputed only by counting the remaining rows."""
    d = json.loads(json.dumps(data))
    for src in exclude:
        d["sources"] = [s for s in d["sources"] if s["id"] != src]
        for key in ("source_day", "comparisons", "migration", "case_lines", "findings", "unresolved_groups"):
            d[key] = [r for r in d[key] if not _touches(r, src)]
    if VGI_RAW not in exclude:
        for f in d["findings"]:
            if _touches(f, VGI_RAW):
                for k in ("sample_ids", "left_id", "right_id", "left_trip", "right_trip", "counterpart"):
                    f.pop(k, None)
        for g in d["unresolved_groups"]:
            if _touches(g, VGI_RAW):
                g["examples"] = []
        for c in d["case_lines"]:
            if c.get("source") == VGI_RAW:
                c["stop_examples"] = []
                c["route_id"] = None
                c["direction_ids"] = None
    per_rule = Counter(f["rule"] for f in d["findings"])
    for g in d["unresolved_groups"]:
        per_rule[g["rule"]] += g["count"]
    for r in d["rules"]:
        r["findings"] = per_rule.get(r["id"], 0)
    m = d["meta"]
    m["findings_total"] = sum(per_rule.values())
    m["findings_per_rule"] = {k: v for k, v in per_rule.items() if v}
    m["comparisons"] = len(d["comparisons"])
    m["variant"] = "public"
    m["excluded_sources"] = list(exclude)
    m["pilot_totals"] = {"comparisons": data["meta"]["comparisons"], "findings": data["meta"]["findings_total"]}
    m["licence"] = {
        "dataset": "CC BY-SA 3.0 DE" if VGI_RAW not in exclude else "CC BY 4.0",
        "reason": "enthält aus dem VGI-Feed abgeleitete Werte (Weitergabe unter gleichen Bedingungen)" if VGI_RAW not in exclude else "keine VGI-Anteile",
        "non_commercial": VGI_RAW not in exclude,
        "minimised": ["VGI-Fahrt- und Objekt-IDs", "VGI-Haltestellennamen", "VGI-Routen-IDs"] if VGI_RAW not in exclude else [],
        "attributions": [a for a in ATTRIBUTIONS if a["source"] not in exclude],
        "no_endorsement": "Unabhängiges Analyseprojekt; keine Veröffentlichung und keine Billigung der genannten Verbünde oder Datenanbieter; keine Marken verwendet.",
        "not_monetised": "Nicht monetarisiertes Portfolio- und Analyseprojekt: keine Werbung, keine Bezahlfunktionen, keine Einnahmen, kein Verkauf der Daten.",
        "uncertainty": ("Die VGI/INVG-Nutzungsbedingungen nennen CC BY-SA 3.0 DE und zugleich eine Bereitstellung zur nicht kommerziellen "
                        "Nutzung; die Weitergabe abgeleiteter Auszüge regeln sie nicht. Diese Unsicherheit ist bekannt und vom Projektinhaber "
                        "akzeptiert. Eine Fassung ohne VGI-Anteile kann jederzeit mit --exclude-source vgi erzeugt werden.") if VGI_RAW not in exclude else None,
        "checked": "2026-12-13",
    }
    return d


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--pilot", type=Path, default=ROOT.parent / "Ingobility-Multi-Source-Validation-Pilot")
    ap.add_argument("--schedules", type=Path, help="Frozen regional DELFI archive directory")
    ap.add_argument("--output", type=Path, default=OUT)
    ap.add_argument("--internal", action="store_true", help="unbereinigte interne Fassung (nicht veröffentlichen)")
    ap.add_argument("--exclude-source", action="append", default=[], help="Quelle vollständig weglassen, z. B. vgi")
    a = ap.parse_args(argv)
    data = build(a.pilot.resolve(), a.schedules)
    if a.internal:
        data["meta"]["variant"] = "internal"
    else:
        data = make_public(data, a.exclude_source)
    a.output.parent.mkdir(parents=True, exist_ok=True)
    a.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({"datei": str(a.output.relative_to(ROOT)) if a.output.is_relative_to(ROOT) else str(a.output),
                      "bytes": a.output.stat().st_size, "vergleiche": len(data["comparisons"]),
                      "befunde": data["meta"]["findings_total"], "einzelbefunde": len(data["findings"]),
                      "gruppen_ungeklaert": len(data["unresolved_groups"])}, ensure_ascii=False))


if __name__ == "__main__":
    main()
