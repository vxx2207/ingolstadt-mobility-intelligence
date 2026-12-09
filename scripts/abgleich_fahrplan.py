"""Spot-check the GTFS results against a published VGI line timetable (PDF).

Usage (after ``ingomob transit``):

    pdftotext -enc UTF-8 -layout L10.pdf L10.txt
    python scripts/abgleich_fahrplan.py L10.txt --line 10 --stop "Rathausplatz"

The script counts the departure times printed in the timetable row of ``--stop``
per section (Mo-Fr / Samstag / So- u. Feiertag) and per direction (a new
direction starts with a title line "<line>  A - ... - B"), and prints them next
to the departures of the same line at the same stop name on the Stichtage of the
transit layer. Times are HH.MM tokens; the PDF is never committed (VGI licence).

Limits: "S" (Schultag) marks are not interpreted - the Normalwerktag Stichtag is
a school day, so school-only trips are expected in both counts. A stop name can
occur twice in one direction (loops); the script then counts both rows.
"""
from __future__ import annotations

import argparse
import re
import sys

TIME = re.compile(r"\b([0-2]\d)\.([0-5]\d)\b")
SECTIONS = (("Mo-Fr", "werktag"), ("Samstag", "samstag"), ("So- u. Feiertag", "sonntag"))


def parse_timetable(text: str, line: str, stop: str) -> dict:
    title = re.compile(rf"^\s*{re.escape(line)}\s+\S.* - .*")
    counts: dict[tuple[int, str], list[str]] = {}
    directions: dict[str, int] = {}
    direction, section = 0, None
    for raw in text.splitlines():
        if title.match(raw):
            # "10  A - B - C   10" -> "A - B - C": one id per route description
            head = re.sub(rf"(^|\s){re.escape(line)}(\s|$)", " ", raw)
            head = " ".join(head.split())
            direction = directions.setdefault(head, len(directions) + 1)
            continue
        for marker, key in SECTIONS:
            if raw.lstrip().startswith(marker):
                section = key
        if section and raw.lstrip().startswith(stop):
            rest = raw.lstrip()[len(stop):]
            if re.match(r"\s+an", rest):      # arrival row of an an/ab pair
                continue
            times = [f"{h}:{m}" for h, m in TIME.findall(rest)]
            counts.setdefault((direction, section), []).extend(times)
    return {f"Richtung {d} / {s}": sorted(set(v)) for (d, s), v in sorted(counts.items())}


def gtfs_departures(line: str, stop: str):
    from ingomob.warehouse import query_df
    return query_df("""
        SELECT e.day_type, CAST(st.service_date AS VARCHAR) AS stichtag, e.direction_key,
               COUNT(*) AS abfahrten,
               printf('%02d:%02d', MIN(e.dep_sec) // 3600, (MIN(e.dep_sec) % 3600) // 60) AS erste,
               printf('%02d:%02d', MAX(e.dep_sec) // 3600, (MAX(e.dep_sec) % 3600) // 60) AS letzte
        FROM t_day_events e
        JOIN t_routes r   ON r.route_id = e.route_id
        JOIN t_halts h    ON h.halt_id = e.halt_id
        JOIN t_stichtage st ON st.day_type = e.day_type
        WHERE r.line = ? AND h.halt_name = ?
        GROUP BY ALL ORDER BY e.day_type, e.direction_key""", [line, stop])


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("textfile", help="pdftotext -layout output of a VGI line timetable")
    ap.add_argument("--line", required=True)
    ap.add_argument("--stop", required=True, help="halt name as in the GTFS feed")
    ap.add_argument("--pdf-stop", help="row label in the PDF if different (PDFs truncate names)")
    a = ap.parse_args(argv)
    text = open(a.textfile, encoding="utf-8").read()
    pdf_stop = a.pdf_stop or a.stop
    print(f"VGI-Fahrplan Linie {a.line}, Haltestelle {pdf_stop}:")
    for k, v in parse_timetable(text, a.line, pdf_stop).items():
        print(f"  {k:28s} {len(v):3d} Abfahrten  ({v[0] if v else '-'} - {v[-1] if v else '-'})")
    print("GTFS (DELFI) an den Stichtagen:")
    print(gtfs_departures(a.line, a.stop).to_string(index=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
