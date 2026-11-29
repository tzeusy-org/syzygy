#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 that states check's identity screen (syzygy-3efd.95).

Built from the code excerpts errata 2.56 bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: identity_screening_build_spec.py <worktree> <out>.

1. One paragraph after the finding-detail paragraph of version 2.56: every string at an identity member of the submitted
   draft, whatever its form, `scope` and `sessionId` among them, is screened by the secret detectors; a match, or a case
   screening cannot decide, is a `schema` finding with a fixed detail; outputs carry `withheld-identity` in its place; a
   finding's location, `blockId` and `citationId` are screened (R95 code review finding 3, notes 4 and 5; design.md D2-D4).
2. The 2.56 paragraph's last sentence points to it: the identities and those finding members are screened by the next
   paragraph, not by the detail rule (design.md D5).
3. One scenario, last in the requirement, from the code's view-level sweep (design.md D6).
"""
import pathlib
import sys

V = '2.57'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
# The predecessor: its path, the start of its title line, its version and the name the preamble gives it.
PREDECESSOR = 'openspec/changes/dossier-code-excerpts-errata/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier code excerpts errata'
PRED_VERSION = '2.56'
PRED_NAME = 'code excerpts errata'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
text = src


def replace(old, new):
    global text
    n = text.count(old)
    assert n == 1, (n, old[:90])
    text = text.replace(old, new, 1)


lines = text.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier identity screening: a secret-shaped draft identity never passes check or reaches an output'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that "
            f"{PRED_NAME} version {PRED_VERSION} gave it. It states the identity screen Syzygy ships since syzygy-3efd.95: "
            "every string at an identity member of a submitted draft, whatever its form, is screened by the secret "
            "detectors, a match or a case screening cannot decide is a `schema` finding that names no value, and no check "
            "record, run advice file or report carries such a value; a finding's location, `blockId` and `citationId` are "
            "screened as well, and inventory check screens an inventory by the same rules. No draft schema, brief version or "
            "byte of a passing draft moves; one scenario is added. Every "
            "other sentence and scenario of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. "
            "Unmentioned effective requirements are unchanged.")
text = '\n'.join(lines)

# 2 and 1. The detail rule's last sentence, then the identity paragraph.
WITHHELD_DETAIL = ('is withheld under source screening: a secret detector matches it, so it cannot be an identity; choose '
                   'another')
replace('`at`, `blockId` and `citationId`, the record\'s `sessionId`, the advisory members of the report and any other member '
        'of the record or report are not screened by it.',
        '`at`, `blockId` and `citationId`, the record\'s `sessionId`, the advisory members of the report and any other member '
        'of the record or report are not screened by it; from version 2.57 the next paragraph screens the identities, '
        '`sessionId` among them, and a finding\'s `at`, `blockId` and `citationId`.\n\n'
        f'From version {V} check SHALL screen every string at an identity member of the submitted draft, whatever its form, '
        'with the secret detectors that screen finding details. An identity member is a member whose name any draft schema '
        'types, at some position, as a handle or a list of handles, wherever that name occurs in the submitted draft, and '
        'also `scope` and `sessionId`; the string screened is the member\'s own value or each string item of a list there, at '
        'any depth of nesting. A string a detector matches, or one screening cannot decide, SHALL be a `schema` finding at that '
        f'member\'s path with the detail `{WITHHELD_DETAIL}`, after every other finding, so such a draft does not pass check '
        'and no such identity is rendered. The hero\'s identity is screened before them: where its `figure`, or the `id` of '
        'its `omitted` member, is a string a secret detector matches, read as a repository path or as a file\'s body, check '
        'SHALL refuse at stage `screen` with the reason `the hero identity is withheld by screening` before it reports any '
        'finding, so no finding, record or report names it. The schema '
        'finding a value of another form also draws is reported as before. A value a detector matches that is not a handle '
        '(a token followed by a space and a word, say) is also withheld by each of its runs of handle characters that a '
        'detector matches alone. No check record, run advice file or check report SHALL carry a withheld value: each '
        'occurrence is replaced by `withheld-identity`. A value a detector matches is replaced wherever a string or a member '
        'name equals it and wherever it occurs between word boundaries, a word being a run of letters and digits, so a '
        'sentence or a composed name that carries it is scrubbed while a word that only contains it, a digest among them, '
        'is left as written; a value screening cannot decide is replaced only where a string or a member name equals it. '
        'Every withheld value, either way, is also replaced, by the fixed words in the same spelling, wherever its JSON-quoted '
        'spelling (the value as `JSON.stringify` writes it, in double quotes, as a detail quotes it within a sentence) or its '
        'member path spelling (a `.` followed by the value, ending at the end of the string or before a character that is '
        'not a letter, a digit, `_`, `:` or `-`) occurs. In '
        'a finding\'s `at`, each run of characters between `.`, `[`, `]` and `$` that is not all digits SHALL be screened as '
        'a detail\'s word is, and one screening withholds SHALL read `withheld-member`; the location so written, with each '
        'bracketed index written `[]`, SHALL then be screened against the secret detectors, and one that does not pass SHALL '
        'read `$`. A draft with no withheld identity and no withheld run in a finding\'s location writes the bytes it wrote '
        'before. A finding\'s `blockId` or `citationId` that a detector matches, or that screening cannot decide, SHALL be left out. The identities, '
        '`blockId` and `citationId` are screened against the secret detectors only, never the bound policy\'s denied paths: '
        'a denied-path word names a file, not a secret value, and an identity asserts no path, so `id_rsa` is an identity '
        'like any other. A location\'s member names are screened against both, as a detail\'s words are, an unknown member '
        'name being text the draft wrote. `syzygy dossier inventory-check` checks an inventory by the same steps, so it runs '
        'the same identity screen, finding, scrub and location rules over the submitted inventory, whose root carries '
        '`sessionId`, and over the inventory check record and report it writes. A string at a member whose name no draft '
        'schema types as a handle is not an identity under this rule; the rules that show it screen it where they show it. '
        'A review verdict\'s `blockIds` and `spanIds`, which `syzygy dossier review-check` records, are not screened by this '
        'rule (syzygy-3efd.96).')

# 3. Its scenario, last in the requirement.
assert text.endswith('\n'), 'the predecessor ends with a newline'
text = text + ('\n#### Scenario: A secret-shaped identity fails check and no output carries it\n\n'
    '- **WHEN** a draft that passes check has every string at an identity member, `sessionId` among them and the hero\'s '
    'excepted (a withheld hero identity refuses check before any finding), replaced value by value by a distinct token-shaped value (built as the fixtures build one: the four-character prefix of a GitHub '
    'personal access token followed by 36 letters and digits, which a secret detector matches) followed by a space and '
    'the word `x`\n'
    f'- **THEN** check reports a `schema` finding with the detail `{WITHHELD_DETAIL}` at exactly each path that held one, '
    '`$.sessionId` among them, beside the schema findings the values of no handle form draw, and the draft fails check\n'
    '- **AND** none of the values, nor any token alone, appears in the check report, the check record, the run advice file '
    'or render\'s refusal, and render refuses\n')

assert '2.NN' not in text
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(text, encoding='utf-8')
print('ok', len(src.split('\n')), len(text.split('\n')), len(text.encode()) - len(src.encode()))
