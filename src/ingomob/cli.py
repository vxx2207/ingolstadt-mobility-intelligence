"""IngoMobility command-line interface.

Every stage is a subcommand; ``run-all`` chains them. Global flags:
``--source demo|live``, ``--log-level``, ``--no-strict`` (do not abort on
data-quality failures). Exits with code 1 on a handled pipeline error and 2 on
a data-quality failure, so CI can distinguish them.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys

from .errors import DataQualityError, IngomobError
from .logging_conf import get_logger, setup_logging

log = get_logger(__name__)


def _settings():
    from .config import load_settings
    return load_settings()


# --------------------------------------------------------------------- stages
def cmd_generate(args):
    from .sources import build_source
    s = _settings()
    manifest = build_source(s).materialise()
    print(json.dumps(manifest, indent=2))


def cmd_validate(args):
    from .java_validate import run_validation
    run_validation(prefer_java=not args.python_only, strict=not args.no_strict,
                   settings=_settings())


def cmd_warehouse(args):
    from .transform import build_warehouse
    r = build_warehouse()
    print(f"warehouse: {len(r['objects'])} objects, "
          f"{sum(r['staging'].values()):,} staged rows")


def cmd_analytics(args):
    from .siting import recommend
    recommend(settings=_settings())


def _date(value):
    import datetime as dt
    return dt.date.fromisoformat(value) if value else None


def cmd_gtfs_extract(args):
    from pathlib import Path

    from .gtfs_region import extract_region
    s = _settings()
    out = Path(args.out) if args.out else s.data_dir / "external" / "gtfs_vgi"
    print(json.dumps(extract_region(Path(args.zip), out), indent=2, ensure_ascii=False))


def cmd_einwohner(args):
    """Cut the Zensus 2022 100 m grid to the VGI area (needs the two Destatis zips)."""
    from pathlib import Path

    from .population import prepare_grid
    s = _settings()
    out = Path(args.out) if args.out else s.data_dir / "external" / "einwohner_gitter_vgi.csv"
    print(json.dumps(prepare_grid(Path(args.zensus), Path(args.grenzen), out), indent=2,
                     ensure_ascii=False))


def cmd_transit(args):
    """OePNV analysis from GTFS only - no traffic, weather or charging data needed."""
    from pathlib import Path

    from .transit_build import build_transit
    from .transit_export import export
    from .transit_quality import summarize
    s = _settings()
    overrides = {k: _date(getattr(args, k, None)) for k in ("werktag", "samstag", "sonntag")}
    overrides = {k: v for k, v in overrides.items() if v}
    gtfs = Path(args.gtfs) if getattr(args, "gtfs", None) else None
    info = build_transit(s, gtfs, overrides)
    summ = summarize(s)
    for st in info["stichtage"]:
        print(f"Stichtag {st['day_type']:8s} {str(st['service_date'])[:10]}  "
              f"({st['n_trips']} Fahrten; {st['rule']})")
    print(f"{summ['n_halts']} Haltestellen, {summ['n_underserved_halts']} unter Grenzwert, "
          f"{summ['n_lines_werktag']} Linien am Werktag")
    out = export(s)
    print(f"ÖPNV-Ansicht: {out['json']}  Bericht: {out['report']}"
          + ("  (SIMULIERT)" if out["simulated"] else ""))


def cmd_dq(args):
    """Data Quality Center: run the rule catalogue on the extract and warehouse."""
    from .config import PROJECT_ROOT
    from .dq.engine import run, write_rule_doc
    doc = run()
    write_rule_doc(doc, PROJECT_ROOT / "docs" / "pruefregeln.md")
    by = {}
    for r in doc["results"]:
        by[r["status"]] = by.get(r["status"], 0) + 1
    print(f"Prüflauf {doc['meta']['run_id']}: {len(doc['results'])} Regeln "
          + ", ".join(f"{k} {v}" for k, v in sorted(by.items()))
          + f"; {len(doc['findings'])} Befunde gespeichert, {doc['meta']['duration_s']} s")


def cmd_rt_collect(args):
    """One on-demand realtime poll in the external collector (no scheduler, no background process)."""
    from .realtime.aggregate import SOURCES
    from .realtime.collect import collect_once
    codes = {src: collect_once(src) for src in (SOURCES if args.rt_source == "all" else [args.rt_source])}
    for src, code in codes.items():
        print(f"{src}: Abruf beendet, Exitcode {code}")
    return max(codes.values())


def cmd_rt_export(args):
    """Aggregate the local realtime history into dashboard/rt/ (no raw data, no credentials)."""
    from .realtime.aggregate import build, write
    s = _settings()
    doc = build()
    files = write(doc, s.dashboard_dir / "rt")
    for src in doc["sources"]:
        print(f"{src['id']}: {src.get('status')}, Betriebstage {len(src.get('days', []))}, "
              f"Abrufe {(src.get('polls') or {}).get('total', 0)}")
    print("geschrieben:", ", ".join(sorted(files)))


def cmd_tt_export(args):
    """Timetable Change Intelligence: compare archived DELFI editions and write dashboard/tt/."""
    import time

    from .timetable.export import build, write
    t0 = time.perf_counter()
    doc, full = build()
    files = write(doc, full, _settings().dashboard_dir / "tt")
    if not doc["meta"]["inputs_found"]:
        print("Keine Fahrplanausgaben oder Zensusdaten gefunden; leerer Export geschrieben.")
    for run in doc["runs"]:
        print(f"{run['id']}: {run['analysis_type']}, {len(run['pairs'])} Tagespaare")
    print(f"{len(files)} Dateien, {time.perf_counter() - t0:.1f} s")


def cmd_acc_inputs(args):
    """Accessibility: build the versioned inputs data/accessibility/ (no routing, seconds)."""
    from .accessibility.inputs import build
    from .config import PROJECT_ROOT
    s = _settings()
    ext = s.data_dir / "external"
    info = build(ext / "einwohner_gitter_vgi.csv", s.db_path, ext / "gemeinden_vgi.geojson",
                 PROJECT_ROOT / "data" / "accessibility", args.delfi_version)
    print(f"{info['cells']} Zellen, {info['population']} Einwohner, {info['tiles']} Kacheln, Stichtage {info['stichtage']}")


def cmd_forecast(args):
    from .forecast import train_and_evaluate
    r = train_and_evaluate(_settings())
    summ = r["cv"]["summary"]
    print(f"CV MAE {summ['model']['mae']['mean']} ± {summ['model']['mae']['std']} "
          f"| calendar-only {summ['calendar_only']['mae']['mean']} "
          f"| seasonal-naive {summ['seasonal_naive']['mae']['mean']} "
          f"| lift {r['lift_over_calendar_only_pct']}%")


def cmd_dashboard(args):
    from .export_dashboard import build_dashboard_data
    from .plots import make_all
    s = _settings()
    d = build_dashboard_data(s)
    figs = make_all()
    print(f"dashboard: {d['bytes']:,} bytes, {len(figs)} figures")


def cmd_report(args):
    from .report import build_report
    print(build_report(_settings()))


def cmd_run_all(args):
    for step in (cmd_generate, cmd_transit, cmd_validate, cmd_warehouse, cmd_analytics,
                 cmd_forecast, cmd_dashboard, cmd_report):
        step(args)
    log.info("pipeline complete")


def cmd_serve(args):
    """Serve the dashboard - cross-platform replacement for a shell script."""
    import functools
    import http.server
    s = _settings()
    if not (s.dashboard_dir / "oepnv.json").exists():
        log.warning("dashboard/oepnv.json not found - run 'ingomob transit' first")
    handler = functools.partial(http.server.SimpleHTTPRequestHandler,
                                directory=str(s.dashboard_dir))
    # threaded: the web app loads its ES modules and data files in parallel
    with http.server.ThreadingHTTPServer(("", args.port), handler) as httpd:
        print(f"Dashboard on http://localhost:{args.port}  (Ctrl+C to stop)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nstopped")


def cmd_doctor(args):
    """Print the resolved environment - first thing to run when something breaks."""
    s = _settings()
    print("IngoMobility environment")
    print(f"  python            {sys.version.split()[0]} ({sys.platform})")
    print(f"  source mode       {s.source}")
    print(f"  data dir          {s.data_dir}")
    print(f"  warehouse         {s.db_path} {'[exists]' if s.db_path.exists() else '[missing]'}")
    print(f"  cache dir         {s.cache_dir}")
    print(f"  seed / sim days   {s.seed} / {s.sim_days}")
    print(f"  java (javac)      {shutil.which('javac') or 'not found -> Python DQ engine'}")
    for mod in ("duckdb", "pandas", "numpy", "sklearn", "matplotlib"):
        try:
            m = __import__(mod)
            print(f"  {mod:17s} {getattr(m, '__version__', '?')}")
        except ImportError:
            print(f"  {mod:17s} MISSING")
    raw = s.raw_dir
    n = len(list(raw.glob('**/*'))) if raw.exists() else 0
    print(f"  raw files         {n}")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="ingomob",
        description="Ingolstadt Open Mobility Intelligence pipeline",
        epilog="Environment variables are documented in docs/configuration.md")
    p.add_argument("--source", choices=("demo", "live"),
                   help="data source mode (overrides INGOMOB_SOURCE; default: demo)")
    p.add_argument("--log-level", default=None,
                   choices=("DEBUG", "INFO", "WARNING", "ERROR"),
                   help="logging verbosity (overrides INGOMOB_LOG_LEVEL)")
    p.add_argument("--no-strict", action="store_true",
                   help="do not abort the pipeline when data-quality rules fail")
    p.add_argument("--python-only", action="store_true",
                   help="skip the Java data-quality engine even if a JDK is present")
    sub = p.add_subparsers(dest="cmd", required=True)
    stages = [
        ("generate", cmd_generate, "materialise raw data for the selected source"),
        ("validate", cmd_validate, "run the data-quality gate"),
        ("warehouse", cmd_warehouse, "build the DuckDB star schema"),
        ("analytics", cmd_analytics, "charging siting heuristic (traffic warehouse)"),
        ("forecast", cmd_forecast, "train + cross-validate the demand model"),
        ("dashboard", cmd_dashboard, "export dashboard payload and figures"),
        ("report", cmd_report, "render the analysis report"),
        ("run-all", cmd_run_all, "run every stage in order"),
        ("doctor", cmd_doctor, "print the resolved environment and dependencies"),
        ("dq", cmd_dq, "Data Quality Center: run all quality rules and export dashboard/dq/"),
    ]
    for name, fn, help_ in stages:
        sp = sub.add_parser(name, help=help_)
        sp.set_defaults(func=fn)
    sp = sub.add_parser("transit", help="OePNV analysis from a GTFS feed (independent of traffic)")
    sp.add_argument("--gtfs", help="GTFS directory (default: INGOMOB_GTFS_DIR or data/raw/gtfs)")
    for k in ("werktag", "samstag", "sonntag"):
        sp.add_argument(f"--{k}", help=f"override the {k} Stichtag (YYYY-MM-DD)")
    sp.set_defaults(func=cmd_transit)
    sp = sub.add_parser("gtfs-extract", help="cut the VGI area out of a nationwide DELFI GTFS zip")
    sp.add_argument("--zip", required=True, help="path to the DELFI GTFS zip")
    sp.add_argument("--out", help="output directory (default: data/external/gtfs_vgi)")
    sp.set_defaults(func=cmd_gtfs_extract)
    sp = sub.add_parser("einwohner", help="cut the Zensus 2022 100 m grid to the VGI area")
    sp.add_argument("--zensus", required=True, help="Zensus2022_Bevoelkerungszahl.zip (Destatis)")
    sp.add_argument("--grenzen", required=True, help="Shapefile_Zensus2022.zip (Destatis, VG250)")
    sp.add_argument("--out", help="output CSV (default: data/external/einwohner_gitter_vgi.csv)")
    sp.set_defaults(func=cmd_einwohner)
    sp = sub.add_parser("rt-collect", help="one on-demand realtime poll via the external collector (INGOMOB_RT_HOME)")
    sp.add_argument("--source", dest="rt_source", choices=["gtfsde", "delfi-tu", "all"], default="gtfsde")
    sp.set_defaults(func=cmd_rt_collect)
    sp = sub.add_parser("rt-export", help="aggregate the local realtime history into dashboard/rt/")
    sp.set_defaults(func=cmd_rt_export)
    sp = sub.add_parser("tt-export", help="compare archived timetable editions and write dashboard/tt/")
    sp.set_defaults(func=cmd_tt_export)
    sp = sub.add_parser("acc-inputs", help="build the versioned accessibility inputs (routing runs on GitHub Actions)")
    sp.add_argument("--delfi-version", default="2026-12-05T16:18:04")
    sp.set_defaults(func=cmd_acc_inputs)
    sp = sub.add_parser("serve", help="serve the dashboard over HTTP")
    sp.add_argument("--port", type=int, default=8000)
    sp.set_defaults(func=cmd_serve)
    return p


def main(argv=None) -> int:
    args = build_parser().parse_args(argv)
    if args.source:
        os.environ["INGOMOB_SOURCE"] = args.source
    setup_logging(args.log_level)
    try:
        args.func(args)
    except DataQualityError as exc:
        log.error("%s", exc)
        return 2
    except IngomobError as exc:
        log.error("%s", exc)
        return 1
    except KeyboardInterrupt:
        log.warning("interrupted")
        return 130
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
