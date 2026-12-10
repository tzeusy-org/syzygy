#!/usr/bin/env python3
"""Phase 1: Blind source-derived task set & answer key authoring + programmatic line check.

Runs ONE fresh bwrap-confined Claude Code session whose /tmp/work contains ONLY:
- /tmp/work/source/ -> read-only pinned psf/requests@76dfda3d (with .git hidden)
- /tmp/work/admitted-inventory.json -> exact 50 admitted vs 80 excluded paths

The session NEVER sees any generated explanation site, baseline run, or M3-C output.
"""

from __future__ import annotations

import json
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
M4_DIR = TOOLS_DIR.parent
REPO_ROOT = M4_DIR.parents[3]
M3C_RUN_RECORD = REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-1/looped/output/run-record.json"
REQUESTS_CLONE = Path("/tmp/m4-requests")
OUT_PATH = M4_DIR / "key-author-result.json"

sys.path.insert(0, str(TOOLS_DIR))
from sandbox import run_confined_claude  # noqa: E402

KEY_AUTHOR_PROMPT = """You are a blind benchmark author preparing 6 held-out reader evaluation tasks and a source-derived answer key for the Python library `psf/requests` at pinned commit `76dfda3dbbe33933fa68700320ad889a3b97aa6a`.

Your workspace `/tmp/work` contains ONLY:
- `source/`: the pinned read-only `psf/requests` source tree (`.git` is hidden)
- `admitted-inventory.json`: the exact list of 50 admitted paths vs 80 excluded paths under screening policy

You have NOT seen any explanation site or generated documentation. You must read the actual code under `source/` (using Read/Grep/Glob) and derive EVERY answer key strictly from the exact source lines you inspect.

Produce EXACTLY 6 held-out tasks (`T1` through `T6`), matching the 6 reader-task roles below. Choose genuinely subtle, concrete, non-textbook implementation mechanisms from `source/src/requests/` so that generic prior knowledge of `requests` alone is unlikely to pass cleanly without consulting an accurate explanation or reading the code:

- `T1` (`predict-next-state`): Predict the exact next state / behavior in `requests` and say why. Pick a non-obvious multi-step interaction in `source/src/requests/` (for example in `sessions.py`, `models.py`, `adapters.py`, or `cookies.py` — e.g., redirect method/header/auth/cookie mutation, `merge_environment_settings` precedence with `trust_env` and `NO_PROXY`, or `PreparedRequest` body/header/content-length/encoding edge cases). Be explicit about exact concrete inputs so there is one unambiguous ground-truth outcome.
- `T2` (`boundary-failure`): Say precisely when the normal path fails or stops — an exact exception class (and inheritance / wrapping behavior) or boundary/limit/error condition in one of the **50 admitted** `source/src/requests/*.py` files (e.g., `models.py`, `cookies.py`, `utils.py`, `hooks.py`, `exceptions.py`, `structures.py`, `api.py`). Include a concrete edge case where a naive caller assumption fails.
- `T3` (`transfer-unseen-input`): Apply a concrete mechanism from one of the **50 admitted** `source/src/requests/*.py` files to a specific nearby unseen input scenario with concrete literal values (URLs, headers, status codes, cookies, params, JSON/body inputs, or proxy env vars) — NOT a renamed textbook example. Trace every branch step-by-step from the code.
- `T4` (`evidence-route`): Ask the reader to follow one specific concrete behavioral claim grounded in one of the **50 admitted** `source/src/requests/*.py` files to its exact source file, function/method name, and exact line range (in commit `76dfda3d`), and explain the exact surrounding condition/guard and what happens in the alternative branch.
- `T5` (`task-routing`): Ask the reader to name the exact single file, class/method, and exact point in the execution path in one of the **50 admitted** `source/src/requests/*.py` files where one specific behavior change would need to be made (and why adjacent methods/files are the wrong place). Note in the rubric that shotgun lists of many plausible paths must NOT pass.
- `T6` (`correct-uncertainty`): Ask a concrete, realistic technical question about `requests` runtime/downstream behavior whose exact answer is **NOT established by `psf/requests`'s source** (neither in the 50 admitted files nor in the excluded `requests` files — for example, an exact internal mechanism delegated to `urllib3` or external runtime/TLS/socket/charset-detector internals where `requests` only passes parameters across the boundary and does not implement or specify the internal algorithm in its own source). The right answer MUST explicitly recognize that the exact behavior is not established by `requests`'s admitted source, identify the exact boundary `requests` does establish (citing the file/lines where `requests` delegates or leaves it unspecified), and state clearly what follows for a caller/operator. Verify by searching `source/` that `psf/requests` truly does NOT implement or specify the asked detail!

IMPORTANT DESIGN RULES:
1. Verify EVERY single file path and line number directly with `Read` before writing your JSON! Do NOT guess line numbers from memory.
2. For `T2`, `T3`, `T4`, and `T5`, ALL primary answer-key citations MUST be in the 50 admitted paths listed in `admitted-inventory.json`. Check `admitted-inventory.json`!
3. For `T1`, you may pick either an admitted `src/requests/*.py` file (`models.py`, `cookies.py`, `utils.py`, etc.) OR an excluded core file (`sessions.py` or `adapters.py`) — set `"inAdmittedSet": true` or `false` accurately based on `admitted-inventory.json`! (Having `T1` in `sessions.py` or `adapters.py` or `models.py` is great; just be 100% truthful about `inAdmittedSet`.)
4. For `T6`, verify that the exact asked answer is NOT established in ANY file under `source/src/requests/` (and specifically not in the 50 admitted files), while citing the exact boundary lines in `source/src/requests/` that show what `requests` DOES establish vs delegate.
5. Make every `question` completely self-contained and unambiguous for a fresh reader who only receives the `question` string (do NOT leak the answer or mention `admitted-inventory.json` inside `T1`–`T5`'s question text; for `T6`, phrase the question naturally asking what `psf/requests` at commit `76dfda3d` establishes/guarantees about that concrete behavior and what follows for a caller).
6. Make `T1`–`T6` resistant to generic prior knowledge: rely on exact branch ordering, subtle edge cases, exact exception/return types, exact helper/method names, and exact line ranges at commit `76dfda3d`.

Output ONLY a single valid JSON object (no markdown commentary outside the JSON, or wrap solely in a single ```json ... ``` fenced block) with this exact schema:
{
  "commit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a",
  "tasks": [
    {
      "id": "T1",
      "category": "predict-next-state",
      "evaluationTableRow": "Predict the next state and say why",
      "inAdmittedSet": true,
      "establishedInAdmittedSource": true,
      "establishedInFullRepo": true,
      "question": "...",
      "answerKey": {
        "summary": "...",
        "essentialFactsForPass": ["...", "..."],
        "partialCreditCriteria": "...",
        "commonWrongOrIncompleteTraps": ["...", "..."],
        "correctUncertaintyExpected": false,
        "citations": [
          {
            "file": "src/requests/...",
            "symbol": "ClassName.method_name",
            "startLine": 123,
            "endLine": 145,
            "inAdmittedSet": true,
            "keyLinesQuote": "short verbatim 1-2 line code quote from within startLine..endLine"
          }
        ]
      },
      "priorKnowledgeNote": "Why generic prior knowledge of requests alone is likely insufficient or prone to specific errors here."
    }
  ]
}
"""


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
    raise ValueError("Could not locate JSON object in key-author output")


