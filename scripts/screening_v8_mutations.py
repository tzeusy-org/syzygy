#!/usr/bin/env python3
"""Rule-6 mutation pass over the screening-scope version-8 reading predicates (syzygy-pdja.21).

Each mutant rewrites one predicate's fragment in place, runs the test file that owns it, and
restores the file. A mutant counts as killed only when vitest reports at least one failed test. Every fragment must occur exactly once
in its file. The record stores each mutant's `old`/`new` fragment, file, test, outcome and the commit it ran at.

Usage: python3 scripts/screening_v8_mutations.py --out <evidence.json>
Never edit or commit while it runs: it rewrites sources in place.
"""
import argparse
import json
import pathlib
import subprocess
import sys

import re

ROOT = pathlib.Path(__file__).resolve().parents[1]

CORE = "packages/polaris-generation-core/src"
DOSSIER = "packages/polaris-dossier/src"
APP = "apps/three-surface-poc/src/polaris-generation"
VIS_TEST = f"{DOSSIER}/source-visibility.test.ts"
SCREEN_TEST = f"{DOSSIER}/screen-scope-v8.test.ts"
RENDER_TEST = f"{DOSSIER}/render.test.ts"
APP_TEST = f"{APP}/public-source-screening.test.ts"
TRIGGER_TEST = f"{APP}/dossier-trigger.test.ts"
CLONE_TEST = f"{DOSSIER}/polaris-clone.test.ts"
PATCH_TEST = "packages/test-kit/src/unified-patch.test.ts"

