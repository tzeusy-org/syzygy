#!/usr/bin/env python3
"""Build openspec/changes/dossier-verdict-screening/proposed/polaris-generation/spec.md (version 2.63, syzygy-3efd.96).

One complete MODIFIED REQ-polaris-generation-035, rebuilt from the effective text: version 2.28's bytes
(openspec/changes/dossier-coverage-hold/proposed/polaris-generation/spec.md, sha256 asserted below), from its requirement
heading to the end of its warrant block. One paragraph is inserted after the version 2.28 paragraph, four scenarios after the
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

Candidate version 2.63. This amendment makes review-check of REQ-polaris-generation-035 screen every string and every member name of a fidelity or design verdict with the run's secret detectors before the verdict is frozen, for bead syzygy-3efd.96 (code review R96, note 8). It composes over the effective text of 035 (after version 2.28) and binds by its agent adoption and version tag.

## MODIFIED Requirements

"""

PARAGRAPH = """Since version 2.63 Syzygy SHALL screen every string of a fidelity or design verdict, at every member and at any depth, prose and enumerated members included, and every member name, whether or not the verdict schema names that member, with the run's secret detectors alone, before it records the verdict, under the screen the run binds. A string or member name a detector matches, or that screening cannot decide, is a validation failure at its path, recorded in fixed words that name no value, and the verdict SHALL NOT count. Syzygy SHALL then freeze, in the verdict's place, a fixed document in its own words that carries none of the verdict's bytes, and the check record SHALL name that document's digest and size. The check record SHALL record `null` for a session identifier or packet digest the verdict declares where that value is withheld or lies under a withheld member name. Wherever a problem's path or detail spells a withheld value, the record and every output of the check SHALL carry the Syzygy-written words `withheld-identity` in its place. The check record's own member names SHALL NOT be rewritten. A verdict with no such value SHALL be frozen byte for byte as written. Where the screen cannot be loaded, or its policy digest or declared visibility differs from the one the run binds, Syzygy SHALL refuse the check and freeze nothing. No text a verdict carries SHALL be sent to another session, or reach any page or store, unless it has passed this screen.

"""

SCENARIOS = """#### Scenario: Secret-shaped verdict text is never frozen or sent

- **WHEN** a review session's verdict carries a string a secret detector matches, at any member: an identifier, a list item, a quotation, the prose of a `reason` or `message`, an enumerated member, or a member the verdict schema does not name; or it carries a member name a detector matches
- **THEN** `syzygy dossier review-check` records the outcome `refused`, with a `schema` problem at each such path whose detail names no value
- **AND** the frozen verdict is Syzygy's fixed document and the check record names its digest
- **AND** neither the check record, the report, the step log nor a later repair message to another session carries the value

#### Scenario: Screening that cannot decide keeps the check record whole

- **WHEN** the secret detectors cannot decide a string or member name of the verdict
- **THEN** the verdict is refused as for a match
- **AND** the check record keeps each of its own member names, records `null` for the declared session identifier and packet digest, and names the digest of the frozen fixed document

#### Scenario: Verdict screen not loaded

- **WHEN** the run's screen cannot be loaded at review-check, or its policy digest or declared visibility differs from the one the run binds
- **THEN** review-check refuses at the stage `screen`
- **AND** nothing is written under `reviews/`

#### Scenario: Clean verdict frozen as written

- **WHEN** no string or member name of the verdict is withheld
- **THEN** the frozen verdict is byte for byte the verdict file the session wrote

"""

CASE = ("- **Case, oracle and falsifier (verdict screening):** A verdict whose every string is replaced by a distinct token built at run time "
        "from parts, with a member the schema does not name and a token member name added; a verdict whose prose alone carries a token; a "
        "screen whose detectors throw on the verdict's strings and member names; and a screen whose policy digest or declared visibility "
        "differs from the run's. The oracle is the problem paths and detail words written in the fixture, the fixed document's bytes "
        "written as a literal, and a sweep of the report, every file the check writes and the repair message for each token. A token in "
        "any output, a withheld verdict that counts, a frozen verdict other than the fixed document, a renamed check-record member, or a "
        "frozen verdict where the screen could not be loaded falsifies it.\n")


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
