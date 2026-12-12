"""Candidate Trajectory uses external POC parent references and OpenSpec IDs."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_trajectory_spec_dependencies as mod  # noqa: E402


class TrajectoryDependencies(unittest.TestCase):
    def test_current_declaration(self):
        rendered = mod.generate(mod.SPEC.read_text(), mod.PARENT.read_text())
        self.assertEqual(rendered, mod.OUTPUT.read_text())
        self.assertIn("| `POC-REQ-064` | REQ-trajectory-work-surface-003 |", rendered)
        self.assertIn("REQ-trajectory-work-surface-011", rendered)

    def test_refuses_incomplete_declarations(self):
        spec = mod.SPEC.read_text()
        poc = mod.PARENT.read_text()
        for old, new, error in [
            ("ID: REQ-trajectory-work-surface-002", "ID: REQ-trajectory-work-surface-001", "unique ID"),
            ("Source: RFC8-8", "Source: RFC8-999", "source absent"),
            ("POC-REQ-040,", "POC-REQ-999,", "unknown POC parent"),
            ("  policies: []", "  policies: []\n  policies: []", "duplicate warrant field"),
            ("  policies: []", "  policies: none", "six warrant lists"),
            ("warrants:", "bad:", "malformed marker"),
            ("### Requirement: ", "### Requirement:", "malformed marker"),
            ("ID: ", "ID: invalid\nID: ", "malformed marker"),
            ("Source: ", "Source: invalid\nSource: ", "malformed marker"),
        ]:
            with self.subTest(old=old, new=new):
                self.assertIn(old, spec)
                with self.assertRaisesRegex(ValueError, error):
                    mod.generate(spec.replace(old, new, 1), poc)
        with self.assertRaisesRegex(ValueError, "ambiguous reference"):
            mod.generate(spec, poc + "\n" + poc)
