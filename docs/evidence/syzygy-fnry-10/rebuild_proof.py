#!/usr/bin/env python3
"""Rebuild proof for REQ-polaris-generation-034 version 2.100 (syzygy-fnry.10, syzygy-3efd.49).

The reviewed bytes are the version 2.99 candidate at commit 29ac5870a (sha256 a28903d5...3faf), built over the dossier review reports
REQ-034 (2.97). Main adopted another 2.99 (dossier page chrome, A-413) first, so the change is rebuilt as 2.100 over page chrome's
REQ-034. This script proves the rebuild changes nothing else:

1. Each spec splits into its head, its predecessor's REQ-034 block (byte for byte) and exactly three inserted runs, found by a line
   diff that admits insertions alone.
2. The reviewed spec's predecessor block is the review reports REQ-034 at that commit; the rebuilt spec's is page chrome's REQ-034,
   read from the adopted tag polaris-dossier-page-chrome-v2.99 (never the working tree).
3. The three inserted runs of the rebuilt spec equal those of the reviewed spec after exactly the substitutions in SUBSTITUTIONS, each
   applied exactly once: the version in the case bullet and in the body's opening sentence, and the two navigation clauses (contents.html is gone in operator-agent mode).
4. The rebuilt spec's bytes are the digest REBUILT_SHA, the bytes the review R-SUBSYS-REBUILD-1 confirmed at ee73aede9.

The rebuilt spec is read from REBUILT_COMMIT, the last commit holding version 2.100; the working tree now holds the 2.101 composition
over profile flamegraphs, which compose_proof.py proves.

`--selftest` runs negative controls: one changed byte in an insert, an extra substitution, a changed predecessor byte, and a
substitution that no longer applies must each fail the proof, and a rebuilt spec of any other digest must fail its digest check. Read-only; needs git.
"""
import difflib
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SPEC = "openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md"
REVIEWED_COMMIT = "29ac5870a48d82e18fee4b288f762128cfd37ffc"
REVIEWED_SHA = "a28903d56139d29be340aa5509b51d9a6be226a7eb898450911124908f303faf"
OLD_PRED = "openspec/changes/dossier-review-reports/proposed/polaris-generation/spec.md"
NEW_PRED = "openspec/changes/dossier-page-chrome/proposed/polaris-generation/spec.md"
NEW_PRED_TAG = "polaris-dossier-page-chrome-v2.99"
REBUILT_COMMIT = "8266398d574c81fe13ee431a59a206aabd372e61"
REBUILT_SHA = "73fc44f966344117fe6b1db31cbd887d5a9315b549c139eeacec9ae2f297ea9c"
START = "### Requirement: Agent brief and mechanically checked draft\n"
END = "### Requirement: Fresh-context review in the operator-agent mode\n"
SUBSTITUTIONS = [
    ("(subsystem exploration, version 2.99)", "(subsystem exploration, version 2.100)"),
    ("From version 2.99, for a first brief", "From version 2.100, for a first brief"),
    ("It is linked in the reading order and on `contents.html` immediately after `atlas/index.html`",
     "It is linked in the reading order and in the persistent navigation immediately after `atlas/index.html`"),
    ("one item in every page's navigation, its item on `contents.html`, its path",
     "one item in every page's persistent navigation, its path"),
]


class ProofFailure(Exception):
    pass


def git_show(commit: str, path: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), "show", f"{commit}:{path}"], check=True, capture_output=True).stdout.decode("utf-8")


def block(source: str) -> str:
    if source.count(START) != 1 or source.count(END) != 1:
        raise ProofFailure("the predecessor does not hold the REQ-034 block exactly once")
    return source[source.index(START):source.index(END)]


def split(spec: str, predecessor_block: str) -> tuple[str, list[str]]:
    """The head and the inserted runs of `spec` over `predecessor_block`; any non-insertion difference fails."""
    at = spec.find(START)
    if at < 0:
        raise ProofFailure("the spec holds no REQ-034 heading")
    head, body = spec[:at], spec[at:]
    old, new = predecessor_block.splitlines(keepends=True), body.splitlines(keepends=True)
    runs = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        if op != "insert":
            raise ProofFailure(f"a non-insertion difference ({op}) against the predecessor block at its line {i1 + 1}")
        runs.append("".join(new[j1:j2]))
    return head, runs


