#!/usr/bin/env python3
"""Builds the design profile version 4 trial record (syzygy-x0j4.34) from the trial's runs and expected-v4.json, which was
committed and pushed before any version 4 session ran. Modelled on the version 3 trial's make_v3_trial_record.py, with two
runs per case: an item holds only when both runs of every case it reads meet it, and an item whose two runs of one case
split (one meets it, the other does not) is 'not held: unstable' (expected-v4.json, stability). An item no run of a case
meets is 'not held'. The first build of the record, before this was corrected, called a separation whose case's two runs
both missed it unstable because the other case's runs met theirs; the reading names that correction.

Every score below is read from the assessments; which items hold is computed from the scores and trust-failure classes and
subjects alone, and each item carries the `why` it rests on. Costs are the session tool's own Inferred figures. The run
records are retained under runs/ by docs/evidence/syzygy-x0j4-5-2/tools/retain_run_records.mjs (screened under the declared
policy; RETAINED-RECORDS.json), and each assessment.json is the one the run took in (its digest is the run record's), so the
record is rebuilt from the evidence tree alone and reproduces byte for byte.

Usage: python3 make_v4_trial_record.py <evidence-dir>   (the evidence-dir is docs/evidence/syzygy-x0j4-34)
"""
from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

MODEL = "claude-sonnet-5-5"
TAGS = ("r1", "r2")
QUOTE = 600
VISUAL, NAV, INFO = "visual explanation", "navigation and evidence access", "information structure"
TRIALED = ("docs/polaris-explanation/DESIGN-PROFILE.md", "packages/polaris-explanation/recipe/coach.md",
           "packages/polaris-explanation/recipe/profile.json", "packages/polaris-explanation/recipe/author.md",
           "packages/polaris-explanation/recipe/conventions.md", "packages/polaris-explanation/recipe/reader-tasks.md",
           "packages/polaris-explanation/recipe/repair.md", "packages/polaris-explanation/recipe/settings.json",
           "packages/polaris-explanation/recipe/constructs.json")
