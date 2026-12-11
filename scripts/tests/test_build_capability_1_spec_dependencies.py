"""Unittest suite for ``scripts/build_capability_1_spec_dependencies.py``."""

from __future__ import annotations

import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id

ensure_scripts_on_path()

import build_capability_1_spec_dependencies as mod  # noqa: E402

GOOD = """\
### Requirement: CAP1-REQ-001 — Alpha

body

```yaml
warrants:
  primary: RFC1-1
  doctrine: [VIS-2]
  contracts: [RFC1-1, RFC1-10]
  policies: []
  decisions: []
  topology: []
  parent_requirements: []
```

### Requirement: CAP1-REQ-002 — Beta

body

```yaml
warrants:
  primary: SDR-36
  doctrine: []
  contracts: [RFC1-1]
  policies: []
  decisions: [SDR-36]
  topology: []
  parent_requirements: [CAP1-REQ-001]
```
"""

FAIL_CASES: tuple[tuple[str, str, str], ...] = (
    (
        "duplicate-id",
        GOOD.replace("CAP1-REQ-002 — Beta", "CAP1-REQ-001 — Beta", 1),
        "duplicate requirement identifier",
    ),
    (
        "missing-block",
        GOOD.replace("```yaml\nwarrants:\n  primary: SDR-36", "```yaml\nx:", 1),
        "exactly one top-level `warrants` mapping",
    ),
    (
        "no-block",
        GOOD.split("```yaml")[0],
        "expected exactly one fenced yaml warrants block, found 0",
    ),
    (
        "two-blocks",
        GOOD.replace(
            "### Requirement: CAP1-REQ-002",
            "```yaml\nwarrants: {}\n```\n\n### Requirement: CAP1-REQ-002",
            1,
        ),
        "found 2",
    ),
    (
        "extra-field",
        GOOD.replace("  topology: []", "  topology: []\n  extra: []", 1),
        "fields must be exactly",
    ),
    (
        "empty-primary",
        GOOD.replace("primary: RFC1-1", "primary: ''", 1),
        "`primary` must be a non-empty string",
    ),
    (
        "primary-not-listed",
        GOOD.replace("primary: RFC1-1", "primary: RFC9-99", 1),
        "does not appear in any warrant class list",
    ),
    (
        "empty-list-entry",
        GOOD.replace("doctrine: [VIS-2]", "doctrine: [VIS-2, '']", 1),
        "list of non-empty strings",
    ),
    (
        "phantom-parent",
        GOOD.replace(
            "parent_requirements: [CAP1-REQ-001]",
            "parent_requirements: [CAP1-REQ-099]",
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


class BuildCapability1SpecDependenciesTest(unittest.TestCase):
    def test_01_well_formed(self) -> None:
        out, errors = mod.generate(GOOD)
        self.assertEqual(errors, [])
        self.assertIsNotNone(out)

    def test_12_drift(self) -> None:
        out, _errors = mod.generate(GOOD)
        self.assertIsNotNone(out)
        assert out is not None
        self.assertNotEqual(out, out.replace("RFC1-10", "RFC1-11"))

    def test_13_determinism(self) -> None:
        out, _errors = mod.generate(GOOD)
        out2, _errors2 = mod.generate(GOOD)
        self.assertEqual(out, out2)


def _bind_fail_case(index: int, name: str, text: str, needle: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        _out, errors = mod.generate(text)
        self.assertTrue(errors, f"{name}: mutation passed the check")
        self.assertIn(needle, " | ".join(errors), f"{name}: failed for the wrong reason: {errors}")

    method_name = safe_test_id(index, name)
    _test.__name__ = method_name
    _test.__doc__ = name
    setattr(BuildCapability1SpecDependenciesTest, method_name, _test)


for _idx, (_name, _text, _needle) in enumerate(FAIL_CASES, 2):
    _bind_fail_case(_idx, _name, _text, _needle)


if __name__ == "__main__":
    unittest.main()
