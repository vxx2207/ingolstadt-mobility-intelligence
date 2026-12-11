"""Quality engine: runs the rule catalogue and writes the Data Quality Center export.

Usage: ``python -m ingomob.cli dq`` (after ``ingomob transit``).

Resource use: one in-memory DuckDB connection limited to ``INGOMOB_DUCKDB_MEMORY``
(default 3GB) and ``INGOMOB_DUCKDB_THREADS`` (default 2); the warehouse is
attached read-only. The extract (about 25 MB) is read once as views.

Outputs (all in ``dashboard/dq/``):
  dq.json       run metadata, catalogue with results, findings, facts
  history.json  compact log of runs (counts per rule, finding ids, schema, checksums)
  befunde.csv   all findings for spreadsheet use
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import time
from datetime import datetime
from pathlib import Path

import duckdb

from ..config import load_settings
from ..logging_conf import get_logger
from . import rules as R
from .catalog import CATALOG_VERSION, ISSUES, RULES, STEPS

log = get_logger(__name__)
ENGINE_VERSION = "1.0.0"
DQ_FORMAT = "ingobility-dq"
MAX_FINDINGS_PER_RULE = 1500
HISTORY_RUNS = 30
HISTORY_IDS = 5            # keep finding ids for the latest runs (new / resolved comparison)
GTFS_FILES = ("agency", "stops", "routes", "trips", "calendar", "calendar_dates", "feed_info", "stop_times")


def duckdb_limits() -> dict:
    return {"memory_limit": os.environ.get("INGOMOB_DUCKDB_MEMORY", "3GB"),
            "threads": int(os.environ.get("INGOMOB_DUCKDB_THREADS", "2"))}


class Context:
    """Everything a rule may use. Missing parts make rules not executable."""

    def __init__(self, raw_dir: Path, db_path: Path | None, dashboard_dir: Path, archive: Path | None,
                 grid_path: Path, previous: dict | None, now: datetime | None = None):
        self.raw_dir, self.db_path, self.dashboard_dir = Path(raw_dir), db_path, Path(dashboard_dir)
        self.archive, self.grid_path, self.previous = archive, Path(grid_path), previous
        self.now = now or datetime.now()
        self.facts: dict = {}
        self.con = duckdb.connect(":memory:", config=duckdb_limits())
        self.con.execute("""CREATE MACRO gsec(t) AS CASE WHEN regexp_full_match(trim(t), '\\d{1,3}:\\d{2}:\\d{2}')
            THEN CAST(split_part(trim(t), ':', 1) AS INTEGER) * 3600 + CAST(split_part(trim(t), ':', 2) AS INTEGER) * 60
               + CAST(split_part(trim(t), ':', 3) AS INTEGER) END""")
        self.con.execute("""CREATE MACRO hav(la1, lo1, la2, lo2) AS 2 * 6371.0088 * asin(sqrt(
            pow(sin(radians(la2 - la1) / 2), 2) + cos(radians(la1)) * cos(radians(la2)) * pow(sin(radians(lo2 - lo1) / 2), 2)))""")
        self.has_raw = all((self.raw_dir / f"{f}.txt").exists() for f in GTFS_FILES)
        if self.has_raw:
            # optional GTFS columns the rules use are added as NULL when a feed does not have them
            optional = {"stops": ["stop_name", "stop_lat", "stop_lon", "location_type", "parent_station", "kreis"],
                        "routes": ["agency_id", "route_short_name", "route_long_name", "route_type"],
                        "trips": ["direction_id", "trip_headsign"], "stop_times": ["pickup_type", "arrival_time", "departure_time"],
                        "feed_info": ["feed_start_date", "feed_end_date", "feed_version"], "agency": ["agency_id"]}
            for f in GTFS_FILES:
                path = (self.raw_dir / f"{f}.txt").as_posix()
                src = f"read_csv('{path}', all_varchar = true, header = true)"
                cols = {c[0] for c in self.con.execute(f"DESCRIBE SELECT * FROM {src}").fetchall()}
                add = "".join(f", CAST(NULL AS VARCHAR) AS {c}" for c in optional.get(f, []) if c not in cols)
                self.con.execute(f"CREATE VIEW g_{f} AS SELECT *{add} FROM {src}")
        self.has_wh = bool(db_path and Path(db_path).exists())
        if self.has_wh:
            self.con.execute(f"ATTACH '{Path(db_path).as_posix()}' AS wh (READ_ONLY)")
            self.has_wh = bool(self.con.execute(
                "SELECT count(*) FROM duckdb_tables() WHERE database_name = 'wh' AND table_name = 't_stop_events'").fetchone()[0])
        pj = self.dashboard_dir / "oepnv.json"
        self.payload = json.loads(pj.read_text(encoding="utf-8")) if pj.exists() else None
        rj = self.dashboard_dir / "rt" / "rt.json"
        self.rt = json.loads(rj.read_text(encoding="utf-8")) if rj.exists() else None
        if self.rt and not any((x.get("polls") or {}).get("total") for x in self.rt.get("sources", [])):
            self.rt = None
        aj = self.dashboard_dir / "acc" / "acc.json"
        self.acc = json.loads(aj.read_text(encoding="utf-8")) if aj.exists() else None
        if self.acc and (self.acc.get("meta") or {}).get("scope") != "vgi":
            self.acc = None                       # only a validated area-wide run is checked
        tj = self.dashboard_dir / "tt" / "tt.json"
        self.tt = json.loads(tj.read_text(encoding="utf-8")) if tj.exists() else None
        if self.tt and not self.tt.get("runs"):
            self.tt = None
        mf = self.raw_dir / "region_manifest.json"
        self.manifest = json.loads(mf.read_text(encoding="utf-8")) if mf.exists() else None
        self._meta()

    def available(self) -> set:
        return {x for x, ok in (("raw", self.has_raw), ("warehouse", self.has_wh), ("payload", self.payload is not None),
                                         ("realtime", self.rt is not None),
                                         ("timetable_changes", getattr(self, "tt", None) is not None),
                                         ("accessibility", getattr(self, "acc", None) is not None)) if ok}

    def _meta(self):
        """Lookup tables used to attach names, places and lines to findings."""
        self.halt_meta, self.stop_meta, self.route_meta, self.trip_route, self.agency_name = {}, {}, {}, {}, {}
        for h in (self.payload or {}).get("haltestellen") or []:
            self.halt_meta[h["halt_id"]] = {"name": h.get("halt_name"), "lat": h.get("lat"), "lon": h.get("lon"),
                                            "kreis": h.get("kreis"), "ags": h.get("ags")}
        if not self.has_raw:
            return
        s2h = {}
        if self.has_wh:
            s2h = dict(self.con.execute("SELECT stop_id, halt_id FROM wh.t_stops").fetchall())
        for sid, name, la, lo, kreis in self.con.execute(
                "SELECT stop_id, stop_name, try_cast(stop_lat AS DOUBLE), try_cast(stop_lon AS DOUBLE), kreis FROM g_stops").fetchall():
            hm = self.halt_meta.get(s2h.get(sid), {})
            self.stop_meta[sid] = {"name": name, "lat": la, "lon": lo, "kreis": kreis or hm.get("kreis"), "ags": hm.get("ags")}
        self.agency_name = dict(self.con.execute("SELECT agency_id, agency_name FROM g_agency").fetchall())
        for rid, sn, ag in self.con.execute("SELECT route_id, route_short_name, agency_id FROM g_routes").fetchall():
            self.route_meta[rid] = {"line": sn, "agency": self.agency_name.get(ag, ag)}
        self.trip_route = dict(self.con.execute("SELECT trip_id, route_id FROM g_trips").fetchall())

    def close(self):
        self.con.close()


def _fid(rule_id: str, f: dict) -> str:
    return hashlib.sha1(f"{rule_id}|{f['e']}|{f['k']}".encode()).hexdigest()[:12]


def run_rules(ctx: Context, only: list[str] | None = None) -> tuple[list[dict], list[dict]]:
    """Run the catalogue. Returns (rule results, findings)."""
    avail = ctx.available()
    results, findings = [], []
    for rule in RULES:
        if only and rule["id"] not in only:
            continue
        res = {"id": rule["id"], "status": None, "checked": None, "findings": 0, "ms": 0, "truncated": False}
        t0 = time.perf_counter()
        missing = [n for n in rule["needs"] if n not in avail]
        if not rule["executable"]:
            res.update(status="not_executable", reason={"de": rule["de"]["limits"], "en": rule["en"]["limits"]})
        elif missing:
            res.update(status="not_executable", reason={"de": f"Benötigte Daten fehlen: {', '.join(missing)}",
                                                        "en": f"Required data missing: {', '.join(missing)}"})
        else:
            try:
                checked, out = R.FUNCS[rule["id"]](ctx)
                if not checked and not out and rule["category"] in ("realtime", "change", "access"):
                    raise R.NotExecutable("Keine Prüfgrundlage: null geprüfte Datensätze.", "No basis for the check: zero records checked.")
                out.sort(key=lambda f: -(f.get("val") if isinstance(f.get("val"), (int, float)) else 0))
                res.update(status="passed" if not out else "findings", checked=int(checked or 0), findings=len(out))
                if len(out) > MAX_FINDINGS_PER_RULE:
                    res["truncated"] = True
                    out = out[:MAX_FINDINGS_PER_RULE]
                for f in out:
                    f["id"] = _fid(rule["id"], f)
                    f["r"] = rule["id"]
                findings += out
            except R.NotExecutable as exc:
                res.update(status="not_executable", reason={"de": exc.de, "en": exc.en})
            except Exception as exc:  # noqa: BLE001 - a failing rule must be visible, never "passed"
                log.exception("rule %s failed", rule["id"])
                res.update(status="error", reason={"de": f"Ausführungsfehler: {exc}", "en": f"Execution error: {exc}"})
        res["ms"] = round((time.perf_counter() - t0) * 1000)
        results.append(res)
    return results, findings


def _load_history(path: Path) -> dict:
    if path.exists():
        try:
            h = json.loads(path.read_text(encoding="utf-8"))
            if h.get("format") == DQ_FORMAT:
                return h
        except json.JSONDecodeError:
            pass
    return {"format": DQ_FORMAT, "runs": []}


def run(out_dir: Path | None = None, now: datetime | None = None) -> dict:
    s = load_settings()
    dash = s.dashboard_dir
    out_dir = Path(out_dir or dash / "dq")
    out_dir.mkdir(parents=True, exist_ok=True)
    hist_path = out_dir / "history.json"
    history = _load_history(hist_path)
    previous = history["runs"][-1] if history["runs"] else None
    archive = next(iter(sorted((s.data_dir / "external").glob("*gtfs*.zip"))), None)
    from ..sim_export import _grid_path
    started = now or datetime.now()
    ctx = Context(s.data_dir / "external" / "gtfs_vgi", s.db_path, dash, archive, _grid_path(s), previous, started)
    t0 = time.perf_counter()
    try:
        results, findings = run_rules(ctx)
    finally:
        ctx.close()
    dur = round(time.perf_counter() - t0, 2)
    run_id = started.strftime("%Y%m%dT%H%M%S")
    counts = {r["id"]: r["findings"] for r in results}
    meta = {
        "format": DQ_FORMAT, "catalog_version": CATALOG_VERSION, "engine_version": ENGINE_VERSION,
        "run_id": run_id, "started": started.isoformat(timespec="seconds"), "duration_s": dur,
        "data_version": ctx.facts.get("data_version"), "previous_run": previous["run_id"] if previous else None,
        "duckdb": duckdb_limits(), "max_findings_per_rule": MAX_FINDINGS_PER_RULE,
        "feed": (ctx.payload or {}).get("meta", {}).get("extraktion"),
        "lineage": ctx.facts.get("lineage"),
    }
    facts = {k: v for k, v in ctx.facts.items() if k not in ("checksums", "schema", "lineage")}
    facts["checksums"] = {k: v[:16] for k, v in ctx.facts.get("checksums", {}).items()}
    catalog = [{**{k: v for k, v in r.items() if k != "needs"}, "needs": r["needs"]} for r in RULES]
    doc = {"meta": meta, "catalog": catalog, "results": results, "findings": findings, "facts": facts,
           "issues": {k: {"de": v[0], "en": v[1]} for k, v in ISSUES.items()},
           "steps": {k: {"de": v[0], "en": v[1]} for k, v in STEPS.items()}}
    (out_dir / "dq.json").write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    # history: one entry per run; finding ids only for the latest runs
    entry = {"run_id": run_id, "finished": datetime.now().isoformat(timespec="seconds"), "data_version": meta["data_version"],
             "catalog_version": CATALOG_VERSION, "feed_version": (meta["lineage"] or {}).get("feed_version"),
             "counts": counts, "status": {r["id"]: r["status"] for r in results},
             "schema": ctx.facts.get("schema"), "checksums": ctx.facts.get("checksums"),
             "ids": sorted(f["id"] for f in findings)}
    history["runs"] = (history["runs"] + [entry])[-HISTORY_RUNS:]
    for old in history["runs"][:-HISTORY_IDS]:
        old.pop("ids", None)
    hist_path.write_text(json.dumps(history, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    with (out_dir / "befunde.csv").open("w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(["id", "regel", "objekt", "schluessel", "name", "kreis", "ags", "linie", "unternehmen", "lat", "lon", "wert", "details"])
        for f in findings:
            w.writerow([f["id"], f["r"], f["e"], f["k"], f.get("n", ""), f.get("kr", ""), f.get("g", ""), f.get("ln", ""),
                        f.get("ag", ""), f.get("la", ""), f.get("lo", ""), f.get("val", ""),
                        json.dumps(f.get("v", {}), ensure_ascii=False)])
    log.info("dq run %s: %d rules, %d findings, %.1f s", run_id, len(results), len(findings), dur)
    return doc


def write_rule_doc(doc: dict, path: Path) -> Path:
    """Markdown documentation of every rule with the result of the given run (German)."""
    res = {r["id"]: r for r in doc["results"]}
    cat_names = {"master": "Stammdaten", "timetable": "Fahrplandaten", "pipeline": "Datenpipeline",
                 "supply": "Versorgung (keine Datenfehler)", "realtime": "Echtzeit (Aggregate aus dashboard/rt)",
                 "change": "Fahrplanänderungen (dashboard/tt)",
                 "access": "Erreichbarkeit (dashboard/acc)"}
    kind = {"error": "Datenfehler", "anomaly": "Statistische Auffälligkeit", "review": "Fachlicher Prüfhinweis", "deficit": "Versorgungsdefizit"}
    sev = {"critical": "kritisch", "warning": "Warnung", "info": "Hinweis"}
    st = {"passed": "ohne Befund", "findings": "mit Befund", "not_executable": "nicht ausführbar", "error": "Ausführungsfehler"}
    m = doc["meta"]
    lines = ["# Prüfregeln des Data Quality Centers", "",
             f"Automatisch erzeugt aus `src/ingomob/dq/catalog.py` (Katalog {m['catalog_version']}, Engine {m['engine_version']}).",
             f"Ergebnisse aus dem Prüflauf {m['run_id']} (Datenversion {m['data_version']}, Dauer {m['duration_s']} s, "
             f"DuckDB {m['duckdb']['memory_limit']} / {m['duckdb']['threads']} Threads).", "",
             "Arten: **Datenfehler** (verletzt GTFS oder interne Konsistenz), **statistische Auffälligkeit** "
             "(plausibel, aber ungewöhnlich), **fachlicher Prüfhinweis** (meist durch das Datenmodell erklärbar), "
             "**Versorgungsdefizit** (Angebot, kein Datenfehler). Nicht ausführbare Regeln gelten nie als bestanden. "
             "Es gibt bewusst keinen aggregierten Qualitätsscore.", "",
             "| Regel | Titel | Kategorie | Art | Schwere | Ergebnis | Befunde | geprüft |", "|---|---|---|---|---|---|---:|---:|"]
    for r in doc["catalog"]:
        x = res.get(r["id"], {})
        lines.append(f"| {r['id']} | {r['de']['title']} | {cat_names[r['category']]} | {kind[r['kind']]} | {sev[r['severity']]} | "
                     f"{st.get(x.get('status'), '–')} | {x.get('findings', 0)} | {x.get('checked') if x.get('checked') is not None else '–'} |")
    for cat, name in cat_names.items():
        lines += ["", f"## {name}"]
        for r in [r for r in doc["catalog"] if r["category"] == cat]:
            d, x = r["de"], res.get(r["id"], {})
            lines += ["", f"### {r['id']} {d['title']}", "",
                      f"- **Art / Schwere:** {kind[r['kind']]}, {sev[r['severity']]}",
                      f"- **Beschreibung:** {d['description']}", f"- **Berechnung:** {d['logic']}",
                      f"- **Schwellenwert:** {d['threshold']}", f"- **Datenquelle:** {r['source']}"
                      + (f" ({r['reference']})" if r["reference"] else ""),
                      f"- **Empfohlene Korrektur:** {d['action']}", f"- **Methodische Einschränkungen:** {d['limits']}",
                      f"- **Ergebnis {m['run_id']}:** {st.get(x.get('status'), '–')}, {x.get('findings', 0)} Befunde"
                      + (f" bei {x['checked']} geprüften Datensätzen" if x.get("checked") is not None else "")
                      + (f" – {x['reason']['de']}" if x.get("reason") else "")]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path
