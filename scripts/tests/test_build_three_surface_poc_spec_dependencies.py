"""Unittest suite for ``scripts/build_three_surface_poc_spec_dependencies.py``."""

from __future__ import annotations

import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id
from test_build_capability_1_spec_dependencies import GOOD as CAP1_GOOD

ensure_scripts_on_path()

import build_three_surface_poc_spec_dependencies as mod  # noqa: E402

GOOD = CAP1_GOOD.replace("CAP1-REQ-", "POC-REQ-")

FAIL_CASES: tuple[tuple[str, str, str], ...] = (
    (
        "duplicate-id",
        GOOD.replace("POC-REQ-002 — Beta", "POC-REQ-001 — Beta", 1),
        "duplicate requirement identifier",
    ),
    (
        "cap1-headers-rejected",
        CAP1_GOOD,
        "no `### Requirement:",
    ),
    (
        "phantom-parent",
        GOOD.replace(
            "parent_requirements: [POC-REQ-001]",
            "parent_requirements: [POC-REQ-099]",
            1,
        ),
        "does not exist in this specification",
    ),
    (
        "no-headers",
        "no requirements here\n",
        "no `### Requirement:",
    ),
)


class BuildThreeSurfacePocSpecDependenciesTest(unittest.TestCase):
    def test_01_well_formed(self) -> None:
        out, errors = mod.generate(GOOD)
        self.assertEqual(errors, [])
        self.assertIsNotNone(out)

    def test_06_determinism(self) -> None:
        out, _errors = mod.generate(GOOD)
        out2, _errors2 = mod.generate(GOOD)
        self.assertEqual(out, out2)

    def test_07_poc_title_rendered(self) -> None:
        out, _errors = mod.generate(GOOD)
        self.assertIn("three-surface-poc-experience", out or "")


def _bind_fail_case(index: int, name: str, text: str, needle: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        _out, errors = mod.generate(text)
        self.assertTrue(errors, f"{name}: mutation passed the check")
        self.assertIn(needle, " | ".join(errors), f"{name}: failed for the wrong reason: {errors}")

    method_name = safe_test_id(index, name)
    _test.__name__ = method_name
    _test.__doc__ = name
    setattr(BuildThreeSurfacePocSpecDependenciesTest, method_name, _test)


for _idx, (_name, _text, _needle) in enumerate(FAIL_CASES, 2):
    _bind_fail_case(_idx, _name, _text, _needle)


if __name__ == "__main__":
    unittest.main()
