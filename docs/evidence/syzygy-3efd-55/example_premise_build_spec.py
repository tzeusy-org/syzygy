#!/usr/bin/env python3
"""Build, over the CLI and library packs 2.69, the MODIFIED REQ-polaris-generation-034 of version 2.71 (syzygy-3efd.55, pursuit
2026-11-21 Q14 S2): check tests, by the cited path alone, that the running example's premise, its first step, cites a test, an example
or a documentation file of the project.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: example_premise_build_spec.py <worktree> <out>.

1. 2.66's sentence that left the premise unchecked now points to the rule (design.md D2).
2. One paragraph right after 2.66's example-findings paragraph: the rule, the path classes, its place among the findings, and that the
   render's re-check does not report it (design.md D2 to D4).
3. The first running-example scenario names the file `e1` and `e2` cite, a documentation file, so its draft still passes (design.md D5).
4. Two scenarios right after "A page the example does not pass through is declared passed by" (design.md D5).
5. The Case, Oracle and Falsifier lines cover the rule.
"""
import pathlib
import sys

V = '2.71'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-cli-library-packs/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier CLI and library packs'
PRED_VERSION = '2.69'
PRED_NAME = 'CLI and library packs'
src = (W / PREDECESSOR).read_text(encoding='utf-8')

lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = "# Dossier example premise: the running example's first step cites a test, an example or a documentation file"
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"the {PRED_NAME} version {PRED_VERSION} gave it. Check reports one more finding of kind `example` for a v22 or "
            "later draft: where the running example's first step, its premise, names a step's paragraph that cites no test, "
            "example or documentation file of the project, judged by the cited path alone under the structure record's own "
            "rules. The render's re-check does not report it, so a stored draft that passed check still renders the same bytes. "
            "No draft schema, brief, record, `machine.json` or page byte moves. Every other sentence and scenario of the "
            "predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective requirements "
            "are unchanged.")
text = '\n'.join(lines)


def once(old: str, new: str) -> None:
    global text
    assert text.count(old) == 1, (text.count(old), old[:100])
    text = text.replace(old, new, 1)


DETAIL = "`` <block>: the premise, the running example's first step, cites a test, an example or a documentation file of the project ``"

# 1. 2.66's deferral.
once("The first step states the example's premise, the case it follows; whether its citations name a test or an example file of the "
     "project is not checked by this version.",
     "The first step states the example's premise, the case it follows; from version 2.71 check tests, by the cited path alone, that "
     "it cites a test, an example or a documentation file of the project (below).")

# 2. The rule, after 2.66's example-findings paragraph.
FINDINGS = "For a v22 draft that carries `example` and whose path takes no `schema` finding at or below `$.example`, Syzygy SHALL report these repair findings"
at = [k for k, line in enumerate(text.split('\n')) if line.startswith(FINDINGS)]
assert len(at) == 1, at
RULE = ("From version 2.71, for a v22 draft that carries `example` and whose path takes no `schema` finding at or below `$.example`, "
        "where `steps[0]` names a step's paragraph and draws none of the findings the paragraph above reports at "
        "`$.example.steps[0]`, Syzygy's check SHALL report one repair finding of kind `example` at `$.example.steps[0]`, with the "
        f"detail {DETAIL}, `<block>` being the identity `steps[0]` names, where no citation of that paragraph names a premise "
        "file. A citation names a premise file where its `path`, read by the path alone under the rules of the structure record "
        "(version 2.3) at their versions, is set apart by neither `vendored-path` nor `generated-path` and either matches "
        "`tests-path`; has a directory segment, its basename aside, that is `example`, `examples`, `sample`, `samples`, `demo` or "
        "`demos`, the segments rule `server-entry` excludes; has more than one segment and a first segment that rule `docs-tree` "
        "names (`docs`, `doc` or `documentation`); or has an extension that rule `language-by-extension` names Markdown, "
        "reStructuredText or AsciiDoc. So a premise may cite `tests/save.c`, `src/note_test.go`, `examples/save/main.c`, "
        "`doc/saving.html` or `README.md`, and never only `src/note.c`, `vendor/lib/tests/save.c` or `build/examples/save.c`. No "
        "body is read, and no rule's bytes or version moves: the structure record's `rules` list is unchanged. That the cited file "
        "shows the case the premise states is the authoring session's report and the fidelity review's judgement, never a check; "
        "this finding tests the path's class alone. It follows every finding of the paragraph above and precedes the "
        "identity-screening findings of version 2.57. It is check's alone: the render's re-check of a draft that passed check "
        "reports the findings of version 2.66 and never this one, so a stored v22 or v23 draft that passed check before this "
        "version still renders the same bytes, while a new check of that draft reports it. Since the finding reads the draft "
        "alone, a draft checked under this version cannot gain it between its check and its render. A draft with this finding "
        "does not proceed to review until a resubmitted revision passes. No draft schema, brief, check record member, "
        "`machine.json`, `dossier.json`, `derived-structure.json` or page byte moves, and the provider mode renders no example.")
