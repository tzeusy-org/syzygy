"""Tests for Orrery map-surface CC-IMPACT-1 dependency union and coverage checks."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import build_orrery_spec_dependencies as mod  # noqa: E402


class OrreryDependencies(unittest.TestCase):
    def test_current_declaration_and_coverage(self):
        clauses = mod.collect_rfc9_clauses()
        self.assertEqual(len(clauses), 66)
        rendered = mod.generate(
            mod.SPEC.read_text(encoding="utf-8"),
            mod.PARENT.read_text(encoding="utf-8"),
            mod.CONTRACT_COV.read_text(encoding="utf-8"),
            mod.CAPABILITY_COV.read_text(encoding="utf-8"),
            clauses,
        )
        self.assertEqual(rendered, mod.OUTPUT.read_text(encoding="utf-8"))
        self.assertIn("| `RFC9-55` |", rendered)
        self.assertIn("| `RFC9-56` |", rendered)
        self.assertIn("| `RFC9-57` |", rendered)
        self.assertIn("| `RFC5-4` |", rendered)
        self.assertIn("| `RFC6-3` |", rendered)
        self.assertIn("REQ-orrery-map-surface-015", rendered)
        self.assertIn("REQ-orrery-map-surface-016", rendered)
        self.assertIn("REQ-orrery-map-surface-017", rendered)
        self.assertIn("REQ-orrery-map-surface-018", rendered)
        self.assertIn("REQ-orrery-map-surface-019", rendered)

    def test_refuses_malformed_spec_and_coverage_mutations(self):
        spec = mod.SPEC.read_text(encoding="utf-8")
        poc = mod.PARENT.read_text(encoding="utf-8")
        contract = mod.CONTRACT_COV.read_text(encoding="utf-8")
        capability = mod.CAPABILITY_COV.read_text(encoding="utf-8")
        clauses = mod.collect_rfc9_clauses()

        for old, new, error in [
            ("ID: REQ-orrery-map-surface-002", "ID: REQ-orrery-map-surface-001", "unique ID"),
            ("Source: RFC9-4", "Source: RFC9-999", "source absent"),
            ("POC-REQ-050,", "POC-REQ-999,", "unknown POC parent"),
            ("  topology: []", "  topology: []\n  topology: []", "duplicate warrant field"),
            ("  topology: []", "  topology: none", "six warrant lists"),
            ("warrants:", "bad:", "malformed marker"),
            ("Scope: v1-mandatory", "Scope: invalid", "unique ID, Source, Scope"),
        ]:
            with self.subTest(old=old, new=new):
                self.assertIn(old, spec)
                with self.assertRaisesRegex(ValueError, error):
                    mod.generate(spec.replace(old, new, 1), poc, contract, capability, clauses)

        with self.assertRaisesRegex(ValueError, "ambiguous reference"):
            mod.generate(spec, poc + "\n" + poc, contract, capability, clauses)

        with self.assertRaisesRegex(ValueError, "missing RFC-0009 clauses"):
            mod.generate(spec, poc, contract.replace("| `RFC9-57` |", "| `RFC9-57-REMOVED` |"), capability, clauses)

        self.assertIn("| `006`, `013`, `017`, `019` |", contract)
        with self.assertRaisesRegex(ValueError, "invalid CONTRACT-COVERAGE target"):
            mod.generate(spec, poc, contract.replace("| `006`, `013`, `017`, `019` |", "| `999` |", 1), capability, clauses)

        with self.assertRaisesRegex(ValueError, "!= spec warrants"):
            mod.generate(spec, poc, contract.replace("| `RFC9-4` | `file:line_number` source coordinates resolve onto home buildings and evidence listings without turning file paths or line numbers into home anchors | `010` |", ""), capability, clauses)

        self.assertIn("**total = 30**", capability)
        with self.assertRaisesRegex(ValueError, "set counts mismatch"):
            mod.generate(spec, poc, contract, capability.replace("**total = 30**", "**total = 99**"), clauses)

        with self.assertRaisesRegex(ValueError, "omits requirements"):
            mod.generate(spec, poc, contract, capability.replace("REQ-orrery-map-surface-015", "REQ-orrery-map-surface-014"), clauses)
