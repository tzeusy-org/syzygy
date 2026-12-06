#!/usr/bin/env python3
"""Composition proof for REQ-polaris-generation-034 version 2.102 (syzygy-fnry.10, syzygy-3efd.49).

The reviewed bytes are the version 2.101 composition at REVIEWED_COMMIT (sha256 d1cbdd1a...546f), built over the dossier profile
flamegraphs REQ-034 (2.100, A-414) and reviewed by R-SUBSYS-COMPOSE-1. Main adopted another 2.101 (dossier computed-count basis,
A-415) first, and basis inserts at exactly the three junctions where the reviewed runs sit, so the change is composed as 2.102 over
basis's REQ-034. This script proves the composition changes nothing else:

1. The reviewed spec splits into its head, flamegraphs' REQ-034 block (read from tag polaris-dossier-profile-flamegraphs-v2.100)
   byte for byte, and exactly three inserted runs, found by a line diff that admits insertions alone. Run 3 begins with the blank
   line that separates it from flamegraphs' last scenario.
2. Basis's REQ-034 block is read from the adopted tag polaris-dossier-computed-count-basis-v2.101 (never the working tree), from
   its heading to the end of that spec. A line diff against flamegraphs' block must find exactly three edits, B1, B2 and B3, each a
   pure insertion at the flamegraphs line where the reviewed run of the same junction was inserted: B1 a paragraph before the first
   scenario, B2 a case bullet after the falsifier, B3 three scenarios at the end.
3. Each junction is the end of basis's insertion there: J1 after B1, J2 after B2, J3 after B3, the end of the block. Both blocks end
   their spec with no trailing blank line, so no separator is owed.
4. The head before the block, in the reviewed and the composed spec alike, is the literal HEAD: the title, the candidate banner and
   the `## MODIFIED Requirements` heading.
5. The composed spec equals HEAD, then basis's block with the reviewed runs inserted at J1, J2 and J3 after exactly the
   substitutions in SUBSTITUTIONS, each applied exactly once: the version in the case bullet and in the body's opening sentence.
6. The composed spec's bytes are the digest COMPOSED_SHA.

`--selftest` runs negative controls: a run at a wrong position (before basis's insertion, at each of the three junctions), a
changed head byte, one changed byte in a run, an unlisted extra substitution, a changed predecessor byte and a dropped substitution
must each fail the proof, and a composed spec of any other digest must fail its digest check. Read-only; needs git.
"""
import difflib
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SPEC = "openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md"
REVIEWED_COMMIT = "33980dc52a5969d19b8c6450a852100197c3d2fc"
REVIEWED_SHA = "d1cbdd1ad2108ce1c7602f5dedca739f1bc7aa634e8bbf443ca243b0ea81546f"
OLD_PRED = "openspec/changes/dossier-profile-flamegraphs/proposed/polaris-generation/spec.md"
OLD_PRED_TAG = "polaris-dossier-profile-flamegraphs-v2.100"
NEW_PRED = "openspec/changes/dossier-computed-count-basis/proposed/polaris-generation/spec.md"
NEW_PRED_TAG = "polaris-dossier-computed-count-basis-v2.101"
COMPOSED_SHA = "1be3c048aedc6a65bc567755d9b2495e333d2c441bb093ee255291b2c09f554d"
START = "### Requirement: Agent brief and mechanically checked draft\n"
END = "### Requirement: Fresh-context review in the operator-agent mode\n"
HEAD = ("# Operator-agent dossier subsystem exploration\n\nCandidate amendment. Adoption and its version tag identify the effective version.\n\n"
        "## MODIFIED Requirements\n\n")
FIRST_SCENARIO = "#### Scenario: Brief carries topics, rules and schema\n"
FALSIFIER = "- **Falsifier:** An altered, elided, joined or out-of-range quotation passes;"
SUBSTITUTIONS = [
    ("(subsystem exploration, version 2.101)", "(subsystem exploration, version 2.102)"),
    ("From version 2.101, for a first brief", "From version 2.102, for a first brief"),
]


class ProofFailure(Exception):
    pass


def git_show(commit: str, path: str) -> str:
    return subprocess.run(["git", "-C", str(ROOT), "show", f"{commit}:{path}"], check=True, capture_output=True).stdout.decode("utf-8")


def last_block(source: str, label: str) -> str:
    if source.count(START) != 1 or END in source:
        raise ProofFailure(f"{label} does not hold the REQ-034 block exactly once as its last block")
    return source[source.index(START):]


