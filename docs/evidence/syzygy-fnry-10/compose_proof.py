#!/usr/bin/env python3
"""Composition proof for REQ-polaris-generation-034 version 2.101 (syzygy-fnry.10, syzygy-3efd.49).

The reviewed bytes are the version 2.100 candidate at REVIEWED_COMMIT (sha256 73fc44f9...ea9c), built over the dossier page chrome
REQ-034 (2.99, A-413) and confirmed by R-SUBSYS-REBUILD-1. Main adopted another 2.100 (dossier profile flamegraphs, A-414) first, and
flamegraphs amends the same block at the same three junctions, so the change is composed as 2.101 over flamegraphs' REQ-034. This
script proves the composition changes nothing else:

1. The reviewed spec splits into its head, page chrome's REQ-034 block (read from tag polaris-dossier-page-chrome-v2.99) byte for
   byte, and exactly three inserted runs, found by a line diff that admits insertions alone.
2. Flamegraphs' REQ-034 block is read from the adopted tag polaris-dossier-profile-flamegraphs-v2.100 (never the working tree), from
   its heading to the end of that spec. A line diff against page chrome's block finds flamegraphs' three edits, F1 (paragraphs
   inserted before the first scenario), F2 (the rewritten case, observable, oracle and falsifier bullets) and F3 (scenarios appended).
3. Each junction is the end of flamegraphs' edit there: J1 is F1's end, its last paragraph, which one blank line separates from the
   first scenario's heading; J2 is F2's end, its falsifier bullet; J3 is F3's end, the end of the block. The line diff reads the
   reviewed first run as a blank line then the body paragraphs, so at J1 the blank line comes before the paragraphs. Only J3 takes a
   separator, one blank line, because flamegraphs' block ends its spec with no trailing blank line where page chrome's ended with one.
4. The composed spec equals the reviewed head, then flamegraphs' block with the reviewed runs inserted at J1, J2 and J3 after
   exactly the substitutions in SUBSTITUTIONS, each applied exactly once: the version in the case bullet and in the body's opening
   sentence.
5. The head before the block, in the reviewed and the composed spec alike, is the literal HEAD: the title, the candidate banner and
   the `## MODIFIED Requirements` heading (review R-SUBSYS-COMPOSE-1 note 2).
6. The composed spec's bytes are the digest COMPOSED_SHA.

The composed spec is read from COMPOSED_COMMIT, the commit R-SUBSYS-COMPOSE-1 reviewed; the working tree now holds the 2.102
composition over computed-count basis, which compose_proof_2102.py proves.

`--selftest` runs negative controls: a run at a wrong position, a changed head byte, one changed byte in a run, an unlisted extra substitution, a changed
predecessor byte and a dropped substitution must each fail the proof, and a composed spec of any other digest must fail its digest
check. Read-only; needs git.
"""
import difflib
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SPEC = "openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md"
REVIEWED_COMMIT = "8266398d574c81fe13ee431a59a206aabd372e61"
REVIEWED_SHA = "73fc44f966344117fe6b1db31cbd887d5a9315b549c139eeacec9ae2f297ea9c"
OLD_PRED = "openspec/changes/dossier-page-chrome/proposed/polaris-generation/spec.md"
OLD_PRED_TAG = "polaris-dossier-page-chrome-v2.99"
NEW_PRED = "openspec/changes/dossier-profile-flamegraphs/proposed/polaris-generation/spec.md"
NEW_PRED_TAG = "polaris-dossier-profile-flamegraphs-v2.100"
COMPOSED_COMMIT = "33980dc52a5969d19b8c6450a852100197c3d2fc"
COMPOSED_SHA = "d1cbdd1ad2108ce1c7602f5dedca739f1bc7aa634e8bbf443ca243b0ea81546f"
START = "### Requirement: Agent brief and mechanically checked draft\n"
END = "### Requirement: Fresh-context review in the operator-agent mode\n"
HEAD = ("# Operator-agent dossier subsystem exploration\n\nCandidate amendment. Adoption and its version tag identify the effective version.\n\n"
        "## MODIFIED Requirements\n\n")
