#!/usr/bin/env python3
"""Phase 3a: Blind source-derived 6-task set (V1-V6) & answer key authoring + programmatic verification.

Runs ONE fresh bwrap-confined Claude Code (claude-sonnet-5-5) session whose /tmp/work contains ONLY:
- /tmp/work/source/ -> read-only pinned psf/requests@76dfda3d (with .git hidden)
- /tmp/work/admitted-inventory.json -> 57 admitted paths, 7 redacted-span files (withheld line numbers ONLY,
  never withheld text), and 73 whole-excluded paths.

The session NEVER sees any generated explanation site, baseline run, or M3-C/M4/paired-v13 output.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
PV13_DIR = TOOLS_DIR.parent
REPO_ROOT = PV13_DIR.parents[3]
PLAN_PATH = PV13_DIR / "plan-2026-12-11.json"
REQUESTS_CLONE = Path("/tmp/pv13-src1")
OUT_PATH = PV13_DIR / "key-author-result.json"

sys.path.insert(0, str(TOOLS_DIR))
from sandbox import run_confined_claude  # noqa: E402

KEY_AUTHOR_PROMPT = """You are a blind benchmark author preparing 6 fresh held-out reader evaluation tasks (`V1` through `V6`) and a source-derived answer key for the Python library `psf/requests` at pinned commit `76dfda3dbbe33933fa68700320ad889a3b97aa6a`.

Your workspace `/tmp/work` contains ONLY:
- `source/`: the pinned read-only `psf/requests` source tree (`.git` is hidden)
- `admitted-inventory.json`: the exact 0.2.13 screening inventory: 57 admitted files (50 unredacted + 7 span-redacted files with their exact 1-based withheld line numbers, never withheld text) and 73 whole-excluded paths (`excluded-artifact` and `unclassifiable-excluded`).

You have NOT seen any explanation site or generated documentation. You must read the actual code under `source/` (using Read/Grep/Glob) and derive EVERY answer key strictly from the exact source lines you inspect.

Notice that under 0.2.13 span-level redaction, core modules `src/requests/sessions.py`, `src/requests/adapters.py`, and `src/requests/auth.py` are now ADMITTED (with only small spans of lines withheld — check `admitted-inventory.json` for exact withheld line numbers!).

Produce EXACTLY 6 held-out tasks (`V1` through `V6`), covering all 6 `EVALUATION.md` reader-task categories across the newly admitted core architecture (`sessions.py`, `adapters.py`, `auth.py`, `models.py`, `cookies.py`). Choose genuinely subtle, concrete, non-textbook implementation mechanisms so generic prior knowledge of `requests` alone is unlikely to pass cleanly without consulting an accurate explanation or reading the code:

- `V1` (`predict-next-state`): `Session` request, merge, or redirect mechanism in `src/requests/sessions.py` (for example: `merge_setting` / `merge_environment_settings` interaction with `trust_env`, `proxies`, `NO_PROXY`, `verify`, `cert`, or `Session.prepare_request` + `Session.send` / `resolve_redirects` / `get_adapter` longest-prefix selection). Specify concrete literal inputs so there is one unambiguous ground-truth outcome and exact causal chain.
- `V2` (`boundary-failure`): `HTTPAdapter` transport, retry, proxy, or SSL boundary failure in `src/requests/adapters.py` (for example: `cert_verify`, `proxy_manager_for`, `get_connection_with_tls_context`, or `HTTPAdapter.send` exception translation from `urllib3` `MaxRetryError` / `ProtocolError` / `ReadTimeoutError` / `SSLError` / `ProxyError` / `InvalidSchema` / `InvalidURL`). Include a concrete edge case where a naive caller assumption fails, naming exact exception classes and wrapping rules.
- `V3` (`transfer-unseen-input`): Concrete unseen input scenario involving `src/requests/auth.py` (e.g., `HTTPDigestAuth` `handle_401` / `build_digest_header` / `qop` / `algorithm` / retry limit / redirect hook cleanup) OR `src/requests/sessions.py` redirect/auth/cookie interaction (`extract_cookies_to_jar`, `rebuild_proxies`, `should_strip_auth`, or `Session.get_adapter` prefix ordering). Use concrete literal values (NOT a renamed textbook example) and trace every branch step-by-step from the code.
- `V4` (`evidence-route`): Ask the reader to follow one concrete behavioral claim in `src/requests/sessions.py` or `src/requests/adapters.py` to its exact file path, class/function symbol, and exact line range (at commit `76dfda3d`), and explain the exact surrounding guard/condition and what happens in the alternative branch.
- `V5` (`task-routing`): Ask the reader to name the exact single file, class/method, and exact point in the execution path (across `sessions.py`, `adapters.py`, `auth.py`, `models.py`, or `cookies.py`) where one specific behavior change must be made, and why adjacent methods/files are the wrong place. Explicitly note in the rubric that shotgun/broad lists of multiple plausible files or methods must NOT receive pass.
- `V6` (`correct-uncertainty`): Ask a concrete, realistic technical question about `requests` runtime behavior whose exact answer is **NOT established by `psf/requests`'s admitted source** (specifically an external `urllib3` runtime mechanism delegated across the `src/requests/adapters.py` boundary — for example, `urllib3`'s internal connection-pool eviction/reuse/socket-liveness policy, `urllib3` `Retry` internal backoff/redirect/status mechanics when `max_retries` is configured, or TLS/SNI/cipher-suite negotiation inside `urllib3`/`ssl` where `requests` only passes parameters across the boundary and never implements or specifies the internal behavior). Verify by searching `source/src/requests/` that `psf/requests` genuinely does NOT implement or specify the asked detail! The right answer MUST explicitly recognize that the exact behavior is not established by `psf/requests`'s admitted source, identify the exact boundary `requests` DOES establish (citing exact non-withheld lines in `adapters.py`), and clearly state what follows for a caller/operator.

