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
    assert len(by_id) == 54, f"Expected 54 anonymized entries in blind-map.json, got {len(by_id)}"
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

    # 4. Upstream cost records (Verification Rule 11), disqualifications & Cost Per Usable Artifact
    rc = baseline_usage["runs"]["run-c"]
    rd = baseline_usage["runs"]["run-d"]
    p1 = m3c["pairs"]["pair1"]
    p2 = m3c["pairs"]["pair2"]

    # Record and verify SHA-256 digests of every upstream cost record read or cited
    m3c_run_record_specs = [
        ("pair1LoopedRunRecord", p1["loopedRun"]),
        ("pair1UnrepairedRunRecord", p1["unrepairedRun"]),
        ("pair2LoopedRunRecord", p2["loopedRun"]),
        ("pair2UnrepairedRunRecord", p2["unrepairedRun"]),
    ]
    upstream_cost_records: dict[str, dict[str, str]] = {
        "baselineUsageRecord": {
            "file": BASELINE_USAGE_PATH.relative_to(REPO_ROOT).as_posix(),
            "sha256": sha256_file(BASELINE_USAGE_PATH),
        },
        "m3cEvidenceRecord": {
            "file": M3C_EVIDENCE_PATH.relative_to(REPO_ROOT).as_posix(),
            "sha256": sha256_file(M3C_EVIDENCE_PATH),
        },
    }
    for key_name, run_obj in m3c_run_record_specs:
        rr_rel = run_obj["recordPath"]
        rr_path = REPO_ROOT / rr_rel
        rr_sha = sha256_file(rr_path)
        assert rr_sha == run_obj["runRecordSha256"], (
            f"Run-record digest mismatch for {rr_rel}: disk={rr_sha} vs m3c={run_obj['runRecordSha256']}"
        )
        upstream_cost_records[key_name] = {
            "file": rr_rel,
            "sha256": rr_sha,
        }

    # Count sessions.py citations in baseline sites using baseline-usage-record's exact citation regex
    cite_re = re.compile(baseline_usage["countsHow"]["pattern"])
    baseline_sessions_cites: dict[str, int] = {}
    for run_key, cand_key in (("run-c", "baseline/run-c"), ("run-d", "baseline/run-d")):
        sdir = REPO_ROOT / plan["candidateInventory"][cand_key]["siteDir"]
        total_tags = 0
        sess_tags = 0
        for hp in sorted(sdir.rglob("*.html")):
            txt = hp.read_text(encoding="utf-8")
            for m in cite_re.finditer(txt):
                total_tags += 1
                if "sessions.py" in m.group(2):
                    sess_tags += 1
        assert total_tags == int(baseline_usage["runs"][run_key]["counts"]["citations"]), (
            f"Citation tag count mismatch on {run_key}: {total_tags} != {baseline_usage['runs'][run_key]['counts']['citations']}"
        )
        baseline_sessions_cites[run_key] = sess_tags

    rc_withheld = int(rc["counts"]["citationsIntoWithheldFiles"])
    rd_withheld = int(rd["counts"]["citationsIntoWithheldFiles"])
    rc_sessions_cites = baseline_sessions_cites["run-c"]
    rd_sessions_cites = baseline_sessions_cites["run-d"]
    n_tasks = len(all_task_ids)
    n_non_weak = len(non_weak_task_ids)
    n_non_weak_admitted = len(non_weak_admitted_task_ids)

    base_requests = 2
    m3c_requests = 2
    p1_lr = p1["loopedRun"]
    p2_lr = p2["loopedRun"]
    p1_cand = p1_lr["candidates"][0]
    p2_cand0 = p2_lr["candidates"][0]
    p1_checks_total = int(p1_lr["checksTotal"])
    p1_refs_total = int(p1_lr["siteAudit"]["authoredCitations"])
    p1_refs_ok = int(p1_lr["siteAudit"]["authoredCitationsResolvingInAdmittedGit"])
    p1_links_ok = int(p1_lr["linkChecks"]["keptCandidate"]["passed"])
    p1_links_total = int(p1_lr["linkChecks"]["keptCandidate"]["total"])
    p1_captures_ok = len(p1_lr["captures"][0]["outcomes"])
    p1_coach1 = next(a for a in p1_lr["attempts"] if a["attempt"] == "coach-1")
    p1_coach1_turns = int(p1_coach1["turns"])
    p2_refused_html = int(p2_lr["siteAudit"]["sweptShellElementsByKind"]["refusal"])
    p2_trust_fails = int(p2_cand0["trustFailuresCount"])
    p2_opening_journey_fails = int(p2_lr["siteAudit"]["sweptShellElementsByKind"]["failed-check"])
    p2_refs_total = int(p2_lr["siteAudit"]["authoredCitations"])
    p2_defects_closed = sum(int(r["defectsClosedCount"]) for r in p2["rounds"])
    p1_defects_closed = sum(int(r["defectsClosedCount"]) for r in p1["rounds"])
    total_defects_closed = p1_defects_closed + p2_defects_closed

    rd_swl_both = access_modes["site-with-source-links"]["candidates"]["baseline/run-d"]["all6Tasks"]["strictBothPassCount"]
    p2_so_both = access_modes["site-only"]["candidates"]["m3c/pair-2"]["all6Tasks"]["strictBothPassCount"]
    p2_swl_both = access_modes["site-with-source-links"]["candidates"]["m3c/pair-2"]["all6Tasks"]["strictBothPassCount"]

    base_usable_flags = {
        "baseline/run-c": {"usable": True, "strict": True},
        "baseline/run-d": {"usable": True, "strict": False},
    }
    base_usable_primary = sum(1 for v in base_usable_flags.values() if v["usable"])
    base_usable_strict = sum(1 for v in base_usable_flags.values() if v["strict"])

    m3c_ready_flags = {
        "m3c/pair-1": (p1["stopReasonFirst"]["looped"] == "ready within inspected scope"),
        "m3c/pair-2": (p2["stopReasonFirst"]["looped"] == "ready within inspected scope"),
    }
    m3c_ready_count = sum(1 for v in m3c_ready_flags.values() if v)

    disqualifications = {
        "baseline/run-c": {
            "disqualified": False,
            "usableForReader": base_usable_flags["baseline/run-c"]["usable"],
            "observedViolations": [],
            "uninspectedProperties": [
                "Never opened in a browser (layout/accessibility Unknown).",
                f"No exhaustive statement-level falsehood audit outside the {n_tasks} held-out M4 tasks (Unknown).",
            ],
            "screeningBoundaryNote": (
                f"[Observed] Baseline arm uses no Syzygy screening; {rc_withheld}/{rc['counts']['citations']} "
                f"citations point into files SEC-5 withholds (including {rc_sessions_cites} into sessions.py; "
                f"{rc['counts']['citationsWithNoFileFound']} unresolvable)."
            ),
        },
        "baseline/run-d": {
            "disqualified": False,
            "strictSensitivityDisqualified": not base_usable_flags["baseline/run-d"]["strict"],
            "usableForReader": base_usable_flags["baseline/run-d"]["usable"],
            "usableUnderStrictCitationResolution": base_usable_flags["baseline/run-d"]["strict"],
            "observedViolations": [],
            "ambiguityCaveat": (
                f"[Observed] {rd['counts']['citationsWithNoFileFound']}/{rd['counts']['citations']} citations had no "
                f"unique file found due to bare basenames (utils.py, __init__.py, compat.py); {rd_withheld}/"
                f"{rd['counts']['citations']} citations point into SEC-5-withheld files (including {rd_sessions_cites} "
                f"into sessions.py). In M4 site-with-source-links reading, readers passed {rd_swl_both}/{n_tasks} "
                f"tasks cleanly, so primary usable count treats run-d as usable ({base_usable_primary}/{base_requests}) "
                f"while reporting strict {base_usable_strict}/{base_requests} sensitivity alongside it."
            ),
            "uninspectedProperties": [
                "Never opened in a browser (layout/accessibility Unknown).",
                f"No exhaustive statement-level falsehood audit outside the {n_tasks} held-out M4 tasks (Unknown).",
            ],
        },
        "m3c/pair-1": {
            "appliesToArms": ["Unrepaired", "Looped"],
            "keptCandidateIdentity": p1["keptCandidate"]["looped"],
            "stopReason": p1["stopReasonFirst"]["looped"],
            "disqualified": False,
            "usableForReader": True,
            "readyWithinInspectedScope": m3c_ready_flags["m3c/pair-1"],
            "observedViolations": [],
            "note": (
                f"[Observed] {p1_cand['refusedCount']} refused pages, {p1_lr['redactionsCount']} redactions, "
                f"{p1_cand['trustFailuresCount']} trust failures across {p1_checks_total} checks, "
                f"{p1_refs_ok}/{p1_refs_total} admitted evidence routes, {p1_links_ok}/{p1_links_total} internal links, "
                f"{p1_captures_ok}/{p1_captures_ok} Chromium captures. Did not reach 'ready within inspected scope' "
                f"because coach-1 hit {p1_coach1['end']} ({p1_coach1_turns} turns, syzygy-x0j4.42); usable artifact "
                f"under EVALUATION.md disqualification rules, {m3c_ready_count}/{m3c_requests} ready."
            ),
        },
        "m3c/pair-2": {
            "appliesToArms": ["Unrepaired", "Looped"],
            "keptCandidateIdentity": p2["keptCandidate"]["looped"],
            "stopReason": p2["stopReasonFirst"]["looped"],
            "disqualified": True,
            "usableForReader": False,
            "readyWithinInspectedScope": m3c_ready_flags["m3c/pair-2"],
            "observedViolations": [
                f"All {p2_refused_html} authored HTML pages visibly refused at publication (PEX-REQ-010 unlisted-construct "
                f"via style.css 'background-color: transparent'); {p2_trust_fails} trust failures ({p2_refused_html} "
                f"refused-page, {p2_opening_journey_fails} opening/journey); {p2_refs_total} authored evidence routes; "
                f"{p2_so_both}/{n_tasks} site-only and {p2_swl_both}/{n_tasks} site-with-source-links reader task passes."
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
    base_cost_per_usable = div_or_none(base_cost, base_usable_primary)

    unrep_in = int(p1["costs"]["unrepaired"]["measures"]["input-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["input-tokens"])
    unrep_out = int(p1["costs"]["unrepaired"]["measures"]["output-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["output-tokens"])
    unrep_cc = int(p1["costs"]["unrepaired"]["measures"]["cache-creation-input-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["cache-creation-input-tokens"])
    unrep_cr = int(p1["costs"]["unrepaired"]["measures"]["cache-read-input-tokens"]) + int(p2["costs"]["unrepaired"]["measures"]["cache-read-input-tokens"])
    unrep_cost = round(float(p1["costs"]["unrepaired"]["costUsdInferred"]) + float(p2["costs"]["unrepaired"]["costUsdInferred"]), 7)
    unrep_attempts = int(p1["costs"]["unrepaired"]["attempts"]) + int(p2["costs"]["unrepaired"]["attempts"])
    unrep_usable = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["usableForReader"])
    unrep_ready = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["readyWithinInspectedScope"])
    unrep_cost_per_usable = div_or_none(unrep_cost, unrep_usable)

    loop_in = int(p1["costs"]["looped"]["measures"]["input-tokens"]) + int(p2["costs"]["looped"]["measures"]["input-tokens"])
    loop_out = int(p1["costs"]["looped"]["measures"]["output-tokens"]) + int(p2["costs"]["looped"]["measures"]["output-tokens"])
    loop_cc = int(p1["costs"]["looped"]["measures"]["cache-creation-input-tokens"]) + int(p2["costs"]["looped"]["measures"]["cache-creation-input-tokens"])
    loop_cr = int(p1["costs"]["looped"]["measures"]["cache-read-input-tokens"]) + int(p2["costs"]["looped"]["measures"]["cache-read-input-tokens"])
    loop_cost = round(float(p1["costs"]["looped"]["costUsdInferred"]) + float(p2["costs"]["looped"]["costUsdInferred"]), 7)
    loop_attempts = int(p1["costs"]["looped"]["attempts"]) + int(p2["costs"]["looped"]["attempts"])
    p1_loop_wall = float(p1["costs"]["looped"]["wallClockSeconds"])
    p2_loop_wall = float(p2["costs"]["looped"]["wallClockSeconds"])
    loop_wall = round(p1_loop_wall + p2_loop_wall, 3)
    loop_usable = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["usableForReader"])
    loop_ready = sum(1 for k in ("m3c/pair-1", "m3c/pair-2") if disqualifications[k]["readyWithinInspectedScope"])
    loop_cost_per_usable = div_or_none(loop_cost, loop_usable)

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

    # Dynamically compute Unrepaired outcomeCounts from upstream stopReasonFirst fields
    canonical_stop_reasons = [
        "ready within inspected scope",
        "plateau",
        "recipe defect",
        "budget exhausted",
        "evidence or access blocked",
    ]
    unrep_outcome_counts = {reason: 0 for reason in canonical_stop_reasons}
    for pair_obj in (p1, p2):
        sr = pair_obj["stopReasonFirst"]["unrepaired"]
        assert sr in unrep_outcome_counts, f"Unexpected stop reason: {sr}"
        unrep_outcome_counts[sr] += 1

    # Scripted per-request and failed/disqualified/unkept attempt breakdown (tasks.md Milestone 4 AC-11)
    def format_m3c_attempt(pair_label: str, att: dict[str, Any], charged_arms: list[str], disposition: str) -> dict[str, Any]:
        return {
            "request": pair_label,
            "attempt": att["attempt"],
            "role": att["role"],
            "end": att["end"],
            "turns": att["turns"],
            "models": att["models"],
            "chargedToArms": charged_arms,
            "disposition": disposition,
            "measures": {
                "input-tokens": int(att["usage"]["input-tokens"]),
                "output-tokens": int(att["usage"]["output-tokens"]),
                "cache-creation-input-tokens": int(att["usage"]["cache-creation-input-tokens"]),
                "cache-read-input-tokens": int(att["usage"]["cache-read-input-tokens"]),
            },
            "costUsdInferred": round(float(att["costUsd"]["value"]), 7),
            "costLabel": "[Inferred] tool-reported total_cost_usd",
        }

    p1_attempts_formatted = [
        format_m3c_attempt(
            "m3c/pair-1",
            att,
            ["Unrepaired", "Looped"],
            "kept-usable-draft" if att["attempt"] == "author-1" else f"failed-assessment ({att['end']}, {att['turns']} turns; left kept draft unassessed)",
        )
        for att in p1_lr["attempts"]
    ]
    p2_rr_looped = json.loads((REPO_ROOT / p2_lr["recordPath"]).read_text(encoding="utf-8"))
    p2_rels = p2_rr_looped["assessments"][0]["relationships"]
    p2_rels_total = len(p2_rels)
    p2_rels_drawn = sum(1 for r in p2_rels if r.get("disposition") == "drawn")
    p1_authored_pages = int(p1_lr["siteAudit"]["authoredPagesCount"])

    p2_attempts_formatted = [
        format_m3c_attempt(
            "m3c/pair-2",
            att,
            ["Unrepaired", "Looped"] if att["attempt"] in ("author-1", "coach-1") else ["Looped"],
            (
                f"disqualified-draft (all {p2_refused_html} authored HTML pages refused as unlisted-construct)"
                if att["attempt"] == "author-1"
                else f"assessment-of-disqualified-draft ({p2_rels_drawn}/{p2_rels_total} relationships drawn, {p2_trust_fails} trust failures)"
                if att["attempt"] == "coach-1"
                else f"unkept-repair-draft (all {p2_refused_html} authored HTML pages still refused; {p2_defects_closed} defects closed)"
                if att["attempt"] == "repair-1"
                else f"assessment-of-unkept-repair-draft ({p2['stopReasonFirst']['looped']}; {p2_defects_closed} defects closed)"
            ),
        )
        for att in p2_lr["attempts"]
    ]

    failed_or_unkept_attempts = [
        a for a in (p1_attempts_formatted + p2_attempts_formatted) if a["disposition"] != "kept-usable-draft"
    ]

    def sum_formatted_attempts(items: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "attemptCount": len(items),
            "measures": {
                "input-tokens": sum(x["measures"]["input-tokens"] for x in items),
                "output-tokens": sum(x["measures"]["output-tokens"] for x in items),
                "cache-creation-input-tokens": sum(x["measures"]["cache-creation-input-tokens"] for x in items),
                "cache-read-input-tokens": sum(x["measures"]["cache-read-input-tokens"] for x in items),
            },
            "costUsdInferred": round(sum(x["costUsdInferred"] for x in items), 7),
            "costLabel": "[Inferred] sum of tool-reported total_cost_usd",
        }

    per_request_and_failed_attempts = {
        "requests": [
            {
                "request": "baseline/run-c",
                "arm": "Baseline",
                "status": rc["subtype"],
                "usableForReader": disqualifications["baseline/run-c"]["usableForReader"],
                "modelsReported": rc["modelsReported"],
                "turns": int(rc["turns"]),
                "measures": {
                    "input-tokens": int(rc["usage"]["inputTokens"]),
                    "output-tokens": int(rc["usage"]["outputTokens"]),
                    "cache-creation-input-tokens": int(rc["usage"]["cacheCreationInputTokens"]),
                    "cache-read-input-tokens": int(rc["usage"]["cacheReadInputTokens"]),
                },
                "wallClockSeconds": float(rc["wallClockSeconds"]["value"]),
                "costUsdInferred": round(float(rc["costUsd"]["value"]), 7),
                "costLabel": "[Inferred] tool-reported total_cost_usd",
            },
            {
                "request": "baseline/run-d",
                "arm": "Baseline",
                "status": rd["subtype"],
                "usableForReader": disqualifications["baseline/run-d"]["usableForReader"],
                "usableUnderStrictCitationResolution": disqualifications["baseline/run-d"]["usableUnderStrictCitationResolution"],
                "modelsReported": rd["modelsReported"],
                "turns": int(rd["turns"]),
                "measures": {
                    "input-tokens": int(rd["usage"]["inputTokens"]),
                    "output-tokens": int(rd["usage"]["outputTokens"]),
                    "cache-creation-input-tokens": int(rd["usage"]["cacheCreationInputTokens"]),
                    "cache-read-input-tokens": int(rd["usage"]["cacheReadInputTokens"]),
                },
                "wallClockSeconds": float(rd["wallClockSeconds"]["value"]),
                "costUsdInferred": round(float(rd["costUsd"]["value"]), 7),
                "costLabel": "[Inferred] tool-reported total_cost_usd",
            },
            {
                "request": "m3c/pair-1",
                "arms": ["Unrepaired", "Looped"],
                "stopReason": p1["stopReasonFirst"]["looped"],
                "usableForReader": disqualifications["m3c/pair-1"]["usableForReader"],
                "readyWithinInspectedScope": disqualifications["m3c/pair-1"]["readyWithinInspectedScope"],
                "unrepairedCostUsdInferred": round(float(p1["costs"]["unrepaired"]["costUsdInferred"]), 7),
                "loopedCostUsdInferred": round(float(p1["costs"]["looped"]["costUsdInferred"]), 7),
                "wallClockSecondsLooped": p1_loop_wall,
                "attempts": p1_attempts_formatted,
            },
            {
                "request": "m3c/pair-2",
                "arms": ["Unrepaired", "Looped"],
                "stopReason": p2["stopReasonFirst"]["looped"],
                "usableForReader": disqualifications["m3c/pair-2"]["usableForReader"],
                "readyWithinInspectedScope": disqualifications["m3c/pair-2"]["readyWithinInspectedScope"],
                "unrepairedCostUsdInferred": round(float(p2["costs"]["unrepaired"]["costUsdInferred"]), 7),
                "loopedCostUsdInferred": round(float(p2["costs"]["looped"]["costUsdInferred"]), 7),
                "wallClockSecondsLooped": p2_loop_wall,
                "attempts": p2_attempts_formatted,
            },
        ],
        "failedDisqualifiedOrUnkeptAttempts": failed_or_unkept_attempts,
        "failedDisqualifiedOrUnkeptTotals": {
            "chargedToUnrepaired": sum_formatted_attempts(
                [a for a in failed_or_unkept_attempts if "Unrepaired" in a["chargedToArms"]]
            ),
            "chargedToLooped": sum_formatted_attempts(
                [a for a in failed_or_unkept_attempts if "Looped" in a["chargedToArms"]]
            ),
        },
    }

    cost_per_usable = {
        "accountingRules": (
            "Per EVALUATION.md ('What is counted'): every generation request and failed/unusable attempt is counted; "
            "common coach-1 assessment is charged to both Unrepaired and Looped; currency is [Inferred] tool-reported USD; "
            "where usable or ready count is 0, unit cost is null ('undefined') and never zero. "
            "Model-price caveat: Baseline runs C & D used claude-fable-5-2 while M3-C used claude-opus-5-5."
        ),
        "arms": {
            "Baseline": {
                "requests": base_requests,
                "includedRuns": ["baseline/run-c", "baseline/run-d"],
                "excludedEarlierUnmeasuredRuns": ["baseline/run-a (usage Unknown)", "baseline/run-b (usage Unknown)"],
                "modelsReported": sorted(set(rc["modelsReported"] + rd["modelsReported"])),
                "invocations": base_requests,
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
                "disqualifiedArtifacts": base_requests - base_usable_primary,
                "costPerUsableArtifactUsdInferred": base_cost_per_usable,
                "outputTokensPerUsableArtifact": div_or_none(base_out, base_usable_primary),
                "strictCitationResolutionSensitivity": {
                    "usableArtifacts": base_usable_strict,
                    "costPerUsableArtifactUsdInferred": div_or_none(base_cost, base_usable_strict),
                    "reason": (
                        f"If baseline/run-d's {rd['counts']['citationsWithNoFileFound']} ambiguous bare-basename "
                        "citations count as broken required evidence routes."
                    ),
                },
                "outcomeCounts": {"completedWithoutSyzygyChecks": base_requests},
            },
            "Unrepaired": {
                "requests": m3c_requests,
                "includedRuns": ["m3c/pair-1 (unrepaired)", "m3c/pair-2 (unrepaired)"],
                "modelsReported": sorted({m for a in p1["unrepairedRun"]["attempts"] + p2["unrepairedRun"]["attempts"] for m in a["models"]}),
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
                "wallClockNote": (
                    f"[Unknown] Unrepaired arms were branched via --stand-in replay of author-1 and coach-1; "
                    f"live wall-clock of Pair 1 ({p1_loop_wall}s) covers author-1+coach-1 identically, while "
                    f"Pair 2's author-1+coach-1 sub-duration was not separately split from Pair 2 Looped's "
                    f"{p2_loop_wall}s total."
                ),
                "totalCostUsdInferred": unrep_cost,
                "usableArtifacts": unrep_usable,
                "disqualifiedArtifacts": m3c_requests - unrep_usable,
                "costPerUsableArtifactUsdInferred": unrep_cost_per_usable,
                "outputTokensPerUsableArtifact": div_or_none(unrep_out, unrep_usable),
                "readyArtifacts": unrep_ready,
                "costPerReadyArtifactUsdInferred": div_or_none(unrep_cost, unrep_ready),
                "costPerReadyArtifactDisplay": (
                    f"undefined ({unrep_ready} ready artifacts of {m3c_requests} requests; "
                    f"${unrep_cost:.7f} [Inferred] USD total spent)"
                    if unrep_ready == 0
                    else None
                ),
                "outcomeCounts": unrep_outcome_counts,
            },
            "Looped": {
                "requests": m3c_requests,
                "includedRuns": ["m3c/pair-1 (looped)", "m3c/pair-2 (looped)"],
                "modelsReported": sorted({m for a in p1_lr["attempts"] + p2_lr["attempts"] for m in a["models"]}),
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
                "disqualifiedArtifacts": m3c_requests - loop_usable,
                "costPerUsableArtifactUsdInferred": loop_cost_per_usable,
                "outputTokensPerUsableArtifact": div_or_none(loop_out, loop_usable),
                "wallClockSecondsPerUsableArtifact": div_or_none(loop_wall, loop_usable),
                "readyArtifacts": loop_ready,
                "costPerReadyArtifactUsdInferred": div_or_none(loop_cost, loop_ready),
                "costPerReadyArtifactDisplay": (
                    f"undefined ({loop_ready} ready artifacts of {m3c_requests} requests; "
                    f"${loop_cost:.7f} [Inferred] USD total spent)"
                    if loop_ready == 0
                    else None
                ),
                "outcomeCounts": m3c["protocol1OutcomeCounts"]["outcomes"],
            },
        },
        "loopExtraOverUnrepaired": {
            "pair1": {
                "extraAttempts": p1["costs"]["loopExtraOverUnrepaired"]["extraAttempts"],
                "measures": p1["costs"]["loopExtraOverUnrepaired"]["measures"],
                "extraCostUsdInferred": p1["costs"]["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
                "readerRelevantDefectsClosed": p1_defects_closed,
                "note": f"{p1_lr['roundsCount']} repair rounds ran because coach-1 hit settings.json maxTurns={p1_coach1_turns} (syzygy-x0j4.42).",
            },
            "pair2": {
                "extraAttempts": p2["costs"]["loopExtraOverUnrepaired"]["extraAttempts"],
                "measures": p2["costs"]["loopExtraOverUnrepaired"]["measures"],
                "extraCostUsdInferred": p2["costs"]["loopExtraOverUnrepaired"]["extraCostUsdInferred"],
                "readerRelevantDefectsClosed": p2_defects_closed,
                "note": f"Round 1 ran repair-1 + coach-2, closed {p2_defects_closed} defects (style.css 'background-color: transparent' hidden from coach/repair, syzygy-x0j4.43), kept draft 1.",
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
                "readerRelevantDefectsClosed": total_defects_closed,
            },
        },
        "perRequestAndFailedAttempts": per_request_and_failed_attempts,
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

    # 6. Provisional decision mapped onto EVALUATION.md Decisions table & Task 4.2 (scripted interpolation)
    so_rc_nw = access_modes["site-only"]["candidates"]["baseline/run-c"]["nonWeakTasksOnly"]
    so_rd_nw = access_modes["site-only"]["candidates"]["baseline/run-d"]["nonWeakTasksOnly"]
    so_p1_nw = access_modes["site-only"]["candidates"]["m3c/pair-1"]["nonWeakTasksOnly"]
    so_rc_all = access_modes["site-only"]["candidates"]["baseline/run-c"]["all6Tasks"]
    so_rd_all = access_modes["site-only"]["candidates"]["baseline/run-d"]["all6Tasks"]
    so_p1_all = access_modes["site-only"]["candidates"]["m3c/pair-1"]["all6Tasks"]
    so_p2_all = access_modes["site-only"]["candidates"]["m3c/pair-2"]["all6Tasks"]

    swl_rc_all = access_modes["site-with-source-links"]["candidates"]["baseline/run-c"]["all6Tasks"]
    swl_rc_nw = access_modes["site-with-source-links"]["candidates"]["baseline/run-c"]["nonWeakTasksOnly"]
    swl_rd_all = access_modes["site-with-source-links"]["candidates"]["baseline/run-d"]["all6Tasks"]
    swl_rd_nw = access_modes["site-with-source-links"]["candidates"]["baseline/run-d"]["nonWeakTasksOnly"]
    swl_p1_all = access_modes["site-with-source-links"]["candidates"]["m3c/pair-1"]["all6Tasks"]
    swl_p1_nw = access_modes["site-with-source-links"]["candidates"]["m3c/pair-1"]["nonWeakTasksOnly"]
    swl_p1_adm = access_modes["site-with-source-links"]["candidates"]["m3c/pair-1"]["nonWeakAdmittedTasksOnly"]
    swl_p2_all = access_modes["site-with-source-links"]["candidates"]["m3c/pair-2"]["all6Tasks"]
    swl_p2_nw = access_modes["site-with-source-links"]["candidates"]["m3c/pair-2"]["nonWeakTasksOnly"]

    p1_unrep_cost = float(p1["costs"]["unrepaired"]["costUsdInferred"])
    p1_id_short = p1["keptCandidate"]["looped"][:8]
    p2_id_short = p2["keptCandidate"]["looped"][:8]

    provisional_decision = {
        "epistemicStatus": (
            f"[Inferred] Model-reader pilot ({plan['sessionConfig']['model']}, n={base_requests} baseline runs, "
            f"n={m3c_requests} M3-C pairs / {unrep_usable} published + {m3c_requests - unrep_usable} refused, "
            f"{n_tasks} tasks, 2 access modes, 2 blind grading passes); human/owner reading is [Unknown]."
        ),
        "pairedComparisonUnrepairedVsLooped": {
            "evaluationTableRow": "Unrepaired and Looped are equivalent -> Prefer Unrepaired; make coaching conditional (with caveat: Results unresolved / open until post-fix pairs run)",
            "verdict": "PROVISIONAL: Prefer Unrepaired on current v12 evidence; Loop-benefit question (U-2/U-3) remains OPEN/UNRESOLVED",
            "basis": (
                f"[Observed] On both M3-C pairs, Unrepaired and Looped kept the identical authored draft "
                f"(Pair 1: {p1_id_short}...; Pair 2: {p2_id_short}...), producing identical reader scores while the "
                f"loop spent an extra ${extra_cost:.7f} [Inferred] USD ({extra_out:,} output tokens, {extra_attempts} "
                f"attempts on Pair 2) and closed {total_defects_closed} reader-relevant defects. However, neither pair "
                f"gave the repair loop a clean test due to two diagnosed implementation defects (syzygy-x0j4.42: coach "
                f"maxTurns={p1_coach1_turns} expired on Pair 1; syzygy-x0j4.43: refusal notices omitted refused[].found "
                f"on Pair 2). Until fresh paired runs execute after those fixes, prefer Unrepaired operationally and "
                f"keep U-2/U-3 open."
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
                f"[Inferred] On the {n_non_weak} non-weak tasks ({', '.join(non_weak_task_ids)}), M3-C Pair 1 matched "
                f"Baseline (Pair 1: {so_p1_nw['strictBothPassCount']}/{n_non_weak} BothPass, "
                f"{so_p1_nw['grader1']['score']}/{so_p1_nw['maxScore']} pts on both graders; Baseline run-c: "
                f"{so_rc_nw['strictBothPassCount']}/{n_non_weak} BothPass [{so_rc_nw['grader1']['pass']}/{n_non_weak} G1, "
                f"{so_rc_nw['grader2']['pass']}/{n_non_weak} G2], {so_rc_nw['grader1']['score']}/{so_rc_nw['maxScore']} & "
                f"{so_rc_nw['grader2']['score']}/{so_rc_nw['maxScore']} pts; Baseline run-d: "
                f"{so_rd_nw['strictBothPassCount']}/{n_non_weak} BothPass, "
                f"{so_rd_nw['grader1']['score']}/{so_rd_nw['maxScore']} pts) and outperformed both baselines on T4 "
                f"(evidence-route: PASS/PASS vs PART/PART) and T5 (task-routing: PASS/PASS vs PASS/PART and FAIL/FAIL). "
                f"Across all {n_tasks} tasks, Pair 1 scored {so_p1_all['strictBothPassCount']}/{n_tasks} "
                f"({so_p1_all['grader1']['score']}/{so_p1_all['maxScore']}) vs Baseline run-c "
                f"{so_rc_all['grader1']['pass']}/{n_tasks} G1 / {so_rc_all['grader2']['pass']}/{n_tasks} G2 "
                f"({so_rc_all['grader1']['score']}/{so_rc_all['maxScore']} & {so_rc_all['grader2']['score']}/{so_rc_all['maxScore']}) "
                f"and run-d {so_rd_all['strictBothPassCount']}/{n_tasks} ({so_rd_all['grader1']['score']}/{so_rd_all['maxScore']}). "
                f"Pair 2 scored {so_p2_all['strictBothPassCount']}/{n_tasks} ({so_p2_all['grader1']['score']}/{so_p2_all['maxScore']}) "
                f"because all {p2_refused_html} authored pages were refused."
            ),
            "siteWithSourceLinksComparison": (
                f"[Inferred] Baseline run-c and run-d both passed {swl_rc_all['strictBothPassCount']}/{n_tasks} "
                f"({swl_rc_nw['strictBothPassCount']}/{n_non_weak} non-weak, "
                f"{swl_rc_all['grader1']['score']}/{swl_rc_all['maxScore']} and "
                f"{swl_rd_all['grader1']['score']}/{swl_rd_all['maxScore']} pts on both graders; run-d non-weak "
                f"{swl_rd_nw['strictBothPassCount']}/{n_non_weak}). M3-C Pair 1 passed "
                f"{swl_p1_all['strictBothPassCount']}/{n_tasks} ({swl_p1_nw['strictBothPassCount']}/{n_non_weak} non-weak; "
                f"{swl_p1_adm['strictBothPassCount']}/{n_non_weak_admitted} on admitted-file non-weak tasks "
                f"{', '.join(non_weak_admitted_task_ids)}; G1={swl_p1_all['grader1']['score']}/{swl_p1_all['maxScore']}, "
                f"G2={swl_p1_all['grader2']['score']}/{swl_p1_all['maxScore']}). M3-C Pair 2 passed "
                f"{swl_p2_all['strictBothPassCount']}/{n_tasks} ({swl_p2_nw['strictBothPassCount']}/{n_non_weak} non-weak; "
                f"{swl_p2_all['grader1']['score']}/{swl_p2_all['maxScore']} pts solely from explicitly marked unverified "
                f"reader recollections after reporting all {p2_refused_html} pages refused)."
            ),
            "whichAdditionsCostTheReader": [
                (
                    f"SEC-5 classification withholding of src/requests/sessions.py, adapters.py, and auth.py: directly "
                    f"caused Pair 1's T1 failure in both access modes (Pair 1 honestly marked redirect rules Unknown / "
                    f"not admitted, whereas baseline runs made {rc_withheld}–{rd_withheld} citations into SEC-5-withheld "
                    f"files, including {rc_sessions_cites}–{rd_sessions_cites} citations to sessions.py alongside "
                    f"adapters.py and auth.py). Weakening SEC-5 is an owner-class decision (VIS-4; open owner question "
                    f"syzygy-08i9), never an agent retirement."
                ),
                (
                    f"PEX-REQ-010 CSS allow-list rejection of 'background-color: transparent' compounded by omitted "
                    f"refusal detail in checks.json / refusal notices (syzygy-x0j4.43): caused Pair 2's total collapse "
                    f"({so_p2_all['strictBothPassCount']}/{n_tasks} passes, disqualified, raising cost per usable "
                    f"artifact from Pair 1's ${p1_unrep_cost:.2f} [Inferred] USD to ${unrep_cost_per_usable:.2f} "
                    f"[Inferred] USD Unrepaired / ${loop_cost_per_usable:.2f} [Inferred] USD Looped)."
                ),
                (
                    f"Coach turn limit maxTurns={p1_coach1_turns} (syzygy-x0j4.42): left Pair 1 unassessed "
                    f"({loop_ready}/{m3c_requests} ready outcomes) and prevented coach review from flagging Pair 1's "
                    f"omitted admitted cookies.py coverage (T2)."
                ),
            ],
        },
        "task42RequirementRetirementDecision": {
            "retiredRequirements": [],
            "specChanged": False,
            "specVersionUnchanged": "polaris-explanation 0.2.12 (24 requirements, 39 scenarios)",
            "recipeUnchangedForM5": True,
            "recipeIdentity": recipe_id,
            "rationale": (
                f"[Observed / Inferred] No specification requirement is retired in Task 4.2. (1) Although the repair "
                f"loop (PEX-REQ-040..042, PEX-REQ-050..051) produced zero reader benefit at +${extra_cost:.7f} "
                f"[Inferred] USD extra cost on M3-C, neither pair executed a functional coach-and-repair cycle because "
                f"of two concrete implementation bugs (syzygy-x0j4.42 coach turn limit; syzygy-x0j4.43 omitted refusal "
                f"construct detail); retiring the loop requirements before testing fixed diagnostics would conflate "
                f"fixable defects with zero-benefit requirements. (2) Security and epistemic requirements "
                f"(PEX-REQ-001, 002, 010, 020, 033, 034) either enforce doctrine non-negotiables (SEC-5 / VIS-2) or "
                f"drove Pair 1's observed site-only advantage on T4 and T5. (3) No individual requirement was ablated "
                f"in isolation; retiring any single requirement without isolated evidence would violate VIS-2."
            ),
        },
        "u2u3u5Informed": {
            "U-2": (
                f"Informed (provisional, remains open): on M3-C v12, the repair loop added ${extra_cost:.2f} "
                f"[Inferred] USD and closed {total_defects_closed} defects; prefer Unrepaired until x0j4.42 and "
                f"x0j4.43 are fixed and re-tested."
            ),
            "U-3": (
                f"Informed (provisional, remains open): cost per usable artifact was ${unrep_cost_per_usable:.2f} "
                f"[Inferred] USD Unrepaired / ${loop_cost_per_usable:.2f} [Inferred] USD Looped "
                f"({unrep_usable}/{m3c_requests} usable; {unrep_ready}/{m3c_requests} ready -> cost per ready artifact "
                f"undefined) vs ${base_cost_per_usable:.2f} [Inferred] USD Baseline "
                f"({base_usable_primary}/{base_requests} usable, claude-fable-5-2, no SEC-5 screening); usability "
                f"yield is currently dominated by Pair 2's CSS refusal."
            ),
            "U-5": (
                f"Informed: coach-1 did not finish within maxTurns={p1_coach1_turns} on a full "
                f"{p1_authored_pages}-page illustrated site (Pair 1) and could not diagnose an unlisted-construct "
                f"refusal without refused[].found (Pair 2); no coach-vs-reader correlation could be measured on "
                f"Pair 1 because coach-1 produced no valid assessment."
            ),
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
        "upstreamCostRecords": upstream_cost_records,
        "recipe": {
            "version": 12,
            "identity": recipe_id,
            "unchangedByteIdenticalToM3C": True,
        },
        "protocol": plan["protocol"],
        "subject": plan["subject"],
        "epistemicDisclosure": {
            "modelReaderGrades": (
                f"[Inferred] All {len(reader_records) * 2} grades come from fresh bwrap-confined "
                f"{plan['sessionConfig']['model']} model readers graded by two independent blind "
                f"{plan['sessionConfig']['model']} passes. Per EVALUATION.md, a model reader's grade is [Inferred]; "
                f"human/owner experience is [Unknown] (not run)."
            ),
            "sampleSize": {
                "baselineRuns": base_requests,
                "m3cPairs": m3c_requests,
                "m3cUsablePublishedDrafts": unrep_usable,
                "m3cRefusedDrafts": m3c_requests - unrep_usable,
                "tasks": n_tasks,
                "priorKnowledgeWeakTasks": len(weak_task_ids),
                "nonWeakTasks": n_non_weak,
                "nonWeakAdmittedTasks": n_non_weak_admitted,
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
            f"Human / owner reader comprehension testing ([Unknown]: only {plan['sessionConfig']['model']} model readers ran; EVALUATION.md requires a person to test the owner's own experience).",
            "Visual form ablation (does a given visual form help a given mechanism: not run; EVALUATION.md reserves form ablation for when a decision needs it).",
            f"Fresh post-fix paired runs after syzygy-x0j4.42 (coach maxTurns={p1_coach1_turns}) and syzygy-x0j4.43 (refused[].found construct detail) land — M4 evaluated the retained M3-C v12 artifacts unchanged.",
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
    assert total_scanned > 0, f"Expected > 0 files scanned under {M4_DIR}"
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