FIRST_SCENARIO = "#### Scenario: Brief carries topics, rules and schema\n"
FALSIFIER = "- **Falsifier:** An altered, elided, joined or out-of-range quotation passes;"
SEPARATORS = ("", "", "\n")
SUBSTITUTIONS = [
    ("(subsystem exploration, version 2.100)", "(subsystem exploration, version 2.101)"),
    ("From version 2.100, for a first brief", "From version 2.101, for a first brief"),
]


class ProofFailure(Exception):
    pass


def git_show(commit: str, path: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), "show", f"{commit}:{path}"], check=True, capture_output=True).stdout.decode("utf-8")


def once(lines: list[str], match) -> int:
    hits = [i for i, line in enumerate(lines) if match(line)]
    if len(hits) != 1:
        raise ProofFailure(f"an anchor occurs {len(hits)} times")
    return hits[0]


def page_chrome_block(source: str) -> str:
    if source.count(START) != 1 or source.count(END) != 1:
        raise ProofFailure("page chrome does not hold the REQ-034 block exactly once")
    return source[source.index(START):source.index(END)]


def flamegraphs_block(source: str) -> str:
    if source.count(START) != 1 or END in source:
        raise ProofFailure("flamegraphs does not hold the REQ-034 block exactly once as its last block")
    return source[source.index(START):]


def reviewed_runs(reviewed: str, old_block: str) -> tuple[str, list[str]]:
    """The head and the three inserted runs of the reviewed spec over page chrome's block; any non-insertion fails."""
    if hashlib.sha256(reviewed.encode("utf-8")).hexdigest() != REVIEWED_SHA:
        raise ProofFailure("the reviewed bytes are not the reviewed digest")
    at = reviewed.find(START)
    head, body = reviewed[:at], reviewed[at:]
    old, new = old_block.splitlines(keepends=True), body.splitlines(keepends=True)
    runs = []
    for op, i1, _i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        if op != "insert":
            raise ProofFailure(f"a non-insertion difference ({op}) in the reviewed spec at page chrome line {i1 + 1}")
        runs.append("".join(new[j1:j2]))
    if len(runs) != 3:
        raise ProofFailure(f"expected three reviewed runs, found {len(runs)}")
    return head, runs


def junctions(old_block: str, new_block: str) -> list[int]:
    """J1, J2, J3 as line indexes of flamegraphs' block, each asserted to follow flamegraphs' edit at that junction."""
    old, new = old_block.splitlines(keepends=True), new_block.splitlines(keepends=True)
    edits = [o for o in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes() if o[0] != "equal"]
    first = once(new, lambda line: line == FIRST_SCENARIO)
    falsifier = once(new, lambda line: line.startswith(FALSIFIER))
    before = [o for o in edits if o[4] <= first]
    if not before or before[-1][0] != "insert" or new[before[-1][4]:first] != ["\n"]:
        raise ProofFailure("J1 does not follow flamegraphs' paragraphs and one blank line")
    f2 = [o for o in edits if o[3] <= falsifier < o[4]]
    if len(f2) != 1 or f2[0][0] != "replace" or f2[0][4] != falsifier + 1:
        raise ProofFailure("J2 is not the end of flamegraphs' rewritten falsifier bullet")
    if edits[-1][0] != "insert" or edits[-1][1] != len(old) or edits[-1][4] != len(new):
        raise ProofFailure("J3 is not the end of flamegraphs' appended scenarios")
    if old[-1] != "\n" or new[-1] == "\n":
        raise ProofFailure("the separator at J3 is not owed: page chrome's block must end blank and flamegraphs' must not")
    return [before[-1][4], falsifier + 1, len(new)]


def compose(head: str, new_block: str, runs: list[str], at: list[int], substitutions) -> str:
    joined = "\x00".join(runs)
    for old, new in substitutions:
        if joined.count(old) != 1:
            raise ProofFailure(f"a substitution does not apply exactly once: {old[:50]!r}")
        joined = joined.replace(old, new)
    lines = new_block.splitlines(keepends=True)
    out, prev = [head], 0
    for run, where, separator in zip(joined.split("\x00"), at, SEPARATORS, strict=True):
        out += ["".join(lines[prev:where]), separator, run]
        prev = where
    out.append("".join(lines[prev:]))
    return "".join(out)


