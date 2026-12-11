"""On-demand realtime collection: exactly one poll per call, no scheduler, no background process.

The poll itself runs in the separate realtime collector (``INGOMOB_RT_HOME``) with its own
virtual environment, credentials profile and local storage. This module only starts
``continuous.py once --source <id>`` there, waits for it and returns its exit code.
Credentials, certificates and raw feeds never enter this repository.
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

from .aggregate import SOURCES, rt_home

TIMEOUT_S = 300


def collector_python(home: Path) -> Path:
    for rel in (".venv/Scripts/python.exe", ".venv/bin/python"):
        p = home / rel
        if p.exists():
            return p
    return Path(sys.executable)


def collect_once(source: str, home: Path | None = None, timeout: int = TIMEOUT_S) -> int:
    if source not in SOURCES:
        raise ValueError(f"unknown realtime source {source!r}; expected one of {sorted(SOURCES)}")
    home = Path(home or rt_home())
    script = home / "continuous.py"
    if not script.exists():
        raise FileNotFoundError(f"realtime collector not found: {script} (set INGOMOB_RT_HOME)")
    proc = subprocess.run([str(collector_python(home)), str(script), "once", "--source", source],
                          cwd=home, timeout=timeout, check=False)
    return proc.returncode
