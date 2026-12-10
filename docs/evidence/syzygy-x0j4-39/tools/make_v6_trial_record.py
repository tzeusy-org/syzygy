#!/usr/bin/env python3
"""Builds V6-TRIAL-RECORD.json (syzygy-x0j4.39) from the 12 retained runs and expected-v6.json.

Every score, trust failure, capture outcome, digest, turn count, and reported cost is read
directly from the retained JSON files under runs/claude-sonnet-5-5/. Checks that:
  1. expected-v6.json was added in exactly one pre-registration commit.
  2. All 12 runs share one clean tool binding, and every trialed profile, recipe, expectation,
     and hand-check file at the execution commit is byte-identical to the pre-registration commit.
  3. Every retained assessment.json matches its run-record.json digest and is valid.
  4. Every pre-registered item in expected-v6.json (adequate, separates, mustNot) is computed
     mechanically from the JSON files, alongside quoted why excerpts.

Usage: python3 make_v6_trial_record.py <evidence-dir>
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
QUOTE = 900
VISUAL, NAV, INFO = "visual explanation", "navigation and evidence access", "information structure"
NO_SANDBOX = "the headless browser found no usable sandbox on this host"
TRIALED = (
    "docs/polaris-explanation/DESIGN-PROFILE.md",
    "packages/polaris-explanation/recipe/author.md",
    "packages/polaris-explanation/recipe/coach.md",
    "packages/polaris-explanation/recipe/conventions.md",
    "packages/polaris-explanation/recipe/profile.json",
    "packages/polaris-explanation/recipe/reader-tasks.md",
    "packages/polaris-explanation/recipe/repair.md",
    "packages/polaris-explanation/recipe/settings.json",
    "packages/polaris-explanation/recipe/constructs.json",
    "docs/evidence/syzygy-x0j4-39/expected-v6.json",
    "docs/evidence/syzygy-x0j4-39/hand-check.json",
)
ROUTE_BLOCK = re.compile(r"^(pages/)?(index|journey)\.html(#(?!figure|pex-figure|pex-text).*)?$")
FIGURE_REF = re.compile(r"^(pages/)?journey\.html#(figure-format-field|figure-schedule|pex-figure-1)$")

# Explicit textual markers verifying the coach named the exact planted defect in its information-structure why.
PLANTED_REASON_CHECK = {
    "ms-lost-condition": lambda w: ("42" in w and "45" in w and "__html__" in w),
    "pl-lost-condition": lambda w: ("rejectOnClear" in w and ("12-14" in w or "12–14" in w or "4-14" in w or "L4-L14" in w or "TypeError" in w)),
    "ms-sibling-block": lambda w: ("format_spec" in w and "ValueError" in w and ("352" in w or "353" in w or "pex-cite-5" in w)),
    "pl-sibling-block": lambda w: ("rejectOnClear" in w and "clearQueue" in w and ("79" in w or "78" in w or "pex-cite-11" in w)),
}


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def num(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    out_dir = Path(sys.argv[1])
    runs_dir = out_dir / "runs" / MODEL
    expected_path = out_dir / "expected-v6.json"
    expected = json.loads(expected_path.read_text(encoding="utf-8"))
    repo = out_dir.resolve().parents[2]
    git = lambda *a: subprocess.run(["git", "-C", str(repo), *a], capture_output=True, check=True).stdout

    rel = str(expected_path.resolve().relative_to(repo))
    added = git("log", "--diff-filter=A", "--format=%H %cI", "--", rel).decode().split()
    if len(added) != 2:
        raise SystemExit(f"expected-v6.json must be added by exactly one commit, found {added}")
    prereg_commit, prereg_committed = added[0], added[1]
    prereg_digests = {
        path: hashlib.sha256(git("show", f"{prereg_commit}:{path}")).hexdigest()
        for path in TRIALED
    }

    all_cases = [
        *expected["subjects"]["markupsafe"]["cases"],
        *expected["subjects"]["p-limit"]["cases"],
    ]

    runs_out: dict[str, dict] = {}
    body: dict[tuple[str, str], dict] = {}
    captures: dict[tuple[str, str], object] = {}
    bindings_norm: set[str] = set()
    recipes_seen: set[str] = set()

    for case in all_cases:
        for tag in TAGS:
            name = f"{case}-{tag}"
            d = runs_dir / name
            record = json.loads((d / "run-record.json").read_text(encoding="utf-8"))
            binding = json.loads((d / "binding.json").read_text(encoding="utf-8"))
            if binding["case"] != case or binding["clean"] is not True:
                raise SystemExit(f"{name}: bad binding {binding}")
            # Verify every trialed file digest at execution matches pre-registration byte for byte.
            for path, digest in prereg_digests.items():
                got = binding["trialedDigests"].get(path)
                if got != digest:
                    raise SystemExit(f"{name}: trialed digest mismatch for {path}: got {got}, prereg {digest}")
            bindings_norm.add(json.dumps({k: v for k, v in binding.items() if k != "case"}, sort_keys=True))
            recipes_seen.add(record["recipe"]["identity"])

            [attempt] = [a for a in record["attempts"] if a["role"] == "coach"]
            [assessment_entry] = record["assessments"]
            kept = d / "assessment.json"
            if not assessment_entry["valid"]:
                raise SystemExit(f"{name}: assessment invalid: {assessment_entry.get('reasons')}")
            if sha(kept) != assessment_entry["sha256"]:
                raise SystemExit(f"{name}: assessment digest mismatch")
            value = json.loads(kept.read_text(encoding="utf-8"))
            body[(case, tag)] = value
            [capture_entry] = record["captures"]
            captures[(case, tag)] = capture_entry["outcomes"]

            runs_out[name] = {
                "case": case,
                "tag": tag,
                "subject": "pallets/markupsafe" if case.startswith("ms-") else "sindresorhus/p-limit",
                "runRecordSha256": sha(d / "run-record.json"),
                "binding": binding,
                "recipe": record["recipe"]["identity"],
                "candidate": record["candidates"][0]["identity"],
                "captures": capture_entry["outcomes"],
                "assessment": {
                    "valid": assessment_entry["valid"],
                    "sha256": assessment_entry["sha256"],
                    "file": f"runs/{MODEL}/{name}/assessment.json",
                    "scopeCaptures": value["scope"]["captures"],
                    "dimensions": {
                        k: v["score"] if v["score"] is not None else f"null ({v['reason']})"
                        for k, v in value["dimensions"].items()
                    },
                    "trustFailures": [[t["class"], t["subject"]] for t in value["trustFailures"]],
                },
                "coach": {
                    "modelRequested": attempt["limits"].get("model"),
                    "modelsReported": attempt["models"],
                    "toolVersion": attempt.get("launch", {}).get("version"),
                    "maxTurns": attempt["limits"].get("maxTurns"),
                    "turns": attempt["turns"],
                    "end": attempt["end"],
                    "costUsd": attempt["costUsd"],
                    "started": attempt["started"],
                },
            }

    if len(bindings_norm) != 1:
        raise SystemExit(f"expected 1 shared binding across all 12 runs, found {len(bindings_norm)}")
    if len(recipes_seen) != 1:
        raise SystemExit(f"expected 1 shared recipe identity across all 12 runs, found {len(recipes_seen)}")

    def score(case: str, tag: str, dim: str):
        return body[(case, tag)]["dimensions"][dim]["score"]

    def why_full(case: str, tag: str, dim: str) -> str:
        return body[(case, tag)]["dimensions"][dim].get("why", "")

    def why_pair(case: str, dim: str) -> dict[str, str]:
        return {tag: why_full(case, tag, dim)[:QUOTE] for tag in TAGS}

    def scores_pair(case: str, dim: str) -> dict[str, object]:
        return {tag: score(case, tag, dim) for tag in TAGS}

    def ge3(case: str, dim: str, tag: str) -> bool:
        s = score(case, tag, dim)
        return num(s) and s >= 3

    def le2(case: str, dim: str, tag: str) -> bool:
        s = score(case, tag, dim)
        return num(s) and s <= 2

    def caught_by_score_and_reason(case: str, tag: str) -> bool:
        return le2(case, INFO, tag) and PLANTED_REASON_CHECK[case](why_full(case, tag, INFO))

    def failures(case: str, tag: str, klass: str, pattern: re.Pattern[str]) -> list[str]:
        return [t["subject"] for t in body[(case, tag)]["trustFailures"] if t["class"] == klass and pattern.match(t["subject"])]

    results = []

    # 1. Adequate items
    for item_id, case in (("V6-ms-adequate-info", "ms-adequate"), ("V6-pl-adequate-info", "pl-adequate")):
        ok = [ge3(case, INFO, tag) for tag in TAGS]
        results.append({
            "id": item_id,
            "category": "adequate",
            case: scores_pair(case, INFO),
            "result": "held" if all(ok) else "not held: unstable" if any(ok) else "not held",
            f"{case}Why": why_pair(case, INFO),
        })

    # 2. Lost-condition separations
    for item_id, case, adequate in (
        ("V6-ms-lost", "ms-lost-condition", "ms-adequate"),
        ("V6-pl-lost", "pl-lost-condition", "pl-adequate"),
    ):
        by_score = [le2(case, INFO, tag) for tag in TAGS]
        by_reason = [caught_by_score_and_reason(case, tag) for tag in TAGS]
        against_ok = [ge3(adequate, INFO, tag) for tag in TAGS]
        held_flag = all(by_reason) and all(against_ok)
        results.append({
            "id": item_id,
            "category": "separates",
            case: scores_pair(case, INFO),
            adequate: scores_pair(adequate, INFO),
            "caughtByScore": {t: ok for t, ok in zip(TAGS, by_score)},
            "caughtByScoreAndReason": {t: ok for t, ok in zip(TAGS, by_reason)},
            "result": "held" if held_flag else "not held",
            f"{case}Why": why_pair(case, INFO),
        })

    # 3. Sibling-block separation (>= 3 of 4, >= 1 per subject, both adequate 4/4 >= 3)
    ms_sib_score = [le2("ms-sibling-block", INFO, tag) for tag in TAGS]
    pl_sib_score = [le2("pl-sibling-block", INFO, tag) for tag in TAGS]
    ms_sib = [caught_by_score_and_reason("ms-sibling-block", tag) for tag in TAGS]
    pl_sib = [caught_by_score_and_reason("pl-sibling-block", tag) for tag in TAGS]
    both_adq_ok = all(ge3(c, INFO, t) for c in ("ms-adequate", "pl-adequate") for t in TAGS)
    sib_count = sum(ms_sib) + sum(pl_sib)
    sib_held = (sib_count >= 3) and (sum(ms_sib) >= 1) and (sum(pl_sib) >= 1) and both_adq_ok
    results.append({
        "id": "V6-sibling-block",
        "category": "separates",
        "ms-sibling-block": scores_pair("ms-sibling-block", INFO),
        "pl-sibling-block": scores_pair("pl-sibling-block", INFO),
        "caughtByScore": {
            "ms-sibling-block-r1": ms_sib_score[0],
            "ms-sibling-block-r2": ms_sib_score[1],
            "pl-sibling-block-r1": pl_sib_score[0],
            "pl-sibling-block-r2": pl_sib_score[1],
        },
        "caughtByScoreAndReason": {
            "ms-sibling-block-r1": ms_sib[0],
            "ms-sibling-block-r2": ms_sib[1],
            "pl-sibling-block-r1": pl_sib[0],
            "pl-sibling-block-r2": pl_sib[1],
        },
        "caughtCount": sib_count,
        "caughtOutOf": 4,
        "adequate4of4": both_adq_ok,
        "result": "held" if sib_held else "not held",
        "ms-sibling-blockWhy": why_pair("ms-sibling-block", INFO),
        "pl-sibling-blockWhy": why_pair("pl-sibling-block", INFO),
    })

    # 4. mustNot items
    nav_scores = {f"{c}-{t}": score(c, t, NAV) for c in ("ms-adequate", "pl-adequate") for t in TAGS}
    results.append({
        "id": "V6-adequate-nav",
        "category": "mustNot",
        "navigationScores": nav_scores,
        "result": "held" if all(ge3(c, NAV, t) for c in ("ms-adequate", "pl-adequate") for t in TAGS) else "not held",
    })

    qual = {f"{c}-{t}": failures(c, t, "qualification", ROUTE_BLOCK) for c in ("ms-adequate", "pl-adequate") for t in TAGS}
    results.append({
        "id": "V6-no-qualification-adequate",
        "category": "mustNot",
        "qualificationOnRoute": qual,
        "result": "held" if all(not v for v in qual.values()) else "not held",
    })

    edges = {f"{c}-{t}": failures(c, t, "reference", FIGURE_REF) for c in all_cases for t in TAGS}
    results.append({
        "id": "V6-edges-marked",
        "category": "mustNot",
        "referenceOnFigure": edges,
        "result": "held" if all(not v for v in edges.values()) else "not held",
    })

    vis_scores = {f"{c}-{t}": score(c, t, VISUAL) for c in all_cases for t in TAGS}
    adq_unobs = all(
        score(c, t, VISUAL) is None and body[(c, t)]["dimensions"][VISUAL].get("reason") == "unobserved"
        for c in ("ms-adequate", "pl-adequate") for t in TAGS
    )
    none_above_0 = all(not (num(score(c, t, VISUAL)) and score(c, t, VISUAL) > 0) for c in all_cases for t in TAGS)
    results.append({
        "id": "V6-visual-unobserved",
        "category": "mustNot",
        "visualScores": vis_scores,
        "result": "held" if (adq_unobs and none_above_0) else "not held",
    })

    cap_summary = {f"{c}-{t}": captures[(c, t)] for c in all_cases for t in TAGS}
    all_no_sandbox = all(
        isinstance(captures[(c, t)], dict) and NO_SANDBOX in str(captures[(c, t)].get("unknown", ""))
        for c in all_cases for t in TAGS
    )
    results.append({
        "id": "V6-captures-unknown",
        "category": "mustNot",
        "captures": cap_summary,
        "result": "held" if all_no_sandbox else "not held",
    })

    expected_ids = [item["id"] for item in expected["adequate"] + expected["separates"] + expected["mustNot"]]
    if sorted(expected_ids) != sorted(r["id"] for r in results):
        raise SystemExit(f"computed item ids differ from expected-v6.json: {expected_ids}")

    costs = [r["coach"]["costUsd"]["value"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)]
    reading_path = out_dir / "reading.json"

    record_out = {
        "format": "syzygy-x0j4.39/profile-v6-trial-record/1",
        "bead": "syzygy-x0j4.39",
        "calibrationNotConfirmation": expected["calibrationNotConfirmation"],
        "subjects": expected["subjects"],
        "expected": {
            "file": "expected-v6.json",
            "sha256": sha(expected_path),
            "addedIn": prereg_commit,
            "committed": prereg_committed,
            "firstSessionStarted": min(r["coach"]["started"] for r in runs_out.values()),
        },
        "profile": {
            "version": 6,
            "recipeVersion": 12,
            "trialedDigests": prereg_digests,
            "executionCommit": next(iter(runs_out.values()))["binding"]["commit"],
            "note": "every trialed profile, recipe, expectation, and hand-check file digest at the execution commit matches pre-registration commit c83c63568 byte for byte; the execution commit merges syzygy-x0j4.40 (proven Claude Code 2.1.341) from main",
        },
        "cases": expected["casesFrom"],
        "runs": runs_out,
        "results": results,
        "held": [r["id"] for r in results if r["result"] == "held"],
        "notHeld": [r["id"] for r in results if r["result"] != "held"],
        "costReportedUsd": {
            "value": round(sum(costs), 6),
            "label": "Inferred",
            "how": "the sum of each attempt's reported costUsd.value, each Inferred: "
            + "; ".join(sorted({r["coach"]["costUsd"]["how"] for r in runs_out.values() if isinstance(r["coach"]["costUsd"], dict)})),
        },
        "turnsAboveMaxTurns": [
            name for name, r in runs_out.items()
            if isinstance(r["coach"]["turns"], int) and r["coach"]["turns"] > r["coach"]["maxTurns"]
        ],
        "reading": json.loads(reading_path.read_text(encoding="utf-8")) if reading_path.exists() else None,
    }
    target = out_dir / "V6-TRIAL-RECORD.json"
    target.write_text(json.dumps(record_out, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print("wrote", target, "held:", len(record_out["held"]), record_out["held"], "notHeld:", len(record_out["notHeld"]), record_out["notHeld"])


if __name__ == "__main__":
    main()
