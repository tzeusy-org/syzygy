"""Unittest suite for ``scripts/build_polaris_explanation_spec_dependencies.py``."""

from __future__ import annotations

import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id

ensure_scripts_on_path()

import build_polaris_explanation_spec_dependencies as mod  # noqa: E402

GOOD = """\
### Requirement: PEX-REQ-001 — Alpha

body

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: []
  policies: []
  decisions: []
  topology: []
  parent_requirements: []
```
"""

MUTATIONS: tuple[tuple[str, str], ...] = (
    ("primary outside every list", GOOD.replace("primary: VIS-2", "primary: SEC-5")),
    ("missing class", GOOD.replace("  topology: []\n", "")),
    (
        "unknown parent",
        GOOD.replace("parent_requirements: []", "parent_requirements: [PEX-REQ-999]"),
    ),
)


class BuildPolarisExplanationSpecDependenciesTest(unittest.TestCase):
    def test_01_valid_block_accepted(self) -> None:
        output, errors = mod.generate(GOOD)
        self.assertEqual(errors, [])
        self.assertIsNotNone(output)
        assert output is not None
        self.assertIn("`VIS-2`", output)

    def test_05_generation_is_deterministic(self) -> None:
        output, errors = mod.generate(GOOD)
        output2, errors2 = mod.generate(GOOD)
        self.assertEqual(errors, [])
        self.assertEqual(errors2, [])
        self.assertEqual(output, output2)


def _bind_mutation(index: int, label: str, mutated: str) -> None:
    def _test(self: unittest.TestCase) -> None:
        _output, errors = mod.generate(mutated)
        self.assertTrue(errors, f"mutation passed: {label}")

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(BuildPolarisExplanationSpecDependenciesTest, method_name, _test)


for _idx, (_label, _mutated) in enumerate(MUTATIONS, 2):
    _bind_mutation(_idx, _label, _mutated)


if __name__ == "__main__":
    unittest.main()
