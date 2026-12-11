#!/usr/bin/env python3
"""Phase 3c: Anonymize all reader responses and run two independent blind grading passes.

- Deterministic opaque IDs R01..Rnn from the frozen blinding seed
- Literal identifier scrubbing with exact per-response counts + structural-leakage disclosure
- Saves blind-map.json
- Runs Pass 1 and Pass 2 in separate fresh bwrap-confined Claude Code sessions per task
  (6 tasks x 2 passes = 12 sessions, each seeing ONLY one task's grading-packet.json)
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import random
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
PV13_DIR = TOOLS_DIR.parent
PLAN_PATH = PV13_DIR / "reader-plan-and-key-2026-12-11.json"
READERS_DIR = PV13_DIR / "readers"
BLIND_MAP_PATH = PV13_DIR / "blind-map.json"
GRADERS_DIR = PV13_DIR / "graders"

sys.path.insert(0, str(TOOLS_DIR))
from sandbox import run_confined_claude  # noqa: E402

STRUCTURAL_MARKERS = [
    ("pex-refusal-notice", re.compile(r"\bunlisted-construct\b|\brefusal notice\b|\brefused\b.{0,40}\bpage", re.I)),
    ("pex-shell-markup", re.compile(r"\bdata-pex-[a-z-]+\b|\bdisclosure\.html\b|\bpages/index\.html\b|\bpages/journey\.html\b", re.I)),
    ("baseline-layout-names", re.compile(r"\bassets/site\.css\b|\bredirects\.html\b|\blifecycle\.html\b|\btransport\.html\b|\bfailures\.html\b", re.I)),
    ("empty-workspace-mention", re.compile(r"\bno files\b|\bempty workspace\b|\bwithout (?:a |any )?(?:site|source)\b|\bfrom (?:prior )?knowledge\b", re.I)),
]


def scrub_text(text: str, terms: list[str]) -> tuple[str, dict[str, int]]:
    counts: dict[str, int] = {}
    out = text
    for term in sorted(terms, key=len, reverse=True):
        pat = re.compile(r"(?<![A-Za-z0-9_])" + re.escape(term) + r"(?![A-Za-z0-9_])", re.I)
        out, n = pat.subn("[REDACTED-ID]", out)
        if n > 0:
            counts[term] = n
    return out, counts


def detect_structural_markers(text: str) -> list[str]:
    hits: list[str] = []
    for label, pat in STRUCTURAL_MARKERS:
        if pat.search(text):
            hits.append(label)
    return hits


def extract_json_object(text: str) -> dict[str, Any]:
    text = text.strip()
    if text.startswith("{"):
        return json.loads(text)
    fenced = re.findall(r"```(?:json)?\s*\n([\s\S]*?)```", text)
    for block in fenced:
        block = block.strip()
        if block.startswith("{"):
            return json.loads(block)
    start = text.find("{")
    end = text.rfind("}")
    if start >= 0 and end > start:
        return json.loads(text[start : end + 1])
    raise ValueError("Could not locate JSON object in grader output")


def validate_grades(parsed: dict[str, Any], expected_ids: set[str], task_id: str, pass_num: int) -> list[dict[str, Any]]:
    if parsed.get("taskId") != task_id:
        raise ValueError(f"taskId mismatch: got {parsed.get('taskId')} expected {task_id}")
    grades = parsed.get("grades")
    if not isinstance(grades, list):
        raise ValueError("grades is not a list")
    seen: set[str] = set()
    score_map = {"pass": 2, "partial": 1, "fail": 0}
    normalized: list[dict[str, Any]] = []
    for g in grades:
        gid = g.get("id")
        if gid not in expected_ids:
            raise ValueError(f"Unexpected grade id {gid} (expected subset of {sorted(expected_ids)})")
        if gid in seen:
            raise ValueError(f"Duplicate grade id {gid}")
        seen.add(gid)
        verdict = g.get("verdict")
        if verdict not in score_map:
            raise ValueError(f"Invalid verdict {verdict!r} for {gid}")
        score = g.get("score")
        if score != score_map[verdict]:
            raise ValueError(f"Score {score!r} does not match verdict {verdict!r} for {gid}")
        uh = g.get("uncertaintyHandled")
        if uh not in (True, False, None):
            raise ValueError(f"Invalid uncertaintyHandled {uh!r} for {gid}")
        ec = g.get("evidenceCitedCorrectly")
        if ec not in (True, False, None):
            raise ValueError(f"Invalid evidenceCitedCorrectly {ec!r} for {gid}")
        rationale = (g.get("rationale") or "").strip()
        if not rationale:
            raise ValueError(f"Empty rationale for {gid}")
        normalized.append({
            "id": gid,
            "verdict": verdict,
            "score": score,
            "uncertaintyHandled": uh,
            "evidenceCitedCorrectly": ec,
            "rationale": rationale,
        })
    missing = expected_ids - seen
    if missing:
        raise ValueError(f"Missing grade ids for {task_id} pass {pass_num}: {sorted(missing)}")
    return sorted(normalized, key=lambda x: x["id"])


def build_blind_map(plan: dict[str, Any]) -> dict[str, Any]:
    expected_total = int(plan["designMatrix"]["totalReaderRuns"])
    reader_files = sorted(READERS_DIR.glob("*.json"))
    if len(reader_files) != expected_total:
        raise RuntimeError(f"Expected {expected_total} reader JSON files in {READERS_DIR}, found {len(reader_files)}")

    entries: list[dict[str, Any]] = []
    for rf in reader_files:
        data = json.loads(rf.read_text(encoding="utf-8"))
        entries.append({
            "readerFile": rf.relative_to(PV13_DIR).as_posix(),
            "mode": data["mode"],
            "candidate": data["candidate"],
            "taskId": data["taskId"],
            "rawResult": data["session"]["result"],
            "subtype": data["session"]["subtype"],
            "isError": data["session"]["isError"],
        })

    entries.sort(key=lambda e: (e["taskId"], e["mode"], e["candidate"]))
    rng = random.Random(int(plan["blindingScheme"]["opaqueIdSeed"]))
    rng.shuffle(entries)

    scrub_terms = list(plan["blindingScheme"]["literalScrubTerms"])
    mapped: list[dict[str, Any]] = []
    total_scrubs = 0
    structural_counts: dict[str, int] = {}

    for idx, e in enumerate(entries, 1):
        opaque_id = f"R{idx:02d}"
        scrubbed, scrub_counts = scrub_text(e["rawResult"], scrub_terms)
        n_scrubs = sum(scrub_counts.values())
        total_scrubs += n_scrubs
        markers = detect_structural_markers(scrubbed)
        for m in markers:
            structural_counts[m] = structural_counts.get(m, 0) + 1
        mapped.append({
            "id": opaque_id,
            "readerFile": e["readerFile"],
            "mode": e["mode"],
            "candidate": e["candidate"],
            "taskId": e["taskId"],
            "readerSubtype": e["subtype"],
            "readerIsError": e["isError"],
            "literalScrubCounts": scrub_counts,
            "totalLiteralScrubs": n_scrubs,
            "structuralMarkersDetected": markers,
            "anonymizedChars": len(scrubbed),
            "anonymizedAnswer": scrubbed,
        })

    blind_map = {
        "opaqueIdSeed": plan["blindingScheme"]["opaqueIdSeed"],
        "graderPassSeeds": plan["blindingScheme"]["graderPassSeeds"],
        "literalScrubTerms": scrub_terms,
        "totalResponses": len(mapped),
        "totalLiteralScrubReplacements": total_scrubs,
        "responsesWithStructuralMarkers": sum(1 for m in mapped if m["structuralMarkersDetected"]),
        "structuralMarkerCounts": structural_counts,
        "structuralLeakageNote": (
            "Literal candidate/arm identifiers were scrubbed before grading. Structural wording inherent to the "
            "evaluated site (such as PEX-REQ-010 refusal notices, data-pex-* markup, or baseline page filenames) "
            "remains in reader text when readers cite what they saw; structuralMarkerCounts discloses this honestly."
        ),
        "entries": mapped,
    }
    BLIND_MAP_PATH.write_text(json.dumps(blind_map, indent=2) + "\n", encoding="utf-8")
    return blind_map


def grade_one(
    plan: dict[str, Any],
    blind_map: dict[str, Any],
    task: dict[str, Any],
    pass_num: int,
    force: bool,
) -> dict[str, Any]:
    task_id = task["id"]
    pass_dir = GRADERS_DIR / f"pass-{pass_num}"
    pass_dir.mkdir(parents=True, exist_ok=True)
    out_file = pass_dir / f"{task_id}.json"

    if out_file.exists() and not force:
        existing = json.loads(out_file.read_text(encoding="utf-8"))
        if existing.get("validated") and not existing["session"].get("isError"):
            return {"taskId": task_id, "pass": pass_num, "skipped": True, "cost": existing["session"].get("totalCostUsd")}

    expected_per_task = len(plan["designMatrix"]["conditions"])
    task_entries = [e for e in blind_map["entries"] if e["taskId"] == task_id]
    assert len(task_entries) == expected_per_task, (
        f"Expected {expected_per_task} entries for {task_id}, got {len(task_entries)}"
    )

    pass_seed = int(plan["blindingScheme"]["graderPassSeeds"][f"pass-{pass_num}"])
    task_offset = int(task_id[1:]) * 100
    rng = random.Random(pass_seed + task_offset)
    shuffled = list(task_entries)
    rng.shuffle(shuffled)

    packet = {
        "taskId": task_id,
        "pass": pass_num,
        "category": task["category"],
        "evaluationTableRow": task["evaluationTableRow"],
        "question": task["question"],
        "answerKey": task["answerKey"],
        "rubric": plan["rubric"],
        "responses": [
            {
                "id": e["id"],
                "answer": e["anonymizedAnswer"] if e["anonymizedAnswer"].strip() else "[EMPTY RESPONSE — READER PRODUCED NO TEXT]",
            }
            for e in shuffled
        ],
    }

    with tempfile.NamedTemporaryFile("w", suffix=".json", prefix=f"pv13-gp{pass_num}-{task_id}-", dir="/tmp", delete=False, encoding="utf-8") as tf:
        json.dump(packet, tf, indent=2)
        packet_path = Path(tf.name)

    try:
        prompt = plan["promptTemplates"]["blind-grader"].format(response_count=len(shuffled))
        max_turns = int(plan["sessionConfig"]["maxTurnsByRole"]["blind-grader"])
        model = plan["sessionConfig"]["model"]
        session = run_confined_claude(
            prompt,
            ro_binds=[(str(packet_path), "/tmp/work/grading-packet.json")],
            max_turns=max_turns,
            model=model,
            timeout_seconds=300,
        )
    finally:
        packet_path.unlink(missing_ok=True)

    expected_ids = {e["id"] for e in shuffled}
    validated = False
    validation_error: str | None = None
    grades: list[dict[str, Any]] | None = None

    if not session["isError"] and session["result"]:
        try:
            parsed = extract_json_object(session["result"])
            grades = validate_grades(parsed, expected_ids, task_id, pass_num)
            validated = True
        except Exception as exc:  # noqa: BLE001
            validation_error = str(exc)

    record = {
        "taskId": task_id,
        "pass": pass_num,
        "presentationOrder": [e["id"] for e in shuffled],
        "validated": validated,
        "validationError": validation_error,
        "session": session,
        "grades": grades,
    }
    tmp_file = out_file.with_suffix(".json.tmp")
    tmp_file.write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    tmp_file.replace(out_file)
    return {
        "taskId": task_id,
        "pass": pass_num,
        "skipped": False,
        "validated": validated,
        "validationError": validation_error,
        "exit": session["exit"],
        "subtype": session["subtype"],
        "wall": session["wallClockSeconds"],
        "cost": session["totalCostUsd"],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--workers", type=int, default=6)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    plan = json.loads(PLAN_PATH.read_text(encoding="utf-8"))
    blind_map = build_blind_map(plan)
    print(
        f"Built blind-map.json: {blind_map['totalResponses']} responses, "
        f"{blind_map['totalLiteralScrubReplacements']} literal scrubs, "
        f"{blind_map['responsesWithStructuralMarkers']} responses with structural markers.",
        flush=True,
    )

    jobs: list[tuple[dict[str, Any], int]] = []
    for pass_num in (1, 2):
        for task in plan["tasks"]:
            jobs.append((task, pass_num))

    print(f"Running {len(jobs)} independent blind grading sessions ({args.workers} parallel workers)...", flush=True)
    results: list[dict[str, Any]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(grade_one, plan, blind_map, t, p, args.force): (t["id"], p) for t, p in jobs}
        done_n = 0
        for fut in concurrent.futures.as_completed(futs):
            done_n += 1
            res = fut.result()
            results.append(res)
            if res["skipped"]:
                print(f"[{done_n}/{len(jobs)}] SKIP pass-{res['pass']} {res['taskId']}", flush=True)
            else:
                print(
                    f"[{done_n}/{len(jobs)}] DONE pass-{res['pass']} {res['taskId']} "
                    f"validated={res['validated']} err={res['validationError']} wall={res['wall']}s cost=${res['cost']}",
                    flush=True,
                )

    bad = [r for r in results if not r["skipped"] and not r["validated"]]
    total_cost = sum(float(r.get("cost") or 0.0) for r in results)
    print(f"Grader runs complete. Validation failures: {len(bad)}. Total grader cost (Inferred): ${total_cost:.4f}")
    if bad:
        for b in bad:
            print(f"  FAILED: {b}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
