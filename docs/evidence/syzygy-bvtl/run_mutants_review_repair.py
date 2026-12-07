#!/usr/bin/env python3
"""Rule-6 mutants for the R-D11-DELIVERY-1 repairs (syzygy-bvtl): each fragment is replaced once, the tests run, the source is restored.

A kill counts only when vitest reports a failed test. Writes mutants-review-repair-2026-12-07.json beside this script.
"""
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SRC = "packages/polaris-dossier/src/"
TESTS = [SRC + "raw-read-disclosure.test.ts", SRC + "status.test.ts"]
RENDER = [SRC + "render.test.ts"]
MUTANTS = [
    ("gate-brief-issued-ignored", SRC + "raw-read-disclosure.ts",
     "  if (run.briefIssued === true && read.disclosure.authorHandoff === 'not-reached') {\n    return refuse(",
     "  if (false && read.disclosure.authorHandoff === 'not-reached') {\n    return refuse(", TESTS),
    ("gate-any-handoff", SRC + "raw-read-disclosure.ts",
     "  if (run.briefIssued === true && read.disclosure.authorHandoff === 'not-reached') {\n    return refuse(",
     "  if (run.briefIssued === true) {\n    return refuse(", TESTS),
    ("status-brief-issued-ignored", SRC + "raw-read-disclosure.ts",
     "  if (run.briefIssued === true && read.disclosure.authorHandoff === 'not-reached') {\n    return rawReadDisclosureUnknownItem(",
     "  if (false) {\n    return rawReadDisclosureUnknownItem(", TESTS),
    ("render-brief-not-issued", SRC + "render.ts",
     "declaredProvider: declared.agentProvider, briefIssued: true }, 'a site is rendered'",
     "declaredProvider: declared.agentProvider }, 'a site is rendered'", RENDER),
    ("absent-text-historical", SRC + "raw-read-disclosure.ts",
     "A run initialised before Syzygy recorded the D11 raw-read disclosure carries none, and for any other run it was removed or lost, so",
     "the run was initialised before Syzygy recorded the D11 raw-read disclosure, so", TESTS),
]


def run(files, grep=None):
    cmd = ["node", "node_modules/vitest/vitest.mjs", "run", "--project", "unit", "--project", "integration", *files]
    if grep:
        cmd += ["-t", grep]
    env = {**os.environ, "TMPDIR": "/home/orca/.tmp/d11disc"}
    out = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, env=env).stdout
    out = re.sub(r"\x1b\[[0-9;]*m", "", out)
    failed = re.search(r"Tests\s+(\d+) failed", out)
    passed = re.search(r"Tests\s+(?:\d+ failed \| )?(\d+) passed", out)
    return " ".join(cmd), int(failed[1]) if failed else 0, int(passed[1]) if passed else 0


def main():
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()
    if subprocess.run(["git", "diff", "--quiet", "--", "packages"], cwd=ROOT).returncode:
        sys.exit("packages/ has uncommitted changes")
    records = []
    for ident, rel, old, new, files in MUTANTS:
        path = ROOT / rel
        text = path.read_text(encoding="utf-8")
        if text.count(old) != 1:
            sys.exit(f"{ident}: fragment occurs {text.count(old)} times")
        path.write_text(text.replace(old, new), encoding="utf-8")
        try:
            command, failed, passed = run(files, "D11" if files is RENDER else None)
        finally:
            path.write_text(text, encoding="utf-8")
        records.append({"id": ident, "file": rel, "old": old, "new": new, "command": command,
                        "outcome": "killed" if failed else "survived", "failedTests": failed, "passedTests": passed})
        print(ident, records[-1]["outcome"], failed, passed)
    out = {"format": "syzygy-mutation-record/1", "bead": "syzygy-bvtl", "commit": commit,
           "killRule": "killed only when vitest reports at least one failed test",
           "environment": {"TMPDIR": "/home/orca/.tmp/d11disc"}, "mutants": records,
           "summary": {"total": len(records), "killed": sum(r["outcome"] == "killed" for r in records)}}
    (Path(__file__).parent / "mutants-review-repair-2026-12-07.json").write_text(json.dumps(out, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
