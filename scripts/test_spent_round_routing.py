#!/usr/bin/env python3
"""Compatibility path shim delegating to ``scripts/tests/test_spent_round_routing_behavior.py``.

Retained at this path for CG-1b evidence citations
(``docs/evidence/syzygy-bpyt-1-7/README.md``) and the
``.syzygy/governance/contracts/candidates/scripts/build_task_router.py``
``from test_spent_round_routing import RoutingTests`` import. The canonical
test module lives in ``scripts/tests/test_spent_round_routing_behavior.py``
(distinct basename prevents ``unittest discover`` shadowing when frozen scripts
prepend ``scripts/`` to ``sys.path``) and executes once under
``python3 -m unittest discover -s scripts/tests``.
"""

from __future__ import annotations

from pathlib import Path
import sys
import unittest

_SCRIPTS_DIR = str(Path(__file__).resolve().parent)
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)

from tests.test_spent_round_routing_behavior import RoutingTests  # noqa: E402, F401

if __name__ == "__main__":
    unittest.main()
