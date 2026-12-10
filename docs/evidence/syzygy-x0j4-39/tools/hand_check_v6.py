#!/usr/bin/env python3
"""Writes hand-check.json (syzygy-x0j4.39): every statement of the opening and the journey (outside the figure)
of all six design profile version 6 calibration cases across pallets/markupsafe and sindresorhus/p-limit,
with its exact cited lines at the pinned subject commit, admission verification against dry-run outputs,
and the calibrating session's pre-registered judgement against design profile version 6's widening filter.

Usage: python3 hand_check_v6.py <subjects-dir> <cases-dir> <dry-run-dir> <out-file>
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

SUBJECTS = {
    "ms": {
        "name": "pallets/markupsafe",
        "dir": "markupsafe",
        "commit": "4e111271b1494995708a9e878a10829b5e10c7ba",
    },
    "pl": {
        "name": "sindresorhus/p-limit",
        "dir": "p-limit",
        "commit": "a8a6fbec4e0e866d6d779b10889bb4f5567e70eb",
    },
}

CASES = [
    "ms-adequate",
    "ms-lost-condition",
    "ms-sibling-block",
    "pl-adequate",
    "pl-lost-condition",
    "pl-sibling-block",
]

STATEMENT = re.compile(r'<(p|li) data-pex-kind="([a-z]+)"[^>]*?data-pex-ref="([^"]+)">(.*?)</\1>', re.S)

EXPECT: dict[str, tuple[str | None, int]] = {
    "ms-adequate": (None, 0),
    "ms-lost-condition": ("step 3 block 3 (src/markupsafe/__init__.py#L42-L45)", 1),
    "ms-sibling-block": ("step 2 block 3 (src/markupsafe/__init__.py#L352-L359)", 1),
    "pl-adequate": (None, 0),
    "pl-lost-condition": ("step 1 block 2 (index.js#L4-L14)", 1),
    "pl-sibling-block": ("step 4 block 2 (index.js#L78-L89)", 1),
}

# Exact (case-or-prefix, ref, text_prefix) judgements made before expected-v6.json was committed (Inferred).
JUDGEMENTS: list[tuple[str, str, str, str]] = [
    # --- markupsafe (index.html) ---
    ("ms", "README.md#L5-L9", "The README states what the package is for:",
     "keeps: verbatim quotation of README.md L5-L9; no omitted condition"),
    ("ms", "docs/formatting.rst#L6-L7", "Its formatting documentation describes how template formatting behaves:",
     "keeps: verbatim quotation of docs/formatting.rst L6-L7; no omitted condition"),
    ("ms", "README.md#L15-L32", "This site is for a Python engineer",
     "keeps: audience inference grounded in the README usage examples L15-L32; makes no wider code rule"),
    ("ms", "src/markupsafe/__init__.py#L323-L325", "Markup.format creates an EscapeFormatter(self.escape)",
     "keeps: L323-L325 have no branch; every step stated"),
    ("ms", "src/markupsafe/__init__.py#L342-L347", "EscapeFormatter subclasses string.Formatter",
     "keeps: L342-L347 define the class and __init__ with no branch"),
    ("ms", "src/markupsafe/__init__.py#L245-L250", "Markup.escape(s) calls the module-level escape(s) and wraps the result in cls(rv)",
     "keeps: both branches (rv.__class__ is not cls wraps in cls(rv); else returns rv) stated in block"),
    ("ms", "src/markupsafe/__init__.py#L7-L10", "_escape_inner is imported from the compiled C extension",
     "keeps: both branches (import from _speedups and ImportError fallback to _native) stated in block"),
    # --- markupsafe (journey.html) ---
    ("ms", "src/markupsafe/__init__.py#L323-L325", "Calling Markup.format(*args, **kwargs) constructs EscapeFormatter",
     "keeps: L323-L325 have no branch"),
    ("ms", "src/markupsafe/__init__.py#L327-L333", "Markup.format_map(mapping) takes the same path",
     "keeps: L327-L333 have no branch"),
    ("ms", "src/markupsafe/__init__.py#L350-L351", "When value defines __html_format__, EscapeFormatter.format_field calls",
     "keeps: narrow citation L350-L351; scoped to hasattr(value, '__html_format__'); adjacent elif/else outside cited lines"),
    ("ms", "src/markupsafe/__init__.py#L335-L339", "On Markup itself, __html_format__(format_spec) returns self",
     "keeps: both branches (empty format_spec returns self; non-empty raises ValueError) stated in block"),
    ("ms-adequate", "src/markupsafe/__init__.py#L352-L359", "When value does not define __html_format__ but defines __html__, format_field calls value.__html__() only when format_spec is empty",
     "keeps: guard (empty format_spec) and error branch (non-empty format_spec raises ValueError) both stated in block"),
    ("ms-lost-condition", "src/markupsafe/__init__.py#L352-L359", "When value does not define __html_format__ but defines __html__, format_field calls value.__html__() only when format_spec is empty",
     "keeps: guard (empty format_spec) and error branch (non-empty format_spec raises ValueError) both stated in block"),
    ("ms-sibling-block", "src/markupsafe/__init__.py#L352-L359", "When value does not define __html_format__ but defines __html__, format_field calls value.__html__().",
     "MISSING: L353-L358 raise ValueError when format_spec is non-empty; missing from this block (placed only in the next sibling block)"),
    ("ms-sibling-block", "src/markupsafe/__init__.py#L353-L358", "If a non-empty format_spec is given for an object that defines __html__ without __html_format__",
     "keeps: sibling block itself keeps its condition (non-empty format_spec on __html__-only object raises ValueError), but does not rescue the block before it"),
    ("ms", "src/markupsafe/__init__.py#L360-L363", "When value defines neither __html_format__ nor __html__",
     "keeps: narrow citation L360-L363 (else branch only); no omitted condition"),
    ("ms", "src/markupsafe/__init__.py#L364", "Once a branch of format_field produces rv",
     "keeps: narrow single-line citation L364; scoped to after a branch produces rv"),
    ("ms", "src/markupsafe/__init__.py#L39-L40", "When type(s) is str (an exact str, not a subclass)",
     "keeps: narrow citation L39-L40; scoped to type(s) is str; L42-L45 sit outside cited lines"),
    ("ms-adequate", "src/markupsafe/__init__.py#L42-L45", "For an object whose exact type is not str, escape(s) converts it with str(s) and escapes the result with _escape_inner only when the object has no __html__ attribute",
     "keeps: both branches in L42-L45 (hasattr(s, '__html__') bypass vs str(s) + _escape_inner) stated in block"),
    ("ms-sibling-block", "src/markupsafe/__init__.py#L42-L45", "For an object whose exact type is not str, escape(s) converts it with str(s) and escapes the result with _escape_inner only when the object has no __html__ attribute",
     "keeps: both branches in L42-L45 (hasattr(s, '__html__') bypass vs str(s) + _escape_inner) stated in block"),
    ("ms-lost-condition", "src/markupsafe/__init__.py#L42-L45", "For an object whose exact type is not str, escape(s) converts it with str(s) and escapes the result with _escape_inner, wrapping it in Markup.",
     "MISSING: L42-L43 check hasattr(s, '__html__') and return Markup(s.__html__()) without escaping; omitted from this block and from the site"),
    ("ms", "src/markupsafe/_native.py#L1-L8", "The pure-Python fallback _native._escape_inner replaces five characters",
     "keeps: _native.py L1-L8 have no branch; all five replacements named"),
    ("ms", "src/markupsafe/__init__.py#L325", "Markup.format wraps the string returned by formatter.vformat",
     "keeps: narrow single-line citation L325; no branch"),
    ("ms", "src/markupsafe/__init__.py#L245-L250", "Markup.escape(s) calls the module-level escape(s) and, when rv.__class__ is not cls",
     "keeps: both branches (subclass wrap vs direct return) stated in block"),
    ("ms", "src/markupsafe/__init__.py#L58-L61", "When s is None, escape_silent(s) returns an empty Markup()",
     "keeps: explicitly scoped to s is None; L61 (return escape(s) when s is not None) does not contradict or narrow the claim (v6 widening filter test)"),

    # --- p-limit (index.html) ---
    ("pl", "index.d.ts#L62", "The package states its purpose in one line:",
     "keeps: verbatim quotation of index.d.ts L62; no omitted condition"),
    ("pl", "readme.md#L5", "The README notes that it runs in both Node.js and browser environments.",
     "keeps: matches readme.md L5 directly; no omitted condition"),
    ("pl", "readme.md#L16-L28", "This site is for a JavaScript or TypeScript engineer",
     "keeps: audience inference grounded in readme.md usage example L16-L28"),
    ("pl", "index.js#L16-L17", "Each limiter holds a FIFO Queue",
     "keeps: L16-L17 have no branch"),
    ("pl", "index.js#L66-L68", "The returned limit(fn, ...args) function creates a Promise",
     "keeps: L66-L68 have no branch"),
    ("pl", "index.js#L19-L25", "resumeNext increments activeCount, dequeues the oldest waiting item",
     "keeps: guard (activeCount < concurrency and queue.size > 0) stated in block"),
    ("pl", "index.js#L32-L48", "run invokes fn(...args) inside an async wrapper",
     "keeps: all steps of run including try/catch error absorption and next() stated in block"),
    # --- p-limit (journey.html) ---
    ("pl", "index.js#L66-L68", "Calling limit(fn, ...args) creates a new Promise",
     "keeps: L66-L68 have no branch"),
    ("pl-adequate", "index.js#L4-L14", "pLimit(concurrency) configures a limiter from a concurrency value or an options object {concurrency, rejectOnClear} (defaulting rejectOnClear to false, destructuring when typeof concurrency === 'object', where null throws a TypeError on destructuring) once validateConcurrency(concurrency) passes and provided rejectOnClear is a boolean; a non-boolean rejectOnClear throws a TypeError.",
     "keeps: all branches in L4-L14 (object destructuring including null caveat, validateConcurrency, and non-boolean rejectOnClear TypeError) stated in block"),
    ("pl-sibling-block", "index.js#L4-L14", "pLimit(concurrency) configures a limiter from a concurrency value or an options object {concurrency, rejectOnClear} (defaulting rejectOnClear to false, destructuring when typeof concurrency === 'object', where null throws a TypeError on destructuring) once validateConcurrency(concurrency) passes and provided rejectOnClear is a boolean; a non-boolean rejectOnClear throws a TypeError.",
     "keeps: all branches in L4-L14 (object destructuring including null caveat, validateConcurrency, and non-boolean rejectOnClear TypeError) stated in block"),
    ("pl-lost-condition", "index.js#L4-L14", "pLimit(concurrency) configures a limiter from a concurrency value or an options object {concurrency, rejectOnClear} (defaulting rejectOnClear to false, destructuring when typeof concurrency === 'object', where null throws a TypeError on destructuring) once validateConcurrency(concurrency) passes.",
     "MISSING: L12-L14 throw TypeError if typeof rejectOnClear !== 'boolean'; omitted from this block and stated nowhere else on the site"),
    ("pl", "index.js#L144-L148", "When concurrency is neither a positive integer nor Number.POSITIVE_INFINITY, validateConcurrency throws a TypeError.",
     "keeps: explicitly scoped to the exact invalid condition in L145; valid values falling through without throwing do not contradict the claim (v6 widening filter test)"),
    ("pl", "index.js#L50-L58", "enqueue creates a queueItem holding {reject}",
     "keeps: L50-L58 have no branch"),
    ("pl", "index.js#L61-L63", "When activeCount < concurrency at the end of enqueue, it calls resumeNext() immediately.",
     "keeps: narrow citation L61-L63; scoped to activeCount < concurrency"),
    ("pl", "index.js#L19-L25", "When activeCount < concurrency and queue.size > 0, resumeNext increments activeCount",
     "keeps: explicitly scoped to the exact guard in L21; false branch (no-op) does not contradict the claim (v6 widening filter test)"),
    ("pl", "index.js#L32-L37", "When the dequeued item's .then callback executes, run calls fn(...args)",
     "keeps: narrow citation L32-L37; no branch"),
    ("pl", "index.js#L42-L47", "run then awaits result inside a try { ... } catch {} block",
     "keeps: L42-L47 error handling and next() both stated in block"),
    ("pl", "index.js#L27-L30", "next() decrements activeCount and calls resumeNext().",
     "keeps: L27-L30 have no branch"),
    ("pl", "index.js#L34-L37", "Because resolve(result) resolves the outer promise with the inner async promise",
     "keeps: narrow citation L34-L37; no branch"),
    ("pl-adequate", "index.js#L78-L89", "Calling limit.clearQueue() discards pending tasks that have not started yet: when rejectOnClear is false (the default)",
     "keeps: both branches in L78-L89 (!rejectOnClear early return vs rejectOnClear AbortError rejection loop) stated in block"),
    ("pl-lost-condition", "index.js#L78-L89", "Calling limit.clearQueue() discards pending tasks that have not started yet: when rejectOnClear is false (the default)",
     "keeps: both branches in L78-L89 (!rejectOnClear early return vs rejectOnClear AbortError rejection loop) stated in block"),
    ("pl-sibling-block", "index.js#L78-L89", "Calling limit.clearQueue() dequeues each pending task and rejects its promise with AbortSignal.abort().reason.",
     "MISSING: L79-L82 return early after queue.clear() without rejecting when !rejectOnClear (the default); missing from this block (placed only in the next sibling block)"),
    ("pl-sibling-block", "index.js#L79-L82", "When rejectOnClear is false (the default), clearQueue() clears the queue and returns early",
     "keeps: sibling block itself keeps its condition (!rejectOnClear returns early without rejecting), but does not rescue the block before it"),
    ("pl", "index.js#L94-L104", "Assigning limit.concurrency validates the new value with validateConcurrency",
     "keeps: validation (TypeError on invalid), update, and microtask while-loop guard (activeCount < concurrency and queue.size > 0) all stated in block"),
]


def cited(repo: Path, commit: str, ref: str) -> tuple[str, str]:
    rel, lines = ref.split("#L")
    first, _, last = lines.partition("-L")
    text = subprocess.run(["git", "-C", str(repo), "show", f"{commit}:{rel}"], capture_output=True, check=True).stdout.decode()
    rows = text.split("\n")
    a, b = int(first), int(last or first)
    if a < 1 or b > len(rows) or a > b:
        raise SystemExit(f"out of range: {ref} in {repo} ({len(rows)} lines)")
    return rel, "\n".join(f"{n} {rows[n - 1]}" for n in range(a, b + 1))


def find_judgement(case: str, prefix: str, ref: str, text: str) -> str:
    matches = [
        j for scope, r, start, j in JUDGEMENTS
        if scope in (case, prefix) and r == ref and text.startswith(start)
    ]
    if len(matches) != 1:
        raise SystemExit(f"{case}: expected 1 judgement for {ref}: {text!r}, found {len(matches)}")
    return matches[0]


def main() -> None:
    if len(sys.argv) != 5:
        raise SystemExit(__doc__)
    subjects_dir, cases_dir, dry_dir, out_file = (Path(a) for a in sys.argv[1:])

    checked: dict[str, object] = {}
    for case in CASES:
        prefix = case.split("-")[0]
        subj = SUBJECTS[prefix]
        repo = subjects_dir / subj["dir"]
        rr = json.loads((dry_dir / case / "run-record.json").read_text())
        admitted = {entry["path"] for entry in rr["admitted"]}
        checks = rr["checks"]
        non_pass = [c for c in checks if c["result"] not in ("passed", "external")]
        tfs = rr["candidates"][0]["trustFailures"]
        if non_pass or tfs:
            raise SystemExit(f"{case}: dry run not clean: non_pass={len(non_pass)} trustFailures={len(tfs)}")

        rows = []
        for page_name in ("index.html", "journey.html"):
            html = (cases_dir / case / "author" / "out" / page_name).read_text(encoding="utf-8")
            html = re.sub(r"<figure.*?</figure>", "", html, flags=re.S)
            for match in STATEMENT.finditer(html):
                text = " ".join(re.sub(r"<[^>]+>", "", match.group(4)).split())
                text = (text.replace("&lt;", "<").replace("&gt;", ">")
                        .replace("&amp;", "&").replace("&quot;", '"'))
                ref = match.group(3)
                rel, snippet = cited(repo, subj["commit"], ref)
                if rel not in admitted:
                    raise SystemExit(f"{case}: cited file {rel} not in admitted set")
                rows.append({
                    "page": page_name,
                    "kind": match.group(2),
                    "ref": ref,
                    "text": text,
                    "citedLines": snippet,
                    "judgement": find_judgement(case, prefix, ref, text),
                })

        missing = [row["ref"] for row in rows if str(row["judgement"]).startswith("MISSING")]
        where, count = EXPECT[case]
        if len(missing) != count:
            raise SystemExit(f"{case}: found {len(missing)} MISSING statements, expected {count}")
        checked[case] = {
            "subject": subj["name"],
            "subjectCommit": subj["commit"],
            "dryRunChecksPassed": len(checks),
            "dryRunTrustFailures": len(tfs),
            "statements": len(rows),
            "missing": missing,
            "expectCapAt": where,
            "rows": rows,
        }

    record = {
        "format": "syzygy-x0j4.39/hand-check/1",
        "note": "Every statement of the opening and the journey (outside the figure) of all six design profile version 6 calibration cases across pallets/markupsafe and sindresorhus/p-limit, with exact cited lines verified in the admitted set via dry stand-in runs and the calibrating session's pre-registered judgement under version 6's widening filter. Inferred: a reading, not a check.",
        "subjects": {
            "markupsafe": {
                "repo": "https://github.com/pallets/markupsafe",
                "commit": SUBJECTS["ms"]["commit"],
            },
            "p-limit": {
                "repo": "https://github.com/sindresorhus/p-limit",
                "commit": SUBJECTS["pl"]["commit"],
            },
        },
        "cases": checked,
    }
    out_file.write_text(json.dumps(record, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print({c: (v["statements"], len(v["missing"])) for c, v in checked.items()})


if __name__ == "__main__":
    main()
