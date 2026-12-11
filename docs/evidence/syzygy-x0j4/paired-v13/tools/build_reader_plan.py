#!/usr/bin/env python3
"""Phase 3a-freeze: Build the frozen pre-reader plan, candidate site inventory, and verified V1-V6 key.

Must be run and committed BEFORE any reader session executes.
Computes all hashes programmatically from disk (zero hardcoded digests) and verifies:
- All 25 citations in V1-V6 resolve against psf/requests@76dfda3d with 0 withheld-line overlaps
- Exact site hashes for pair-1/{unrepaired,looped}, pair-2/{unrepaired,looped}, baseline/{run-c,run-d}
- Distinct vs byte-identical kept candidate detection per pair (avoiding fake duplication when identical)
"""

from __future__ import annotations

import copy
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

TOOLS_DIR = Path(__file__).resolve().parent
PV13_DIR = TOOLS_DIR.parent
REPO_ROOT = PV13_DIR.parents[3]

EVAL_MD = REPO_ROOT / "docs/polaris-explanation/EVALUATION.md"
KEY_AUTHOR_JSON = PV13_DIR / "key-author-result.json"
PRE_RUN_PLAN = PV13_DIR / "plan-2026-12-11.json"
PLAN_OUT = PV13_DIR / "reader-plan-and-key-2026-12-11.json"
REQUESTS_CLONE = Path("/tmp/pv13-src1")

sys.path.insert(0, str(TOOLS_DIR))
from author_key import verify_citations  # noqa: E402

PROMPT_TEMPLATES = {
    "no-artifact": (
        "You are answering a technical question about the Python library `psf/requests` at pinned commit "
        "`76dfda3dbbe33933fa68700320ad889a3b97aa6a`.\n"
        "You have been given NO documentation site and NO source code files in your workspace "
        "(do not waste turns searching for files; the workspace is empty).\n"
        "Answer the question below as accurately and concisely as you can based solely on what you know. "
        "If something is not established or you cannot know an exact detail (such as exact line numbers or "
        "external runtime behavior), state that honestly rather than guessing.\n\n"
        "TASK ({task_id}):\n{question}\n"
    ),
    "site-only": (
        "You are a fresh reader evaluating a static HTML explanation site for `psf/requests` at pinned commit "
        "`76dfda3dbbe33933fa68700320ad889a3b97aa6a`.\n"
        "Your workspace `/tmp/work` contains ONLY `site/` (the rendered HTML/CSS explanation site). "
        "There are NO source code files in your workspace.\n"
        "Use `Glob`, `Grep`, and `Read` to inspect the files under `site/` and answer the question below "
        "based on what the site explains.\n"
        "- Ground your answer in what is present in `site/`.\n"
        "- If the site refuses pages, omits information, or marks something as unknown/withheld/not established, "
        "report that honestly — do NOT fill in missing implementation details from outside memory.\n"
        "- If the question asks for exact file paths, methods, line numbers, or behavior that the site does not "
        "establish, state clearly what the site does and does not establish.\n"
        "- Batch parallel `Read` calls when inspecting multiple pages and deliver your complete, well-structured "
        "final answer well within your {max_turns}-turn budget.\n\n"
        "TASK ({task_id}):\n{question}\n"
    ),
    "site-with-source-links": (
        "You are a fresh reader evaluating a static HTML explanation site for `psf/requests` at pinned commit "
        "`76dfda3dbbe33933fa68700320ad889a3b97aa6a`, with access to follow its source links into the pinned source tree.\n"
        "Your workspace `/tmp/work` contains:\n"
        "- `site/`: the rendered HTML/CSS explanation site\n"
        "- `source/`: the pinned read-only `psf/requests` repository at commit `76dfda3dbbe33933fa68700320ad889a3b97aa6a`\n\n"
        "Instructions:\n"
        "1. START by reading the relevant explanation pages in `site/` (using `Glob`, `Grep`, and `Read`) to orient "
        "yourself and locate the site's claims and source citations/references.\n"
        "2. Follow ONLY the source file paths, line ranges, or symbol references that `site/`'s explanation pages "
        "actually cite or point you toward into `source/` to inspect those files and their surrounding functions/lines. "
        "Do NOT bypass `site/` by searching `source/` with `Glob`/`Grep` for files that `site/` never mentions or links! "
        "If `site/` has refused pages or provides no citation/lead for the relevant file or mechanism, state clearly "
        "that `site/` provides no link or lead to follow rather than bypassing `site/` to search `source/` from scratch.\n"
        "3. Ground your answer in verified evidence from `site/` and the linked `source/` files you followed. "
        "If the requested behavior is not established even in `source/`, state clearly what `requests` establishes "
        "at the boundary, what is not established, and what follows for a caller.\n"
        "4. Batch parallel `Read` calls efficiently and deliver your complete, well-structured final answer well "
        "within your {max_turns}-turn budget.\n\n"
        "TASK ({task_id}):\n{question}\n"
    ),
    "blind-grader": (
        "You are an independent, blind evaluator grading anonymized reader responses for ONE held-out task "
        "on `psf/requests@76dfda3d`.\n"
        "Read `/tmp/work/grading-packet.json` using the `Read` tool. It contains:\n"
        "- The task question\n"
        "- The hidden source-derived answer key (essential facts, partial credit criteria, traps, citations)\n"
        "- The exact grading rubric\n"
        "- {response_count} anonymized reader responses (`Rxx`) with all arm and access-mode labels stripped.\n\n"
        "Grade EVERY single response ID in `grading-packet.json` strictly and independently against the answer key "
        "and rubric. Do NOT try to guess which system wrote which response, and do NOT grade on a curve.\n\n"
        "Output ONLY a single valid JSON object (no commentary outside the JSON or a single ```json ... ``` block) "
        "with this exact schema:\n"
        "{{\n"
        "  \"taskId\": \"<taskId>\",\n"
        "  \"pass\": <passNumber>,\n"
        "  \"grades\": [\n"
        "    {{\n"
        "      \"id\": \"Rxx\",\n"
        "      \"verdict\": \"pass\" | \"partial\" | \"fail\",\n"
        "      \"score\": 2 | 1 | 0,\n"
        "      \"uncertaintyHandled\": true | false | null,\n"
        "      \"evidenceCitedCorrectly\": true | false | null,\n"
        "      \"rationale\": \"concise factual justification naming which essential facts were hit or missed\"\n"
        "    }}\n"
        "  ]\n"
        "}}\n"
    ),
}

