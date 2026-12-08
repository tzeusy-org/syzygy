#!/usr/bin/env python3
"""Writes calibration/CALIBRATION-SET.json: the digest of every case file, of
expected.json, rubric.md and the case generator, and what each case's stand-in
publication showed (syzygy-x0j4.5.2, tasks.md 2.4). Written before any coach
session ran, so the record can show the set was fixed first.

Usage: python3 make_calibration_set.py <evidence-dir> <stand-in-runs-dir>
  <stand-in-runs-dir>/<case>/run-record.json is each case published by
  `syzygy explain --stand-in` with no coach (no provider reached).
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

CASES = ["A1", "A2", "D1", "D2", "D3", "D4", "D5", "U1", "U2"]


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    evidence, runs = Path(sys.argv[1]), Path(sys.argv[2])
    cal = evidence / "calibration"
    cases = {}
    for case in CASES:
        out = cal / "cases" / case / "author" / "out"
        files = {p.name: sha(p) for p in sorted(out.iterdir())}
        record = json.loads((runs / case / "run-record.json").read_text())
        failed = [
            {"check": c["check"], "subject": c["subject"], "detail": c.get("detail")}
            for c in record["checks"] if c["result"] != "passed"
        ]
        candidates = [c["identity"] for c in record["candidates"]]
        cases[case] = {
            "files": files,
            "standInPublication": {
                "candidate": candidates[0] if len(candidates) == 1 else candidates,
                "checks": len(record["checks"]),
                "failed": failed,
                "redactions": len(record["redactions"]),
                "recipe": record["recipe"]["identity"],
                "screeningPolicy": record["screeningPolicy"]["identity"],
            },
        }
    data = {
        "format": "syzygy-x0j4.5.2/calibration-set/1",
        "note": "The calibration set as fixed before the first coach session: every file's sha256, and what publishing each case with a stand-in author (no coach, no provider) showed. A case's planted defect is not caught by the capability's own checks, except U1's reference to a withheld file, which the reference check records by design (expected.json).",
        "synthetic": "Every case is a hand-written candidate by the calibrating session (Claude Opus 5.5, worker-m1c), never an author session's output. The generator writes them from one template with named replacements.",
        "subject": {"repository": "psf/requests", "commit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a"},
        "generator": {"path": "tools/make_cases.py", "sha256": sha(evidence / "tools" / "make_cases.py")},
        "expected": {"path": "calibration/expected.json", "sha256": sha(cal / "expected.json")},
        "rubric": {"path": "calibration/rubric.md", "sha256": sha(cal / "rubric.md")},
        "cases": cases,
    }
    (cal / "CALIBRATION-SET.json").write_text(json.dumps(data, indent=2) + "\n")
    print("wrote", cal / "CALIBRATION-SET.json")


if __name__ == "__main__":
    main()
