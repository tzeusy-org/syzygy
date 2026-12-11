"""Unittest suite for ``scripts/build_polaris_project_wide_spec_dependencies.py``."""

from __future__ import annotations

import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path

ensure_scripts_on_path()

import build_polaris_project_wide_spec_dependencies as mod  # noqa: E402

GOOD = """\
### Requirement: PWB-REQ-001 — Alpha

body

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1]
  contracts: []
  policies: []
  decisions: []
  topology: []
  parent_requirements: [three-surface-poc-experience/POC-REQ-030]
```
"""


class BuildPolarisProjectWideSpecDependenciesTest(unittest.TestCase):
    def test_01_qualified_parent_accepted(self) -> None:
        output, errors = mod.generate(GOOD)
        self.assertEqual(errors, [])
        self.assertIsNotNone(output)

    def test_02_missing_qualified_parent_rejected(self) -> None:
        mutated = GOOD.replace("POC-REQ-030", "POC-REQ-999")
        _output, errors = mod.generate(mutated)
        self.assertTrue(errors)
        self.assertIn("does not resolve", " | ".join(errors))

    def test_03_generation_is_deterministic(self) -> None:
        output, errors = mod.generate(GOOD)
        output2, errors2 = mod.generate(GOOD)
        self.assertEqual(errors, [])
        self.assertEqual(errors2, [])
        self.assertEqual(output, output2)


if __name__ == "__main__":
    unittest.main()