CRITICAL DESIGN & SCREENING RULES:
1. Verify EVERY single file path and line number directly with `Read` before writing your JSON! Never guess line numbers from memory.
2. Check `admitted-inventory.json` carefully!
   - Every citation in `V1`–`V6` MUST be in the 57 admitted files (`inAdmittedSet: true`).
   - NONE of the cited line ranges `[startLine, endLine]` in `V1`–`V5` (nor the boundary citations in `V6`) may overlap ANY withheld line number listed under `redactedSpanFiles` in `admitted-inventory.json`!
   - Do NOT include any credential-like strings (such as `user:pass@host`, `password=...`, `secret=...`, `token=...`, or private-key markers) anywhere in your questions, rationales, or `keyLinesQuote` fields — use neutral non-credential identifiers and URLs (e.g. `https://api.example.test/...`, `X-Custom-Header`, `digest-realm`, etc.).
3. Make every `question` completely self-contained and unambiguous for a fresh reader who only receives the `question` string (do NOT mention `admitted-inventory.json` or leak the answer inside the question; for `V6`, ask naturally what `psf/requests` at commit `76dfda3d` establishes/guarantees about that concrete behavior and what follows for a caller).
4. Make `V1`–`V6` genuinely subtle and distinct from one another (cover at least `sessions.py`, `adapters.py`, and `auth.py` across `V1`–`V6`!).

