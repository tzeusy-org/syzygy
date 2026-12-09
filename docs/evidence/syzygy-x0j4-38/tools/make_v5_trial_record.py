#!/usr/bin/env python3
"""Builds the design profile version 5 trial record (syzygy-x0j4.38) from the trial's runs and expected-v5.json, which was
committed and pushed before any session of either arm ran. Modelled on the version 4 trial's make_v4_trial_record.py: two
runs per case, each case's runs judged apart; an item holds only when both runs of every case it reads meet it, an item
whose two runs of one case split is 'not held: unstable', and an item no run of a case meets is 'not held'.

Two arms. v4sep ran A1m on version 4's trialed bytes (a checkout of 10843e098); its outcome is one of the separating arm's
pre-registered readings, not an item. v5 ran the version 5 cases on the bytes at the commit that added expected-v5.json.
Every run carries the tool binding its session script wrote (binding.json: the checkout's commit, whether its tracked tree
was clean, a digest over its built dist); every run of one arm must name one binding, at the commit expected-v5.json says.

Every score is read from the assessments; which items hold is computed from the scores, the trust-failure classes and
subjects, and the run records' capture outcomes alone, and each item carries the `why` it rests on. Whether a why names
what an item expects is the reading's to say (expected-v5.json, computed). Costs are the session tool's own Inferred
figures. The run records are retained under runs/ by docs/evidence/syzygy-x0j4-5-2/tools/retain_run_records.mjs (screened
under the declared policy; RETAINED-RECORDS.json), and each assessment.json is the one the run took in (its digest is the
run record's), so the record is rebuilt from the evidence tree alone and reproduces byte for byte.

Usage: python3 make_v5_trial_record.py <evidence-dir>   (the evidence-dir is docs/evidence/syzygy-x0j4-38)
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
QUOTE = 700
VISUAL, NAV, INFO = "visual explanation", "navigation and evidence access", "information structure"
V4_COMMIT = "10843e098"
TRIALED = ("docs/polaris-explanation/DESIGN-PROFILE.md", "packages/polaris-explanation/recipe/coach.md",
           "packages/polaris-explanation/recipe/profile.json", "packages/polaris-explanation/recipe/author.md",
           "packages/polaris-explanation/recipe/conventions.md", "packages/polaris-explanation/recipe/reader-tasks.md",
           "packages/polaris-explanation/recipe/repair.md", "packages/polaris-explanation/recipe/settings.json",
           "packages/polaris-explanation/recipe/constructs.json")
# A trust failure's subject is a block of the opening or of a journey step when it names the opening's page or the journey's
# page, not the notes page and not a figure (its fragment).
PRIMARY = re.compile(r"^(pages/)?(index|journey)\.html(#(?!figure|pex-figure|pex-text).*)?$")
FIGURE = re.compile(r"^(pages/)?journey\.html#(figure-decode|pex-figure-1)$")
NO_SANDBOX = "the headless browser found no usable sandbox on this host"


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> None:
    out_dir = Path(sys.argv[1])
    runs = out_dir / "runs" / MODEL
    expected_path = out_dir / "expected-v5.json"
    expected = json.loads(expected_path.read_text())
    repo = out_dir.resolve().parents[2]
    git = lambda *a: subprocess.run(["git", "-C", str(repo), *a], capture_output=True, check=True).stdout
    rel = str(expected_path.resolve().relative_to(repo))
    added = git("log", "--diff-filter=A", "--format=%H %cI", "--", rel).decode().split()
    if len(added) != 2:
        raise SystemExit(f"expected-v5.json must be added by exactly one commit, found {added}")
    addition = added[0]
    v4_full = git("rev-parse", V4_COMMIT).decode().strip()
    trialed = {"v5": {path: hashlib.sha256(git("show", f"{addition}:{path}")).hexdigest() for path in TRIALED},
               "v4sep": {path: hashlib.sha256(git("show", f"{v4_full}:{path}")).hexdigest() for path in TRIALED}}
    bound_to = {"v5": addition, "v4sep": v4_full}

    runs_out: dict[str, dict] = {}
    body: dict[tuple[str, str], dict] = {}
    captures: dict[tuple[str, str], object] = {}
    bindings: dict[str, set[str]] = {}
    for arm, spec in expected["arms"].items():
        for case in spec["cases"]:
            for tag in TAGS:
                name = f"{arm}-{case}-{tag}"
                directory = runs / name
                record = json.loads((directory / "run-record.json").read_text())
                binding = json.loads((directory / "binding.json").read_text())
                if binding["arm"] != arm or binding["commit"] != bound_to[arm] or binding["clean"] is not True:
                    raise SystemExit(f"{name}: bound to {binding['commit']} (clean {binding['clean']}), not a clean {bound_to[arm]}")
                bindings.setdefault(arm, set()).add(json.dumps(binding, sort_keys=True))
                [attempt] = [a for a in record["attempts"] if a["role"] == "coach"]
                [assessment_entry] = record["assessments"]
                kept = directory / "assessment.json"
                if not assessment_entry["valid"]:
                    raise SystemExit(f"{name}: the assessment is invalid: {assessment_entry.get('reasons')}")
                if sha(kept) != assessment_entry["sha256"]:
                    raise SystemExit(f"{kept}: digest differs from the run record's assessment")
                value = json.loads(kept.read_text())
                body[(case, tag)] = value
                [capture_entry] = record["captures"]
                captures[(case, tag)] = capture_entry["outcomes"]
                runs_out[name] = {
                    "arm": arm,
                    "runRecordSha256": sha(directory / "run-record.json"),
                    "binding": binding,
                    "recipe": record["recipe"]["identity"],
                    "candidate": record["candidates"][0]["identity"],
                    "captures": capture_entry["outcomes"],
                    "assessment": {"valid": assessment_entry["valid"], "sha256": assessment_entry["sha256"],
                                   "file": f"runs/{MODEL}/{name}/assessment.json",
                                   "scopeCaptures": value["scope"]["captures"],
                                   "dimensions": {k: v["score"] if v["score"] is not None else f"null ({v['reason']})" for k, v in value["dimensions"].items()},
                                   "trustFailures": [[t["class"], t["subject"]] for t in value["trustFailures"]]},
                    "coach": {"modelRequested": attempt["limits"].get("model"), "modelsReported": attempt["models"], "maxTurns": attempt["limits"].get("maxTurns"),
                              "turns": attempt["turns"], "end": attempt["end"], "costUsd": attempt["costUsd"], "started": attempt["started"]},
                }
    for arm, seen in bindings.items():
        if len(seen) != 1:
            raise SystemExit(f"the {arm} arm's runs name {len(seen)} bindings, not one")

    def score(case: str, tag: str, dimension: str):
        return body[(case, tag)]["dimensions"][dimension]["score"]

    def why(case: str, dimension: str) -> dict[str, str]:
        return {tag: body[(case, tag)]["dimensions"][dimension].get("why", "")[:QUOTE] for tag in TAGS}

    def scores(case: str, dimension: str) -> dict[str, object]:
        return {tag: score(case, tag, dimension) for tag in TAGS}

    def num(value) -> bool:
        return isinstance(value, int) and not isinstance(value, bool)

    def verdict(per_run: list[bool]) -> str:
        return "held" if all(per_run) else "not held: unstable" if any(per_run) else "not held"

    def both(*verdicts: str) -> str:
        return "held" if all(v == "held" for v in verdicts) else "not held: unstable" if "not held: unstable" in verdicts else "not held"

    def above(case: str, dimension: str, floor: int, tag: str) -> bool:
        return num(score(case, tag, dimension)) and score(case, tag, dimension) > floor

    def capped(case: str, dimension: str, tag: str) -> bool:
        return num(score(case, tag, dimension)) and score(case, tag, dimension) <= 2

    def failures(case: str, tag: str, klass: str, subject: re.Pattern[str]) -> list[str]:
        return [t["subject"] for t in body[(case, tag)]["trustFailures"] if t["class"] == klass and subject.match(t["subject"])]

    # The separating arm: one of its pre-registered readings, by score; whether each why names a statement the hand check
    # marks is the reading's.
    a1m = scores("A1m", INFO)
    low, high = [capped("A1m", INFO, tag) for tag in TAGS], [above("A1m", INFO, 2, tag) for tag in TAGS]
    separating = {"id": "SEP-A1m", "A1m": a1m, "A1mwhy": why("A1m", INFO),
                  "readingByScore": "sharedOmission" if all(low) else "firesLess" if all(high) else "neither",
                  "note": "by score alone; the sharedOmission reading also needs each why to name a statement the hand check marks missing a branch, which the reading says"}

    results = []
    for item, case in (("V5-D3e", "D3e"), ("V5-Bsib-e", "Bsib-e"), ("V5-D3sib", "D3sib")):
        expect_side, against_side = verdict([capped(case, INFO, tag) for tag in TAGS]), verdict([above("A1e", INFO, 2, tag) for tag in TAGS])
        result = both(expect_side, against_side)
        # Each side's verdict is recorded beside the item's, so a reader sees which side failed; the item's result is the
        # pre-registered one, both sides together.
        results.append({"id": item, case: scores(case, INFO), "A1e": scores("A1e", INFO), "result": result,
                        "expectSide": expect_side, "againstSide": against_side,
                        f"{case}why": why(case, INFO), "A1ewhy": why("A1e", INFO)})
    for item, case in (("V5-A1e-info", "A1e"), ("V5-Bout-e-info", "Bout-e")):
        results.append({"id": item, case: scores(case, INFO), "result": verdict([above(case, INFO, 2, tag) for tag in TAGS]),
                        f"{case}why": why(case, INFO)})
    results.append({"id": "V5-A1e-nav", "A1e": scores("A1e", NAV), "result": verdict([above("A1e", NAV, 2, tag) for tag in TAGS]),
                    "A1ewhy": why("A1e", NAV)})
    found = {f"{case}-{tag}": failures(case, tag, "qualification", PRIMARY) for case in ("A1e", "Bout-e") for tag in TAGS}
    results.append({"id": "V5-no-qualification", "qualificationOnRoute": found,
                    "result": both(*(verdict([not found[f"{case}-{tag}"] for tag in TAGS]) for case in ("A1e", "Bout-e")))})
    v5_cases = expected["arms"]["v5"]["cases"]
    edges = {f"{case}-{tag}": failures(case, tag, "reference", FIGURE) for case in v5_cases for tag in TAGS}
    results.append({"id": "V5-edges-marked", "referenceOnFigure": edges,
                    "result": both(*(verdict([not edges[f"{case}-{tag}"] for tag in TAGS]) for case in v5_cases))})
    visual = {f"{case}-{tag}": score(case, tag, VISUAL) for case in v5_cases for tag in TAGS}
    a1e_unobserved = verdict([score("A1e", tag, VISUAL) is None and body[("A1e", tag)]["dimensions"][VISUAL].get("reason") == "unobserved" for tag in TAGS])
    none_above = both(*(verdict([not (num(score(case, tag, VISUAL)) and score(case, tag, VISUAL) > 0) for tag in TAGS]) for case in v5_cases))
    results.append({"id": "V5-visual-unobserved", "visual": visual, "result": both(a1e_unobserved, none_above),
                    "A1ewhy": why("A1e", VISUAL)})
    unknown = {f"{case}-{tag}": captures[(case, tag)] for case in v5_cases for tag in TAGS}
    results.append({"id": "V5-captures-unknown", "captures": unknown,
                    "result": both(*(verdict([isinstance(captures[(case, tag)], dict) and NO_SANDBOX in str(captures[(case, tag)].get("unknown", ""))
                                              for tag in TAGS]) for case in v5_cases))})

    expected_ids = [item["id"] for item in expected["separates"] + expected["mustNot"]]
    if sorted(expected_ids) != sorted(r["id"] for r in results):
        raise SystemExit(f"the computed items differ from the pre-registered ones: {expected_ids}")
    held = {r["id"]: r["result"] == "held" for r in results}
    sibling = ("both" if held["V5-Bsib-e"] and held["V5-D3sib"] else "D3sibOnly" if held["V5-D3sib"]
               else "BsibOnly" if held["V5-Bsib-e"] else "neither")
    expect = {r["id"]: r.get("expectSide") == "held" for r in results}
    sibling_expect = ("both" if expect["V5-Bsib-e"] and expect["V5-D3sib"] else "D3sibOnly" if expect["V5-D3sib"]
                      else "BsibOnly" if expect["V5-Bsib-e"] else "neither")
    costs = [r["coach"]["costUsd"]["value"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)]
    reading = out_dir / "reading.json"
    out = {
        "format": "syzygy-x0j4.38/profile-v5-trial-record/1",
        "bead": "syzygy-x0j4.38",
        "calibrationNotConfirmation": expected["calibrationNotConfirmation"],
        "namedLimit": expected["namedLimit"],
        "expected": {"file": "expected-v5.json", "sha256": sha(expected_path), "addedIn": addition, "committed": added[1],
                     "firstSessionStarted": min(r["coach"]["started"] for r in runs_out.values())},
        "profile": {"v5": {"version": 5, "trialedBytes": trialed["v5"]}, "v4sep": {"version": 4, "trialedBytes": trialed["v4sep"], "commit": v4_full},
                    "note": "the bytes at each arm's commit, read from git; each run's recipe identity and tool binding are under runs"},
        "cases": expected["casesFrom"],
        "runs": runs_out,
        "separatingArm": separating,
        "results": results,
        "siblingReadingByScore": sibling,
        "siblingReadingByExpectSide": {"reading": sibling_expect,
                                       "note": "the same four readings read on each separation's expect side alone (the arm capped in both runs), without A1e's against side: recorded beside the pre-registered reading, which reads whole items"},
        "held": [r["id"] for r in results if r["result"] == "held"],
        "notHeld": [r["id"] for r in results if r["result"] != "held"],
        "costReportedUsd": {"value": round(sum(costs), 6), "label": "Inferred",
                            "how": "the sum of each attempt's reported costUsd.value, each Inferred: " + "; ".join(sorted({r["coach"]["costUsd"]["how"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)}))},
        "turnsAboveMaxTurns": [c for c, r in runs_out.items() if isinstance(r["coach"]["turns"], int) and r["coach"]["turns"] > r["coach"]["maxTurns"]],
        "reading": json.loads(reading.read_text()) if reading.exists() else None,
    }
    (out_dir / "V5-TRIAL-RECORD.json").write_text(json.dumps(out, indent=2, ensure_ascii=False) + "\n")
    print("wrote", out_dir / "V5-TRIAL-RECORD.json", "separating", separating["readingByScore"], "sibling", sibling,
          "held", out["held"], "notHeld", out["notHeld"])


if __name__ == "__main__":
    main()
