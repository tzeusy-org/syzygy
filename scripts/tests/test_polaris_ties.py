"""Black-box FD-7 calibration. These are constructed grades, never Lantern reads."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


TOOL = Path(__file__).resolve().parents[1] / "polaris_ties.py"
FULL = "111111111"


def page(bits=FULL):
    return dict(published=True, audit=True, grades=[bits, bits])


def draw(old=FULL, new=FULL):
    return dict(baseline=page(old), candidate=page(new))


class TieTrial(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        self.path = Path(scratch.name) / "trial.json"
        self.trial = dict(design="a" * 64, control=["000000000"] * 2,
                          draws=[draw("110111110"), draw()])

    def run_cli(self):
        return subprocess.run([sys.executable, TOOL, self.path], capture_output=True)

    def report(self, decision):
        self.path.write_text(json.dumps(self.trial))
        output = self.run_cli()
        self.assertEqual(output.returncode, 0, output.stderr)
        data = json.loads(output.stdout)
        self.assertEqual(data["decision"], decision)
        return data

    def test_retention_does_not_supply_a_gain(self):
        report = self.report("advance")
        self.assertEqual((report["retained"], report["improved"]), (1, 1))
        self.assertEqual(report["draws"][0]["gained"], ["Q3", "exact"])
        self.assertEqual(report, json.loads(self.run_cli().stdout))
        self.trial["draws"][0] = draw()
        self.assertEqual(self.report("inconclusive")["retained"], 2)
        self.trial["draws"][1] = draw(FULL, "101111111")
        self.report("blocked")

    def test_each_draw_requires_both_swaps_and_q3_from_both_graders(self):
        for i, name in [(2, "Q3"), (7, "partial"), (8, "exact")]:
            with self.subTest(name=name):
                missing = FULL[:i] + "0" + FULL[i+1:]
                pair = draw(missing)
                pair["candidate"]["grades"][0] = missing
                self.trial["draws"][1] = pair
                result = self.report("blocked")["draws"][1]
                self.assertEqual(result["candidate"]["grades"]["disagreements"], [name])

    def test_incidental_gains_and_tradeoffs(self):
        for old, new, decision in [
            ("101111111", FULL, "blocked"),        # Q2 alone
            ("101111110", "101111111", "blocked"), # exact alone, core imperfect
            ("101111110", FULL, "advance"),        # exact and Q2
            ("100111111", "111011111", "blocked"), # net gain hides Q4 loss
            ("110111111", FULL, "advance"),        # Q3 alone meets both criteria
            ("110110111", "111100111", "advance"), # Q5 incomplete on both sides
        ]:
            with self.subTest(old=old, new=new):
                self.trial["draws"][1] = draw(old, new)
                self.report(decision)

    def test_control_exclusions_and_split_change_question(self):
        for bit in [0, 2, 4, 5, 7, 8]:
            self.trial["control"] = ["0" * bit + "1" + "0" * (8-bit)] * 2
            self.report("inconclusive")
        for bits in ["000011000", "010100100"]:
            self.trial["control"] = [bits] * 2
            self.report("inconclusive")
        self.trial["control"] = ["010000000", "000000000"]
        self.report("inconclusive")
        self.trial["control"] = ["010100000"] * 2
        self.trial["draws"][1] = draw("101011111")
        self.assertEqual(self.report("advance")["retained"], 1)
        for index in [4, 5]:
            self.trial["draws"][1]["candidate"]["grades"][1] = FULL[:index] + "0" + FULL[index+1:]
            self.assertEqual(self.report("blocked")["draws"][1]["lost"], ["Q5"])

    def test_absence_publication_and_audit(self):
        for side in ["baseline", "candidate"]:
            pair = self.trial["draws"][1]
            for field in ["audit", "grades"]:
                pair[side] = {**page(), field: None}
                self.report("inconclusive")
            pair[side] = {**page(), "audit": False}
            self.report("blocked")
            pair[side] = dict(published=False, grades=None, audit=None)
            self.report("blocked" if side == "candidate" else "inconclusive")
            pair[side] = page()
        self.trial["control"] = None
        self.report("inconclusive")

    def test_malformed_records_fail_without_a_report(self):
        for change in [dict(control=["0"*8]*2), dict(draws=[draw()]), dict(design="bad"),
                       dict(control=[True, False]), dict(draws=[draw(), draw(), draw()])]:
            self.path.write_text(json.dumps({**self.trial, **change}))
            result = self.run_cli()
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(result.stdout, b"")
