"""Unittest suite for ``scripts/check_governance.py`` and ``scripts/governance_checks/``.

Executes every ``@check``-registered fixture through ``REGISTRY.collect_selftest_cases()``
so CG-24's import-time structural fixture enforcement stays single-sourced with
zero case duplication.
"""

from __future__ import annotations

import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id

ensure_scripts_on_path()

import check_governance  # noqa: E402


def _make_fixture_test(index: int, name: str, passed: bool) -> unittest.TestCase:
    method_name = safe_test_id(index, name, width=3)

    def _test(self: unittest.TestCase) -> None:
        self.assertTrue(passed, f"check_governance fixture failed: {name}")

    _test.__name__ = method_name
    _test.__doc__ = name
    cls = type(
        "CheckGovernanceFixtureTest",
        (unittest.TestCase,),
        {method_name: _test},
    )
    return cls(method_name)


def load_tests(
    loader: unittest.TestLoader,
    standard_tests: unittest.TestSuite,
    pattern: str | None,
) -> unittest.TestSuite:
    del loader, pattern
    suite = unittest.TestSuite()
    suite.addTests(standard_tests)
    with check_governance.temporary_root(check_governance.ROOT):
        cases = check_governance.REGISTRY.collect_selftest_cases()
    for index, (name, passed) in enumerate(cases, 1):
        suite.addTest(_make_fixture_test(index, name, passed))
    return suite


if __name__ == "__main__":
    unittest.main()