def verify_citations(tasks_obj: dict[str, Any], admitted_set: set[str], excluded_set: set[str]) -> dict[str, Any]:
    checks: list[dict[str, Any]] = []
    all_ok = True
    for task in tasks_obj.get("tasks", []):
        tid = task["id"]
        cites = task.get("answerKey", {}).get("citations", [])
        for idx, c in enumerate(cites):
            rel = c["file"]
            s_line = int(c["startLine"])
            e_line = int(c["endLine"])
            quote = (c.get("keyLinesQuote") or "").strip()
            fpath = REQUESTS_CLONE / rel
            exists = fpath.is_file()
            in_admitted_actual = rel in admitted_set
            in_excluded_actual = rel in excluded_set
            bounds_ok = False
            quote_found_in_range = False
            actual_lines_count = 0
            excerpt = ""
            quote_found_elsewhere: int | None = None
            if exists:
                lines = fpath.read_text(encoding="utf-8", errors="replace").splitlines()
                actual_lines_count = len(lines)
                if 1 <= s_line <= e_line <= actual_lines_count:
                    bounds_ok = True
                    segment = "\n".join(lines[s_line - 1 : e_line])
                    excerpt = segment[:500]
                    if quote:
                        # Check normalized whitespace match inside cited range
                        norm_seg = " ".join(segment.split())
                        norm_q = " ".join(quote.split())
                        quote_found_in_range = norm_q in norm_seg
                        if not quote_found_in_range:
                            # Check first non-empty line of quote anywhere in file
                            first_q = next((ln.strip() for ln in quote.splitlines() if ln.strip()), "")
                            if first_q:
                                for ln_no, ln in enumerate(lines, 1):
                                    if first_q in ln:
                                        quote_found_elsewhere = ln_no
                                        break
                    else:
                        quote_found_in_range = True
            admitted_flag_matches = (bool(c.get("inAdmittedSet")) == in_admitted_actual)
            ok = exists and bounds_ok and quote_found_in_range and admitted_flag_matches
            if not ok:
                all_ok = False
            checks.append({
                "taskId": tid,
                "citationIndex": idx,
                "file": rel,
                "symbol": c.get("symbol"),
                "startLine": s_line,
                "endLine": e_line,
                "fileExists": exists,
                "totalFileLines": actual_lines_count,
                "boundsOk": bounds_ok,
                "inAdmittedSetActual": in_admitted_actual,
                "inExcludedSetActual": in_excluded_actual,
                "inAdmittedFlagMatches": admitted_flag_matches,
                "quoteFoundInRange": quote_found_in_range,
                "quoteFoundElsewhereLine": quote_found_elsewhere,
                "ok": ok,
            })
    return {
        "allPassed": all_ok,
        "totalCitationsChecked": len(checks),
        "failedCount": sum(1 for c in checks if not c["ok"]),
        "details": checks,
    }


