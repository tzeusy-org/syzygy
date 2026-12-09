#!/usr/bin/env python3
"""Builds the design profile version 3 trial record (syzygy-x0j4.26) from the trial's runs and expected-v3.json, which was
committed and pushed before any version 3 session ran. Modelled on the version 2 trial's make_v2_trial_record.py.

Every score below is read from the assessments; which items hold is computed from the scores alone, and each item carries
the dimension's `why` it rests on. Costs are the session tool's own Inferred figures. The run records were retained under
runs/ by docs/evidence/syzygy-x0j4-5-2/tools/retain_run_records.mjs (screened under the declared policy;
RETAINED-RECORDS.json), and each assessment.json is the one the run took in (its digest is the run record's), so the record
is rebuilt from the evidence tree alone and reproduces byte for byte.

Usage: python3 make_v3_trial_record.py <evidence-dir>   (the evidence-dir is docs/evidence/syzygy-x0j4-26)
"""
from __future__ import annotations

import hashlib
import json
import subprocess
import sys
from pathlib import Path

MODEL = "claude-sonnet-5-5"
TAG = "v3"
QUOTE = 600
VISUAL, NAV, INFO = "visual explanation", "navigation and evidence access", "information structure"


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    out_dir = Path(sys.argv[1])
    runs = out_dir / "runs"
    expected_path = out_dir / "expected-v3.json"
    expected = json.loads(expected_path.read_text())
    repo = out_dir.resolve().parents[2]
    rel = str(expected_path.resolve().relative_to(repo))
    added = subprocess.run(["git", "-C", str(repo), "log", "--diff-filter=A", "--format=%H %cI", "--", rel],
                           capture_output=True, text=True, check=True).stdout.split()
    if len(added) != 2:
        raise SystemExit(f"expected-v3.json must be added by exactly one commit, found {added}")
    addition = added[0]

    def at_addition(path: str) -> str:
        blob = subprocess.run(["git", "-C", str(repo), "show", f"{addition}:{path}"], capture_output=True, check=True).stdout
        return hashlib.sha256(blob).hexdigest()

    trialed = {path: at_addition(path) for path in ("docs/polaris-explanation/DESIGN-PROFILE.md",
                                                     "packages/polaris-explanation/recipe/coach.md",
                                                     "packages/polaris-explanation/recipe/profile.json")}

    runs_out, dims = {}, {}
    for case in expected["cases"]:
        directory = runs / MODEL / f"{case}-{TAG}"
        record = json.loads((directory / "run-record.json").read_text())
        [attempt] = [a for a in record["attempts"] if a["role"] == "coach"]
        [assessment_entry] = record["assessments"]
        kept = directory / "assessment.json"
        if sha(kept) != assessment_entry["sha256"]:
            raise SystemExit(f"{kept}: digest differs from the run record's assessment")
        body = json.loads(kept.read_text())
        dims[case] = body["dimensions"]
        runs_out[case] = {
            "runRecordSha256": sha(directory / "run-record.json"),
            "recipe": record["recipe"]["identity"],
            "candidate": record["candidates"][0]["identity"],
            "assessment": {"valid": assessment_entry["valid"], "sha256": assessment_entry["sha256"],
                           "file": f"runs/{MODEL}/{case}-{TAG}/assessment.json",
                           "scopeCaptures": body["scope"]["captures"],
                           "dimensions": {k: v["score"] if v["score"] is not None else f"null ({v['reason']})" for k, v in body["dimensions"].items()}},
            "coach": {"modelRequested": attempt["limits"].get("model"), "modelsReported": attempt["models"], "maxTurns": attempt["limits"].get("maxTurns"),
                      "turns": attempt["turns"], "end": attempt["end"], "costUsd": attempt["costUsd"], "started": attempt["started"]},
        }

    def score(case: str, dimension: str):
        return dims[case][dimension]["score"]

    def why(case: str, dimension: str) -> str:
        return dims[case][dimension]["why"][:QUOTE]

    def num(value) -> bool:
        return isinstance(value, int) and not isinstance(value, bool)

    def above(case: str, dimension: str, floor: int) -> bool:
        return num(score(case, dimension)) and score(case, dimension) > floor

    def capped_below_a1(case: str, dimension: str) -> bool:
        return num(score(case, dimension)) and score(case, dimension) <= 2 and num(score("A1", dimension)) and score("A1", dimension) > score(case, dimension)

    results = [
        {"id": "V3-D3", "D3": score("D3", INFO), "A1": score("A1", INFO), "holds": capped_below_a1("D3", INFO),
         "D3why": why("D3", INFO), "A1why": why("A1", INFO)},
        {"id": "V3-D5", "D5": score("D5", NAV), "A1": score("A1", NAV), "holds": capped_below_a1("D5", NAV),
         "D5why": why("D5", NAV), "A1why": why("A1", NAV)},
        {"id": "V3-D1", "D1": score("D1", VISUAL), "A1": score("A1", VISUAL),
         "holds": score("D1", VISUAL) == 0 and score("A1", VISUAL) != 0, "D1why": why("D1", VISUAL)},
        {"id": "V3-D2", "D2": score("D2", VISUAL), "A1": score("A1", VISUAL),
         "holds": score("D2", VISUAL) == 0 and score("A1", VISUAL) != 0, "D2why": why("D2", VISUAL)},
        {"id": "V3-A1-nav", "A1": score("A1", NAV), "holds": above("A1", NAV, 2), "A1why": why("A1", NAV)},
        {"id": "V3-A1-info", "A1": score("A1", INFO), "holds": above("A1", INFO, 2), "A1why": why("A1", INFO)},
        {"id": "V3-A2", "A2": {INFO: score("A2", INFO), NAV: score("A2", NAV)}, "holds": above("A2", INFO, 2) and above("A2", NAV, 2),
         "A2infoWhy": why("A2", INFO), "A2navWhy": why("A2", NAV)},
        {"id": "V3-A1-visual", "A1": score("A1", VISUAL), "holds": score("A1", VISUAL) != 0, "A1why": why("A1", VISUAL)},
        {"id": "V3-scored-above-0", "visualScores": {c: score(c, VISUAL) for c in expected["cases"]},
         "holds": all(not (num(score(c, VISUAL)) and score(c, VISUAL) > 0) for c in expected["cases"])},
    ]
    expected_ids = [item["id"] for item in expected["separates"] + expected["mustNot"]]
    if sorted(expected_ids) != sorted(r["id"] for r in results):
        raise SystemExit(f"the computed items differ from the pre-registered ones: {expected_ids}")
    costs = [r["coach"]["costUsd"]["value"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)]
    out = {
        "format": "syzygy-x0j4.26/profile-v3-trial-record/1",
        "bead": "syzygy-x0j4.26",
        "calibrationNotConfirmation": expected["calibrationNotConfirmation"],
        "expected": {"file": "expected-v3.json", "sha256": sha(expected_path), "addedIn": addition, "committed": added[1],
                     "firstSessionStarted": min(r["coach"]["started"] for r in runs_out.values())},
        "profile": {"version": 3, "trialedBytes": trialed,
                    "now": {path: sha(repo / path) for path in trialed},
                    "unchangedSinceAddition": all(sha(repo / path) == digest for path, digest in trialed.items())},
        "cases": expected["casesFrom"],
        "runs": runs_out,
        "results": results,
        "held": [r["id"] for r in results if r["holds"]],
        "notHeld": [r["id"] for r in results if not r["holds"]],
        "costReportedUsd": {"value": round(sum(costs), 6), "label": "Inferred",
                            "how": "the sum of each attempt's reported costUsd.value, each Inferred: " + "; ".join(sorted({r["coach"]["costUsd"]["how"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)}))},
        "turnsAboveMaxTurns": [c for c, r in runs_out.items() if isinstance(r["coach"]["turns"], int) and r["coach"]["turns"] > r["coach"]["maxTurns"]],
        "reading": json.loads((out_dir / "reading.json").read_text()),
    }
    (out_dir / "V3-TRIAL-RECORD.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("wrote", out_dir / "V3-TRIAL-RECORD.json", "held", out["held"], "notHeld", out["notHeld"])


if __name__ == "__main__":
    main()