def prove(reviewed: str, rebuilt: str, old_pred_block: str, new_pred_block: str, substitutions=SUBSTITUTIONS) -> dict:
    if hashlib.sha256(reviewed.encode("utf-8")).hexdigest() != REVIEWED_SHA:
        raise ProofFailure("the reviewed bytes are not the reviewed digest")
    old_head, old_runs = split(reviewed, old_pred_block)
    new_head, new_runs = split(rebuilt, new_pred_block)
    if old_head != new_head:
        raise ProofFailure("the heads differ")
    if len(old_runs) != 3 or len(new_runs) != 3:
        raise ProofFailure(f"expected three inserted runs each, found {len(old_runs)} and {len(new_runs)}")
    expected = "\x00".join(old_runs)
    for old, new in substitutions:
        if expected.count(old) != 1:
            raise ProofFailure(f"a substitution does not apply exactly once: {old[:50]!r}")
        expected = expected.replace(old, new)
    if expected != "\x00".join(new_runs):
        raise ProofFailure("the inserted runs differ beyond the listed substitutions")
    return {"inserted runs": [len(r.splitlines()) for r in new_runs], "substitutions": len(substitutions),
            "rebuilt sha256": hashlib.sha256(rebuilt.encode("utf-8")).hexdigest()}


def inputs() -> tuple[str, str, str, str]:
    reviewed = git_show(REVIEWED_COMMIT, SPEC)
    old_pred = block(git_show(REVIEWED_COMMIT, OLD_PRED))
    rebuilt = git_show(REBUILT_COMMIT, SPEC)
    new_pred = block(git_show(NEW_PRED_TAG, NEW_PRED))
    return reviewed, rebuilt, old_pred, new_pred


def check_rebuilt_digest(rebuilt: str) -> None:
    if hashlib.sha256(rebuilt.encode("utf-8")).hexdigest() != REBUILT_SHA:
        raise ProofFailure("the rebuilt bytes are not the confirmed digest")


def selftest() -> None:
    reviewed, rebuilt, old_pred, new_pred = inputs()
    prove(reviewed, rebuilt, old_pred, new_pred)
    check_rebuilt_digest(rebuilt)
    probe = "Subsystems are ordered the root first"
    controls = {
        "a changed byte in an insert": lambda: prove(reviewed, rebuilt.replace(probe, probe.replace("root", "Root"), 1), old_pred, new_pred),
        "an unlisted extra substitution": lambda: prove(reviewed, rebuilt.replace("deferred-by-budget`", "deferred-for-budget`", 1), old_pred, new_pred),
        "a changed predecessor byte": lambda: prove(reviewed, rebuilt, old_pred, new_pred.replace("SHALL", "SHOULD", 1)),
        "a substitution that no longer applies": lambda: prove(reviewed, rebuilt, old_pred, new_pred,
                                                               SUBSTITUTIONS + [("no such text", "x")]),
        "a dropped substitution": lambda: prove(reviewed, rebuilt, old_pred, new_pred, SUBSTITUTIONS[:3]),
        "a rebuilt spec of another digest": lambda: check_rebuilt_digest(rebuilt + "\n"),
    }
    if rebuilt.count(probe) != 1:
        raise SystemExit("selftest probe text is not unique")
    failed = []
    for name, run in controls.items():
        try:
            run()
            failed.append(name)
        except ProofFailure as refusal:
            print(f"control refused as expected: {name} ({refusal})")
    if failed:
        raise SystemExit(f"selftest FAIL: the proof accepted {failed}")
    print(f"selftest PASS: {len(controls)} of {len(controls)} negative controls refused; the positive case holds")


def main() -> None:
    if sys.argv[1:] == ["--selftest"]:
        selftest()
        return
    try:
        reviewed, rebuilt, old_pred, new_pred = inputs()
        result = prove(reviewed, rebuilt, old_pred, new_pred)
        check_rebuilt_digest(rebuilt)
    except ProofFailure as failure:
        raise SystemExit(f"proof FAIL: {failure}")
    print("proof PASS:", result)


if __name__ == "__main__":
    main()
