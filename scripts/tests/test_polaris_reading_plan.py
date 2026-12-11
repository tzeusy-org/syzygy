"""Routing decisions over bounded, invented metadata."""

from __future__ import annotations

from contextlib import redirect_stderr, redirect_stdout
import io
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

_TESTS_DIR = str(Path(__file__).resolve().parent)
if _TESTS_DIR not in sys.path:
    sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path  # noqa: E402

ensure_scripts_on_path()

from polaris_reading_plan import main, reading_plan  # noqa: E402


def packet(files, units, *, audience="newcomer", **states):
    support = {"usage": "supported", "mechanism": "supported", "overview": "unknown", "deep-dive": "unknown", "map": "unknown"}
    support.update(states)
    return {"fileCount": files, "unitCount": units, "audience": audience, "support": support}


class ReadingPlanTests(unittest.TestCase):
    def test_compact_repository_keeps_reading_questions_and_omits_map(self):
        result = reading_plan(packet(30, 1, map="supported"))
        self.assertEqual([page["kind"] for page in result["selected"]], ["usage", "mechanism"])
        self.assertIn(
            {"kind": "map", "reason": "The admitted scope lacks multiple files and units to map."},
            result["omitted"],
        )

    def test_large_repository_support_and_audience_choose_the_optional_order(self):
        states = {"overview": "supported", "deep-dive": "supported", "map": "supported"}
        operator = reading_plan(packet(3000, 27, audience="operator", **states))
        newcomer = reading_plan(packet(3000, 27, **states))
        self.assertEqual([page["kind"] for page in operator["selected"]], ["usage", "mechanism", "map", "deep-dive", "overview"])
        self.assertEqual([page["kind"] for page in newcomer["selected"]], ["usage", "mechanism", "overview", "deep-dive", "map"])

    def test_large_count_cannot_supply_a_reader_question_or_unit(self):
        no_relation = reading_plan(packet(3000, 27))
        unknown_scope = reading_plan(packet(3000, None, map="supported"))
        refused = reading_plan(packet(3000, 27, map="withheld", usage="withheld"))
        self.assertEqual([page["kind"] for page in no_relation["selected"]], ["usage", "mechanism"])
        self.assertIn({"kind": "map", "reason": "The admitted file or unit count is unknown."}, unknown_scope["omitted"])
        self.assertEqual([page["kind"] for page in refused["selected"]], ["mechanism"])
        self.assertIn({"kind": "usage", "reason": "Evidence is withheld."}, refused["omitted"])

    def test_accepts_only_known_metadata_dimensions(self):
        with self.assertRaisesRegex(ValueError, "counts"):
            reading_plan(packet(True, 1))
        with self.assertRaisesRegex(ValueError, "audience"):
            reading_plan(packet(30, 1, audience=[]))
        with self.assertRaisesRegex(ValueError, "support state"):
            reading_plan(packet(30, 1, unexpected="supported"))
        with self.assertRaisesRegex(ValueError, "support state"):
            reading_plan(packet(30, 1, map=["supported"]))
        with self.assertRaisesRegex(ValueError, "only"):
            reading_plan(packet(30, 1) | {"path": "fixture-literal"})

    def test_cli_rejects_malformed_packets_with_fixed_diagnostics(self):
        error = io.StringIO()
        output = io.StringIO()
        with patch("sys.stdin", io.StringIO('["fixture-literal", nope]')), redirect_stderr(error), redirect_stdout(output):
            self.assertEqual(main(), 2)
        self.assertEqual(error.getvalue(), "Expected one UTF-8 JSON object.\n")
        self.assertEqual(output.getvalue(), "")


if __name__ == "__main__":
    unittest.main()
