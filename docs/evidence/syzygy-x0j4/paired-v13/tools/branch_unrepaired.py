#!/usr/bin/env python3
"""Branches a byte-identical Unrepaired stand-in replay from a completed Looped run.

Given a Looped output directory:
1. Reads run-record.json to extract author-1 and coach-1 reported usage/cost/models/end.
2. Constructs a stand-in directory containing:
   - configuration.json: {"authorReadsUnscreenedClone": true}
   - author/out/: byte-identical copy of candidates/author-1/
   - author/result.json: Claude Code tool result JSON matching author-1's recorded metrics
   - coach/out/: byte-identical copy of candidates/coach-1/ (if present; empty dir if coach-1 failed)
   - coach/result.json: Claude Code tool result JSON matching coach-1's recorded metrics
   - NO repair/ or escalation/ directory (so the loop stops after the common coach-1 assessment).
3. Runs `syzygy explain --stand-in <standin>` into `--out <unrep-out>` and captures stdout/stderr/meta.

Usage:
  python3 -I branch_unrepaired.py --looped-out /tmp/pv13-p1/out --repo /tmp/pv13-src1 \
    --declaration docs/evidence/syzygy-x0j4/paired-v13/declaration.json \
    --standin-dir /tmp/pv13-p1-standin --out-dir /tmp/pv13-p1-unrep/out \
    --dest docs/evidence/syzygy-x0j4/paired-v13/pair-1/unrepaired
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[5]
SUBJECT_COMMIT = "76dfda3dbbe33933fa68700320ad889a3b97aa6a"
BROWSER_PATH = "/home/orca/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"


def build_tool_result(attempt_rec: dict) -> dict:
    end = attempt_rec["end"]
    if end == "completed":
        subtype = "success"
        is_error = False
    elif end == "turn-limit":
        subtype = "error_max_turns"
        is_error = True
    else:
        subtype = "error_during_execution"
        is_error = True

    usage = attempt_rec.get("usage") or {}
    raw_usage = {}
    mapping = {
        "input-tokens": "input_tokens",
        "output-tokens": "output_tokens",
        "cache-creation-input-tokens": "cache_creation_input_tokens",
        "cache-read-input-tokens": "cache_read_input_tokens",
    }
    for k, out_k in mapping.items():
        val = usage.get(k)
        if isinstance(val, int):
            raw_usage[out_k] = val

    models = attempt_rec.get("models")
    model_usage = {}
    if isinstance(models, list):
        for m in models:
            model_usage[str(m)] = {}

    cost_obj = attempt_rec.get("costUsd")
    cost_val = cost_obj["value"] if isinstance(cost_obj, dict) and isinstance(cost_obj.get("value"), (int, float)) else None

    result = {
        "type": "result",
        "subtype": subtype,
        "is_error": is_error,
        "usage": raw_usage,
        "modelUsage": model_usage,
    }
    if cost_val is not None:
        result["total_cost_usd"] = cost_val
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--looped-out", required=True, type=Path)
    parser.add_argument("--repo", required=True, type=Path)
    parser.add_argument("--declaration", required=True, type=Path)
    parser.add_argument("--standin-dir", required=True, type=Path)
    parser.add_argument("--out-dir", required=True, type=Path)
    parser.add_argument("--dest", required=True, type=Path)
    args = parser.parse_args()

    rec = json.loads((args.looped_out / "run-record.json").read_text(encoding="utf-8"))
    attempts_by_name = {a["attempt"]: a for a in rec["attempts"]}
    assert "author-1" in attempts_by_name, "Missing author-1 in looped run-record.json"
    assert "coach-1" in attempts_by_name, "Missing coach-1 in looped run-record.json"

    if args.standin_dir.exists():
        shutil.rmtree(args.standin_dir)
    if args.out_dir.exists():
        shutil.rmtree(args.out_dir)

    args.standin_dir.mkdir(parents=True, exist_ok=True)
    (args.standin_dir / "configuration.json").write_text(
        json.dumps({"authorReadsUnscreenedClone": True}) + "\n", encoding="utf-8"
    )

    # Copy author-1 out/
    author_src = args.looped_out / "candidates/author-1"
    author_dst = args.standin_dir / "author/out"
    shutil.copytree(author_src, author_dst)
    (args.standin_dir / "author/result.json").write_text(
        json.dumps(build_tool_result(attempts_by_name["author-1"]), indent=2) + "\n", encoding="utf-8"
    )

    # Copy coach-1 out/ (or create empty dir if coach-1 failed before returning assessment.json)
    coach_src = args.looped_out / "candidates/coach-1"
    coach_dst = args.standin_dir / "coach/out"
    if coach_src.is_dir():
        shutil.copytree(coach_src, coach_dst)
    else:
        coach_dst.mkdir(parents=True, exist_ok=True)
    (args.standin_dir / "coach/result.json").write_text(
        json.dumps(build_tool_result(attempts_by_name["coach-1"]), indent=2) + "\n", encoding="utf-8"
    )

    # Fresh XDG_RUNTIME_DIR under /tmp/pv13-*
    xdg_dir = args.out_dir.parent / "xdg-unrep"
    if xdg_dir.exists():
        shutil.rmtree(xdg_dir)
    xdg_dir.mkdir(parents=True, mode=0o700)

    env = dict(os.environ)
    env["SYZYGY_EXPLAIN_BROWSER"] = BROWSER_PATH
    env["XDG_RUNTIME_DIR"] = str(xdg_dir)

    cmd = [
        "node",
        "apps/syzygy/dist/main.js",
        "explain",
        "--repo", str(args.repo),
        "--commit", SUBJECT_COMMIT,
        "--out", str(args.out_dir),
        "--declaration", str(args.declaration.resolve()),
        "--budget", "300000",
        "--stand-in", str(args.standin_dir),
    ]
    t0 = time.monotonic()
    proc = subprocess.run(cmd, cwd=str(ROOT), env=env, capture_output=True, text=True)
    elapsed = round(time.monotonic() - t0, 3)

    if args.dest.exists():
        shutil.rmtree(args.dest)
    args.dest.mkdir(parents=True, exist_ok=True)
    (args.dest / "stdout.txt").write_text(proc.stdout, encoding="utf-8")
    (args.dest / "stderr.txt").write_text(proc.stderr, encoding="utf-8")
    (args.dest / "meta.json").write_text(
        json.dumps({
            "exitCode": proc.returncode,
            "wallClockSeconds": elapsed,
            "mode": "unrepaired-stand-in-from-looped-author-1-and-coach-1",
        }, indent=2) + "\n",
        encoding="utf-8",
    )
    shutil.copytree(args.out_dir, args.dest / "output")

    print(json.dumps({
        "exitCode": proc.returncode,
        "wallClockSeconds": elapsed,
        "dest": args.dest.resolve().relative_to(ROOT).as_posix(),
        "stdoutLastLine": proc.stdout.strip().splitlines()[-1] if proc.stdout.strip() else "",
        "stderr": proc.stderr.strip(),
    }, indent=2))
    return proc.returncode


if __name__ == "__main__":
    raise SystemExit(main())