def inserted(old: list[str], new: list[str], label: str) -> list[tuple[int, int, int]]:
    """(old line, new start, new end) of each insertion turning `old` into `new`; any other difference fails."""
    found = []
    for op, i1, _i2, j1, j2 in difflib.SequenceMatcher(None, old, new, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        if op != "insert":
            raise ProofFailure(f"a non-insertion difference ({op}) in {label} at predecessor line {i1 + 1}")
        found.append((i1, j1, j2))
    if len(found) != 3:
        raise ProofFailure(f"expected three insertions in {label}, found {len(found)}")
    return found


def reviewed_runs(reviewed: str, old_block: str) -> tuple[str, list[str], list[int]]:
    """The head, the three runs and their flamegraphs line positions of the reviewed spec."""
    if hashlib.sha256(reviewed.encode("utf-8")).hexdigest() != REVIEWED_SHA:
        raise ProofFailure("the reviewed bytes are not the reviewed digest")
    at = reviewed.find(START)
    head, body = reviewed[:at], reviewed[at:]
    new = body.splitlines(keepends=True)
    runs = inserted(old_block.splitlines(keepends=True), new, "the reviewed spec")
    return head, ["".join(new[j1:j2]) for _i, j1, j2 in runs], [i for i, _j1, _j2 in runs]


def junctions(old_block: str, new_block: str, run_positions: list[int]) -> list[int]:
    """J1, J2, J3: the end of basis's insertion at each junction where a reviewed run sits."""
    old, new = old_block.splitlines(keepends=True), new_block.splitlines(keepends=True)
    edits = inserted(old, new, "basis's block")
    if [i for i, _j1, _j2 in edits] != run_positions:
        raise ProofFailure("basis does not insert at the reviewed runs' junctions")
    if not (edits[0][2] <= new.index(FIRST_SCENARIO)):
        raise ProofFailure("B1 does not precede the first scenario")
    falsifier = [k for k, line in enumerate(new) if line.startswith(FALSIFIER)]
    if len(falsifier) != 1 or edits[1][1] != falsifier[0] + 1:
        raise ProofFailure("B2 does not follow the falsifier bullet")
    if edits[2][2] != len(new) or old[-1] == "\n" or new[-1] == "\n":
        raise ProofFailure("B3 does not end a block that ends its spec without a trailing blank line")
    return [j2 for _i, _j1, j2 in edits]


def compose(new_block: str, runs: list[str], at: list[int], substitutions) -> str:
    joined = "\x00".join(runs)
    for old, new in substitutions:
        if joined.count(old) != 1:
            raise ProofFailure(f"a substitution does not apply exactly once: {old[:50]!r}")
        joined = joined.replace(old, new)
    lines = new_block.splitlines(keepends=True)
    out, prev = [HEAD], 0
    for run, where in zip(joined.split("\x00"), at, strict=True):
        out += ["".join(lines[prev:where]), run]
        prev = where
    out.append("".join(lines[prev:]))
    return "".join(out)


def prove(reviewed: str, composed: str, old_block: str, new_block: str, substitutions=SUBSTITUTIONS, at=None) -> dict:
    head, runs, positions = reviewed_runs(reviewed, old_block)
    if head != HEAD or not composed.startswith(HEAD) or composed[len(HEAD):].find(START) != 0:
        raise ProofFailure("a head is not the literal title, banner and MODIFIED heading")
    where = junctions(old_block, new_block, positions) if at is None else at
    if compose(new_block, runs, where, substitutions) != composed:
        raise ProofFailure("the composed spec is not basis's block with the reviewed runs at J1, J2, J3 after the listed substitutions")
    return {"runs (lines)": [len(r.splitlines()) for r in runs], "junctions (block lines)": where,
            "substitutions": len(substitutions), "composed sha256": hashlib.sha256(composed.encode("utf-8")).hexdigest()}


def inputs() -> tuple[str, str, str, str]:
    reviewed = git_show(REVIEWED_COMMIT, SPEC)
    old_block = last_block(git_show(OLD_PRED_TAG, OLD_PRED), "flamegraphs")
    new_block = last_block(git_show(NEW_PRED_TAG, NEW_PRED), "basis")
    composed = (ROOT / SPEC).read_text(encoding="utf-8")
    return reviewed, composed, old_block, new_block


def check_composed_digest(composed: str) -> None:
    if hashlib.sha256(composed.encode("utf-8")).hexdigest() != COMPOSED_SHA:
        raise ProofFailure("the composed bytes are not the recorded digest")


def selftest() -> None:
    reviewed, composed, old_block, new_block = inputs()
    prove(reviewed, composed, old_block, new_block)
    check_composed_digest(composed)
    _head, _runs, positions = reviewed_runs(reviewed, old_block)
    at = junctions(old_block, new_block, positions)
    starts = [j1 for _i, j1, _j2 in inserted(old_block.splitlines(keepends=True), new_block.splitlines(keepends=True), "basis")]
    probe = "Subsystems are ordered the root first"
    if composed.count(probe) != 1 or any(s >= a for s, a in zip(starts, at)):
        raise SystemExit("selftest fixture is not as expected")
    wrong = lambda k: [starts[i] if i == k else at[i] for i in range(3)]
    controls = {
        "a run at a wrong position (J1 before basis's paragraph)": lambda: prove(reviewed, composed, old_block, new_block, at=wrong(0)),
        "a run at a wrong position (J2 before basis's case bullet)": lambda: prove(reviewed, composed, old_block, new_block, at=wrong(1)),
        "a run at a wrong position (J3 before basis's scenarios)": lambda: prove(reviewed, composed, old_block, new_block, at=wrong(2)),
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
