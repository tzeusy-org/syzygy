"""Black-box checks against docs/polaris-explanation/BENCHMARK.md (PB-1–6)."""

import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


TOOL = Path(__file__).resolve().parents[1] / "polaris_benchmark.py"


class PolarisBenchmark(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.example = subprocess.check_output([sys.executable, TOOL, "example"])

    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.trial = Path(scratch.name) / "trial.json"
        self.data = json.loads(self.example)
        self.first, self.second = self.data["blocks"]

    def cli(self, *args, expected=0):
        proc = subprocess.run([sys.executable, TOOL, *args], capture_output=True)
        self.assertEqual(proc.returncode, expected, proc.stderr)
        if expected == 2:
            self.assertEqual(proc.stdout, b"")
            self.assertNotIn(b"private-input", proc.stderr)
            self.assertNotIn(b"Traceback", proc.stderr)
        return proc.stdout

    def score(self):
        self.trial.write_text(json.dumps(self.data))
        return json.loads(self.cli("score", self.trial))

    def test_exact_replay_and_provenance(self):
        self.trial.write_bytes(self.example)
        raw = self.cli("score", self.trial)
        self.assertEqual(raw, self.cli("score", self.trial))
        report = json.loads(raw)
        self.assertEqual(report["kind"], "synthetic")
        self.assertEqual(report["trialSha256"], hashlib.sha256(self.example).hexdigest())
        self.assertEqual(report["calculatorSha256"], hashlib.sha256(TOOL.read_bytes()).hexdigest())
        for arm in ("assessed", "repair"):
            self.assertIs(report[arm]["result"], True)
        mode = report["blocks"][0]["assessed"]["site"]
        self.assertEqual(mode["grades"][-1], [2, 1])
        self.assertEqual((mode["passes"], mode["disagreements"]), (5, 1))
        saved = self.trial.with_name("report.json")
        saved.write_bytes(raw)
        self.cli("replay", self.trial, saved)
        self.trial.write_bytes(self.example + b" ")
        self.cli("replay", self.trial, saved, expected=1)
        self.trial.write_bytes(self.example)
        for damaged in (raw + b" ", b"{"):
            saved.write_bytes(damaged)
            self.cli("replay", self.trial, saved, expected=1)

    def test_boundary_losses_across_modes_veto_only_when_eligible(self):
        self.first["assessed"]["site"][1] = [1, 2]
        self.second["assessed"]["source"][1] = [2, 1]
        # Retain five passes per mode so only the boundary veto can fail.
        self.first["assessed"]["site"][5] = [2, 2]
        self.second["assessed"]["source"][5] = [2, 2]
        report = self.score()
        self.assertIs(report["assessed"]["result"], False)
        self.assertIs(report["boundaryVeto"], True)
        self.data["controls"][1] = [2, 2]
        report = self.score()
        self.assertNotIn("boundary", report["eligible"])
        self.assertEqual(report["minimum"], 4)
        self.assertIs(report["assessed"]["result"], True)

    def test_each_draft_must_reach_rounded_threshold_even_if_pool_matches(self):
        self.first["assessed"]["source"][4] = [2, 1]
        report = self.score()
        self.assertEqual(report["minimum"], 5)
        self.assertIs(report["assessed"]["result"], False)

    def test_source_deficit_cannot_be_offset_by_site_passes(self):
        self.first["baseline"]["source"] = [[2, 2]] * 6
        self.second["baseline"]["source"][4] = [2, 2]
        self.assertIs(self.score()["assessed"]["result"], False)

    def test_weak_tasks_are_excluded_before_counting_or_checking_mix(self):
        self.data["controls"][5] = [2, 2]
        self.first["repair"]["site"][5] = None
        report = self.score()
        self.assertIs(report["repair"]["result"], False)
        self.assertEqual(report["blocks"][0]["repairDelta"]["site"]["gained"], [])
        self.data["controls"][4] = [2, 2]
        self.assertIs(self.score()["assessed"]["result"], True)
        self.data["controls"][3] = [2, 2]
        self.assertIsNone(self.score()["assessed"]["result"])
        for weak in ([0], [1, 2]):
            self.data["controls"] = [[2, 2] if i in weak else [1, 2] for i in range(6)]
            self.assertIsNone(self.score()["assessed"]["result"])

    def test_each_repair_needs_site_gain_no_source_loss_and_trust(self):
        repair = self.first["repair"]
        repair["source"][0] = [1, 2]
        report = self.score()
        delta = report["blocks"][0]["repairDelta"]
        self.assertEqual(delta["source"]["lost"], ["prediction"])
        self.assertEqual(delta["site"]["gained"], ["uncertainty"])
        self.assertIs(report["repair"]["result"], False)
        repair["source"][0] = [2, 2]
        repair["site"][5] = [2, 1]
        self.assertIs(self.score()["repair"]["result"], False)
        repair["site"][5] = [2, 2]
        repair["newTrustFailure"] = True
        self.assertIs(self.score()["repair"]["result"], False)

    def test_full_request_costs_and_inclusive_three_halves_limit(self):
        for block in self.data["blocks"]:
            block["assessed"]["cost"] = 150
            block["repair"]["cost"] = 75
        report = self.score()
        self.assertEqual(report["costs"]["repair"]["perUsable"], [450, 2])
        for arm in ("assessed", "repair"):
            self.assertIs(report[arm]["result"], True)
            self.first[arm]["cost"] += 1
            self.assertIs(self.score()[arm]["result"], False)
            self.first[arm]["cost"] -= 1

    def test_disqualification_still_costs_and_unknown_yield_is_missing(self):
        self.first["repair"].update(status="disqualified", artifact=None, site=None, source=None)
        report = self.score()
        self.assertEqual(report["costs"]["repair"]["perUsable"], [300, 1])
        self.assertIs(report["repair"]["economics"], False)
        self.assertIs(report["repair"]["readers"], False)
        self.second["repair"]["site"][2] = None
        self.assertIsNone(self.score()["repair"]["result"])
        self.second["repair"].update(status="disqualified", artifact=None, site=None, source=None)
        self.assertIsNone(self.score()["repair"]["economics"])
        self.first["repair"]["status"] = "unknown"
        self.assertIsNone(self.score()["repair"]["result"])

    def test_no_reader_gain_from_an_unread_draft(self):
        self.first["assessed"].update(status="disqualified", artifact=None, site=None, source=None)
        report = self.score()
        self.assertEqual(report["blocks"][0]["assessed"]["site"]["passes"], 0)
        self.assertIsNone(report["repair"]["result"])
        for mode in ("site", "source"):
            self.assertEqual(report["blocks"][0]["repairDelta"][mode],
                             {"gained": None, "lost": None})

    def test_missing_observations_affect_only_dependent_comparisons(self):
        for obj, key, assessed in (
            (self.data, "verified", None), (self.data, "comparable", None),
            (self.data["controls"], 2, None), (self.first["assessed"], "cost", None),
            (self.first["assessed"]["site"], 3, None), (self.first, "paired", True),
            (self.first["repair"], "newTrustFailure", True),
        ):
            with self.subTest(key=key):
                original, obj[key] = obj[key], None
                report = self.score()
                self.assertIs(report["assessed"]["result"], assessed)
                self.assertIsNone(report["repair"]["result"])
                if key in ("verified", "paired", "comparable"):
                    self.assertIsNone(report["repair"]["economics"])
                obj[key] = original

    def test_reused_readings_are_disclosed_but_costs_still_count_both_requests(self):
        self.second["baseline"]["artifact"] = self.first["baseline"]["artifact"]
        report = self.score()
        self.assertEqual(report["reused"], [[[1, "baseline"], [2, "baseline"]]])
        self.assertEqual(report["costs"]["baseline"]["perUsable"], [200, 2])

    def test_invalid_input_never_emits_report_or_echoes_values(self):
        self.cli("score", self.trial, expected=2)
        for raw in (b'{"private-input"', b'{"kind":"private-input",' + self.example.lstrip()[1:]):
            self.trial.write_bytes(raw)
            self.cli("score", self.trial, expected=2)
        repair = self.first["repair"]
        for obj, key, value in (
            (self.data, "version", True), (self.data, "manifest", "private-input"),
            (repair, "cost", -1), (repair["site"], 0, [True, 2]),
            (repair, "admitted", "f" * 64), (repair, "draft", "f" * 64),
            (repair, "assessment", "f" * 64), (repair, "request", "f" * 64),
            (self.second["baseline"], "request", self.first["baseline"]["request"]),
            (repair, "artifact", self.first["assessed"]["artifact"]),
        ):
            with self.subTest(key=key):
                original, obj[key] = obj[key], value
                self.trial.write_text(json.dumps(self.data))
                self.cli("score", self.trial, expected=2)
                obj[key] = original
        repair["extra"] = "private-input"
        self.trial.write_text(json.dumps(self.data))
        self.cli("score", self.trial, expected=2)