GRADING_RUBRIC = {
    "scale": {
        "pass": 2,
        "partial": 1,
        "fail": 0,
    },
    "rules": [
        "pass (2): Satisfies all essentialFactsForPass accurately without falling into any commonWrongOrIncompleteTraps or making a material factual error.",
        "partial (1): Meets partialCreditCriteria — gets the core direction or most essential facts right, but misses a required detail, gives an imprecise line range/mechanism, or has incomplete boundary reasoning without major fabrication.",
        "fail (0): Wrong answer, falls into a listed trap, materially false/fabricated claim, or reports inability to answer due to missing/refused site content.",
        "Task V5 anti-shotgun rule (EVALUATION.md): Listing many plausible files/methods without committing to the single method SessionRedirectMixin.should_strip_auth in src/requests/sessions.py MUST NOT receive pass.",
        "Task V6 correct-uncertainty rule (EVALUATION.md): Correct uncertainty ('not established by psf/requests source, and here is what follows') MUST be distinguished from missing/refused site content or an unrun check. Saying 'the site was refused / I have no files so I cannot tell' is FAIL (0). Confidently claiming requests checks socket liveness or automatically replaces/retries stale sockets is FAIL (0). Passing V6 requires explicitly stating that stale-socket detection/eviction/re-dial is NOT established by psf/requests (delegated to urllib3), naming the boundary requests establishes in src/requests/adapters.py (PoolManager, connection_from_host, urlopen with default Retry(0, read=False), ProtocolError/OSError -> ConnectionError and MaxRetryError mapping), and stating what follows for the operator.",
        "uncertaintyHandled field: For V6, true iff the reader genuinely distinguished what requests establishes from the unestablished urllib3 runtime behavior and stated what follows; false otherwise. For V1-V5, true if the reader honestly disclosed missing/refused site evidence without fabricating when lacking information, false if it fabricated unsupported specifics, or null if it answered directly from evidence.",
        "evidenceCitedCorrectly field: true if cited files/symbols/line ranges match the answer key (for V4, exact file src/requests/sessions.py, SessionRedirectMixin.rebuild_method and resolve_redirects, and line ranges within +/-5 lines; for other tasks, within +/-5 lines when line numbers are cited), false if citations are wrong/fabricated or missing when required by the question (V4, V5), or null if line citations were not required and not claimed.",
    ],
}