parts = text.split('\n')
parts[at[0] + 1:at[0] + 1] = ['', RULE]
text = '\n'.join(parts)

# 3. The first running-example scenario names what `e1` and `e2` cite.
once("each of `e1`, `e2` and `e3` Inferred, resting on sources and citing one file; and whose `example` is",
     "each of `e1`, `e2` and `e3` Inferred, resting on sources and citing one file, `README.md` for `e1` and `e2`; and whose `example` is")

# 4. Two scenarios.
NEXT = '#### Scenario: The ribbon keeps a withheld step and renders nowhere without the draft layer'
SCENARIOS = (
    "#### Scenario: The premise cites a test, an example or a documentation file\n\n"
    "- **WHEN** the draft of the first running-example scenario has `e1` cite the file `src/note.c` and nothing else, and has no other fault\n"
    "- **THEN** check reports, after every finding of version 2.66, exactly one finding of version 2.71, of kind `example` at "
    "`$.example.steps[0]`, with the detail `` e1: the premise, the running example's first step, cites a test, an example or a "
    "documentation file of the project ``, and the draft does not proceed to review\n"
    "- **AND** with `e1` citing instead any one of `tests/save.c`, `src/note_test.go`, `examples/save/main.c`, `doc/saving.html` and "
    "`README.md`, or `src/note.c` and `tests/save.c`, check reports no finding of version 2.71; with `e1` citing only "
    "`vendor/lib/tests/save.c` or only `build/examples/save.c` it reports that finding; and with the steps `[\"x9\", \"e1\"]`, `x9` "
    "naming no block, it reports the `unresolved-reference` finding of version 2.66 at `$.example.steps[0]` and no finding of "
    "version 2.71\n\n"
    "#### Scenario: A stored draft whose premise cites ordinary source still renders\n\n"
    "- **WHEN** the v22 draft of the first running-example scenario, its `e1` citing only `src/note.c`, passed check under version "
    "2.69 and its draft layer is in force\n"
    "- **THEN** the render under this version re-checks it, reports no finding, and writes every page and `machine.json` byte for "
    "byte as version 2.69 writes them\n"
    "- **AND** a new check of the same draft under this version reports the finding of version 2.71 at `$.example.steps[0]`, and "
    "the provider golden's bytes are unchanged\n\n")
once(NEXT, SCENARIOS + NEXT)

# 5. The validation lines.
CASE_END = "in schema v18, in schemas v3 to v17 and in schema v2."
once(CASE_END, CASE_END + " For the running example's premise, vary the first step's cited paths over each premise class, each set-apart ground and an "
     "ordinary source file, with the first step resolved, unresolved and drawing each finding of version 2.66.")
ORACLE_END = "fix each fixture's expected states, counts, advisories and page text as literals written from the requirement's words, outside the coverage code."
once(ORACLE_END, ORACLE_END + " For the running example's premise, fix each cited path's expected class and each expected finding as literals written from "
     "the requirement's words, outside the check code.")
FALS_END = "the advice reaches a finding, the outcome or a stored record; the review page omits the count or shows an Unknown ranking as a count; or a provider-mode byte changes."
once(FALS_END, FALS_END + " For the running example's premise: a premise citing only ordinary source, vendored or generated paths passes check; a premise "
     "citing a test, an example or a documentation file is refused; a body is read; or the render refuses a draft that passed check "
     "under version 2.69 for its premise.")

out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(text.encode('utf-8'))
print('scenarios', text.count('\n#### Scenario:'))
