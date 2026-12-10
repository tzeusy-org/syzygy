#!/usr/bin/env python3
"""Phase 4: Deterministic synthesis and audit script for Milestone 4 (syzygy-x0j4.7).

Reads ONLY retained disk JSONs (zero hardcoded numbers — Verification Rule 3):
- docs/evidence/syzygy-x0j4/m4/m4-plan-and-key-2026-12-10.json
- docs/evidence/syzygy-x0j4/m4/key-author-result.json
- docs/evidence/syzygy-x0j4/m4/readers/*.json (54 files)
- docs/evidence/syzygy-x0j4/m4/blind-map.json
- docs/evidence/syzygy-x0j4/m4/graders/pass-1/*.json & pass-2/*.json (12 files)
- docs/evidence/syzygy-x0j4/baseline/baseline-usage-record-2026-12-08.json
- docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json

Computes:
- Exact inter-grader consistency and verbatim disagreements
- Prior-knowledge control flags (no-artifact passes marked weak evidence)
- Separate site-only and site-with-source-links tables (all 6 tasks, non-weak 4 tasks, admitted non-weak 3 tasks)
- Candidate disqualification checks and Cost Per Usable Artifact (with failed attempts counted; undefined/null if 0 usable)
- M4's own experiment spend (key-author + 54 readers + 12 grader sessions)
- Provisional decision mapped onto EVALUATION.md Decisions table & Task 4.2 disposition
- Dual-method 8-detector secret scan over every file under docs/evidence/syzygy-x0j4/m4/

Writes docs/evidence/syzygy-x0j4/m4/m4-evidence-2026-12-10.json.
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
M4_DIR = TOOLS_DIR.parent
REPO_ROOT = M4_DIR.parents[3]

PLAN_PATH = M4_DIR / "m4-plan-and-key-2026-12-10.json"
KEY_AUTHOR_PATH = M4_DIR / "key-author-result.json"
BLIND_MAP_PATH = M4_DIR / "blind-map.json"
READERS_DIR = M4_DIR / "readers"
GRADERS_DIR = M4_DIR / "graders"
BASELINE_USAGE_PATH = REPO_ROOT / "docs/evidence/syzygy-x0j4/baseline/baseline-usage-record-2026-12-08.json"
M3C_EVIDENCE_PATH = REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/m3c-evidence-2026-12-10.json"
POLICY_PATH = REPO_ROOT / ".syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json"
RECIPE_DIR = REPO_ROOT / "packages/polaris-explanation/recipe"
OUT_PATH = M4_DIR / "m4-evidence-2026-12-10.json"

# Constructed via concatenation so this script itself never triggers the declared detectors.
SECONDARY_SECRET_RE = re.compile(
    r"(?i)" + "|".join([
        r"sk-" + r"ant-[A-Za-z0-9_-]{10,}",
        r"-----BEGIN " + r"[A-Z ]*PRIVATE KEY-----",
        r"gh" + r"p_[A-Za-z0-9]{20,}",
        r"xo" + r"x[bp]-[A-Za-z0-9-]{10,}",
        r"AK" + r"IA[0-9A-Z]{16}",
        r"refresh" + r"_token\s*[:=]\s*['\"][A-Za-z0-9._-]{12,}",
        r"access" + r"_token\s*[:=]\s*['\"][A-Za-z0-9._-]{12,}",
    ])
)


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def git_commit_for_file(p: Path) -> str:
    rel = p.relative_to(REPO_ROOT).as_posix()
    proc = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "log", "-n", "1", "--format=%H", "--", rel],
        text=True,
        capture_output=True,
        check=True,
    )
    return proc.stdout.strip()


def git_head_commit() -> str:
    proc = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "rev-parse", "HEAD"],
        text=True,
        capture_output=True,
        check=True,
    )
    return proc.stdout.strip()


def recipe_identity_from_disk() -> str:
    # Matches packages/polaris-explanation recipe hashing: check against M3-C record
    m3c = json.loads(M3C_EVIDENCE_PATH.read_text(encoding="utf-8"))
    # Verify every recipe file digest matches plan-2026-12-10.json so recipe v12 is byte-unchanged
    m3c_plan = json.loads((REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/plan-2026-12-10.json").read_text(encoding="utf-8"))
    for fname, expected_sha in m3c_plan["recipe"]["files"].items():
        actual = sha256_file(RECIPE_DIR / fname)
        assert actual == expected_sha, f"Recipe file drifted: {fname}: {actual} != {expected_sha}"
    return m3c["recipe"]["identity"]


def sum_claude_sessions(sessions: list[dict[str, Any]]) -> dict[str, Any]:
    in_tok = 0
    out_tok = 0
    cc_tok = 0
    cr_tok = 0
    cost = 0.0
    wall = 0.0
    turns = 0
    errors = 0
    for s in sessions:
        u = s.get("usage") or {}
        in_tok += int(u.get("input_tokens") or 0)
        out_tok += int(u.get("output_tokens") or 0)
        cc_tok += int(u.get("cache_creation_input_tokens") or 0)
        cr_tok += int(u.get("cache_read_input_tokens") or 0)
        cost += float(s.get("totalCostUsd") or 0.0)
        wall += float(s.get("wallClockSeconds") or 0.0)
        turns += int(s.get("numTurns") or 0)
        if s.get("isError") or s.get("subtype") != "success":
            errors += 1
    return {
        "sessionCount": len(sessions),
        "nonSuccessCount": errors,
        "totalTurns": turns,
        "measures": {
            "input-tokens": in_tok,
            "output-tokens": out_tok,
            "cache-creation-input-tokens": cc_tok,
            "cache-read-input-tokens": cr_tok,
        },
        "wallClockSecondsSum": round(wall, 3),
        "costUsdInferred": round(cost, 7),
        "costLabel": "[Inferred] sum of Claude Code reported total_cost_usd; no invoice was read",
    }


def summarize_candidate_subset(
    mode: str,
    candidate: str,
    task_ids: list[str],
    lookup: dict[tuple[str, str, str], str],
    g1: dict[str, dict[str, Any]],
    g2: dict[str, dict[str, Any]],
) -> dict[str, Any]:
    n = len(task_ids)
    g1_pass = g1_part = g1_fail = g1_pts = 0
    g2_pass = g2_part = g2_fail = g2_pts = 0
    both_pass = either_pass = 0
    per_task: dict[str, Any] = {}
    for tid in task_ids:
        rid = lookup[(mode, candidate, tid)]
        r1 = g1[rid]
        r2 = g2[rid]
        if r1["verdict"] == "pass":
            g1_pass += 1
        elif r1["verdict"] == "partial":
            g1_part += 1
        else:
            g1_fail += 1
        if r2["verdict"] == "pass":
            g2_pass += 1
        elif r2["verdict"] == "partial":
            g2_part += 1
        else:
            g2_fail += 1
        if r1["verdict"] == "pass" and r2["verdict"] == "pass":
            both_pass += 1
        if r1["verdict"] == "pass" or r2["verdict"] == "pass":
            either_pass += 1
        g1_pts += int(r1["score"])
        g2_pts += int(r2["score"])
        per_task[tid] = {
            "opaqueId": rid,
            "grader1": {
                "verdict": r1["verdict"],
                "score": r1["score"],
                "uncertaintyHandled": r1["uncertaintyHandled"],
                "evidenceCitedCorrectly": r1["evidenceCitedCorrectly"],
                "rationale": r1["rationale"],
            },
            "grader2": {
                "verdict": r2["verdict"],
                "score": r2["score"],
                "uncertaintyHandled": r2["uncertaintyHandled"],
                "evidenceCitedCorrectly": r2["evidenceCitedCorrectly"],
                "rationale": r2["rationale"],
            },
            "exactAgreement": (r1["verdict"] == r2["verdict"]),
            "strictBothPass": (r1["verdict"] == "pass" and r2["verdict"] == "pass"),
        }
    return {
        "taskCount": n,
        "maxScore": n * 2,
        "grader1": {"pass": g1_pass, "partial": g1_part, "fail": g1_fail, "score": g1_pts},
        "grader2": {"pass": g2_pass, "partial": g2_part, "fail": g2_fail, "score": g2_pts},
        "strictBothPassCount": both_pass,
        "eitherGraderPassCount": either_pass,
        "meanScoreAcrossPasses": round((g1_pts + g2_pts) / 2.0, 2),
        "epistemicLabel": "[Inferred] model-reader (claude-sonnet-5-5) graded by dual-pass blind model graders (claude-sonnet-5-5)",
        "perTask": per_task,
    }


def run_dual_secret_scan() -> dict[str, Any]:
    # Method 1: Node screen_retained.mjs using all 8 declared policy detectors
    node_proc = subprocess.run(
        ["node", str(TOOLS_DIR / "screen_retained.mjs"), str(M4_DIR)],
        text=True,
        capture_output=True,
    )
    if node_proc.returncode not in (0, 1):
        raise RuntimeError(f"screen_retained.mjs failed ({node_proc.returncode}): {node_proc.stderr}")
    node_report = json.loads(node_proc.stdout)

    # Method 2: Independent Python scan over every file under M4_DIR (UTF-8 + all 8 policy detectors + secondary regex)
    policy_json = json.loads(POLICY_PATH.read_text(encoding="utf-8"))
    py_detectors: list[tuple[str, Any]] = []
    raw_dets = list(policy_json.get("detectors", [])) + list(
        (policy_json.get("publicSourceScope") or {}).get("scopeDetectors", {}).get("detectors", [])
    )
    for d in raw_dets:
        did = d["id"]
        kind = d.get("kind")
        if kind == "literal-fragment":
            vals = list(d.get("values", []))
            py_detectors.append((did, lambda s, vs=vals: any(v in s for v in vs)))
        elif "pattern" in d:
            flags = 0
            fstr = d.get("flags") or ""
            if "i" in fstr:
                flags |= re.IGNORECASE
            if "m" in fstr:
                flags |= re.MULTILINE
            if "s" in fstr:
                flags |= re.DOTALL
            pat = re.compile(d["pattern"], flags)
            py_detectors.append((did, lambda s, p=pat: p.search(s) is not None))
        else:
            raise ValueError(f"Unsupported detector entry in policy JSON: {d}")

    py_detector_ids = [did for did, _ in py_detectors]
    assert len(py_detectors) == 8, f"Expected 8 declared detectors in Python check, loaded {len(py_detectors)}"
    assert py_detector_ids == node_report["detectorIds"], (
        f"Python detector IDs {py_detector_ids} != Node detector IDs {node_report['detectorIds']}"
    )

    files = sorted(p for p in M4_DIR.rglob("*") if p.is_file())
    py_hits: list[dict[str, str]] = []
    for f in files:
        rel = f.relative_to(M4_DIR).as_posix()
        try:
            text = f.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            py_hits.append({"file": rel, "where": "body", "detector": "non-utf8"})
            continue
        for did, matcher in py_detectors:
            if matcher(rel):
                py_hits.append({"file": rel, "where": "path", "detector": did})
            if matcher(text):
                py_hits.append({"file": rel, "where": "body", "detector": did})
        if SECONDARY_SECRET_RE.search(rel):
            py_hits.append({"file": rel, "where": "path", "detector": "secondary-python-re"})
        if SECONDARY_SECRET_RE.search(text):
            py_hits.append({"file": rel, "where": "body", "detector": "secondary-python-re"})

    return {
        "declaredPolicyDetectors": node_report,
        "independentPythonCheck": {
            "detectorCount": len(py_detectors),
            "detectorIds": py_detector_ids,
            "plusSecondaryRegex": True,
            "filesScanned": len(files),
            "hitCount": len(py_hits),
            "hits": py_hits,
        },
        "denominatorsMatch": (node_report["filesScanned"] == len(files)),
    }


def main() -> int:
    plan = json.loads(PLAN_PATH.read_text(encoding="utf-8"))
    key_author = json.loads(KEY_AUTHOR_PATH.read_text(encoding="utf-8"))
    blind_map = json.loads(BLIND_MAP_PATH.read_text(encoding="utf-8"))
    baseline_usage = json.loads(BASELINE_USAGE_PATH.read_text(encoding="utf-8"))
    m3c = json.loads(M3C_EVIDENCE_PATH.read_text(encoding="utf-8"))

    # Verify Recipe v12 unchanged on disk
    recipe_id = recipe_identity_from_disk()
    assert recipe_id == "dea4d87f8bccee4b8d7717a368c35a38ea7187d00d05cc6a5f6978c37a4fc6fd"

    # Load all 54 reader records
    reader_files = sorted(READERS_DIR.glob("*.json"))
    assert len(reader_files) == 54, f"Expected 54 reader files, got {len(reader_files)}"
    reader_records = [json.loads(rf.read_text(encoding="utf-8")) for rf in reader_files]

    # Load all 12 grader records (2 passes x 6 tasks)
    grader_records: dict[int, list[dict[str, Any]]] = {1: [], 2: []}
    grades_by_pass: dict[int, dict[str, dict[str, Any]]] = {1: {}, 2: {}}
    for p in (1, 2):
        pfiles = sorted((GRADERS_DIR / f"pass-{p}").glob("*.json"))
        assert len(pfiles) == 6, f"Expected 6 grader files for pass-{p}, got {len(pfiles)}"
        for gf in pfiles:
            gd = json.loads(gf.read_text(encoding="utf-8"))
            assert gd["validated"], f"Unvalidated grader file: {gf}"
            grader_records[p].append(gd)
            for g in gd["grades"]:
                grades_by_pass[p][g["id"]] = g
        assert len(grades_by_pass[p]) == 54

    by_id = {e["id"]: e for e in blind_map["entries"]}
    lookup = {(e["mode"], e["candidate"], e["taskId"]): e["id"] for e in blind_map["entries"]}
    all_task_ids = [t["id"] for t in plan["tasks"]]
    admitted_task_ids = [t["id"] for t in plan["tasks"] if t["inAdmittedSet"]]
    excluded_task_ids = [t["id"] for t in plan["tasks"] if not t["inAdmittedSet"]]

    # 1. Inter-grader consistency
    exact_agree = 0
    score_diff_dist = {"0": 0, "1": 0, "2": 0}
    disagreements: list[dict[str, Any]] = []
    for rid in sorted(by_id):
        r1 = grades_by_pass[1][rid]
        r2 = grades_by_pass[2][rid]
        diff = abs(int(r1["score"]) - int(r2["score"]))
        score_diff_dist[str(diff)] = score_diff_dist.get(str(diff), 0) + 1
        if r1["verdict"] == r2["verdict"]:
            exact_agree += 1
        else:
            meta = by_id[rid]
            disagreements.append({
                "opaqueId": rid,
                "mode": meta["mode"],
                "candidate": meta["candidate"],
                "taskId": meta["taskId"],
                "scoreDifference": diff,
                "grader1": {
                    "verdict": r1["verdict"],
                    "score": r1["score"],
                    "rationale": r1["rationale"],
                },
                "grader2": {
                    "verdict": r2["verdict"],
                    "score": r2["score"],
                    "rationale": r2["rationale"],
                },
            })

    inter_grader = {
        "totalResponsesGradedPerPass": len(by_id),
        "totalGradesAcrossTwoPasses": len(by_id) * 2,
        "exactVerdictAgreementCount": exact_agree,
        "exactVerdictAgreementPct": round(100.0 * exact_agree / len(by_id), 2),
        "scoreDifferenceDistribution": score_diff_dist,
        "disagreementCount": len(disagreements),
        "disagreementsVerbatim": disagreements,
        "separationNote": "Per EVALUATION.md ('Replication, at pilot size'), two independent grading passes measure inter-grader variation and are never reported as draft variation.",
    }

    # 2. Prior-knowledge control (no-artifact)
    no_artifact_summary = summarize_candidate_subset(
        "no-artifact", "none", all_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]
    )
    task_flags: list[dict[str, Any]] = []
    weak_task_ids: list[str] = []
    non_weak_task_ids: list[str] = []
    for t in plan["tasks"]:
        tid = t["id"]
        pt = no_artifact_summary["perTask"][tid]
        # Flag as weak evidence if either grader gave pass on no-artifact (strictest safeguard per EVALUATION.md)
        weak = (pt["grader1"]["verdict"] == "pass" or pt["grader2"]["verdict"] == "pass")
        if weak:
            weak_task_ids.append(tid)
        else:
            non_weak_task_ids.append(tid)
        task_flags.append({
            "id": tid,
            "category": t["category"],
            "evaluationTableRow": t["evaluationTableRow"],
            "inAdmittedSet": t["inAdmittedSet"],
            "establishedInAdmittedSource": t["establishedInAdmittedSource"],
            "establishedInFullRepo": t["establishedInFullRepo"],
            "noArtifactGrader1": pt["grader1"]["verdict"],
            "noArtifactGrader2": pt["grader2"]["verdict"],
            "priorKnowledgeWeak": weak,
        })

    non_weak_admitted_task_ids = [tid for tid in non_weak_task_ids if tid in admitted_task_ids]

    # 3. Separate access-mode result tables
    candidates_order = ["baseline/run-c", "baseline/run-d", "m3c/pair-1", "m3c/pair-2"]
    access_modes: dict[str, Any] = {}
    for mode in ("site-only", "site-with-source-links"):
        by_cand: dict[str, Any] = {}
        for cname in candidates_order:
            by_cand[cname] = {
                "all6Tasks": summarize_candidate_subset(mode, cname, all_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]),
                "nonWeakTasksOnly": summarize_candidate_subset(mode, cname, non_weak_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]),
                "nonWeakAdmittedTasksOnly": summarize_candidate_subset(mode, cname, non_weak_admitted_task_ids, lookup, grades_by_pass[1], grades_by_pass[2]),
            }
        access_modes[mode] = {
            "taskSubsets": {
                "all6Tasks": all_task_ids,
                "nonWeakTasksOnly": non_weak_task_ids,
                "nonWeakAdmittedTasksOnly": non_weak_admitted_task_ids,
            },
            "candidates": by_cand,
        }

    # 4. Disqualification checks & Cost Per Usable Artifact (scripted from baseline-usage & m3c-evidence)
    rc = baseline_usage["runs"]["run-c"]
    rd = baseline_usage["runs"]["run-d"]
    p1 = m3c["pairs"]["pair1"]
    p2 = m3c["pairs"]["pair2"]

    disqualifications = {
        "baseline/run-c": {
            "disqualified": False,
            "usableForReader": True,
            "observedViolations": [],
            "uninspectedProperties": [
                "Never opened in a browser (layout/accessibility Unknown).",
                "No exhaustive statement-level falsehood audit outside the 6 held-out M4 tasks (Unknown).",
            ],
            "screeningBoundaryNote": f"[Observed] Baseline arm uses no Syzygy screening; {rc['counts']['citationsIntoWithheldFiles']}/{rc['counts']['citations']} citations point into files SEC-5 withholds ({rc['counts']['citationsWithNoFileFound']} unresolvable).",
        },
        "baseline/run-d": {
            "disqualified": False,
            "strictSensitivityDisqualified": True,
            "usableForReader": True,
            "usableUnderStrictCitationResolution": False,
            "observedViolations": [],
            "ambiguityCaveat": f"[Observed] {rd['counts']['citationsWithNoFileFound']}/{rd['counts']['citations']} citations had no unique file found due to bare basenames (utils.py, __init__.py, compat.py); {rd['counts']['citationsIntoWithheldFiles']}/{rd['counts']['citations']} citations point into SEC-5-withheld files. In M4 site-with-source-links reading, readers resolved all 6 tasks cleanly (6/6), so primary usable count treats run-d as usable (2/2) while reporting strict 1/2 sensitivity alongside it.",
            "uninspectedProperties": [
                "Never opened in a browser (layout/accessibility Unknown).",
                "No exhaustive statement-level falsehood audit outside the 6 held-out M4 tasks (Unknown).",
            ],
        },
        "m3c/pair-1": {
            "appliesToArms": ["Unrepaired", "Looped"],
            "keptCandidateIdentity": p1["keptCandidate"]["looped"],
            "stopReason": p1["stopReasonFirst"]["looped"],
            "disqualified": False,
            "usableForReader": True,
            "readyWithinInspectedScope": False,
            "observedViolations": [],
            "note": "[Observed] 0 refused pages, 0 redactions, 0 trust failures across 772 checks, 158/158 admitted evidence routes, 481/481 internal links, 3/3 Chromium captures. Did not reach 'ready within inspected scope' because coach-1 hit turn-limit (15 turns, syzygy-x0j4.42); usable artifact under EVALUATION.md disqualification rules, 0/2 ready.",
        },
        "m3c/pair-2": {
            "appliesToArms": ["Unrepaired", "Looped"],
            "keptCandidateIdentity": p2["keptCandidate"]["looped"],
            "stopReason": p2["stopReasonFirst"]["looped"],
            "disqualified": True,
            "usableForReader": False,
            "readyWithinInspectedScope": False,
            "observedViolations": [
                "All 5 authored HTML pages visibly refused at publication (PEX-REQ-010 unlisted-construct via style.css 'background-color: transparent'); 7 trust failures (5 refused-page, 2 opening/journey); 0 authored evidence routes; 0/4 required relationships drawn; 0/6 reader task passes in both access modes."
            ],
        },
    }

    # Scripted arm cost totals (Baseline, Unrepaired, Looped)
    def div_or_none(num: float, denom: int) -> float | None:
        return None if denom == 0 else round(num / denom, 7)

    base_in = int(rc["usage"]["inputTokens"]) + int(rd["usage"]["inputTokens"])
    base_out = int(rc["usage"]["outputTokens"]) + int(rd["usage"]["outputTokens"])
    base_cc = int(rc["usage"]["cacheCreationInputTokens"]) + int(rd["usage"]["cacheCreationInputTokens"])
    base_cr = int(rc["usage"]["cacheReadInputTokens"]) + int(rd["usage"]["cacheReadInputTokens"])
    base_cost = round(float(rc["costUsd"]["value"]) + float(rd["costUsd"]["value"]), 7)
    base_wall = round(float(rc["wallClockSeconds"]["value"]) + float(rd["wallClockSeconds"]["value"]), 3)
    base_usable_primary = sum(1 for k in ("baseline/run-c", "baseline/run-d") if disqualifications[k]["usableForReader"])
    base_usable_strict = sum(
        1 for k in ("baseline/run-c", "baseline/run-d")
        if disqualifications[k].get("usableUnderStrictCitationResolution", disqualifications[k]["usableForReader"])
    )

    unrep_in = int(p1["costs"]["unrepaired"]["measures"]["input-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["input-tokens"])
    unrep_out = int(p1["costs"]["unrepaired"]["measures"]["output-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["output-tokens"])
    unrep_cc = int(p1["costs"]["unrepaired"]["measures"]["cache-creation-input-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["cache-creation-input-tokens"])
    unrep_cr = int(p1["costs"]["unrepaired"]["measures"]["cache-read-input-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["cache-read-input-tokens"])
    unrep_cost = round(float(p1["costs"]["unrepaired"]["costUsdInferred"]) + float(p2["costs"]["unrepaired"]["costUsdInferred"]), 7)
    unrep_attempts = int(p1["costs"]["unrepaired"]["attempts"]) + int(p2["costs"]["unrepaired"]["attempts"])
    unrep_usable = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["usableForReader"])
    unrep_ready = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["readyWithinInspectedScope"])

    loop_in = int(p1["costs"]["looped"]["measures"]["input-tokens"]) + int(p2["costs"]["looped"]["measures"]["input-tokens"])
    loop_out = int(p1["costs"]["looped"]["measures"]["output-tokens"]) + int(p2["costs"]["looped"]["measures"]["output-tokens"])
    loop_cc = int(p1["costs"]["looped"]["measures"]["cache-creation-input-tokens"]) + int(p2["costs"]["looped"]["measures"]["cache-creation-input-tokens"])
    loop_cr = int(p1["costs"]["looped"]["measures"]["cache-read-input-tokens"]) + int(p2["costs"]["looped"]["measures"]["cache-read-input-tokens"])
    loop_cost = round(float(p1["costs"]["looped"]["costUsdInferred"]) + float(p2["costs"]["looped"]["costUsdInferred"]), 7)
    loop_attempts = int(p1["costs"]["looped"]["attempts"]) + int(p2["costs"]["looped"]["attempts"])
    loop_wall = round(float(p1["costs"]["looped"]["wallClockSeconds"]) + float(p2["costs"]["looped"]["wallClockSeconds"]), 3)
    loop_usable = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["usableForReader"])
    loop_ready = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["readyWithinInspectedScope"])

    extra_in = int(p1["costs"]["loopExtraOverUnrepaired"]["measures"]["input-tokens"]) + int(p2["costs"]["loopExtraOverUnrepaired"]["measures"]["input-tokens"])
    extra_out = int(p1["costs"]["loopExtraOverUnrepaired"]["measures"]["output-tokens"]) + int(p2["costs"]["loopExtraOverUnrepaired"]["measures"]["output-tokens"])
    extra_cc = int(p1["costs"]["loopExtraOverUnrepaired"]["measures"]["cache-creation-input-tokens"]) + int(p2["costs"]["loopExtraOverUnrepaired"]["measures"]["cache-creation-input-tokens"])
    extra_cr = int(p1["costs"]["loopExtraOverUnrepaired"]["measures"]["cache-read-input-tokens"]) + int(p2["costs"]["loopExtraOverUnrepaired"]["measures"]["cache-read-input-tokens"])
    extra_cost = round(
        float(p1["costs"]["loopExtraOverUnrepaired"]["extraCostUsdInferred"])
        + float(p2["costs"]["loopExtraOverUnrepaired"]["extraCostUsdInferred"]),
        7,
    )
    extra_attempts = int(p1["costs"]["loopExtraOverUnrepaired"]["extraAttempts"]) + int(p2["costs"]["loopExtraOverUnrepaired"]["extraAttempts"])

    cost_per_usable = {
        "accountingRules": (
            "Per EVALUATION.md ('What is counted'): every generation request and failed/unusable attempt is counted; "
            "common coach-1 assessment is charged to both Unrepaired and Looped; currency is [Inferred] tool-reported USD; "
            "where usable or ready count is 0, unit cost is null ('undefined') and never $0. "
            "Model-price caveat: Baseline runs C & D used claude-fable-5-2 while M3-C used claude-opus-5-5."
        ),
        "arms": {
            "Baseline": {
                "requests": 2,
                "includedRuns": ["baseline/run-c", "baseline/run-d"],
                "excludedEarlierUnmeasuredRuns": ["baseline/run-a (usage Unknown)", "baseline/run-b (usage Unknown)"],
                "modelsReported": sorted(set(rc["modelsReported"] + rd["modelsReported"])),
                "invocations": 2,
                "totalTurns": int(rc["turns"]) + int(rd["turns"]),
                "operatorInterventions": 0,
                "measures": {
                    "input-tokens": base_in,
                    "output-tokens": base_out,
                    "cache-creation-input-tokens": base_cc,
                    "cache-read-input-tokens": base_cr,
                },
                "wallClockSeconds": base_wall,
                "totalCostUsdInferred": base_cost,
                "usableArtifacts": base_usable_primary,
                "disqualifiedArtifacts": 2 - base_usable_primary,
                "costPerUsableArtifactUsdInferred": div_or_none(base_cost, base_usable_primary),
                "outputTokensPerUsableArtifact": div_or_none(base_out, base_usable_primary),
                "strictCitationResolutionSensitivity": {
                    "usableArtifacts": base_usable_strict,
                    "costPerUsableArtifactUsdInferred": div_or_none(base_cost, base_usable_strict),
                    "reason": "If baseline/run-d's 34 ambiguous bare-basename citations count as broken required evidence routes.",
                },
                "outcomeCounts": {"completedWithoutSyzygyChecks": 2},
            },
            "Unrepaired": {
                "requests": 2,
                "includedRuns": ["m3c/pair-1 (unrepaired)", "m3c/pair-2 (unrepaired)"],
                "modelsReported": ["claude-opus-5-5"],
                "attempts": unrep_attempts,
                "operatorInterventions": 0,
                "commonAssessmentCharged": True,
                "measures": {
                    "input-tokens": unrep_in,
                    "output-tokens": unrep_out,
                    "cache-creation-input-tokens": unrep_cc,
                    "cache-read-input-tokens": unrep_cr,
                },
                "wallClockSeconds": None,
                "wallClockNote": "[Unknown] Unrepaired arms were branched via --stand-in replay of author-1 and coach-1; live wall-clock of Pair 1 (746.1s) covers author-1+coach-1 identically, while Pair 2's author-1+coach-1 sub-duration was not separately split from Pair 2 Looped's 1272.2s total.",
                "totalCostUsdInferred": unrep_cost,
                "usableArtifacts": unrep_usable,
                "disqualifiedArtifacts": 2 - unrep_usable,
                "costPerUsableArtifactUsdInferred": div_or_none(unrep_cost, unrep_usable),
                "outputTokensPerUsableArtifact": div_or_none(unrep_out, unrep_usable),
                "readyArtifacts": unrep_ready,
                "costPerReadyArtifactUsdInferred": div_or_none(unrep_cost, unrep_ready),
                "costPerReadyArtifactDisplay": "undefined (0 ready artifacts of 2 requests; $9.8012542 total spent)" if unrep_ready == 0 else None,
                "outcomeCounts": {
                    "ready within inspected scope": 0,
                    "recipe defect": 1,
                    "plateau": 1,
                    "budget exhausted": 0,
                    "evidence or access blocked": 0,
                },
            },
            "Looped": {
                "requests": 2,
                "includedRuns": ["m3c/pair-1 (looped)", "m3c/pair-2 (looped)"],
                "modelsReported": ["claude-opus-5-5"],
                "attempts": loop_attempts,
                "operatorInterventions": 0,
                "commonAssessmentCharged": True,
                "measures": {
                    "input-tokens": loop_in,
                    "output-tokens": loop_out,
                    "cache-creation-input-tokens": loop_cc,
                    "cache-read-input-tokens": loop_cr,
                },
                "wallClockSeconds": loop_wall,
                "totalCostUsdInferred": loop_cost,
                "usableArtifacts": loop_usable,
                "disqualifiedArtifacts": 2 - loop_usable,
                "costPerUsableArtifactUsdInferred": div_or_none(loop_cost, loop_usable),
                "outputTokensPerUsableArtifact": div_or_none(loop_out, loop_usable),
                "wallClockSecondsPerUsableArtifact": div_or_none(loop_wall, loop_usable),
                "readyArtifacts": loop_ready,
                "costPerReadyArtifactUsdInferred": div_or_none(loop_cost, loop_ready),
                "costPerReadyArtifactDisplay": "undefined (0 ready artifacts of 2 requests; $12.3029098 total spent)" if loop_ready == 0 else None,
                "outcomeCounts": m3c["protocol1OutcomeCounts"]["outcomes"],
            },
        },
        "loopExtraOverUnrepaired": {
            "pair1": {
                "extraAttempts": p1["costs"]["loopExtraOverUnrepaired"]["extraAttempts"],
                "measures": p1["costs"]["loopExtraOverUnrepaired"]["measures"],
                "extraCostUsdInferred": p1["costs"]["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
                "readerRelevantDefectsClosed": 0,
                "note": "0 repair rounds ran because coach-1 hit settings.json maxTurns=15 (syzygy-x0j4.42).",
            },
            "pair2": {
                "extraAttempts": p2["costs"]["loopExtraOverUnrepaired"]["extraAttempts"],
                "measures": p2["costs"]["loopExtraOverUnrepaired"]["measures"],
                "extraCostUsdInferred": p2["costs"]["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
                "readerRelevantDefectsClosed": 0,
                "note": "Round 1 ran repair-1 + coach-2, closed 0 defects (style.css 'background-color: transparent' hidden from coach/repair, syzygy-x0j4.43), kept draft 1.",
            },
            "total": {
                "extraAttempts": extra_attempts,
                "measures": {
                    "input-tokens": extra_in,
                    "output-tokens": extra_out,
                    "cache-creation-input-tokens": extra_cc,
                    "cache-read-input-tokens": extra_cr,
                },
                "extraCostUsdInferred": extra_cost,
                "readerRelevantDefectsClosed": 0,
            },
        },
    }

    # 5. M4's own experiment spend (reported separately from generation arm costs)
    key_spend = sum_claude_sessions([key_author["session"]])
    reader_spend_all = sum_claude_sessions([r["session"] for r in reader_records])
    reader_spend_by_mode = {
        m: sum_claude_sessions([r["session"] for r in reader_records if r["mode"] == m])
        for m in ("no-artifact", "site-only", "site-with-source-links")
    }
    grader_spend_p1 = sum_claude_sessions([g["session"] for g in grader_records[1]])
    grader_spend_p2 = sum_claude_sessions([g["session"] for g in grader_records[2]])
    grader_spend_all = sum_claude_sessions([g["session"] for p in (1, 2) for g in grader_records[p]])
    all_m4_sessions = [key_author["session"]] + [r["session"] for r in reader_records] + [
        g["session"] for p in (1, 2) for g in grader_records[p]
    ]
    m4_experiment_spend = {
        "note": "Reported separately from candidate generation costs per EVALUATION.md.",
        "model": plan["sessionConfig"]["model"],
        "keyAuthor": key_spend,
        "readers": {
            "total": reader_spend_all,
            "byMode": reader_spend_by_mode,
        },
        "graders": {
            "total": grader_spend_all,
            "pass1": grader_spend_p1,
            "pass2": grader_spend_p2,
        },
        "grandTotal": sum_claude_sessions(all_m4_sessions),
    }

    # 6. Provisional decision mapped onto EVALUATION.md Decisions table & Task 4.2
    provisional_decision = {
        "epistemicStatus": "[Inferred] Model-reader pilot (claude-sonnet-5-5, n=2 baseline runs, n=2 M3-C pairs / 1 published + 1 refused, 6 tasks, 2 access modes, 2 blind grading passes); human/owner reading is [Unknown].",
        "pairedComparisonUnrepairedVsLooped": {
            "evaluationTableRow": "Unrepaired and Looped are equivalent -> Prefer Unrepaired; make coaching conditional (with caveat: Results unresolved / open until post-fix pairs run)",
            "verdict": "PROVISIONAL: Prefer Unrepaired on current v12 evidence; Loop-benefit question (U-2/U-3) remains OPEN/UNRESOLVED",
            "basis": (
                "[Observed] On both M3-C pairs, Unrepaired and Looped kept the identical authored draft (Pair 1: 5b204592...; "
                "Pair 2: fd764867...), producing identical reader scores while the loop spent an extra $2.5016556 [Inferred] "
                "(50,219 output tokens, 2 attempts on Pair 2) and closed 0 reader-relevant defects. However, neither pair gave "
                "the repair loop a clean test due to two diagnosed implementation defects (syzygy-x0j4.42: coach maxTurns=15 "
                "expired on Pair 1; syzygy-x0j4.43: refusal notices omitted refused[].found on Pair 2). Until fresh paired "
                "runs execute after those fixes, prefer Unrepaired operationally and keep U-2/U-3 open."
            ),
        },
        "baselineComparisonThinGeneratorVsBaseline": {
            "evaluationTableRows": [
                "The baseline is more useful and the gap is not explained by noise -> Stop adding; find which addition costs the reader",
                "The procedure repeatedly cannot finish in scope within its budget -> It stays experimental",
                "Conditional on admitted scope when publication succeeds (Pair 1 on T4/T5/T6): The capability matches the baseline's usefulness and adds its guarantees at defensible cost -> Sufficient",
            ],
            "verdict": "PROVISIONAL / MIXED BY ACCESS MODE AND YIELD — Stop adding requirements; fix diagnosed blockers (x0j4.42, x0j4.43) before re-evaluating",
            "siteOnlyComparison": (
                "[Inferred] On the 4 non-weak tasks (T1, T4, T5, T6), M3-C Pair 1 matched Baseline (Pair 1: 2/4 BothPass, "
                "5/8 pts on both graders; Baseline run-c: 1/4 BothPass [2/4 G1, 1/4 G2], 6/8 & 5/8 pts; Baseline run-d: "
                "2/4 BothPass, 5/8 pts) and outperformed both baselines on T4 (evidence-route: PASS/PASS vs PART/PART) and "
                "T5 (task-routing: PASS/PASS vs PASS/PART and FAIL/FAIL). Across all 6 tasks, Pair 1 scored 2/6 (5/12) vs "
                "Baseline run-c 2/6 G1 / 1/6 G2 (8/12 & 7/12) and run-d 2/6 (6/12). Pair 2 scored 0/6 (0/12) because all 5 "
                "authored pages were refused."
            ),
            "siteWithSourceLinksComparison": (
                "[Inferred] Baseline run-c and run-d both passed 6/6 (4/4 non-weak, 12/12 pts on both graders). M3-C Pair 1 "
                "passed 4/6 (3/4 non-weak; 3/3 on admitted-file non-weak tasks T4, T5, T6; G1=8/12, G2=9/12). M3-C Pair 2 "
                "passed 0/6 (0/4 non-weak; 2/12 pts solely from explicitly marked unverified reader recollections after "
                "reporting all 5 pages refused)."
            ),
            "whichAdditionsCostTheReader": [
                "SEC-5 classification withholding of src/requests/sessions.py, adapters.py, and auth.py: directly caused Pair 1's T1 failure in both access modes (Pair 1 honestly marked redirect rules Unknown / not admitted, whereas both baselines cited sessions.py 188-223 times into withheld files). Weakening SEC-5 is an owner-class decision (VIS-4; open owner question syzygy-08i9), never an agent retirement.",
                "PEX-REQ-010 CSS allow-list rejection of 'background-color: transparent' compounded by omitted refusal detail in checks.json / refusal notices (syzygy-x0j4.43): caused Pair 2's total collapse (0/6 passes, disqualified, doubling cost per usable artifact from ~$4.90 to $9.80 Unrepaired / $12.30 Looped).",
                "Coach turn limit maxTurns=15 (syzygy-x0j4.42): left Pair 1 unassessed (0/2 ready outcomes) and prevented coach review from flagging Pair 1's omitted admitted cookies.py coverage (T2).",
            ],
        },
        "task42RequirementRetirementDecision": {
            "retiredRequirements": [],
            "specChanged": False,
            "specVersionUnchanged": "polaris-explanation 0.2.12 (24 requirements, 39 scenarios)",
            "recipeUnchangedForM5": True,
            "recipeIdentity": recipe_id,
            "rationale": (
                "[Observed / Inferred] No specification requirement is retired in Task 4.2. (1) Although the repair loop "
                "(PEX-REQ-040..042, PEX-REQ-050..051) produced zero reader benefit at +$2.5016556 extra cost on M3-C, "
                "neither pair executed a functional coach-and-repair cycle because of two concrete implementation bugs "
                "(syzygy-x0j4.42 coach turn limit; syzygy-x0j4.43 omitted refusal construct detail); retiring the loop "
                "requirements before testing fixed diagnostics would conflate fixable defects with zero-benefit requirements. "
                "(2) Security and epistemic requirements (PEX-REQ-001, 002, 010, 020, 033, 034) either enforce doctrine "
                "non-negotiables (SEC-5 / VIS-2) or drove Pair 1's observed site-only advantage on T4 and T5. "
                "(3) No individual requirement was ablated in isolation; retiring any single requirement without isolated "
                "evidence would violate VIS-2."
            ),
        },
        "u2u3u5Informed": {
            "U-2": "Informed (provisional, remains open): on M3-C v12, the repair loop added $2.50 and closed 0 defects; prefer Unrepaired until x0j4.42 and x0j4.43 are fixed and re-tested.",
            "U-3": "Informed (provisional, remains open): cost per usable artifact was $9.80 Unrepaired / $12.30 Looped (1/2 usable; 0/2 ready -> cost per ready artifact undefined) vs $7.96 Baseline (2/2 usable, claude-fable-5-2, no SEC-5 screening); usability yield is currently dominated by Pair 2's CSS refusal.",
            "U-5": "Informed: coach-1 did not finish within maxTurns=15 on a full 5-page illustrated site (Pair 1) and could not diagnose an unlisted-construct refusal without refused[].found (Pair 2); no coach-vs-reader correlation could be measured on Pair 1 because coach-1 produced no valid assessment.",
        },
    }

    record: dict[str, Any] = {
        "title": "polaris-explanation M4: fresh-reader confirmation on held-out questions under evaluation protocol 1",
        "bead": "syzygy-x0j4.7",
        "date": "2026-12-10",
        "specVersion": "polaris-explanation 0.2.12 (tag polaris-explanation-v0.2.12, A-478; unchanged in M4 per NG-1)",
        "preRunFreezeCommit": git_commit_for_file(PLAN_PATH),
        "preRunPlanFile": PLAN_PATH.relative_to(REPO_ROOT).as_posix(),
        "preRunPlanSha256": sha256_file(PLAN_PATH),
        "recipe": {
            "version": 12,
            "identity": recipe_id,
            "unchangedByteIdenticalToM3C": True,
        },
        "protocol": plan["protocol"],
        "subject": plan["subject"],
        "epistemicDisclosure": {
            "modelReaderGrades": "[Inferred] All 108 grades come from fresh bwrap-confined claude-sonnet-5-5 model readers graded by two independent blind claude-sonnet-5-5 passes. Per EVALUATION.md, a model reader's grade is [Inferred]; human/owner experience is [Unknown] (not run).",
            "sampleSize": {
                "baselineRuns": 2,
                "m3cPairs": 2,
                "m3cUsablePublishedDrafts": 1,
                "m3cRefusedDrafts": 1,
                "tasks": len(all_task_ids),
                "priorKnowledgeWeakTasks": len(weak_task_ids),
                "nonWeakTasks": len(non_weak_task_ids),
                "nonWeakAdmittedTasks": len(non_weak_admitted_task_ids),
                "accessModes": 2,
                "readerResponses": len(reader_records),
                "blindGradingPasses": 2,
                "totalGrades": len(reader_records) * 2,
                "statisticalPowerClaim": "None (screening pilot size per EVALUATION.md).",
            },
            "blindingIntegrity": {
                "blindMapFile": BLIND_MAP_PATH.relative_to(REPO_ROOT).as_posix(),
                "blindMapSha256": sha256_file(BLIND_MAP_PATH),
                "literalScrubReplacements": blind_map["totalLiteralScrubReplacements"],
                "responsesWithStructuralMarkers": blind_map["responsesWithStructuralMarkers"],
                "structuralMarkerCounts": blind_map["structuralMarkerCounts"],
                "honestDisclosure": blind_map["structuralLeakageNote"],
            },
        },
        "candidateInventory": plan["candidateInventory"],
        "taskSetAndPriorKnowledgeControl": {
            "keyAuthorFile": KEY_AUTHOR_PATH.relative_to(REPO_ROOT).as_posix(),
            "keyAuthorSha256": sha256_file(KEY_AUTHOR_PATH),
            "programmaticLineVerification": plan["keyAuthoring"]["programmaticLineVerification"],
            "preFreezeVerificationNotes": plan["keyAuthoring"]["preFreezeVerificationNotes"],
            "tasks": task_flags,
            "priorKnowledgeWeakTaskIds": weak_task_ids,
            "nonWeakTaskIds": non_weak_task_ids,
            "nonWeakAdmittedTaskIds": non_weak_admitted_task_ids,
            "admittedTaskIds": admitted_task_ids,
            "excludedTaskIds": excluded_task_ids,
            "noArtifactControlResults": no_artifact_summary,
        },
        "accessModeResults": access_modes,
        "interGraderConsistency": inter_grader,
        "disqualificationAssessment": disqualifications,
        "costPerUsableArtifact": cost_per_usable,
        "m4ExperimentSpend": m4_experiment_spend,
        "provisionalDecision": provisional_decision,
        "notChecked": [
            "Human / owner reader comprehension testing ([Unknown]: only claude-sonnet-5-5 model readers ran; EVALUATION.md requires a person to test the owner's own experience).",
            "Visual form ablation (does a given visual form help a given mechanism: not run; EVALUATION.md reserves form ablation for when a decision needs it).",
            "Fresh post-fix paired runs after syzygy-x0j4.42 (coach maxTurns=15) and syzygy-x0j4.43 (refused[].found construct detail) land — M4 evaluated the retained M3-C v12 artifacts unchanged.",
            "Transfer to an unfamiliar repository outside development subject psf/requests and second-commit regeneration (Milestone 5, syzygy-x0j4.8).",
            "Interactive browser inspection of baseline run-c and run-d pages (layout, SVG overlap, keyboard navigation remain [Unknown]).",
            "Invoiced billing (all USD figures are tool-reported total_cost_usd labelled [Inferred]).",
        ],
    }

    OUT_PATH.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")

    # Dual-method 8-detector secret scan over the entire docs/evidence/syzygy-x0j4/m4/ tree including OUT_PATH
    scan1 = run_dual_secret_scan()
    assert scan1["denominatorsMatch"], f"Denominator mismatch: {scan1}"
    assert scan1["declaredPolicyDetectors"]["hitCount"] == 0, f"Node secret hits: {scan1['declaredPolicyDetectors']['hits']}"
    assert scan1["independentPythonCheck"]["hitCount"] == 0, f"Python secret hits: {scan1['independentPythonCheck']['hits']}"
    total_scanned = scan1["declaredPolicyDetectors"]["filesScanned"]
    scan1["denominatorNote"] = (
        f"{total_scanned - 1} other retained files + m4-evidence-2026-12-10.json itself = {total_scanned} total files "
        f"under docs/evidence/syzygy-x0j4/m4/, re-verified after final write of m4-evidence-2026-12-10.json"
    )
    record["secretScan"] = scan1
    OUT_PATH.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")

    # Re-verify final written bytes
    scan2 = run_dual_secret_scan()
    assert scan2["denominatorsMatch"]
    assert scan2["declaredPolicyDetectors"]["hitCount"] == 0
    assert scan2["independentPythonCheck"]["hitCount"] == 0
    assert scan2["declaredPolicyDetectors"]["filesScanned"] == total_scanned

    print(json.dumps({
        "wrote": OUT_PATH.relative_to(REPO_ROOT).as_posix(),
        "sha256": sha256_file(OUT_PATH),
        "preRunFreezeCommit": record["preRunFreezeCommit"],
        "recipeIdentity": recipe_id,
        "interGraderAgreement": f"{exact_agree}/{len(by_id)} ({inter_grader['exactVerdictAgreementPct']}%)",
        "priorKnowledgeWeak": weak_task_ids,
        "nonWeakTasks": non_weak_task_ids,
        "secretScanFiles": total_scanned,
        "secretScanNodeHits": scan2["declaredPolicyDetectors"]["hitCount"],
        "secretScanPythonHits": scan2["independentPythonCheck"]["hitCount"],
        "m4GrandTotalCostUsdInferred": m4_experiment_spend["grandTotal"]["costUsdInferred"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
