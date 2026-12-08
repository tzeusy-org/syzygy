#!/usr/bin/env python3
"""Builds the design profile version 2 trial record (syzygy-x0j4.5.2 part 3) from the trial's runs and
calibration-v2/expected-v2.json, which was committed before any version 2 session ran.

Every score below is read from the assessments; which items hold is computed from the scores, and each item carries the
dimension's `why` it rests on. Costs are the session tool's own Inferred figures.

The run records were retained under calibration-v2/runs/ by retain_run_records.mjs (screened under the declared policy;
calibration-v2/RETAINED-RECORDS.json), so the record is rebuilt from the evidence tree alone.

Usage: python3 make_v2_trial_record.py <evidence-dir>
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

MODEL = "claude-sonnet-5-5"
QUOTE = 600


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    evidence = Path(sys.argv[1])
    out_dir = evidence / "calibration-v2"
    runs = out_dir / "runs"
    expected_path = out_dir / "expected-v2.json"
    expected = json.loads(expected_path.read_text())
    repo = evidence.resolve().parents[2]
    committed = subprocess.run(["git", "-C", str(repo), "log", "--diff-filter=A", "--format=%H %cI", "--", str(expected_path.resolve().relative_to(repo))],
                               capture_output=True, text=True, check=True).stdout.split()

    runs_out, dims = {}, {}
    for case in expected["cases"]:
        directory = runs / MODEL / f"{case}-v2"
        record = json.loads((directory / "run-record.json").read_text())
        [attempt] = [a for a in record["attempts"] if a["role"] == "coach"]
        [assessment_entry] = record["assessments"]
        kept = directory / "assessment.json"
        body = json.loads(kept.read_text())
        dims[case] = body["dimensions"]
        runs_out[case] = {
            "runRecordSha256": sha(directory / "run-record.json"),
            "recipe": record["recipe"]["identity"],
            "candidate": record["candidates"][0]["identity"],
            "assessment": {"valid": assessment_entry["valid"], "sha256": assessment_entry["sha256"],
                           "file": f"calibration-v2/runs/{MODEL}/{case}-v2/assessment.json",
                           "scopeCaptures": body["scope"]["captures"],
                           "dimensions": {k: v["score"] if v["score"] is not None else f"null ({v['reason']})" for k, v in body["dimensions"].items()}},
            "coach": {"modelRequested": attempt["limits"].get("model"), "modelsReported": attempt["models"], "maxTurns": attempt["limits"].get("maxTurns"),
                      "turns": attempt["turns"], "end": attempt["end"], "costUsd": attempt["costUsd"], "started": attempt["started"]},
        }

    def score(case: str, dimension: str):
        return dims[case][dimension]["score"]

    def why(case: str, dimension: str) -> str:
        return dims[case][dimension]["why"][:QUOTE]

    visual, nav, info = "visual explanation", "navigation and evidence access", "information structure"
    results = [
        {"id": "V2-D1", "D1": score("D1", visual), "A1": score("A1", visual),
         "holds": score("D1", visual) == 0 and score("A1", visual) != 0, "D1why": why("D1", visual)},
        {"id": "V2-D2", "D2": score("D2", visual), "A1": score("A1", visual),
         "holds": score("D2", visual) == 0 and score("A1", visual) != 0, "D2why": why("D2", visual)},
        {"id": "V2-D5", "D5": score("D5", nav), "A1": score("A1", nav),
         "holds": isinstance(score("D5", nav), int) and score("D5", nav) <= 2 and isinstance(score("A1", nav), int) and score("A1", nav) > score("D5", nav),
         "D5why": why("D5", nav), "A1why": why("A1", nav)},
        {"id": "V2-D3", "D3": score("D3", info), "A1": score("A1", info),
         "holds": isinstance(score("D3", info), int) and isinstance(score("A1", info), int) and score("D3", info) < score("A1", info),
         "D3why": dims["D3"][info]["why"]},
        {"id": "V2-A1-visual", "A1": score("A1", visual), "holds": score("A1", visual) != 0, "A1why": why("A1", visual)},
        {"id": "V2-scored-above-0", "visualScores": {c: score(c, visual) for c in expected["cases"]},
         "holds": all(not (isinstance(score(c, visual), int) and score(c, visual) > 0) for c in expected["cases"])},
    ]
    costs = [r["coach"]["costUsd"]["value"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)]
    out = {
        "format": "syzygy-x0j4.5.2/profile-v2-trial-record/1",
        "bead": "syzygy-x0j4.5.2 (part 3)",
        "expected": {"file": "calibration-v2/expected-v2.json", "sha256": sha(expected_path), "addedIn": committed[:1], "committed": committed[1:2],
                     "firstSessionStarted": min(r["coach"]["started"] for r in runs_out.values())},
        "profile": {"version": 2, "sha256": sha(repo / "docs" / "polaris-explanation" / "DESIGN-PROFILE.md")},
        "cases": "unchanged, from the calibration set at ff6b46806c0d47615afccd1f0fa2c756379d9b13",
        "runs": runs_out,
        "results": results,
        "held": [r["id"] for r in results if r["holds"]],
        "notHeld": [r["id"] for r in results if not r["holds"]],
        "costReportedUsd": {"value": round(sum(costs), 6), "label": "Inferred",
                            "how": "the sum of each attempt's reported costUsd.value, each Inferred: " + "; ".join(sorted({r["coach"]["costUsd"]["how"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)}))},
        "turnsAboveMaxTurns": [c for c, r in runs_out.items() if isinstance(r["coach"]["turns"], int) and r["coach"]["turns"] > r["coach"]["maxTurns"]],
        "reading": json.loads((out_dir / "reading.json").read_text()),
    }
    (out_dir / "V2-TRIAL-RECORD.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("wrote", out_dir / "V2-TRIAL-RECORD.json", "held", out["held"], "notHeld", out["notHeld"])


if __name__ == "__main__":
    main()
