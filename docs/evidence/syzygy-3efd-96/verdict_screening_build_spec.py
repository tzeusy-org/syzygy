#!/usr/bin/env python3
"""Build openspec/changes/dossier-verdict-screening/proposed/polaris-generation/spec.md (version 2.63, syzygy-3efd.96).

One complete MODIFIED REQ-polaris-generation-035, rebuilt from the effective text: version 2.28's bytes
(openspec/changes/dossier-coverage-hold/proposed/polaris-generation/spec.md, sha256 asserted below), from its requirement
heading to the end of its warrant block. One paragraph is inserted after the version 2.28 paragraph, six scenarios after the
last scenario, and one case line after the version 2.28 case line; every predecessor line is carried byte for byte, which the
script asserts and prints.

Usage: python3 verdict_screening_build_spec.py <repository root> [--check]
"""
import hashlib
import sys
from pathlib import Path

PREDECESSOR = "openspec/changes/dossier-coverage-hold/proposed/polaris-generation/spec.md"
PREDECESSOR_SHA256 = "aa65f8050d9fc2ea1b2757241403291d97ac18f3a9ec65ca45dabbcc5addd24d"
TARGET = "openspec/changes/dossier-verdict-screening/proposed/polaris-generation/spec.md"
HEADING = "### Requirement: Fresh-context review in the operator-agent mode\n"
PARAGRAPH_ANCHOR = "Since version 2.28 the fidelity review waits until every listed inventory entry has an outcome."
SCENARIO_ANCHOR = "Form: lifecycle transition.\n"
CASE_ANCHOR = "- **Case, oracle and falsifier (coverage hold):** "

HEAD = """# Dossier verdict screening

Candidate version 2.63. This amendment makes review-check of REQ-polaris-generation-035 screen every string and every member name of a fidelity or design verdict, or its whole text where it is not one bounded JSON object, with the run's secret detectors before the verdict is frozen, and await screen a verdict it writes from standard input, for bead syzygy-3efd.96 (code review R96, note 8). It composes over the effective text of 035 (after version 2.28) and binds by its agent adoption and version tag.

## MODIFIED Requirements

"""

PARAGRAPH = """Since version 2.63 Syzygy SHALL screen every string of a fidelity or design verdict, at every member and at any depth, prose and enumerated members included, and every member name, whether or not the verdict schema names that member, with the run's secret detectors alone, before it records the verdict, under the screen the run binds. A string a detector matches, or that screening cannot decide, is a validation failure at its path; a member name so withheld is one validation failure at the path of the object holding it, and the value under it is not read. Each is a `schema` problem in fixed words that name no value, after every other problem, in depth-first document order, and the verdict SHALL NOT count. A verdict that is not one bounded UTF-8 JSON object has no strings to read: Syzygy SHALL screen its decoded text whole, and where a detector matches it, screening cannot decide it, or its bytes are not UTF-8, that is one such problem at `$`, after the `not-json` problem. A verdict past the byte bound is refused before anything is frozen (version 2.18). Where anything is withheld, Syzygy SHALL freeze, in the verdict's place, a fixed document in its own words that carries none of the verdict's bytes, and the check record SHALL name that document's digest and size. The check record SHALL record `null` for a session identifier or packet digest the verdict declares where that value is withheld or lies under a withheld member name. A problem's `at` and `detail` are the only values the record takes from the verdict; in them Syzygy SHALL write `withheld-identity` in each withheld value's place by the replacement rule of REQ-polaris-generation-034 version 2.57: wherever the whole string equals the value; for a value a detector matches, also wherever it occurs between word boundaries, a word being a run of letters and digits; and, for any withheld value, wherever its JSON-quoted spelling or its member path spelling occurs. Version 2.57's location rule is not applied here: a withheld run in `at` reads `withheld-identity`, never `withheld-member` or `$`. The check record's own member names SHALL NOT be rewritten. A verdict with nothing withheld SHALL be frozen byte for byte as written. Where the screen cannot be loaded, or its policy digest or declared visibility differs from the one the run binds, Syzygy SHALL refuse the check and write nothing under `reviews/`. Where a waiting review session passes its verdict on the standard input of `syzygy dossier await --submit --stdin`, Syzygy SHALL screen it the same way, its text whole and every string and member name, before it writes the round's `verdict.json` in the session directory. Where anything is withheld it SHALL write the fixed document there in the verdict's place, refuse at the stage `screen` in fixed words, and check nothing; where the screen cannot be loaded it SHALL write nothing. No check record, report, step log, frozen verdict, file Syzygy writes in a session directory or message to another session SHALL carry text a verdict carries unless it has passed this screen. A `verdict.json` the session writes itself holds what the session wrote; Syzygy neither publishes nor sends it. This version discharges the pointer in REQ-polaris-generation-034 version 2.57 that a review verdict's `blockIds` and `spanIds` are left to syzygy-3efd.96: they are screened here. They are screened with the detectors alone, while 2.57 also screens a location's member names against the denied paths, because a verdict's names are not repository paths.

"""