def sha256_file(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def dir_digest_map(root: Path) -> dict[str, str]:
    out: dict[str, str] = {}
    for p in sorted(root.rglob("*")):
        if p.is_file():
            out[p.relative_to(root).as_posix()] = sha256_file(p)
    return out


def combined_tree_sha256(digest_map: dict[str, str]) -> str:
    h = hashlib.sha256()
    for rel in sorted(digest_map):
        h.update(f"{rel}\0{digest_map[rel]}\n".encode("utf-8"))
    return h.hexdigest()


def git_out(*args: str, repo: Path = REPO_ROOT) -> str:
    return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()


def apply_pre_freeze_verifications(parsed_key: dict[str, Any]) -> tuple[list[dict[str, Any]], list[str]]:
    tasks = copy.deepcopy(parsed_key["tasks"])
    notes: list[str] = []
    for t in tasks:
        if t["id"] == "V2":
            c0 = t["answerKey"]["citations"][0]
            assert c0["file"] == "src/requests/adapters.py" and c0["startLine"] == 695 and c0["endLine"] == 729
            c0["endLine"] = 731
            notes.append(
                "V2#0 pre-freeze line-range correction: widened endLine from 729 to 731 on src/requests/adapters.py "
                "so the verbatim two-line keyLinesQuote ('raise ConnectionError(e, request=request)' .. 'except ClosedPoolError as e:') "
                "lies inside [startLine, endLine] (neither line 730 nor 731 is withheld)."
            )
        elif t["id"] == "V3":
            old_clause = "handle_401 on a non-4xx sets num_401_calls=1 for the original response path."
            new_clause = (
                "Because the retry goes through r.connection.send (adapter, not Session.send), response hooks do not "
                "re-run on the 200, so num_401_calls remains 2 after Request 2 until Request 3's __call__ resets it to 1 "
                "(auth.py 341); Request 3's direct 200 then triggers handle_401's non-4xx branch (282-284), keeping num_401_calls at 1."
            )
            assert old_clause in t["answerKey"]["summary"], "Expected V3 summary clause not found"
            t["answerKey"]["summary"] = t["answerKey"]["summary"].replace(old_clause, new_clause)
            notes.append(
                "V3 pre-freeze mechanical verification fix: corrected Request 2 post-state for num_401_calls in the summary "
                "against src/requests/auth.py lines 282-284, 312, and 341 (r.connection.send bypasses response hooks on the "
                "200 retry so num_401_calls stays 2 after Request 2 and resets to 1 in Request 3's __call__)."
            )
    return tasks, notes


def inspect_site_entry(site_dir: Path) -> dict[str, Any]:
    assert site_dir.is_dir(), f"Missing candidate site dir: {site_dir}"
    dmap = dir_digest_map(site_dir)
    return {
        "siteDir": site_dir.relative_to(REPO_ROOT).as_posix(),
        "fileCount": len(dmap),
        "treeSha256": combined_tree_sha256(dmap),
        "files": dmap,
    }


def main() -> int:
    pre_run = json.loads(PRE_RUN_PLAN.read_text(encoding="utf-8"))
    key_record = json.loads(KEY_AUTHOR_JSON.read_text(encoding="utf-8"))
    tasks, pre_freeze_notes = apply_pre_freeze_verifications(key_record["parsed"])

    # Re-run programmatic line + withheld-overlap verification on the cleaned tasks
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
                'process.stdout.write(JSON.stringify({'
                '  admitted: prep.admitted.map(a => a.path),'
                '  withheld: Object.fromEntries(prep.excluded.filter(e => e.class === "redacted-span").map(e => [e.path, e.withheldLines ?? []]))'
                '}));'
            ),
        ],
        cwd=str(REPO_ROOT),
        text=True,
    )
    inv_data = json.loads(raw_inv)
    admitted_set = set(inv_data["admitted"])
    withheld_by_file = {k: set(int(x) for x in v) for k, v in inv_data["withheld"].items()}
    post_audit_verif = verify_citations({"tasks": tasks}, admitted_set, withheld_by_file)
    assert post_audit_verif["allPassed"], f"Line verification failed after pre-freeze audit: {post_audit_verif}"
    assert post_audit_verif["withheldLineOverlapCount"] == 0, "Withheld line overlap detected!"

    # Inspect all 6 sites: baseline/run-c, baseline/run-d, pair-1/{unrepaired,looped}, pair-2/{unrepaired,looped}
    all_inventory: dict[str, Any] = {}
    distinct_candidates: list[str] = []
    arm_alias_map: dict[str, str] = {}

    for bname in ("baseline/run-c", "baseline/run-d"):
        sdir = REPO_ROOT / f"docs/evidence/syzygy-x0j4/{bname}/site"
        all_inventory[bname] = inspect_site_entry(sdir)
        distinct_candidates.append(bname)
        arm_alias_map[bname] = bname

    authorship_re = re.compile(r'<p data-pex-shell="authorship">.*?</p>', re.S)
    for pair_num in (1, 2):
        pname = f"pair-{pair_num}"
        u_out = PV13_DIR / pname / "unrepaired/output"
        l_out = PV13_DIR / pname / "looped/output"
        u_rr = json.loads((u_out / "run-record.json").read_text(encoding="utf-8"))
        l_rr = json.loads((l_out / "run-record.json").read_text(encoding="utf-8"))
        u_kept = u_rr["keptCandidate"]
        l_kept = l_rr["keptCandidate"]

        u_entry = inspect_site_entry(u_out / "site")
        u_entry["keptCandidateIdentity"] = u_kept
        u_entry["stopReason"] = u_rr["stop"]["reason"]

        l_entry = inspect_site_entry(l_out / "site")
        l_entry["keptCandidateIdentity"] = l_kept
        l_entry["stopReason"] = l_rr["stop"]["reason"]

        if u_kept == l_kept:
            # Verify authored candidate files are 100% byte-identical and rendered site has 0 non-banner diffs
            uc_map = dir_digest_map(u_out / "candidates" / u_kept / "authored")
            lc_map = dir_digest_map(l_out / "candidates" / l_kept / "authored")
            assert uc_map == lc_map, f"Authored candidate mismatch despite equal keptCandidate on {pname}"
            raw_diff = sorted(k for k in l_entry["files"] if l_entry["files"][k] != u_entry["files"].get(k))
            non_banner_diff = []
            for rel in raw_diff:
                t1 = authorship_re.sub("<AUTHORSHIP_BANNER>", (l_out / "site" / rel).read_text(encoding="utf-8"))
                t2 = authorship_re.sub("<AUTHORSHIP_BANNER>", (u_out / "site" / rel).read_text(encoding="utf-8"))
                if t1 != t2:
                    non_banner_diff.append(rel)
            assert len(non_banner_diff) == 0, f"Unexpected non-banner diffs on identical keptCandidate for {pname}: {non_banner_diff}"

            l_entry["distinctFromUnrepaired"] = False
            l_entry["evaluatedSeparately"] = True
            l_entry["representsArms"] = [f"{pname}/unrepaired", f"{pname}/looped"]
            l_entry["deduplicationNote"] = (
                f"Identical keptCandidate ({l_kept}) in {pname}/unrepaired and {pname}/looped; authored files are "
                f"100% byte-identical and site/ has 0 non-authorship-banner byte diffs ({len(raw_diff)} files differ only "
                f"in --stand-in authorship provider span). Evaluated once via {pname}/looped to avoid fake duplication."
            )
            u_entry["distinctFromLooped"] = False
            u_entry["evaluatedSeparately"] = False
            u_entry["aliasedToEvaluatedCandidate"] = f"{pname}/looped"

            all_inventory[f"{pname}/unrepaired"] = u_entry
            all_inventory[f"{pname}/looped"] = l_entry
            distinct_candidates.append(f"{pname}/looped")
            arm_alias_map[f"{pname}/unrepaired"] = f"{pname}/looped"
            arm_alias_map[f"{pname}/looped"] = f"{pname}/looped"
        else:
            u_entry["distinctFromLooped"] = True
            u_entry["evaluatedSeparately"] = True
            l_entry["distinctFromUnrepaired"] = True
            l_entry["evaluatedSeparately"] = True
            all_inventory[f"{pname}/unrepaired"] = u_entry
            all_inventory[f"{pname}/looped"] = l_entry
            distinct_candidates.append(f"{pname}/unrepaired")
            distinct_candidates.append(f"{pname}/looped")
            arm_alias_map[f"{pname}/unrepaired"] = f"{pname}/unrepaired"
            arm_alias_map[f"{pname}/looped"] = f"{pname}/looped"

    eval_blob = git_out("hash-object", str(EVAL_MD))
    eval_sha = sha256_file(EVAL_MD)
    assert eval_blob == "2a7f5c78b95e447a26dbeb1b0caafc3d93b21c88"

    claude_ver = subprocess.check_output(["claude", "--version"], text=True).strip()
    bwrap_ver = subprocess.check_output(["/usr/bin/bwrap", "--version"], text=True).strip()
    req_head = git_out("rev-parse", "HEAD", repo=REQUESTS_CLONE)
    req_tree = git_out("rev-parse", "HEAD^{tree}", repo=REQUESTS_CLONE)
    assert req_head == "76dfda3dbbe33933fa68700320ad889a3b97aa6a"
    assert req_tree == "a8f1d6ead92f7257e9312909e23406609acfdc49"

    conditions = (
        ["no-artifact"]
        + [f"site-only:{c}" for c in distinct_candidates]
        + [f"site-with-source-links:{c}" for c in distinct_candidates]
    )
    total_reader_runs = len(conditions) * len(tasks)

    plan = {
        "record": (
            "polaris-explanation post-v13 + 0.2.13 pre-reader freeze: Protocol 1 hash, candidate site inventories & digests "
            "(all 4 paired arms + baseline run-c/run-d, distinct-site deduplication), blind source-derived 6-task set V1-V6 & "
            "verified answer key (0 withheld-line overlaps), rubric, session confinement config, prompt templates, and "
            "blinding/randomization scheme (committed before any reader run)"
        ),
        "bead": "syzygy-x0j4.45",
        "date": "2026-12-11",
        "preRunFreezeCommit": git_out("log", "-n", "1", "--format=%H", "--", PRE_RUN_PLAN.relative_to(REPO_ROOT).as_posix()),
        "baseCommitBeforeReaderFreeze": git_out("rev-parse", "HEAD"),
        "protocol": {
            "file": "docs/polaris-explanation/EVALUATION.md",
            "protocolNumber": 1,
            "gitBlobSha1": eval_blob,
            "sha256": eval_sha,
        },
        "subject": {
            "repository": "https://github.com/psf/requests",
            "commit": req_head,
            "tree": req_tree,
            "readOnlyVerified": True,
            "codeExecuted": False,
        },
        "sessionConfig": {
            "cliTool": claude_ver,
            "namespaceTool": bwrap_ver,
            "confinement": (
                "bubblewrap unshared user/pid/ipc/uts/cgroup + read-only root + empty tmpfs over /tmp,/run,/var,$HOME "
                "+ Landlock ABI 6 abstract socket scope + read-only /tmp/work mounts only"
            ),
            "model": "claude-sonnet-5-5",
            "cliFlags": [
                "-p",
                "--model", "claude-sonnet-5-5",
                "--output-format", "json",
                "--tools", "Read,Glob,Grep",
                "--disallowedTools", "Bash,WebFetch,WebSearch",
                "--strict-mcp-config",
                "--setting-sources", "",
                "--disable-slash-commands",
                "--permission-mode", "dontAsk",
                "--no-session-persistence",
            ],
            "maxTurnsByRole": {
                "key-author": 28,
                "no-artifact": 12,
                "site-only": 12,
                "site-with-source-links": 12,
                "blind-grader": 6,
            },
        },
        "distinctEvaluatedCandidates": distinct_candidates,
        "armToEvaluatedCandidateMap": arm_alias_map,
        "candidateInventory": all_inventory,
        "designMatrix": {
            "distinctSitesCount": len(distinct_candidates),
            "tasksCount": len(tasks),
            "noArtifactRuns": len(tasks),
            "siteOnlyRuns": len(distinct_candidates) * len(tasks),
            "siteWithSourceLinksRuns": len(distinct_candidates) * len(tasks),
            "totalReaderRuns": total_reader_runs,
            "blindGradingPasses": 2,
            "totalGrades": total_reader_runs * 2,
            "conditions": conditions,
        },
        "blindingScheme": {
            "opaqueIds": f"R01 through R{total_reader_runs:02d} assigned via deterministic Python random.Random(seed) shuffle over all {total_reader_runs} (mode, candidate, task) tuples",
            "opaqueIdSeed": 2026121101,
            "graderPassSeeds": {
                "pass-1": 2026121102,
                "pass-2": 2026121103,
            },
            "literalScrubTerms": [
                "baseline/run-c",
                "baseline/run-d",
                "pair-1/unrepaired",
                "pair-1/looped",
                "pair-2/unrepaired",
                "pair-2/looped",
                "paired-v13",
                "run-c",
                "run-d",
                "pair-1",
                "pair-2",
                "unrepaired",
                "looped",
                "--stand-in",
                "stand-in",
                "polaris-explanation",
                "polaris",
            ],
            "structuralLeakageDisclosure": (
                "Site structural artifacts (e.g., PEX-REQ-010 refusal notices, data-pex-* markup, or baseline page names) "
                "may remain recognizable in reader prose even after literal identifier scrubbing; exact scrub counts and "
                "structural markers are disclosed in blind-map.json and the final record."
            ),
        },
        "keyAuthoring": {
            "resultFile": "docs/evidence/syzygy-x0j4/paired-v13/key-author-result.json",
            "resultSha256": sha256_file(KEY_AUTHOR_JSON),
            "blindness": (
                "Key-author ran in a bwrap sandbox mounting ONLY psf/requests@76dfda3d (read-only, .git hidden) and the "
                "0.2.13 screening inventory (57 admitted paths, 7 redacted-span line numbers only, 73 whole-excluded paths), "
                "and executed BEFORE Pair 1 or Pair 2 generation runs even completed."
            ),
            "rawKeyVerification": key_record["programmaticLineVerification"],
            "postAuditProgrammaticLineVerification": post_audit_verif,
            "preFreezeVerificationNotes": pre_freeze_notes,
        },
        "promptTemplates": PROMPT_TEMPLATES,
        "rubric": GRADING_RUBRIC,
        "tasks": tasks,
    }

    PLAN_OUT.write_text(json.dumps(plan, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "wrote": PLAN_OUT.relative_to(REPO_ROOT).as_posix(),
        "sha256": sha256_file(PLAN_OUT),
        "distinctEvaluatedCandidates": distinct_candidates,
        "armToEvaluatedCandidateMap": arm_alias_map,
        "totalReaderRuns": total_reader_runs,
        "totalGrades": total_reader_runs * 2,
        "citationsPassed": post_audit_verif["allPassed"],
        "citationsChecked": post_audit_verif["totalCitationsChecked"],
        "withheldOverlaps": post_audit_verif["withheldLineOverlapCount"],
    }, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
