"""Run the test suite and write a machine-readable snapshot for the Data Quality Center.

Usage:  python scripts/qa_snapshot.py            (writes dashboard/qa.json)

The snapshot records what was actually executed: number of tests per file,
passed / failed / skipped, duration, Python version and the commit. It is a
statement about the software tests, not a data-quality percentage.
"""
from __future__ import annotations

import datetime as dt
import json
import platform
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dashboard" / "qa.json"


def _commit() -> str | None:
    """Short HEAD hash; suffixed with '+' when the tested tree had uncommitted changes."""
    try:
        sha = subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True,
                             text=True, check=True).stdout.strip()
        dirty = subprocess.run(["git", "status", "--porcelain", "--untracked-files=no"], cwd=ROOT,
                               capture_output=True, text=True, check=True).stdout.strip()
        return f"{sha}+" if dirty else sha or None
    except (OSError, subprocess.CalledProcessError):
        return None


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        xml = Path(tmp) / "junit.xml"
        proc = subprocess.run([sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider",
                               f"--junitxml={xml}"], cwd=ROOT)
        root = ET.parse(xml).getroot()
    files: dict[str, dict[str, int]] = defaultdict(lambda: {"tests": 0, "passed": 0, "failed": 0, "skipped": 0})
    duration = 0.0
    for case in root.iter("testcase"):
        mod = case.get("classname", "").split(".")
        name = next((p for p in mod if p.startswith("test_")), mod[-1] if mod else "?") + ".py"
        f = files[name]
        f["tests"] += 1
        duration += float(case.get("time", 0) or 0)
        if case.find("failure") is not None or case.find("error") is not None:
            f["failed"] += 1
        elif case.find("skipped") is not None:
            f["skipped"] += 1
        else:
            f["passed"] += 1
    total = {k: sum(v[k] for v in files.values()) for k in ("tests", "passed", "failed", "skipped")}
    snap = {
        "generated": dt.datetime.now().isoformat(timespec="seconds"),
        "commit": _commit(),
        "python": platform.python_version(),
        "platform": platform.system(),
        "total": total["tests"], "passed": total["passed"], "failed": total["failed"], "skipped": total["skipped"],
        "duration_s": round(duration, 1),
        "files": [{"file": k, **v} for k, v in sorted(files.items())],
    }
    OUT.write_text(json.dumps(snap, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"qa snapshot: {total['passed']}/{total['tests']} passed, {total['failed']} failed, "
          f"{total['skipped']} skipped -> {OUT.relative_to(ROOT)}")
    return proc.returncode


if __name__ == "__main__":
    raise SystemExit(main())