MUTANTS = [
    ("visibility: admitted pinned", f"{CORE}/source-visibility.ts", "if (!exactly(sv['admitted'], ['public', 'private'])) return", "if (false) return", VIS_TEST),
    ("visibility: texts pinned by digest", f"{CORE}/source-visibility.ts", "typeof value !== 'string' || sha256(value) !== texts[key]", "typeof value !== 'string'", VIS_TEST),
    ("pair: every carrier public", f"{CORE}/source-visibility.ts", "carriers.every(carrier => carrier === 'public')", "carriers.some(carrier => carrier === 'public')", VIS_TEST),
    ("pair: at least one record", f"{CORE}/source-visibility.ts", "(carriers.length > 0 && carriers.every", "(carriers.every", VIS_TEST),
    ("redaction: v8 appliesTo only beside sourceVisibility", f"{CORE}/secret-redaction.ts", "Object.hasOwn(scope, 'sourceVisibility') ? APPLIES_TO_V8 : REDACTION_TEXTS.appliesTo", "REDACTION_TEXTS.appliesTo", VIS_TEST),
    ("redaction: none for a private repository", f"{CORE}/secret-redaction.ts", "(visibility === 'private' ? null : redaction);", "(redaction);", VIS_TEST),
    ("screen: a public-only policy refuses private", f"{DOSSIER}/screen.ts", "if (visibility === 'private' && !visibilityRead.admitsPrivate) return", "if (false) return", SCREEN_TEST),
    ("screen: private screens without redaction", f"{DOSSIER}/screen.ts", "redactionFor(redaction, visibility)", "redaction", SCREEN_TEST),
    ("render: private excluded object id off the source population", f"{DOSSIER}/render.ts", "objectId: screen.visibility === 'private' ? null : cited.objectId,", "objectId: cited.objectId,", RENDER_TEST),
    ("render: private excluded object id off the discovery row", f"{DOSSIER}/render.ts", "cited.objectId === null || (screen.visibility === 'private' && (cited.outcome !== 'admitted' || (cited.path !== null && withheldClass.has(cited.path))))", "cited.objectId === null", RENDER_TEST),
    ("provider mode: private refused", f"{APP}/public-source-screening.ts", "  if (visibility === 'private') refuse(", "  if (false) refuse(", APP_TEST),
    ("provider mode: v8 needs a public decision", f"{APP}/public-source-screening.ts", "(!visibilityRead.declared || visibility === 'public')", "(!visibilityRead.declared || visibility !== 'private')", APP_TEST),
    # Round 1 (docs/reviews/R-SCREENING-V8-IMPL-B-1-RAW.md) and its repairs.
    ("provider mode: malformed sourceVisibility refused", f"{APP}/public-source-screening.ts", "  if (!visibilityRead.ok) refuse(`policy ${visibilityRead.why", "  if (false) refuse(`policy ${visibilityRead.why", APP_TEST),
    ("trigger: the fetch waits for a public decision", f"{APP}/dossier-trigger.ts", "    if (fetchStop !== null) return", "    if (false) return", TRIGGER_TEST),
    ("trigger: a private pair is not fetched", f"{APP}/dossier-trigger.ts", "  if (decision.visibility !== 'public') return", "  if (false) return", TRIGGER_TEST),
    ("trigger: no decision port fetches nothing", f"{APP}/dossier-trigger.ts", "  if (ports.visibility === undefined) return", "  if (false) return", TRIGGER_TEST),
    # Round 2 (docs/reviews/R-SCREENING-V8-IMPL-B-2-RAW.md) and its repairs.
    ("supervisor: reuse only a clone at the commit", f"{DOSSIER}/polaris.ts", "head.status === 0 && head.stdout.trim() === chosen.commit", "head.status === 0", CLONE_TEST),
    ("test-kit: a hunk past the end copies only the text's lines", "packages/test-kit/src/unified-patch.ts", "k < Math.min(start, lines.length)", "k < start", PATCH_TEST),
    # Round 3 (docs/reviews/R-SCREENING-V8-IMPL-B-3-RAW.md) and its repairs.
    ("screen: a version-8 screen with no visibility is private", f"{DOSSIER}/screen.ts", "given ?? (visibilityRead.declared ? 'private' : 'public')", "given ?? 'public'", SCREEN_TEST),
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    files = sorted({m[1] for m in MUTANTS})
    dirty = subprocess.run(["git", "status", "--porcelain", "--", *files], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    if dirty.strip():
        print("refused: the sources under test have uncommitted changes", file=sys.stderr)
        return 2
    results = []
    for name, file, old, new, test in MUTANTS:
        path = ROOT / file
        original = path.read_text()
        if original.count(old) != 1:
            print(f"refused: fragment for {name!r} occurs {original.count(old)} times in {file}", file=sys.stderr)
            return 2
        try:
            path.write_text(original.replace(old, new, 1))
            failed, passed = run_test_at(test)
        finally:
            path.write_text(original)
        outcome = "killed" if failed > 0 else "survived"
        print(f"{outcome:8} {name} ({failed} failed, {passed} passed)", flush=True)
        results.append({"predicate": name, "file": file, "old": old, "new": new, "test": test, "failed": failed, "passed": passed, "outcome": outcome})
    record = {
        "subject": "screening scope version 8 reading predicates (sourceVisibility, private-pair rules)", "commit": commit,
        "runner": "scripts/screening_v8_mutations.py", "mutants": len(results),
        "killed": sum(r["outcome"] == "killed" for r in results), "survived": [r["predicate"] for r in results if r["outcome"] != "killed"],
        "results": results,
    }
    pathlib.Path(args.out).write_text(json.dumps(record, indent=2) + "\n")
    return 0 if not record["survived"] else 1


def run_test_at(test: str) -> tuple[int, int]:
    proc = subprocess.run(["npx", "vitest", "run", test], cwd=ROOT, capture_output=True, text=True, timeout=900)
    out = re.sub(r"\x1b\[[0-9;]*m", "", proc.stdout + proc.stderr)
    failed = re.search(r"Tests\s+(\d+) failed", out)
    passed = re.search(r"Tests\s+(?:\d+ failed \| )?(\d+) passed", out)
    return (int(failed.group(1)) if failed else 0, int(passed.group(1)) if passed else 0)


if __name__ == "__main__":
    sys.exit(main())
