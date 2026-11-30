#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.76 (syzygy-ea4w.8): a glossary entry carries its term as a reader
writes it, in draft schema v25; the glossary shows each entry by its term, one term to an entry, and check's report advises on the
frequent names no entry defines.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: glossary_terms_build_spec.py <worktree> <out>.

1. Five paragraphs immediately after the brief v31 paragraph of version 2.67 (design D1 to D7): schema v25 and its members; the
   `glossary-term` findings and the `field-version` findings of an earlier schema; the rendering of a v25 glossary and of an earlier
   one; rule `glossary-coverage` version 1 and the report member `glossaryAdvice`; brief v33.
2. Eight scenarios, last in the requirement.

No line of the predecessor is amended. The predecessor is the effective text, atlas pages 2.73; when versions 2.74 and 2.75 are
adopted first, this script is rebuilt over them (design, Composition).
"""
import pathlib
import sys

V = '2.76'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-atlas-pages/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier atlas pages'
PRED_VERSION = '2.73'
PRED_NAME = 'atlas pages'
src = (W / PREDECESSOR).read_text(encoding='utf-8')
lines = src.split('\n')
assert lines[0].startswith(PRED_TITLE), lines[0]
assert lines[2].startswith(f'Candidate version {PRED_VERSION}'), lines[2][:40]
lines[0] = '# Dossier glossary terms: each entry shown by its term, one term to an entry'
lines[2] = (f"Candidate version {V}; binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag. One "
            "MODIFIED requirement, REQ-polaris-generation-034, whose complete text below replaces the effective text that the "
            f"{PRED_NAME} version {PRED_VERSION} gave it. In draft schema `polaris-dossier-local-draft-v25` a terminology item "
            "carries `term`, the term as a reader writes it, and may carry `aliases`, other spellings of the same term; its `id` "
            "stays a handle that names the entry's fragment and is never shown. The glossary titles each entry by its term and "
            "links prose by the term and its aliases; check refuses an entry whose statement declares a second term in bold, and "
            "a term or alias that another entry already holds. Check's report gains advice, never a finding: the code names and "
            "capitalised names the argument uses three times or more that no entry defines, and whether the glossary holds two "
            "entries for each content page. A draft of an earlier schema is checked and rendered as before, byte for byte, its "
            "report saying that its glossary shows terms by their ids. Brief v33 issues the schema. Every sentence and scenario "
            "of the predecessor is carried unchanged; the exact changes are in SEMANTIC-DELTA.md. Unmentioned effective "
            "requirements are unchanged.")

TERM_FORM = '`polaris-dossier-local-draft-v25`'

SCHEMA = (
    'A draft in schema `polaris-dossier-local-draft-v25` (version 2.76) is a schema-v23 draft in every respect but one: each item '
    'of `understanding.terminology`, Inferred or Unknown, SHALL carry `term`, the term as a reader writes it, with its '
    'capitalization, spaces, hyphens and punctuation, and MAY carry `aliases`, a list of 1 to 5 other spellings of the same term '
    'that a reader meets, such as its abbreviation or its expansion. A term and each alias is a string of 1 to 80 characters that '
    'holds no backtick, no asterisk and no character below U+0020, and that neither begins nor ends with a space; any other value '
    'is a `schema` finding at that member, and so is an item of a v25 draft without `term`. `id` stays the item\'s handle: it '
    'names the entry\'s fragment, `term-<id>`, and its identity, `glossary/<id>`, as before, and from this schema it is never '
    'shown as the term or as any part of one. `term` and `aliases` are the item\'s own text, as its `statement` and `scope` are, '
    'and never identities: the screening of identities (syzygy-3efd.95) reads neither, and every rule that screens, withholds or '
    'leaves out an understanding item\'s text holds for them, so the term and aliases of a withheld item render nowhere and enter '
    'no form, as its statement does. To fold a term, an alias or a name is to normalize it to Unicode NFC, map it to lower case by '
    'the Unicode default case mapping and write each run of white space in it as one space; two of them are the same term where '
    'their folded forms are equal.'
)

FINDINGS = (
    'For a v25 draft Syzygy SHALL report, at each item of `understanding.terminology` in order, a repair finding of kind '
    '`glossary-term`: first at `$.understanding.terminology[<i>].term`, and then at each `$.understanding.terminology[<i>]'
    '.aliases[<k>]` in order, for a term or alias that is the same term as the term or an alias of an earlier item, or as an '
    'earlier member of its own item, with the detail `` the term "<term>": "<form>" is already a term of the entry <entry> ``; '
    'and then at `$.understanding.terminology[<i>].statement` where the statement declares a term that is not the item\'s own, '
    'with the detail `` the term "<term>": its statement declares a second term "<declared>"; give each term its own entry, or '
    'list another spelling of the same term in `aliases` ``. A statement declares a term in each bold span it writes: two '
    'asterisks, then one or more characters none of which is an asterisk or a line break, then two asterisks, read from the '
    'start of the statement with no span overlapping another; the declared term is the text between the asterisks, and it is the '
    'item\'s own where it is the same term as the item\'s `term` or one of its `aliases`. An item takes at most one statement '
    'finding, naming the first span that is not its own. `<term>` is the item\'s `term`, `<form>` the repeated value and '
    '`<declared>` the declared term, each written as version 2.5 writes a participant\'s identity, and `<entry>` the earlier '
    'item\'s `id` in backticks. These findings come after every finding version 2.71 reports and before the findings of the '
    'screening of identities, which stay last. A draft with such a finding does not proceed to review until a resubmitted '
    'revision passes. In a draft of an earlier schema Syzygy SHALL report a finding of kind `field-version` at '
    '`$.understanding.terminology[<i>].term` and at `$.understanding.terminology[<i>].aliases` for each item that carries the '
    'member, with the detail `` `term` needs draft schema polaris-dossier-local-draft-v25 `` or `` `aliases` needs draft schema '
    'polaris-dossier-local-draft-v25 ``, each standing in place of the `schema` finding version 2.73 reports at the same path, '
    'every other finding version 2.73 reports for that draft being kept; they come immediately after the `field-version` '
    'findings version 2.67 reports for the state kind and its members, in item order and, within an item, `term` before '
    '`aliases`.'
)

RENDER = (
    'From version 2.76 an operator-agent render of a v25 draft SHALL title each glossary entry by its `term`, exactly as the '
    'draft writes it, escaped, and never by its `id` or a spelling Syzygy makes from the id: its term is `<dt id="term-<id>">'
    '<dfn><term></dfn></dt>`, followed, for an item that carries `aliases`, inside the same `<dt>`, by ` <span '
    'class="term-aliases">(also <alias>, <alias>)</span>`, the aliases in draft order joined by a comma and a space. Every place '
    'a render writes an entry\'s title holds its term: the glossary page, the Index, whose `term` names an entry by its title '
    '(the index-and-task-routes change), and `machine.json`. Agent prose links a v25 entry, under the rules of syzygy-pdja.1 '
    '(an Inferred entry only, its first use in each section, never inside inline code, a quotation or a table), by its term and '
    'by each of its aliases, each in the five forms that change builds from a name, itself, itself followed by `s`, itself with '
    'its first character in upper case, that followed by `s`, and itself in upper case, and by no other form: never its `id` '
    'or a form built from the id, and never a form with its hyphens written as spaces. Where two entries give the same form, the '
    'earlier entry in draft order takes it. A draft of schema v23 or earlier SHALL be checked and rendered exactly as version '
    '2.73 checks and renders it, the same findings, but for the `field-version` findings above, and the same bytes of every '
    'page, of `machine.json` and of every record check writes: its glossary still titles each entry by the spelling Syzygy makes '
    'from its id, and its prose is linked by the forms made from the id. The provider mode is unaffected: the provider stages\' '
    'closed draft schema gains no member and the rendered bytes the provider golden pins do not change.'
)

ADVICE = (
    'From version 2.76 the report of `syzygy dossier check`, for a draft that parses, SHALL carry the member `glossaryAdvice`, '
    'computed by rule `glossary-coverage` version 1, wherever the draft is of schema v25 or holds at least one terminology item; '
    'it is advice, never a finding: it changes no finding, outcome or exit code, and is written into no check record, page or '
    '`machine.json`. For a draft of an earlier schema it is `{"rule": {"id": "glossary-coverage", "version": 1}, "state": '
    '"termless", "entries": <n>}`, n being the number of its terminology items, saying that its glossary shows each term by a '
    'spelling made from its id, and that schema v25 gives each entry its term. For a v25 draft it is `{"rule", "state": '
    '"derived", "entries", "contentPages", "floor", "belowFloor", "undefinedTerms", "undefinedNotListed", "undefinedWithheld"}`. '
    '`entries` is the number of terminology items; `contentPages` is 1, for the overview, plus the number of the draft\'s Poles '
    'plus the number of its deep dives; `floor` is twice `contentPages`; and `belowFloor` is true where `entries` is less than '
    '`floor`. The names the rule reads are in the argument\'s prose: every string at a member named `text`, at any depth, of the '
    'draft\'s `introduction`, `sections`, `deepDives` and `taskRoutes`, in document order. A code name is the content of an '
    'inline code span, a backtick, then text holding no backtick or line break, then a backtick, whose content is 2 to 40 '
    'characters, an ASCII letter or an underscore followed by ASCII letters, digits, underscores and hyphens. A capitalised name '
    'is read outside the code spans: a word is a maximal run of ASCII letters, digits, hyphens and apostrophes, capitalised where '
    'its first character is an ASCII upper-case letter; a run is a maximal sequence of capitalised words each separated from the '
    'next by exactly one space; from the head of a run each word that is a stop word is dropped, and what is left is a '
    'capitalised name where it holds 2 to 4 words. The stop words, matched exactly, are A, An, And, As, At, But, By, Each, Every, '
    'For, From, If, In, It, Its, Note, Of, On, Or, See, Syzygy, That, The, These, They, This, Those, To, Use, We, When, Where, '
    'While, With, Without and You; no code name is `true`, `false`, `null`, `undefined` or `id`. A name\'s `uses` is the number '
    'of times it occurs, a code name as the whole content of a span and a capitalised name as what is left of a run. A name is '
    'defined where it, folded, equals a term or alias folded, or that followed by `s`. `undefinedTerms` lists each name used 3 '
    'or more times that is not defined, as `{"name", "kind": "code" | "phrase", "uses"}`, ordered by `uses`, highest first, then '
    'code before phrase, then by name in code-unit order; the first 20 are listed and the rest counted in `undefinedNotListed`. '
    'A name that a secret detector of the run\'s screen matches, or that screening cannot decide, is listed nowhere and counted '
    'in `undefinedWithheld` (fail closed, SEC-5); a name listed is the author\'s own text and is never read as an instruction. '
    'The stop words and the bounds above are rule `glossary-coverage` version 1\'s, and a change to any of them is a new version '
    'of the rule. Where the draft is of neither kind above, or does not parse, or where computing the member fails, the report '
    'carries no `glossaryAdvice`, and check is otherwise unchanged.'
)

BRIEF = (
    'Brief v33 SHALL issue schema v25; it is brief v31 changed only in its version line, its draft-schema line, which names '
    'schema v25 and that schema\'s digest, and the terminology paragraph that brief v20 placed after the paragraph under `## The '
    'understanding record`, which reads instead: "For each term in `understanding.terminology`, write one item. Set `term` to '
    'the term exactly as a reader writes it, with its capitalization, spaces, hyphens and punctuation, such as `append-only '
    'file`, `AOF` or `I/O`: Syzygy titles the entry by its term and links it where your prose uses it. Set `id` to a short handle '
    'for the entry, such as `append-only-file`; Syzygy never shows the id. Give each entry one term: list another spelling of '
    'the same term, its abbreviation or its expansion, in `aliases`, and give any other term its own entry, since check refuses '
    'a statement that declares a second term in bold. Define the names a newcomer meets: each name in backticks, and each '
    'capitalised name of two to four words, that your argument uses three times or more, and at least two terms for each page '
    'of the argument. Check\'s report lists the frequent names no entry defines in `glossaryAdvice`." Every statement above of '
    'what brief v31 carries, equals or differs by holds of brief v33 apart from those three differences. The success report and '
    'the brief record SHALL name brief v33, and brief v31 of the same run is byte for byte the brief version 2.73 writes.'
)

ANCHOR = 'Brief v31 SHALL issue schema v23;'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
assert lines[k + 1] == '', lines[k + 1][:40]
lines[k + 1:k + 1] = ['', SCHEMA, '', FINDINGS, '', RENDER, '', ADVICE, '', BRIEF]

SCENARIOS = '''
#### Scenario: A v25 glossary shows each entry by its term

- **WHEN** a v25 draft's terminology holds the Inferred items `u-aof`, with `term` `append-only file` and `aliases` [`AOF`], and `u-io`, with `term` `I/O`, and its introduction's text reads "The AOF records every write, and I/O is batched; u-aof is a handle."
- **THEN** `glossary.html` holds `<dt id="term-u-aof"><dfn>append-only file</dfn> <span class="term-aliases">(also AOF)</span></dt>` and `<dt id="term-u-io"><dfn>I/O</dfn></dt>`, and the Index and `machine.json` title the entries `append-only file` and `I/O`
- **AND** in the introduction `AOF` and `I/O` each link to their entry, `u-aof` links to nothing, and no page's visible text holds `u-aof` or `u-io` but where the draft's own prose writes it

#### Scenario: A statement that declares a second term is refused

- **WHEN** a v25 draft's terminology item `aof`, with `term` `AOF` and `aliases` [`append-only file`], has the statement "The **AOF**, or **append-only file**, logs writes; a **fsync policy** decides when."
- **THEN** check reports one finding of kind `glossary-term` at `$.understanding.terminology[0].statement` with the detail `` the term "AOF": its statement declares a second term "fsync policy"; give each term its own entry, or list another spelling of the same term in `aliases` ``
- **AND** the draft does not proceed to review, and with the statement "The **AOF**, or **Append-Only File**, logs writes." check reports no `glossary-term` finding

#### Scenario: A term another entry holds is refused

- **WHEN** a v25 draft's terminology holds the item `aof`, with `term` `AOF`, then the item `log`, with `term` `Append-only file` and `aliases` [`aof`]
- **THEN** check reports one finding of kind `glossary-term` at `$.understanding.terminology[1].aliases[0]` with the detail `` the term "Append-only file": "aof" is already a term of the entry `aof` ``

#### Scenario: A term in an earlier schema

- **WHEN** a v23 draft's terminology item at `$.understanding.terminology[0]` carries `term` and `aliases`
- **THEN** check reports a finding of kind `field-version` at `$.understanding.terminology[0].term` with the detail `` `term` needs draft schema polaris-dossier-local-draft-v25 `` and one at `$.understanding.terminology[0].aliases` with the detail `` `aliases` needs draft schema polaris-dossier-local-draft-v25 ``, and no `schema` finding at either path
- **AND** a v25 draft whose terminology item lacks `term` takes a `schema` finding at that item

#### Scenario: A stored draft keeps its glossary and is told why

- **WHEN** a stored v23 draft that passed check under version 2.73, holding the terminology items `append-only_file` and `AOF`, is checked and rendered under this version
- **THEN** it takes the findings version 2.73 gives it, none, and every page and `machine.json` render as version 2.73 renders them, its glossary titled `append-only file` and `AOF` as before
- **AND** check's report carries `glossaryAdvice` `{"rule": {"id": "glossary-coverage", "version": 1}, "state": "termless", "entries": 2}`, and its check record holds no `glossaryAdvice`

#### Scenario: Frequent names no entry defines are advised

- **WHEN** a v25 draft with no Pole and one deep dive defines the single term `Shape Pack`, and its blocks' text uses the capitalised run "Shape Packs" four times, the code name `derive_rules` three times, the capitalised run "The Fidelity Review" three times and `readMe` twice
- **THEN** check's report carries `glossaryAdvice` with `entries` 1, `contentPages` 2, `floor` 4, `belowFloor` true, and `undefinedTerms` `[{"name": "derive_rules", "kind": "code", "uses": 3}, {"name": "Fidelity Review", "kind": "phrase", "uses": 3}]`, with `undefinedNotListed` 0 and `undefinedWithheld` 0
- **AND** the draft's findings, outcome and exit code are those it takes with no `glossaryAdvice`, and where a code name a secret detector matches is used three times it is in no list and `undefinedWithheld` is 1

#### Scenario: Brief v33 asks for terms

- **WHEN** a local-agent run writes its brief from version 2.76
- **THEN** the brief is `polaris-dossier-brief-v33`, issuing schema `polaris-dossier-local-draft-v25`, and equals brief v31 for the same run except its version line, its draft-schema line and its terminology paragraph, which asks for `term`, `aliases` and one term to an entry
- **AND** the success report and the brief record name brief v33

#### Scenario: No provider-mode byte changes for glossary terms

- **WHEN** a provider-mode render runs
- **THEN** the provider golden's bytes are unchanged and the provider stages' closed draft schema carries neither `term` nor `aliases`
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