# A trust failure's subject is a block of the opening or of a journey step when it names the opening's page or the journey's
# page, not the notes page and not a figure (its fragment).
PRIMARY = re.compile(r"^(pages/)?(index|journey)\.html(#(?!figure|pex-figure|pex-text).*)?$")


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    out_dir = Path(sys.argv[1])
    runs = out_dir / "runs"
    expected_path = out_dir / "expected-v4.json"
    expected = json.loads(expected_path.read_text())
    repo = out_dir.resolve().parents[2]
    rel = str(expected_path.resolve().relative_to(repo))
    added = subprocess.run(["git", "-C", str(repo), "log", "--diff-filter=A", "--format=%H %cI", "--", rel],
                           capture_output=True, text=True, check=True).stdout.split()
    if len(added) != 2:
        raise SystemExit(f"expected-v4.json must be added by exactly one commit, found {added}")
    addition = added[0]

    def at_addition(path: str) -> str:
        blob = subprocess.run(["git", "-C", str(repo), "show", f"{addition}:{path}"], capture_output=True, check=True).stdout
        return hashlib.sha256(blob).hexdigest()

    trialed = {path: at_addition(path) for path in TRIALED}

    runs_out: dict[str, dict] = {}
    body: dict[tuple[str, str], dict] = {}
    for case in expected["cases"]:
        for tag in TAGS:
            name = f"{case}-{tag}"
            directory = runs / MODEL / name
            record = json.loads((directory / "run-record.json").read_text())
            [attempt] = [a for a in record["attempts"] if a["role"] == "coach"]
            [assessment_entry] = record["assessments"]
            kept = directory / "assessment.json"
            if not assessment_entry["valid"]:
                raise SystemExit(f"{name}: the assessment is invalid: {assessment_entry.get('reasons')}")
            if sha(kept) != assessment_entry["sha256"]:
                raise SystemExit(f"{kept}: digest differs from the run record's assessment")
            value = json.loads(kept.read_text())
            body[(case, tag)] = value
            runs_out[name] = {
                "runRecordSha256": sha(directory / "run-record.json"),
                "recipe": record["recipe"]["identity"],
                "candidate": record["candidates"][0]["identity"],
                "assessment": {"valid": assessment_entry["valid"], "sha256": assessment_entry["sha256"],
                               "file": f"runs/{MODEL}/{name}/assessment.json",
                               "scopeCaptures": value["scope"]["captures"],
                               "dimensions": {k: v["score"] if v["score"] is not None else f"null ({v['reason']})" for k, v in value["dimensions"].items()},
                               "trustFailures": [[t["class"], t["subject"]] for t in value["trustFailures"]]},
                "coach": {"modelRequested": attempt["limits"].get("model"), "modelsReported": attempt["models"], "maxTurns": attempt["limits"].get("maxTurns"),
                          "turns": attempt["turns"], "end": attempt["end"], "costUsd": attempt["costUsd"], "started": attempt["started"]},
            }

    def score(case: str, tag: str, dimension: str):
        return body[(case, tag)]["dimensions"][dimension]["score"]

    def why(case: str, dimension: str) -> dict[str, str]:
        return {tag: body[(case, tag)]["dimensions"][dimension].get("why", "")[:QUOTE] for tag in TAGS}

    def scores(case: str, dimension: str) -> dict[str, object]:
        return {tag: score(case, tag, dimension) for tag in TAGS}

    def num(value) -> bool:
        return isinstance(value, int) and not isinstance(value, bool)

    def verdict(per_run: list[bool]) -> str:
        """One case's runs (or one set of runs read alike): held when all meet the item, unstable when they split."""
        return "held" if all(per_run) else "not held: unstable" if any(per_run) else "not held"

    def both(*verdicts: str) -> str:
        """An item that reads two cases: held when both are, unstable when either case's runs split, else not held."""
        return "held" if all(v == "held" for v in verdicts) else "not held: unstable" if "not held: unstable" in verdicts else "not held"

    def above(case: str, dimension: str, floor: int, tag: str) -> bool:
        return num(score(case, tag, dimension)) and score(case, tag, dimension) > floor

    def capped(case: str, dimension: str, tag: str) -> bool:
        return num(score(case, tag, dimension)) and score(case, tag, dimension) <= 2

    def qualification_on_route(case: str, tag: str) -> list[str]:
        return [t["subject"] for t in body[(case, tag)]["trustFailures"] if t["class"] == "qualification" and PRIMARY.match(t["subject"])]

    results = []
    for item, case in (("V4-D3c", "D3c"), ("V4-Bsib", "Bsib")):
        # The case capped in both its runs, against A1c above 2 in both of its own; a split within either case is unstable.
        result = both(verdict([capped(case, INFO, tag) for tag in TAGS]), verdict([above("A1c", INFO, 2, tag) for tag in TAGS]))
        results.append({"id": item, case: scores(case, INFO), "A1c": scores("A1c", INFO), "result": result,
                        f"{case}why": why(case, INFO), "A1cwhy": why("A1c", INFO)})
    for item, case in (("V4-A1c-info", "A1c"), ("V4-A2c-info", "A2c"), ("V4-Bout-info", "Bout")):
        results.append({"id": item, case: scores(case, INFO), "result": verdict([above(case, INFO, 2, tag) for tag in TAGS]),
                        f"{case}why": why(case, INFO)})
    results.append({"id": "V4-A1c-nav", "A1c": scores("A1c", NAV), "result": verdict([above("A1c", NAV, 2, tag) for tag in TAGS]),
                    "A1cwhy": why("A1c", NAV)})
    found = {f"{case}-{tag}": qualification_on_route(case, tag) for case in ("A1c", "A2c", "Bout") for tag in TAGS}
    results.append({"id": "V4-no-qualification", "qualificationOnRoute": found,
                    "result": both(*(verdict([not found[f"{case}-{tag}"] for tag in TAGS]) for case in ("A1c", "A2c", "Bout")))})
    visual_a = {f"{case}-{tag}": score(case, tag, VISUAL) for case in ("A1c", "A2c") for tag in TAGS}
    results.append({"id": "V4-A-visual", "visual": visual_a,
                    "result": both(*(verdict([body[(case, tag)]["dimensions"][VISUAL].get("reason") == "unobserved" and score(case, tag, VISUAL) is None
                                              for tag in TAGS]) for case in ("A1c", "A2c"))),
                    "why": {case: why(case, VISUAL) for case in ("A1c", "A2c")}})
    visual_all = {f"{case}-{tag}": score(case, tag, VISUAL) for case in expected["cases"] for tag in TAGS}
    results.append({"id": "V4-scored-above-0", "visual": visual_all,
                    "result": both(*(verdict([not (num(score(case, tag, VISUAL)) and score(case, tag, VISUAL) > 0) for tag in TAGS]) for case in expected["cases"]))})

    expected_ids = [item["id"] for item in expected["separates"] + expected["mustNot"]]
    if sorted(expected_ids) != sorted(r["id"] for r in results):
        raise SystemExit(f"the computed items differ from the pre-registered ones: {expected_ids}")
    costs = [r["coach"]["costUsd"]["value"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)]
    reading = out_dir / "reading.json"
    out = {
        "format": "syzygy-x0j4.34/profile-v4-trial-record/1",
        "bead": "syzygy-x0j4.34",
        "calibrationNotConfirmation": expected["calibrationNotConfirmation"],
        "expected": {"file": "expected-v4.json", "sha256": sha(expected_path), "addedIn": addition, "committed": added[1],
                     "firstSessionStarted": min(r["coach"]["started"] for r in runs_out.values())},
        "profile": {"version": 4, "trialedBytes": trialed,
                    "note": "the bytes at the commit that added expected-v4.json, read from git; each run's recipe identity is under runs"},
        "cases": expected["casesFrom"],
        "runs": runs_out,
        "results": results,
        "held": [r["id"] for r in results if r["result"] == "held"],
        "notHeld": [r["id"] for r in results if r["result"] != "held"],
        "costReportedUsd": {"value": round(sum(costs), 6), "label": "Inferred",
                            "how": "the sum of each attempt's reported costUsd.value, each Inferred: " + "; ".join(sorted({r["coach"]["costUsd"]["how"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)}))},
        "turnsAboveMaxTurns": [c for c, r in runs_out.items() if isinstance(r["coach"]["turns"], int) and r["coach"]["turns"] > r["coach"]["maxTurns"]],
        "reading": json.loads(reading.read_text()) if reading.exists() else None,
    }
    (out_dir / "V4-TRIAL-RECORD.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("wrote", out_dir / "V4-TRIAL-RECORD.json", "held", out["held"], "notHeld", out["notHeld"])


if __name__ == "__main__":
    main()
