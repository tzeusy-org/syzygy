#!/usr/bin/env python3
"""Rule-6 mutation run for syzygy-3efd.102: mutate each changed predicate and confirm a test fails.

Each mutant replaces one exact fragment (asserted to occur once) in one file, runs the named test files with vitest, and restores the
file byte for byte. A mutant is killed only when vitest reports at least one failed test; a run that collects no test counts as survived.
Writes docs/evidence/syzygy-3efd-102/mutants-<date>.json with each mutant's file, old and new fragment, the commit it ran at, the
command and the outcome. Never run it while editing or committing: it rewrites sources in place.
"""
import datetime
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
V5 = ".syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json"
SNAPSHOT = "packages/polaris-dossier/src/policy-snapshot.ts"
CLASSIFY = "packages/polaris-generation-core/src/public-source-classification.ts"
TESTS = [
    "packages/polaris-dossier/src/screen-decision-records-v5.test.ts",
    "packages/polaris-dossier/src/screen-source-readmission-v3.test.ts",
    "packages/polaris-dossier/src/screen-source-reach-v2.test.ts",
]
MUTANTS = [
    ("withheld-tokens-decisions-restored", V5, '''      "withheldTokens": [
        "governance",''', '''      "withheldTokens": [
        "decisions",
        "governance",'''),
    ("withheld-tokens-decision-restored", V5, '''      "withheldTokens": [
        "governance",''', '''      "withheldTokens": [
        "decision",
        "governance",'''),
    ("withheld-stems-decision-restored", V5, '''        "principle",
        "report",
        "benchmark"''', '''        "principle",
        "decision",
        "report",
        "benchmark"'''),
    ("governance-tokens-decisions-dropped", V5, '          "governanceTextTokens": [\n            "adr",\n            "adrs",\n            "decision",\n            "decisions",\n', '          "governanceTextTokens": [\n            "adr",\n            "adrs",\n            "decision",\n'),
    ("governance-tokens-decision-dropped", V5, '          "governanceTextTokens": [\n            "adr",\n            "adrs",\n            "decision",\n            "decisions",\n', '          "governanceTextTokens": [\n            "adr",\n            "adrs",\n            "decisions",\n'),
    ("doc-excluded-tokens-decisions-dropped", V5, '          "docExcludedTokens": [\n            "adr",\n            "adrs",\n            "decision",\n            "decisions",\n', '          "docExcludedTokens": [\n            "adr",\n            "adrs",\n            "decision",\n'),
    ("configuration-detector-weakened", V5, '''Secret[\\"']?(?=''', '''Sekret[\\"']?(?='''),
    ("scope-detector-weakened", V5, '''BEGIN [A-Z0-9 ]*(?:PRIVATE|SECRET) KEY''', '''BEGIN [A-Z0-9 ]*(?:PRIVATEX|SECRET) KEY'''),
    ("binding-path-v3", SNAPSHOT, "export const DOSSIER_POLICY_PATH = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json';",
     "export const DOSSIER_POLICY_PATH = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json';"),
    ("binding-version-3", SNAPSHOT, "export const DOSSIER_POLICY_VERSION = 'dossier-declared-source/5.0.0';",
     "export const DOSSIER_POLICY_VERSION = 'dossier-declared-source/3.0.0';"),
    ("earlier-policies-drop-v3", SNAPSHOT, "  [DOSSIER_READMISSION_POLICY_PATH, DOSSIER_READMISSION_POLICY_VERSION],\n", ""),
    ("code-withheld-token-refusal-off", CLASSIFY, "evidence.includes(word) || stage.withheldTokens.includes(word)", "evidence.includes(word)"),
    ("code-withheld-stem-refusal-off", CLASSIFY, "parts.some(part => stage.withheldStems.some(entry => part.includes(entry))\n    || ",
     "parts.some(part => "),
    ("code-governance-token-ignores-decision", CLASSIFY, "words.some(word => stage.governanceTextTokens.includes(word))",
     "words.some(word => stage.governanceTextTokens.includes(word) && !word.startsWith('decision'))"),
]


# A survivor that no input can kill is recorded as equivalent, with the reason; it still counts as survived.
EQUIVALENT = {
    "code-withheld-token-refusal-off": (
        "every withheldTokens word of 5.0.0 (and of 3.0.0) contains a withheldStems entry as a substring, so the stem refusal refuses "
        "every path the token refusal refuses and disabling the token refusal changes no outcome under these lists; "
        "screen-decision-records-v5.test.ts asserts that containment"
    ),
}


def run_tests() -> tuple[int, int, str]:
    env = {**os.environ, "TMPDIR": os.environ.get("TMPDIR", "/home/orca/.tmp/policy102")}
    out = subprocess.run(["npx", "vitest", "run", "--project", "unit", *TESTS], cwd=ROOT, env=env, capture_output=True, text=True, timeout=900)
    text = re.sub(r"\x1b\[[0-9;]*m", "", out.stdout + out.stderr)
    failed = re.search(r"Tests\s+(\d+) failed", text)
    passed = re.search(r"Tests\s+(?:\d+ failed \| )?(\d+) passed", text)
    return (int(failed[1]) if failed else 0), (int(passed[1]) if passed else 0), text


def main() -> int:
    commit = subprocess.run(["git", "-C", str(ROOT), "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    if subprocess.run(["git", "-C", str(ROOT), "status", "--porcelain", "--", V5, SNAPSHOT, CLASSIFY], capture_output=True, text=True).stdout:
        sys.exit("a mutated file has uncommitted changes")
    failed, passed, _ = run_tests()
    if failed or not passed:
        sys.exit(f"baseline is not green: {failed} failed, {passed} passed")
    results = []
    for ident, rel, old, new in MUTANTS:
        path = ROOT / rel
        original = path.read_bytes()
        text = original.decode("utf-8")
        if text.count(old) != 1:
            sys.exit(f"{ident}: fragment occurs {text.count(old)} times")
        try:
            path.write_bytes(text.replace(old, new).encode("utf-8"))
            failed, passed, _ = run_tests()
        finally:
            path.write_bytes(original)
        outcome = "killed" if failed > 0 else "survived"
        print(f"{ident}: {outcome} ({failed} failed, {passed} passed)")
        entry = {"id": ident, "file": rel, "old": old, "new": new, "outcome": outcome, "failedTests": failed, "passedTests": passed}
        if outcome == "survived" and ident in EQUIVALENT:
            entry["equivalent"] = EQUIVALENT[ident]
        results.append(entry)
    record = {
        "format": "syzygy-mutation-run/1", "bead": "syzygy-3efd.102", "commit": commit,
        "command": "npx vitest run --project unit " + " ".join(TESTS),
        "baseline": "every test passed before mutation", "killRule": "killed only when vitest reports at least one failed test",
        "mutants": results,
        "summary": {"total": len(results), "killed": sum(r["outcome"] == "killed" for r in results),
                    "equivalent": sum("equivalent" in r for r in results)},
    }
    date = datetime.date.today().isoformat()
    out = ROOT / f"docs/evidence/syzygy-3efd-102/mutants-{date}.json"
    out.write_text(json.dumps(record, indent=2) + "\n")
    print(f"wrote {out.relative_to(ROOT)}: {record['summary']}")
    summary = record["summary"]
    return 0 if summary["killed"] + summary["equivalent"] == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
