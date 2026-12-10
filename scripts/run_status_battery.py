#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# ///
"""Compatibility shim delegating to scripts/run_battery.py (GT-4, syzygy-bpyt.2.4).

The canonical governance battery is now defined once in ``scripts/battery.json``
and executed by ``python3 scripts/run_battery.py``. This entry point stays in
place so existing invocations of ``scripts/run_status_battery.py`` keep working.
"""

from __future__ import annotations

import pathlib
import sys

SCRIPTS_DIR = str(pathlib.Path(__file__).resolve().parent)
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from run_battery import (  # noqa: E402, F401
    ALLOWED_TMP_ENTRIES,
    KNOWN_LEAKS,
    LEFT_BEHIND,
    STALE_EXEMPTION,
    load_battery,
    main,
    run_battery,
    run_one,
    selftest,
)

if __name__ == "__main__":
    raise SystemExit(main())