def prove(reviewed: str, composed: str, old_block: str, new_block: str, substitutions=SUBSTITUTIONS, at=None) -> dict:
    head, runs = reviewed_runs(reviewed, old_block)
    if head != HEAD or not composed.startswith(HEAD) or composed[len(HEAD):].find(START) != 0:
        raise ProofFailure("a head is not the literal title, banner and MODIFIED heading")
    where = junctions(old_block, new_block) if at is None else at
    if compose(head, new_block, runs, where, substitutions) != composed:
        raise ProofFailure("the composed spec is not flamegraphs' block with the reviewed runs at J1, J2, J3 after the listed substitutions")
    return {"runs (lines)": [len(r.splitlines()) for r in runs], "junctions (block lines)": where,
            "substitutions": len(substitutions), "composed sha256": hashlib.sha256(composed.encode("utf-8")).hexdigest()}


def inputs() -> tuple[str, str, str, str]:
    reviewed = git_show(REVIEWED_COMMIT, SPEC)
    old_block = page_chrome_block(git_show(OLD_PRED_TAG, OLD_PRED))
    new_block = flamegraphs_block(git_show(NEW_PRED_TAG, NEW_PRED))
    composed = git_show(COMPOSED_COMMIT, SPEC)
    return reviewed, composed, old_block, new_block


def check_composed_digest(composed: str) -> None:
    if hashlib.sha256(composed.encode("utf-8")).hexdigest() != COMPOSED_SHA:
        raise ProofFailure("the composed bytes are not the recorded digest")


def selftest() -> None:
    reviewed, composed, old_block, new_block = inputs()
    prove(reviewed, composed, old_block, new_block)
    check_composed_digest(composed)
    at = junctions(old_block, new_block)
    f1_start = new_block.splitlines(keepends=True).index("\n", at[0] - 6)
    probe = "Subsystems are ordered the root first"
    if composed.count(probe) != 1 or f1_start >= at[0] - 1:
        raise SystemExit("selftest fixture is not as expected")
    controls = {
        "a run at a wrong position (J1 before flamegraphs' paragraphs)":
            lambda: prove(reviewed, composed, old_block, new_block, at=[f1_start, at[1], at[2]]),
        "a run at a wrong position (J2 before flamegraphs' rewritten bullets)":
            lambda: prove(reviewed, composed, old_block, new_block, at=[at[0], at[1] - 5, at[2]]),
        "a run at a wrong position (J3 before flamegraphs' scenarios)":
            lambda: prove(reviewed, composed, old_block, new_block, at=[at[0], at[1], at[2] - 29]),
        "a changed head byte": lambda: prove(reviewed, composed.replace("Candidate amendment.", "Candidate amendment!", 1),
                                             old_block, new_block),
        "a changed byte in a run": lambda: prove(reviewed, composed.replace(probe, probe.replace("root", "Root"), 1), old_block, new_block),
        "an unlisted extra substitution": lambda: prove(reviewed, composed.replace("deferred-by-budget`", "deferred-for-budget`", 1),
                                                        old_block, new_block),
        "a changed predecessor byte": lambda: prove(reviewed, composed, old_block, new_block.replace("SHALL", "SHOULD", 1)),
        "a dropped substitution": lambda: prove(reviewed, composed, old_block, new_block, SUBSTITUTIONS[:1]),
        "a composed spec of another digest": lambda: check_composed_digest(composed + "\n"),
    }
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
        reviewed, composed, old_block, new_block = inputs()
        result = prove(reviewed, composed, old_block, new_block)
        check_composed_digest(composed)
    except ProofFailure as failure:
        raise SystemExit(f"proof FAIL: {failure}")
    print("proof PASS:", result)


if __name__ == "__main__":
    main()