Output ONLY a single valid JSON object (no commentary outside the JSON, or wrapped solely in one ```json ... ``` fenced block) with this exact schema:
{
  "commit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a",
  "tasks": [
    {
      "id": "V1",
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


def verify_citations(
    tasks_obj: dict[str, Any],
    admitted_set: set[str],
    withheld_by_file: dict[str, set[int]],
) -> dict[str, Any]:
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
            bounds_ok = False
            quote_found_in_range = False
            actual_lines_count = 0
            quote_found_elsewhere: int | None = None
            withheld_lines = withheld_by_file.get(rel, set())
            overlapping_withheld = sorted(ln for ln in range(s_line, e_line + 1) if ln in withheld_lines)
            no_withheld_overlap = len(overlapping_withheld) == 0

            if exists:
                lines = fpath.read_text(encoding="utf-8", errors="replace").splitlines()
                actual_lines_count = len(lines)
                if 1 <= s_line <= e_line <= actual_lines_count:
                    bounds_ok = True
                    segment = "\n".join(lines[s_line - 1 : e_line])
                    if quote:
                        norm_seg = " ".join(segment.split())
                        norm_q = " ".join(quote.split())
                        quote_found_in_range = norm_q in norm_seg
                        if not quote_found_in_range:
                            first_q = next((ln.strip() for ln in quote.splitlines() if ln.strip()), "")
                            if first_q:
                                for ln_no, ln in enumerate(lines, 1):
                                    if first_q in ln:
                                        quote_found_elsewhere = ln_no
                                        break
                    else:
                        quote_found_in_range = True
            admitted_flag_matches = (bool(c.get("inAdmittedSet")) == in_admitted_actual)
            ok = exists and bounds_ok and quote_found_in_range and in_admitted_actual and admitted_flag_matches and no_withheld_overlap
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
                "inAdmittedFlagMatches": admitted_flag_matches,
                "overlappingWithheldLines": overlapping_withheld,
                "noWithheldOverlap": no_withheld_overlap,
                "quoteFoundInRange": quote_found_in_range,
                "quoteFoundElsewhereLine": quote_found_elsewhere,
                "ok": ok,
            })
    return {
        "allPassed": all_ok,
        "totalCitationsChecked": len(checks),
        "failedCount": sum(1 for c in checks if not c["ok"]),
        "withheldLineOverlapCount": sum(len(c["overlappingWithheldLines"]) for c in checks),
        "details": checks,
    }


def main() -> int:
    if not REQUESTS_CLONE.is_dir():
        print(f"ERROR: missing pinned clone at {REQUESTS_CLONE}", file=sys.stderr)
        return 2

    # Build exact 0.2.13 admitted inventory via prepareSource (numbers/paths ONLY, never withheld text)
    raw_inv = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            (
                'import { prepareSource } from "./packages/polaris-explanation/dist/index.js";'
                'import { loadDeclaredPolicy } from "./apps/syzygy/dist/explain/screening-policy.js";'
                'import { readPinnedTree } from "./apps/syzygy/dist/explain/git-source.js";'
                'const loaded = await loadDeclaredPolicy();'
                'const tree = await readPinnedTree("/tmp/pv13-src1", "76dfda3dbbe33933fa68700320ad889a3b97aa6a");'
                'const prep = prepareSource(tree.files, loaded.screen);'
                'const admitted = prep.admitted.map(a => a.path).sort();'
                'const redacted = prep.excluded.filter(e => e.class === "redacted-span").map(e => ({'
                '  path: e.path, withheldLinesCount: e.withheldLines?.length ?? 0, withheldLines: e.withheldLines ?? []'
                '})).sort((a, b) => a.path.localeCompare(b.path));'
                'const wholeExcluded = prep.excluded.filter(e => e.class !== "redacted-span").map(e => ({'
                '  path: e.path, class: e.class'
                '})).sort((a, b) => a.path.localeCompare(b.path));'
                'process.stdout.write(JSON.stringify({ commit: "76dfda3dbbe33933fa68700320ad889a3b97aa6a", admittedCount: admitted.length, admittedPaths: admitted, redactedSpanCount: redacted.length, redactedSpanFiles: redacted, wholeExcludedCount: wholeExcluded.length, wholeExcludedPaths: wholeExcluded }));'
            ),
        ],
        cwd=str(REPO_ROOT),
        text=True,
    )
    inventory_payload = json.loads(raw_inv)
    assert inventory_payload["admittedCount"] == 57
    assert inventory_payload["redactedSpanCount"] == 7
    assert inventory_payload["wholeExcludedCount"] == 73

    admitted_set = set(inventory_payload["admittedPaths"])
    withheld_by_file = {
        r["path"]: set(int(ln) for ln in r["withheldLines"])
        for r in inventory_payload["redactedSpanFiles"]
    }

    with tempfile.NamedTemporaryFile("w", suffix=".json", prefix="pv13-inv-", dir="/tmp", delete=False, encoding="utf-8") as tf:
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
    verification = verify_citations(parsed, admitted_set, withheld_by_file)

    out = {
        "role": "blind-key-author",
        "subjectCommit": "76dfda3dbbe33933fa68700320ad889a3b97aa6a",
        "sandboxMounts": [
            "/tmp/work/source (read-only psf/requests@76dfda3d, .git hidden)",
            "/tmp/work/admitted-inventory.json (57 admitted paths, 7 redacted-span line numbers only, 73 whole-excluded paths)",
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
        f"checked={verification['totalCitationsChecked']} failed={verification['failedCount']} "
        f"withheldOverlaps={verification['withheldLineOverlapCount']}"
    )
    for d in verification["details"]:
        status = "OK" if d["ok"] else "FAIL"
        print(
            f"  [{status}] {d['taskId']}#{d['citationIndex']} {d['file']}#L{d['startLine']}-L{d['endLine']} "
            f"({d['symbol']}) admitted={d['inAdmittedSetActual']} withheldOverlap={d['overlappingWithheldLines']} "
            f"quoteInRange={d['quoteFoundInRange']} elsewhere={d['quoteFoundElsewhereLine']}"
        )
    return 0 if verification["allPassed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