SCENARIOS = """#### Scenario: Secret-shaped verdict text is never frozen or sent

- **WHEN** a review session's verdict carries a string a secret detector matches, at any member: an identifier, a list item, a quotation, the prose of a `reason` or `message`, an enumerated member, or a member the verdict schema does not name; or it carries a member name a detector matches
- **THEN** `syzygy dossier review-check` records the outcome `refused`, with a `schema` problem whose detail names no value at each such string's path, and at the path of the object holding each such member name
- **AND** the frozen verdict is Syzygy's fixed document and the check record names its digest
- **AND** neither the check record, the report, the step log nor a later repair message to another session carries the value

#### Scenario: Screening that cannot decide keeps the check record whole

- **WHEN** the secret detectors cannot decide a string or member name of the verdict
- **THEN** the verdict is refused as for a match
- **AND** the check record keeps each of its own member names, records `null` for the declared session identifier and packet digest, and names the digest of the frozen fixed document

#### Scenario: A verdict that is not one bounded JSON object is screened as text

- **WHEN** the verdict file is not one bounded UTF-8 JSON object, such as invalid JSON or a document nested past the depth bound, and its text carries a string a secret detector matches, or its bytes are not UTF-8
- **THEN** review-check records the outcome `refused`, with the `not-json` problem and one `schema` problem at `$` whose detail names no value
- **AND** the frozen verdict is Syzygy's fixed document, and no output of the check carries the value
- **AND** a verdict that is not JSON but whose text the detectors admit is frozen as written

#### Scenario: A verdict passed on standard input is screened before Syzygy writes it

- **WHEN** a waiting review session passes, on the standard input of `syzygy dossier await --submit round-N/verdict.json --stdin`, a verdict carrying a string or member name a secret detector matches
- **THEN** Syzygy writes its fixed document as the round's `verdict.json` in the session directory and refuses at the stage `screen`, checking nothing
- **AND** no file under the run or its session directories, and neither the command's output nor its error stream, carries the value
- **AND** where the screen cannot be loaded, Syzygy writes nothing

#### Scenario: Verdict screen not loaded

- **WHEN** the run's screen cannot be loaded at review-check, or its policy digest or declared visibility differs from the one the run binds
- **THEN** review-check refuses at the stage `screen`
- **AND** nothing is written under `reviews/`, `reviews/checks/` among it

#### Scenario: Clean verdict frozen as written

- **WHEN** no string or member name of the verdict is withheld
- **THEN** the frozen verdict is byte for byte the verdict file the session wrote

"""

CASE = ("- **Case, oracle and falsifier (verdict screening):** A verdict whose every string is replaced by a distinct token built at run time "
        "from parts, with a member the schema does not name and a token member name added; a verdict whose prose alone carries a token, "
        "for each verdict kind; a verdict carrying a token nested past the depth bound, an invalid JSON verdict carrying one, and bytes that "
        "are not UTF-8; the same verdicts passed on the standard input of await; a screen whose detectors throw on the verdict's strings "
        "and member names; and a screen whose policy digest or declared visibility differs from the run's. The oracle is the problem paths "
        "and detail words written in the fixture, the fixed document's bytes written as a literal, and a sweep of the report, every file "
        "the check or await writes and the repair message for each token. A token in any output, a withheld verdict that counts, a frozen "
        "or written verdict other than the fixed document, a renamed check-record member, or anything written under `reviews/` where the "
        "screen could not be loaded falsifies it.\n")


def build(root: Path) -> bytes:
    source = (root / PREDECESSOR).read_bytes()
    digest = hashlib.sha256(source).hexdigest()
    if digest != PREDECESSOR_SHA256:
        raise SystemExit(f"{PREDECESSOR} has sha256 {digest}, not the asserted {PREDECESSOR_SHA256}")
    text = source.decode("utf-8")
    assert text.count(HEADING) == 1
    block = text[text.index(HEADING):]
    assert block.count("ID: REQ-polaris-generation-035\n") == 1 and block.count("### Requirement:") == 1
    lines = block.splitlines(keepends=True)
    paragraph_at = [i for i, line in enumerate(lines) if line.startswith(PARAGRAPH_ANCHOR)]
    scenario_at = [i for i, line in enumerate(lines) if line == SCENARIO_ANCHOR]
    case_at = [i for i, line in enumerate(lines) if line.startswith(CASE_ANCHOR)]
    assert len(paragraph_at) == 1 and len(scenario_at) == 1 and len(case_at) == 1
    p, s, c = paragraph_at[0], scenario_at[0], case_at[0]
    assert lines[p + 1] == "\n" and p < s < c
    out = lines[:p + 2] + [PARAGRAPH] + lines[p + 2:s] + [SCENARIOS] + lines[s:c + 1] + [CASE] + lines[c + 1:]
    built = HEAD + "".join(out).rstrip("\n") + "\n"
    # Every predecessor line is carried byte for byte, in order.
    built_lines = built.splitlines(keepends=True)
    at = 0
    for line in lines:
        while built_lines[at] != line:
            at += 1
        at += 1
    before = block.count("#### Scenario:")
    after = built.count("#### Scenario:")
    print(f"predecessor 035: {len(lines)} lines, {before} scenarios; successor: {after} scenarios (+{after - before})")
    return built.encode("utf-8")


def main() -> None:
    root = Path(sys.argv[1])
    built = build(root)
    target = root / TARGET
    if "--check" in sys.argv:
        if target.read_bytes() != built:
            raise SystemExit(f"{TARGET} differs from the build")
        print(f"{TARGET} matches the build")
        return
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(built)
    print(f"wrote {TARGET} sha256 {hashlib.sha256(built).hexdigest()}")


if __name__ == "__main__":
    main()
