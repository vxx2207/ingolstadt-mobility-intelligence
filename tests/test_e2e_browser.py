"""Run the browser end-to-end tests (tests/e2e/ingobility.e2e.mjs) when possible.

Needs Node.js and the ``playwright`` npm package with its Chromium browser. Point
to an existing installation with NODE_PATH or PLAYWRIGHT_MODULE; otherwise the
test is skipped (e.g. in CI, where no browser is installed).
"""
import os
import shutil
import subprocess

import pytest

from ingomob.config import PROJECT_ROOT

SCRIPT = PROJECT_ROOT / "tests" / "e2e" / "ingobility.e2e.mjs"


def _playwright_available() -> bool:
    node = shutil.which("node")
    if not node:
        return False
    mod = os.environ.get("PLAYWRIGHT_MODULE", "playwright")
    probe = subprocess.run([node, "-e", f"require.resolve({mod!r})"], capture_output=True, text=True)
    return probe.returncode == 0


@pytest.mark.skipif(not _playwright_available(), reason="Node.js with the playwright package not available")
def test_browser_end_to_end(tmp_path):
    # Output goes to a file, not a pipe: browser helper processes that outlive Node keep inherited
    # pipe handles open, so reading a pipe could block until the timeout although Node has finished.
    log = tmp_path / "e2e.log"
    with log.open("w", encoding="utf-8") as fh:
        proc = subprocess.Popen([shutil.which("node"), str(SCRIPT)], stdout=fh, stderr=subprocess.STDOUT)
        try:
            code = proc.wait(timeout=1800)
        except subprocess.TimeoutExpired:
            proc.kill()
            code = -1
    out = log.read_text(encoding="utf-8", errors="replace")
    print(out[-4000:])
    assert code == 0, out[-6000:]