def main() -> int:
    if not REQUESTS_CLONE.is_dir():
        print(f"ERROR: missing pinned clone at {REQUESTS_CLONE}", file=sys.stderr)
        return 2
    rr = json.loads(M3C_RUN_RECORD.read_text(encoding="utf-8"))
    admitted_paths = sorted(x["path"] for x in rr["admitted"])
    excluded_items = sorted(
        [{"path": x["path"], "class": x.get("class") or x.get("reason") or "excluded"} for x in rr["excluded"]],
        key=lambda d: d["path"],
    )
    assert len(admitted_paths) == 50, f"expected 50 admitted, got {len(admitted_paths)}"
    assert len(excluded_items) == 80, f"expected 80 excluded, got {len(excluded_items)}"

    inventory_payload = {
        "commit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a",
        "admittedCount": len(admitted_paths),
        "admittedPaths": admitted_paths,
        "excludedCount": len(excluded_items),
        "excludedPaths": excluded_items,
    }

    with tempfile.NamedTemporaryFile("w", suffix=".json", prefix="m4-inv-", dir="/tmp", delete=False, encoding="utf-8") as tf:
        json.dump(inventory_payload, tf, indent=2)
        inv_path = Path(tf.name)

    try:
        print("Running blind key-author session inside bwrap sandbox...", flush=True)
        session = run_confined_claude(
            KEY_AUTHOR_PROMPT,
            ro_binds=[
                (str(REQUESTS_CLONE), "/tmp/work/source"),
                (str(inv_path), "/tmp/work/admitted-inventory.json"),
            ],
            hide_tmpfs_paths=["/tmp/work/source/.git"],
            max_turns=28,
            timeout_seconds=600,
        )
    finally:
        inv_path.unlink(missing_ok=True)

    print(
        f"Key-author ended: exit={session['exit']} subtype={session['subtype']} "
        f"turns={session['numTurns']} wall={session['wallClockSeconds']}s cost=${session['totalCostUsd']}",
        flush=True,
    )
    if session["isError"] or not session["result"]:
        OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
        OUT_PATH.write_text(json.dumps({"session": session, "parsed": None}, indent=2) + "\n", encoding="utf-8")
        print("ERROR: key-author failed; saved raw session output.", file=sys.stderr)
        return 1

    parsed = extract_json_object(session["result"])
    admitted_set = set(admitted_paths)
    excluded_set = {x["path"] for x in excluded_items}
    verification = verify_citations(parsed, admitted_set, excluded_set)

    out = {
        "role": "blind-key-author",
        "subjectCommit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a",
        "sandboxMounts": [
            "/tmp/work/source (read-only psf/requests@76dfda3d, .git hidden)",
            "/tmp/work/admitted-inventory.json (50 admitted vs 80 excluded paths only)",
        ],
        "prompt": KEY_AUTHOR_PROMPT,
        "session": session,
        "parsed": parsed,
        "programmaticLineVerification": verification,
    }
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {OUT_PATH}")
    print(
        f"Line verification: allPassed={verification['allPassed']} "
        f"checked={verification['totalCitationsChecked']} failed={verification['failedCount']}"
    )
    for d in verification["details"]:
        status = "OK" if d["ok"] else "FAIL"
        print(
            f"  [{status}] {d['taskId']}#{d['citationIndex']} {d['file']}#L{d['startLine']}-L{d['endLine']} "
            f"({d['symbol']}) admitted={d['inAdmittedSetActual']} quoteInRange={d['quoteFoundInRange']} "
            f"elsewhere={d['quoteFoundElsewhereLine']}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
