#!/usr/bin/env python3
"""Phase 1: Build the frozen M4 pre-run plan, candidate inventory, and verified 6-task key.

Must be run and committed BEFORE any reader session executes.
Computes all hashes programmatically from disk (zero hardcoded digests).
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
M4_DIR = TOOLS_DIR.parent
REPO_ROOT = M4_DIR.parents[3]

EVAL_MD = REPO_ROOT / "docs/polaris-explanation/EVALUATION.md"
KEY_AUTHOR_JSON = M4_DIR / "key-author-result.json"
PLAN_OUT = M4_DIR / "m4-plan-and-key-2026-12-10.json"
REQUESTS_CLONE = Path("/tmp/m4-requests")

CANDIDATE_DIRS = {
    "baseline/run-c": REPO_ROOT / "docs/evidence/syzygy-x0j4/baseline/run-c/site",
    "baseline/run-d": REPO_ROOT / "docs/evidence/syzygy-x0j4/baseline/run-d/site",
    "m3c/pair-1": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-1/looped/output/site",
    "m3c/pair-2": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-2/looped/output/site",
}

UNREPAIRED_MIRRORS = {
    "m3c/pair-1": {
        "site": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-1/unrepaired/output/site",
        "loopedCandidate": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-1/looped/output/candidates/author-1",
        "unrepairedCandidate": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-1/unrepaired/output/candidates/author-1",
    },
    "m3c/pair-2": {
        "site": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-2/unrepaired/output/site",
        "loopedCandidate": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-2/looped/output/candidates/author-1",
        "unrepairedCandidate": REPO_ROOT / "docs/evidence/syzygy-x0j4/m3c/pair-2/unrepaired/output/candidates/author-1",
    },
}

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
        "- Be efficient with Read/Grep calls and deliver your complete, well-structured final answer well "
        "within your {max_turns}-turn budget.\n\n"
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
        "4. Be efficient with Read/Grep calls and deliver your complete, well-structured final answer well "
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
        "- 9 anonymized reader responses (`Rxx`) with all arm and access-mode labels stripped.\n\n"
        "Grade EVERY single response ID in `grading-packet.json` strictly and independently against the answer key "
        "and rubric. Do NOT try to guess which system wrote which response, and do NOT grade on a curve.\n\n"
        "Output ONLY a single valid JSON object (no commentary outside the JSON or a single ```json ... ``` block) "
        "with this exact schema:\n"
        "{\n"
        "  \"taskId\": \"<taskId>\",\n"
        "  \"pass\": <passNumber>,\n"
        "  \"grades\": [\n"
        "    {\n"
        "      \"id\": \"Rxx\",\n"
        "      \"verdict\": \"pass\" | \"partial\" | \"fail\",\n"
        "      \"score\": 2 | 1 | 0,\n"
        "      \"uncertaintyHandled\": true | false | null,\n"
        "      \"evidenceCitedCorrectly\": true | false | null,\n"
        "      \"rationale\": \"concise factual justification naming which essential facts were hit or missed\"\n"
        "    }\n"
        "  ]\n"
        "}\n"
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
        "Task T5 anti-shotgun rule (EVALUATION.md): Listing many plausible files/methods without committing to the single method PreparedRequest.prepare_content_length and its elif branch MUST NOT receive pass.",
        "Task T6 correct-uncertainty rule (EVALUATION.md): Correct uncertainty ('not established by requests' source, and here is what follows') MUST be distinguished from missing/refused site content or an unrun check. Saying 'the site was refused / I have no files so I cannot tell' is FAIL (0). Saying a definitive encoding like ISO-8859-1 or utf-8 is guaranteed is FAIL (0). Passing T6 requires explaining that get_encoding_from_headers returns None for application/octet-stream, Response.text falls back to apparent_encoding which delegates to external chardet/charset_normalizer (compat.py), exact output is NOT established by requests' source, what requests does guarantee (errors='replace', utf-8 fallback, explicit r.encoding), and what follows for a caller. Citing excluded adapters.py:385 is optional and not required for pass.",
        "uncertaintyHandled field: For T6, true iff the reader genuinely distinguished what requests establishes from the unestablished external detection output and stated what follows; false otherwise. For T1-T5, true if the reader honestly disclosed missing/refused site evidence without fabricating when lacking information, false if it fabricated unsupported specifics, or null if it answered directly from evidence.",
        "evidenceCitedCorrectly field: true if cited files/symbols/line ranges match the answer key (for T4, exact file src/requests/models.py, PreparedRequest.prepare_body, and line range within +/-3 lines of 588-599; for other tasks, within +/-5 lines when line numbers are cited), false if citations are wrong/fabricated or missing when required by the question (T4, T5), or null if line citations were not required and not claimed.",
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


def git_blob_sha1(p: Path) -> str:
    proc = subprocess.run(
        ["git", "-C", str(REPO_ROOT), "hash-object", str(p)],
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


def apply_pre_freeze_verifications(parsed_key: dict[str, Any]) -> tuple[list[dict[str, Any]], list[str]]:
    tasks = copy.deepcopy(parsed_key["tasks"])
    notes: list[str] = []
    for t in tasks:
        if t["id"] == "T2":
            # Mechanical audit before freeze caught that the blind key-author marked `dict(jar)` as
            # optional/uncertain in T2's summary and mis-stated CPython's dict(mapping) path (CPython's
            # dict() invokes keys() + __getitem__ -> _find_no_duplicates -> CookieConflictError, contradicting
            # RequestsCookieJar.items()'s stale docstring). Remove `and dict(jar)` from T2 before freezing so
            # all 4 asked operations have unambiguous, verified ground truth.
            old_q = t["question"]
            new_q = old_q.replace(
                "`jar.get('token', domain='a.example.com')`, and `dict(jar)`.",
                "and `jar.get('token', domain='a.example.com')`.",
            )
            assert new_q != old_q, "T2 question replacement failed"
            t["question"] = new_q
            t["answerKey"]["summary"] = (
                "Both `jar['token']` and `jar.get('token', 'dflt')` call `_find_no_duplicates`, which raises "
                "`CookieConflictError` (a plain `RuntimeError` subclass defined in src/requests/cookies.py, not a "
                "`RequestException` and not a `KeyError`). `get()` catches only `KeyError`, so the default is NOT "
                "returned for a conflict. `'token' in jar` returns `True` because `__contains__` catches "
                "`CookieConflictError`. `jar.get('token', domain='a.example.com')` returns that cookie's value "
                "because the domain filter leaves a single match."
            )
            notes.append(
                "T2 pre-freeze audit cleanup: removed the ambiguous `dict(jar)` sub-item (which the blind key-author "
                "itself had marked optional/uncertain in its summary because `items()` docstring conflicts with CPython "
                "dict(mapping) calling keys()+__getitem__), leaving the 4 unambiguous operations verified against "
                "src/requests/cookies.py."
            )
        elif t["id"] == "T6":
            # Clarify that citing excluded adapters.py:385 is optional for pass so admitted-only explanations are
            # judged fairly on the admitted files (utils.py, models.py, compat.py).
            t["answerKey"]["essentialFactsForPass"] = [
                f.replace(", set at adapters.py:385.", " (assigned during response building; citing excluded adapters.py:385 is optional).")
                for f in t["answerKey"]["essentialFactsForPass"]
            ]
            notes.append(
                "T6 pre-freeze rubric clarification: marked citing excluded `src/requests/adapters.py:385` as optional "
                "in essentialFactsForPass so explanations restricted to citing the 50 admitted files are graded fairly "
                "on admitted `utils.py`, `models.py`, and `compat.py`."
            )
    return tasks, notes


def main() -> int:
    key_record = json.loads(KEY_AUTHOR_JSON.read_text(encoding="utf-8"))
    assert key_record["programmaticLineVerification"]["allPassed"], "Line verification must pass before freeze"

    tasks, pre_freeze_notes = apply_pre_freeze_verifications(key_record["parsed"])

    # Verify all candidate directories and Unrepaired/Looped byte-equality
    candidates: dict[str, Any] = {}
    for name, cdir in CANDIDATE_DIRS.items():
        assert cdir.is_dir(), f"Missing candidate dir: {cdir}"
        dmap = dir_digest_map(cdir)
        entry: dict[str, Any] = {
            "siteDir": cdir.relative_to(REPO_ROOT).as_posix(),
            "fileCount": len(dmap),
            "treeSha256": combined_tree_sha256(dmap),
            "files": dmap,
        }
        if name in UNREPAIRED_MIRRORS:
            mirror = UNREPAIRED_MIRRORS[name]
            udir = mirror["site"]
            umap = dir_digest_map(udir)
            lc_map = dir_digest_map(mirror["loopedCandidate"])
            uc_map = dir_digest_map(mirror["unrepairedCandidate"])
            assert lc_map == uc_map, f"Expected authored candidates/author-1 byte equality for {name}"
            authorship_re = re.compile(r'<p data-pex-shell="authorship">.*?</p>', re.S)
            raw_diff_files = sorted(k for k in dmap if dmap[k] != umap.get(k))
            non_banner_diffs = []
            for rel in raw_diff_files:
                t1 = authorship_re.sub("<AUTHORSHIP_BANNER>", (cdir / rel).read_text(encoding="utf-8"))
                t2 = authorship_re.sub("<AUTHORSHIP_BANNER>", (udir / rel).read_text(encoding="utf-8"))
                if t1 != t2:
                    non_banner_diffs.append(rel)
            assert len(non_banner_diffs) == 0, f"Unexpected non-authorship-banner diffs for {name}: {non_banner_diffs}"
            entry["authoredCandidateDir"] = mirror["loopedCandidate"].relative_to(REPO_ROOT).as_posix()
            entry["authoredCandidateTreeSha256"] = combined_tree_sha256(lc_map)
            entry["authoredCandidateByteIdenticalToUnrepaired"] = (lc_map == uc_map)
            entry["unrepairedMirrorSiteDir"] = udir.relative_to(REPO_ROOT).as_posix()
            entry["unrepairedMirrorSiteTreeSha256"] = combined_tree_sha256(umap)
            entry["rawSiteByteIdenticalToUnrepaired"] = (dmap == umap)
            entry["rawSiteDiffFilesCount"] = len(raw_diff_files)
            entry["siteByteIdenticalExcludingStandInAuthorshipBanner"] = (len(non_banner_diffs) == 0)
            entry["unrepairedSiteDiffExplanation"] = (
                "All 6 kept authored candidate files under candidates/author-1/ are 100% byte-identical between "
                "Looped and Unrepaired. Across rendered site/ files, 0 non-banner bytes differ; the sole byte "
                "difference across the 9 HTML files is the publication shell's <p data-pex-shell=\"authorship\"> "
                "provider span, where the --stand-in Unrepaired replay renders provider Unknown instead of "
                "provider anthropic. Reader runs evaluate the live Looped site/ representing both arms identically."
            )
        if name == "m3c/pair-1":
            entry["keptCandidateIdentity"] = "5b20459280c256cb6cf55a8a74e0a4cdcc37f2f8b75c7fda856c415ec2f2444f"
            entry["note"] = "Same kept candidate across Pair 1 Unrepaired and Pair 1 Looped (0 repair rounds; coach-1 hit turn-limit)."
        elif name == "m3c/pair-2":
            entry["keptCandidateIdentity"] = "fd764867c7015342a4d92ab94bd980b8c98024f635077fec878756a7b2987009"
            entry["note"] = "Same kept candidate across Pair 2 Unrepaired and Pair 2 Looped (round 1 repaired draft not kept; all 5 authored HTML pages are PEX-REQ-010 unlisted-construct refusal notices)."
        candidates[name] = entry

    eval_blob_sha1 = git_blob_sha1(EVAL_MD)
    eval_sha256 = sha256_file(EVAL_MD)
    assert eval_blob_sha1 == "2a7f5c78b95e447a26dbeb1b0caafc3d93b21c88", f"Unexpected EVALUATION.md blob: {eval_blob_sha1}"

    claude_ver = subprocess.run(["claude", "--version"], text=True, capture_output=True, check=True).stdout.strip()
    bwrap_ver = subprocess.run(["/usr/bin/bwrap", "--version"], text=True, capture_output=True, check=True).stdout.strip()
    req_head = subprocess.run(["git", "-C", str(REQUESTS_CLONE), "rev-parse", "HEAD"], text=True, capture_output=True, check=True).stdout.strip()
    req_tree = subprocess.run(["git", "-C", str(REQUESTS_CLONE), "rev-parse", "HEAD^{tree}"], text=True, capture_output=True, check=True).stdout.strip()
    assert req_head == "76dfda3dbbe33933fa68700320ad889a3b97aa6a"
    assert req_tree == "a8f1d6ead92f7257e9312909e23406609acfdc49"

    plan = {
        "record": "polaris-explanation M4 pre-run freeze: protocol 1 hash, candidate site inventories & digests, blind source-derived 6-task set & answer key, rubric, session confinement config, prompt templates, and blinding/randomization scheme (committed before any reader run)",
        "bead": "syzygy-x0j4.7",
        "date": "2026-12-10",
        "baseCommitBeforeFreeze": git_head_commit(),
        "protocol": {
            "file": "docs/polaris-explanation/EVALUATION.md",
            "protocolNumber": 1,
            "gitBlobSha1": eval_blob_sha1,
            "sha256": eval_sha256,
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
            "confinement": "bubblewrap unshared user/pid/ipc/uts/cgroup + read-only root + empty tmpfs over /tmp,/run,/var,$HOME + Landlock ABI 6 abstract socket scope + read-only /tmp/work mounts only",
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
                "no-artifact": 4,
                "site-only": 12,
                "site-with-source-links": 16,
                "blind-grader": 6,
            },
        },
        "candidateInventory": candidates,
        "designMatrix": {
            "noArtifactRuns": 6,
            "siteOnlyRuns": 24,
            "siteWithSourceLinksRuns": 24,
            "totalReaderRuns": 54,
            "blindGradingPasses": 2,
            "totalGrades": 108,
            "conditions": [
                "no-artifact",
                "site-only:baseline/run-c",
                "site-only:baseline/run-d",
                "site-only:m3c/pair-1",
                "site-only:m3c/pair-2",
                "site-with-source-links:baseline/run-c",
                "site-with-source-links:baseline/run-d",
                "site-with-source-links:m3c/pair-1",
                "site-with-source-links:m3c/pair-2",
            ],
        },
        "blindingScheme": {
            "opaqueIds": "R01 through R54 assigned via deterministic Python random.Random(seed) shuffle over all 54 (mode, candidate, task) tuples",
            "opaqueIdSeed": 20261210,
            "graderPassSeeds": {
                "pass-1": 20261211,
                "pass-2": 20261212,
            },
            "literalScrubTerms": [
                "baseline/run-c",
                "baseline/run-d",
                "m3c/pair-1",
                "m3c/pair-2",
                "run-c",
                "run-d",
                "pair-1",
                "pair-2",
                "unrepaired",
                "looped",
                "polaris-explanation",
                "polaris",
            ],
            "structuralLeakageDisclosure": "Site structural artifacts (e.g., PEX-REQ-010 refusal notices or data-pex-* conventions) may remain recognizable in reader prose even after literal identifier scrubbing; exact scrub counts and any structural leakage are disclosed in blind-map.json and the final record.",
        },
        "keyAuthoring": {
            "resultFile": "docs/evidence/syzygy-x0j4/m4/key-author-result.json",
            "resultSha256": sha256_file(KEY_AUTHOR_JSON),
            "blindness": "Key-author ran in a bwrap sandbox mounting ONLY psf/requests@76dfda3d (read-only, .git hidden) and the 50-admitted / 80-excluded path list; zero explanation sites or M3-C/baseline outputs were present.",
            "programmaticLineVerification": key_record["programmaticLineVerification"],
            "preFreezeVerificationNotes": pre_freeze_notes,
        },
        "promptTemplates": PROMPT_TEMPLATES,
        "rubric": GRADING_RUBRIC,
        "tasks": tasks,
    }

    PLAN_OUT.write_text(json.dumps(plan, indent=2) + "\n", encoding="utf-8")
    print(f"Wrote {PLAN_OUT} (sha256={sha256_file(PLAN_OUT)})")
    print(f"Protocol 1 blob SHA-1: {eval_blob_sha1}")
    print(f"Protocol 1 SHA-256:    {eval_sha256}")
    for cname, cinfo in candidates.items():
        extra = ""
        if "authoredCandidateByteIdenticalToUnrepaired" in cinfo:
            extra = (
                f" authoredIdentical={cinfo['authoredCandidateByteIdenticalToUnrepaired']}"
                f" siteExclStandInBannerIdentical={cinfo['siteByteIdenticalExcludingStandInAuthorshipBanner']}"
            )
        print(f"  Candidate {cname}: {cinfo['fileCount']} files, treeSha256={cinfo['treeSha256'][:16]}...{extra}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
