#!/usr/bin/env python3
"""Phase 3b: Run all fresh bwrap-confined reader sessions from the frozen reader plan.

- 6 no-artifact prior-knowledge control runs
- 6 * K site-only runs (K distinct kept sites x 6 tasks V1..V6)
- 6 * K site-with-source-links runs (K distinct kept sites x 6 tasks V1..V6)

Every run executes in an isolated bubblewrap namespace seeing ONLY its allowed read-only mounts.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import subprocess
import sys
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
PV13_DIR = TOOLS_DIR.parent
REPO_ROOT = PV13_DIR.parents[3]
PLAN_PATH = PV13_DIR / "reader-plan-and-key-2026-12-11.json"
READERS_DIR = PV13_DIR / "readers"
REQUESTS_CLONE = Path("/tmp/pv13-src1")

sys.path.insert(0, str(TOOLS_DIR))
from sandbox import run_confined_claude  # noqa: E402


def verify_plan_frozen() -> str:
    """Confirm reader-plan-and-key-2026-12-11.json is committed in git with no uncommitted edits."""
    rel = PLAN_PATH.relative_to(REPO_ROOT).as_posix()
    ls = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "ls-files", "--error-unmatch", rel],
        capture_output=True,
        text=True,
    )
    if ls.returncode != 0:
        raise RuntimeError(f"Pre-reader freeze plan is not committed in git: {rel}")
    diff = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "diff", "--quiet", "HEAD", "--", rel],
        capture_output=True,
        text=True,
    )
    if diff.returncode != 0:
        raise RuntimeError(f"Pre-reader freeze plan has uncommitted modifications: {rel}")
    sha = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "log", "-n", "1", "--format=%H", "--", rel],
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    return sha


def build_jobs(plan: dict[str, Any]) -> list[dict[str, Any]]:
    jobs: list[dict[str, Any]] = []
    tasks = plan["tasks"]
    candidates = list(plan["distinctEvaluatedCandidates"])
    max_turns_map = plan["sessionConfig"]["maxTurnsByRole"]
    templates = plan["promptTemplates"]

    # 1. no-artifact control (6)
    for t in tasks:
        mt = int(max_turns_map["no-artifact"])
        jobs.append({
            "mode": "no-artifact",
            "candidate": "none",
            "candidateSlug": "none",
            "taskId": t["id"],
            "maxTurns": mt,
            "prompt": templates["no-artifact"].format(task_id=t["id"], question=t["question"], max_turns=mt),
            "roBinds": [],
            "hideTmpfs": [],
        })

    # 2. site-only (6 * K)
    for cname in candidates:
        cdir = REPO_ROOT / plan["candidateInventory"][cname]["siteDir"]
        cslug = cname.replace("/", "-")
        mt = int(max_turns_map["site-only"])
        for t in tasks:
            jobs.append({
                "mode": "site-only",
                "candidate": cname,
                "candidateSlug": cslug,
                "taskId": t["id"],
                "maxTurns": mt,
                "prompt": templates["site-only"].format(task_id=t["id"], question=t["question"], max_turns=mt),
                "roBinds": [(str(cdir), "/tmp/work/site")],
                "hideTmpfs": [],
            })

    # 3. site-with-source-links (6 * K)
    for cname in candidates:
        cdir = REPO_ROOT / plan["candidateInventory"][cname]["siteDir"]
        cslug = cname.replace("/", "-")
        mt = int(max_turns_map["site-with-source-links"])
        for t in tasks:
            jobs.append({
                "mode": "site-with-source-links",
                "candidate": cname,
                "candidateSlug": cslug,
                "taskId": t["id"],
                "maxTurns": mt,
                "prompt": templates["site-with-source-links"].format(task_id=t["id"], question=t["question"], max_turns=mt),
                "roBinds": [
                    (str(cdir), "/tmp/work/site"),
                    (str(REQUESTS_CLONE), "/tmp/work/source"),
                ],
                "hideTmpfs": ["/tmp/work/source/.git"],
            })

    return jobs


def execute_one(job: dict[str, Any], model: str, freeze_commit: str, force: bool) -> dict[str, Any]:
    out_file = READERS_DIR / f"{job['mode']}__{job['candidateSlug']}__{job['taskId']}.json"
    if out_file.exists() and not force:
        existing = json.loads(out_file.read_text(encoding="utf-8"))
        if not existing["session"].get("isError") and existing["session"].get("subtype") == "success":
            return {"file": out_file.name, "skipped": True, "subtype": "success", "cost": existing["session"].get("totalCostUsd")}

    session = run_confined_claude(
        job["prompt"],
        ro_binds=job["roBinds"],
        hide_tmpfs_paths=job["hideTmpfs"],
        max_turns=job["maxTurns"],
        model=model,
        timeout_seconds=360,
    )
    record = {
        "freezeCommit": freeze_commit,
        "mode": job["mode"],
        "candidate": job["candidate"],
        "taskId": job["taskId"],
        "maxTurns": job["maxTurns"],
        "sandboxMounts": [dst for _, dst in job["roBinds"]],
        "session": session,
    }
    tmp_file = out_file.with_suffix(".json.tmp")
    tmp_file.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    tmp_file.replace(out_file)
    return {
        "file": out_file.name,
        "skipped": False,
        "exit": session["exit"],
        "subtype": session["subtype"],
        "isError": session["isError"],
        "turns": session["numTurns"],
        "wall": session["wallClockSeconds"],
        "cost": session["totalCostUsd"],
        "chars": len(session["result"]),
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--only", type=str, default=None, help="Optional substring filter on output filename")
    args = parser.parse_args()

    if not REQUESTS_CLONE.is_dir():
        print(f"ERROR: missing pinned requests clone at {REQUESTS_CLONE}", file=sys.stderr)
        return 2

    freeze_commit = verify_plan_frozen()
    plan = json.loads(PLAN_PATH.read_text(encoding="utf-8"))
    model = plan["sessionConfig"]["model"]
    jobs = build_jobs(plan)
    if args.only:
        jobs = [j for j in jobs if args.only in f"{j['mode']}__{j['candidateSlug']}__{j['taskId']}"]

    READERS_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Freeze commit verified: {freeze_commit}")
    print(f"Running {len(jobs)} isolated reader sessions with {args.workers} parallel workers...", flush=True)

    results: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(execute_one, j, model, freeze_commit, args.force): j for j in jobs}
        done_n = 0
        for fut in concurrent.futures.as_completed(futs):
            done_n += 1
            res = fut.result()
            results.append(res)
            if res["skipped"]:
                print(f"[{done_n}/{len(jobs)}] SKIP {res['file']} (already completed)", flush=True)
            else:
                print(
                    f"[{done_n}/{len(jobs)}] DONE {res['file']} exit={res['exit']} subtype={res['subtype']} "
                    f"turns={res['turns']} wall={res['wall']}s chars={res['chars']} cost=${res['cost']}",
                    flush=True,
                )

    errors = [r for r in results if not r["skipped"] and (r.get("isError") or r.get("subtype") != "success")]
    total_cost = sum(float(r.get("cost") or 0.0) for r in results)
    print(f"Finished {len(results)} runs. Non-success count: {len(errors)}. Total reader cost (Inferred): ${total_cost:.4f}")
    if errors:
        for e in errors:
            print(f"  NON-SUCCESS: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
