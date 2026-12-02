#!/usr/bin/env python3
"""Build the MODIFIED REQ-polaris-generation-034 of version 2.76 (syzygy-ea4w.8): a glossary entry carries its term as a reader
writes it, in draft schema v25; the glossary shows each entry by its term, one term to an entry, and check's report advises on the
frequent names no entry defines.

Built from the predecessor's bytes by anchored edits; every edit asserts its anchor occurs exactly once.
Usage: glossary_terms_build_spec.py <worktree> <out>.

1. Five paragraphs immediately after the brief v32 paragraph of version 2.74 (design D1 to D7): schema v25 and its members; the
   `glossary-term` findings and the `field-version` findings of an earlier schema; the rendering of a v25 glossary and of an earlier
   one, with the term-linking rules every render follows; rule `glossary-coverage` version 1 and the report member
   `glossaryAdvice`; brief v33.
2. Thirteen scenarios, last in the requirement.

Repaired after review R-GLOSSARY-SPEC-1 (design, Review): the linking rules are stated as clauses (B1); the coverage rule takes
quotations out (B2); withheld names are taken out before the cap (B3); a failed computation is Unknown (B4); aliases are escaped
(B5); notes 6 to 16.

No line of the predecessor is amended. The predecessor is the effective text, decision-record harvest 2.75 (over page views 2.74).
Rebuilt over it from the build over atlas pages 2.73 (design D8): the predecessor constants, the anchor (the brief v32 paragraph, the
place the brief v31 paragraph held, one version on), and the sentences that name the predecessor's schema, brief, version or last
field-version findings, each moved one version on; `glossary_terms_rebuild_proof.py` beside this file proves no other byte moved.
"""
import pathlib
import sys

V = '2.76'
W = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])
PREDECESSOR = 'openspec/changes/dossier-decision-harvest/proposed/polaris-generation/spec.md'
PRED_TITLE = '# Dossier decision-record harvest'
PRED_VERSION = '2.75'
PRED_NAME = 'decision-record harvest'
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
    'A draft in schema `polaris-dossier-local-draft-v25` (version 2.76) is a schema-v24 draft in every respect but one: each item '
    'of `understanding.terminology`, Inferred or Unknown, SHALL carry `term`, the term as a reader writes it, with its '
    'capitalization, spaces, hyphens and punctuation, and MAY carry `aliases`, a list of 1 to 5 other spellings of the same term '
    'that a reader meets, such as its abbreviation or its expansion. A term and each alias is a string of 1 to 80 Unicode code '
    'points that holds no backtick (U+0060), no asterisk (U+002A) and no code point of the general categories Cc (the C0 '
    'controls, U+007F and the C1 controls), Cf (the format characters, the bidirectional controls U+202A to U+202E and U+2066 to '
    'U+2069 among them), Zl or Zp (U+2028 and U+2029), and whose first and last code points are not White_Space (the Unicode '
    'property). Any other value is a `schema` finding at that member, `$.understanding.terminology[<i>].term` or '
    '`$.understanding.terminology[<i>].aliases[<k>]`, and an item of a v25 draft without `term` is a `schema` finding at '
    '`$.understanding.terminology[<i>].term` with the detail `is required`, as any missing member is. `id` stays the item\'s '
    'handle: it names the entry\'s fragment, `term-glossary/<id>`, and its identity, `glossary/<id>`, as before, and from this schema it is '
    'never shown as the term or as any part of one. `term` and `aliases` are the item\'s own text, as its `statement` and '
    '`scope` are, and never identities: the screening of identities (version 2.57) reads neither, and every '
    'rule that screens, withholds or leaves out an understanding item\'s text holds for them, so the term and aliases of a '
    'withheld item render nowhere and enter no form, as its statement does. A term or alias that a secret detector of the run\'s screen matches, or that screening cannot decide, is withheld as a statement is, and it withholds its item from the glossary: the item gives no glossary entry, Index name or link form, the understanding page titles it with the text `[withheld: a secret detector matches this text]`, and no page or `machine.json` holds the value; check is unchanged by it (fail closed, SEC-5). To fold a term, an alias or a name is to normalize it '
    'to Unicode NFC, map it to lower case by the Unicode default case mapping, write each maximal run of White_Space code points '
    'in it as one space (U+0020) and remove a space at its start or end; two of them are the same term where their folded forms '
    'are equal.'
)

FINDINGS = (
    'For a v25 draft Syzygy SHALL report, at each item of `understanding.terminology` in order, a repair finding of kind '
    '`glossary-term`: first at `$.understanding.terminology[<i>].term`, and then at each `$.understanding.terminology[<i>]'
    '.aliases[<k>]` in order, for a term or alias that is the same term as the term or an alias of an earlier item, or as an '
    'earlier member of its own item, with the detail `` the term "<term>": "<form>" is already a term of the entry <entry> ``, '
    '`<entry>` being the earlier item\'s `id` in backticks, or the item\'s own `id` in backticks where the earlier member is its '
    'own; and then one finding where the item declares a term that is not its own, at `$.understanding.terminology[<i>]'
    '.statement` or `$.understanding.terminology[<i>].scope`, whichever holds the first such span, the statement read before the '
    'scope, with the detail `` the term "<term>": its <member> declares a second term "<declared>"; give each term its own entry, '
    'or list another spelling of the same term in `aliases` ``, `<member>` being `statement` or `scope`. A statement or a scope '
    'declares a term in each bold span it writes: two asterisks, then one or more code points none of which is an asterisk or a '
    'line break, then two asterisks, read from the start of the text with no span overlapping another, a line break being U+000A, '
    'U+000D, U+2028 or U+2029; the declared term is the text between the asterisks, and it is the item\'s own where it is the '
    'same term as the item\'s `term` or one of its `aliases`. An item takes at most one such finding, naming the first span that '
    'is not its own. `<term>` is the item\'s `term`, `<form>` the repeated value and `<declared>` the declared term, each written '
    'as a JSON string, between straight double quotes with JSON\'s escapes. These findings come after every finding version 2.75 reports and before the '
    'findings of the screening of identities, which stay last. A draft with such a finding does not proceed to review until a '
    'resubmitted revision passes. In a draft of an earlier schema Syzygy SHALL report a finding of kind `field-version` at '
    '`$.understanding.terminology[<i>].term` and at `$.understanding.terminology[<i>].aliases` for each item that carries the '
    'member, with the detail `` `term` needs draft schema polaris-dossier-local-draft-v25 `` or `` `aliases` needs draft schema '
    'polaris-dossier-local-draft-v25 ``, each standing in place of the `schema` finding version 2.75 reports at the same path, '
    'every other finding version 2.75 reports for that draft being kept; they come immediately after the `field-version` '
    'findings version 2.74 reports for `question`, `pageType` and `viewOmitted`, in item order and, within an item, `term` before '
    '`aliases`.'
)

RENDER = (
    'From version 2.76 an operator-agent render of a v25 draft SHALL title each glossary entry by its `term`, exactly as the '
    'draft writes it, and never by its `id` or a spelling Syzygy makes from the id: its term is `<dt id="term-glossary/<id>"><dfn><term>'
    '</dfn></dt>`, followed, for an item that carries `aliases`, inside the same `<dt>`, by ` <span class="term-aliases">(also '
    '<alias>, <alias>)</span>`, the aliases in draft order joined by a comma and a space. The term and each alias are escaped '
    'wherever a page writes them, each of `&`, `<`, `>`, `"` and `\'` as `&amp;`, `&lt;`, `&gt;`, `&quot;` and `&#39;`, in the '
    '`<dfn>`, the aliases\' span, a term link\'s text and its `aria-label`, and the Index. Every place a render writes an '
    'entry\'s title holds its term, as written: the glossary page, the understanding page\'s terminology group, the Index, whose `term` names an entry by its title (the '
    'index-and-task-routes change), and `machine.json`. The Index lists as naming a v25 entry each block whose text holds its term or one of its aliases, matched as the Index matches a glossary name (as a whole word, in any case, with or without an `s` after it), never its id or a spelling with a hyphen written as a space; an earlier entry is matched as before. In every render, of any schema, agent prose links a glossary term by '
    'these rules, which state the linking every render has made since the glossary first linked terms. The entries that link are '
    'the glossary\'s Inferred entries as rendered, never an Unknown or withheld one, and none while the draft layer is Unknown. '
    'Each entry gives its names: for a v25 draft its term, then each of its aliases in order; for a draft of an earlier schema '
    'its id, then the id with each hyphen written as a space, then the id with each underscore written as a space, a repeated '
    'name given once. Each name gives five forms, in this order: the name; the name followed by `s`; the name with its first code '
    'point mapped to upper case by the Unicode default case mapping; that followed by `s`; and the whole name so mapped to upper '
    'case. A form names the first entry, in draft order, that gives it, and an empty form names none. Terms are matched in the '
    'prose segments of each claim block a page draws, after the render has escaped the text and written each inline code span, a '
    'backtick, one or more code points none of which is a backtick or U+000A, then a backtick, as a `<code>` element; never inside '
    'a `<code>` element, a quotation, a heading, a title, a caption, a figure, a table, a non-normative block or a withheld block. '
    'A form, itself escaped, matches case for case, never folded, only where the code point before it is not a letter (L), a '
    'number (N), `_`, `&`, `;`, `/`, `.` or `-`, and the code point after it is not a letter, a number, `_`, `/` or `-`, nor a '
    '`.` followed by a letter or a number. The text is read left to right and matches do not overlap; where several forms could '
    'match at one position, the longest form in UTF-16 code units, measured before escaping, is taken, and among forms of equal '
    'length the one given first. A match links where its entry has not yet been linked in the same scope and is otherwise left '
    'as text: a scope is the introduction, each section, each item of a worth-knowing callout, each task route and each deep '
    'dive, and a match inside a collapsed element links without using up its entry\'s first link in the scope around it. A link '
    'is `<a class="term" href="<the entry on glossary.html>" aria-label="<match>, glossary entry"><match><span class="term-pop" '
    '...>`, `<match>` being the matched text as escaped. A form that holds `&lt;`, `&gt;`, `&quot;` or `&#39;` as written matches nothing and never links: its text is written escaped, as any prose is. A draft of schema v24 or earlier SHALL be rendered exactly as version '
    '2.75 renders it, the same bytes of every page and of `machine.json`: its glossary still titles each entry by the spelling '
    'Syzygy makes from its id. It SHALL be checked as version 2.75 checks it, the same findings and the same bytes of every record '
    'check writes, where it carries neither `term` nor `aliases`; where it carries either, its check record differs only by the '
    '`field-version` findings above. The provider mode is unaffected: the provider stages\' closed draft schema gains no member '
    'and the rendered bytes the provider golden pins do not change.'
)

ADVICE = (
    'From version 2.76 the report of `syzygy dossier check`, for every draft that parses, SHALL carry the member '
    '`glossaryAdvice`, computed by rule `glossary-coverage` version 1. It is advice, never a finding: it changes no finding, '
    'outcome or exit code, and is written into no check record, page or `machine.json`. For a draft of an earlier schema, or of a schema version Syzygy does not know, it is '
    '`{"rule": {"id": "glossary-coverage", "version": 1}, "state": "termless", "entries": <n>}` where the draft holds n '
    'terminology items, n at least 1, saying that its glossary shows each term by a spelling made from its id and that schema v25 '
    'gives each entry its term; and `{"rule", "state": "empty"}` where it holds none, saying that its glossary is empty and that '
    'schema v25 asks for terms. For a v25 draft it is `{"rule", "state": "derived", "entries", "contentPages", "floor", '
    '"belowFloor", "undefinedTerms", "undefinedNotListed", "undefinedWithheld"}`. `entries` is the number of terminology items; '
    '`contentPages` is 1, for the overview, plus the number of the draft\'s Poles plus the number of its deep dives; `floor` is '
    'twice `contentPages`; and `belowFloor` is true where `entries` is less than `floor`. The rule reads the author\'s own words '
    'in the argument and nothing else: every string at a member named `text`, at any depth, of the draft\'s `introduction`, '
    '`sections`, `deepDives` and `taskRoutes`, in document order, with each quotation taken out. A quotation is found by the '
    'lead-in rule by which check finds a block\'s quotations: from the straight quote after `The project states:` to the last '
    'straight quote before the next lead-in or the end of the text; a lead-in whose quote never closes takes out the text from '
    'that quote to the next lead-in or the end, and a lead-in followed by no quote takes out nothing. What is left is read in '
    'pieces, one between each two quotations, so no name runs across a quotation. A code name is the content of an inline code '
    'span, a backtick, one or more code points none of which is a backtick or U+000A, then a backtick, the spans read from the '
    'left as the render reads them, whose content is 2 to 40 code points, an ASCII letter or `_` followed by ASCII letters, '
    'digits, `_` and `-`; no code name is `true`, `false`, `null`, `undefined` or `id`. A capitalised name is read outside the '
    'code spans: a word is a maximal run of ASCII letters, digits, `-` and `\'`, capitalised where its first character is an '
    'ASCII upper-case letter; a run is a maximal sequence of capitalised words each separated from the next by exactly one space '
    '(U+0020). A run\'s first word is dropped where it begins a sentence, that is where nothing but white space comes before it in '
    'its piece, or where the last code point before it, past any white space, is `.`, `!`, `?` or `:`; and from the head of what '
    'is left each word that is a stop word is dropped; what is left then is a capitalised name where it holds 2 to 4 words. The '
    'stop words, matched exactly, are A, An, And, As, At, But, By, Each, Every, For, From, If, In, It, Its, Note, Of, On, Or, '
    'See, Syzygy, That, The, These, They, This, Those, To, Use, We, When, Where, While, With, Without and You. Names are counted '
    'as exact strings, never folded: a name\'s `uses` is the number of times it occurs, a code name as the whole content of a '
    'span and a capitalised name as what is left of a run. A name is defined where it, folded, equals a term or alias folded, or '
    'that followed by `s`. The undefined names are the names used 3 or more times that are not defined. Each undefined name is '
    'first screened by the secret detectors of the run\'s screen: one that a detector matches, or that screening cannot decide, '
    'is listed nowhere and counted in `undefinedWithheld` (fail closed, SEC-5). The others are ordered by `uses`, highest first, '
    'then a code name before a capitalised name, then by name in code-unit order; the first 20 are listed in `undefinedTerms`, '
    'each `{"name", "kind": "code" | "phrase", "uses"}`, and the rest counted in `undefinedNotListed`, so the listed names and the '
    'two counts partition the undefined names. A listed name is the author\'s own text, and the report classes the member so. '
    'Where computing the member fails, the report carries `{"rule", "state": "unknown", "reason": "computation-failed"}`, never '
    'a count, and check is otherwise unchanged. A report carries no `glossaryAdvice` only where the draft does not parse. The '
    'stop words, the reasons and the bounds above are rule `glossary-coverage` version 1\'s, and a change to any of them is a new '
    'version of the rule.'
)

BRIEF = (
    'Brief v33 SHALL issue schema v25; it is brief v32 changed only in its version line, its draft-schema line, which names '
    'schema v25 and that schema\'s digest, and the terminology paragraph that brief v20 placed after the paragraph under `## The '
    'understanding record`, which reads instead: "For each term in `understanding.terminology`, write one item. Set `term` to '
    'the term exactly as a reader writes it, with its capitalization, spaces, hyphens and punctuation, such as `append-only '
    'file`, `AOF` or `I/O`: Syzygy titles the entry by its term and links it where your prose uses it. Set `id` to a short handle '
    'for the entry, such as `append-only-file`; Syzygy never shows the id. Give each entry one term: list another spelling of '
    'the same term, its abbreviation or its expansion, in `aliases`, and give any other term its own entry. Do not write bold in '
    'a statement or scope: Syzygy shows the asterisks as written, and check reads each `**…**` span there as a term the entry '
    'declares, refusing one that is not the entry\'s term or an alias. Define the names a newcomer meets: each name in '
    'backticks, and each capitalised name of two to four words, that your argument uses three times or more, and at least two '
    'terms for each page of the argument. Check\'s report lists the frequent names no entry defines in `glossaryAdvice`." Every '
    'statement above of what brief v32 carries, equals or differs by holds of brief v33 apart from those three differences. The '
    'success report and the brief record SHALL name brief v33, and brief v32 of the same run is byte for byte the brief version '
    '2.75 writes.'
)

ANCHOR = 'Brief v32 SHALL issue schema v24;'
at = [k for k, line in enumerate(lines) if line.startswith(ANCHOR)]
assert len(at) == 1, at
k = at[0]
assert lines[k + 1] == '', lines[k + 1][:40]
lines[k + 1:k + 1] = ['', SCHEMA, '', FINDINGS, '', RENDER, '', ADVICE, '', BRIEF]

SCENARIOS = '''
#### Scenario: A v25 glossary shows each entry by its term

- **WHEN** a v25 draft's terminology holds the Inferred items `u-aof`, with `term` `append-only file` and `aliases` [`AOF`], and `u-io`, with `term` `I/O`, and its introduction's text reads "The AOF records every write, and I/O is batched; u-aof is a handle."
- **THEN** `glossary.html` holds `<dt id="term-glossary/u-aof"><dfn>append-only file</dfn> <span class="term-aliases">(also AOF)</span></dt>` and `<dt id="term-glossary/u-io"><dfn>I/O</dfn></dt>`, and the Index and `machine.json` title the entries `append-only file` and `I/O`
- **AND** in the introduction `AOF` and `I/O` each link to their entry, `u-aof` links to nothing, and no page's visible text holds `u-aof` or `u-io` but where the draft's own prose writes it

#### Scenario: A term and its aliases are escaped

- **WHEN** a v25 draft's Inferred terminology item `rd` has `term` `R&D` and `aliases` [`<R&D>`], and a section's text reads "Spend on R&D grows."
- **THEN** `glossary.html` holds `<dt id="term-glossary/rd"><dfn>R&amp;D</dfn> <span class="term-aliases">(also &lt;R&amp;D&gt;)</span></dt>`, the section's `R&amp;D` is a link whose `aria-label` is `R&amp;D, glossary entry`, the Index holds `<span class="index-name">R&amp;D</span>`, and no page holds an unescaped `<R&D>`
- **AND** where instead the item's `term`, or one of its aliases, is a value a secret detector of the run's screen matches, check reports what it reports without that value, and the item has no glossary entry, Index name or link form, the understanding page titles it `[withheld: a secret detector matches this text]`, and no page or `machine.json` holds the value

#### Scenario: The longest form links, and a punctuated term keeps its boundaries

- **WHEN** a v25 draft's Inferred items are `ao`, with `term` `append-only`, then `aof`, with `term` `append-only file`, then `io`, with `term` `I/O`, and one section's text reads "The append-only file grows; each append-only log is small. I/O-bound work waits on I/O."
- **THEN** in that section `append-only file` links to `aof`, never `append-only` to `ao`, the following `append-only` links to `ao`, the `I/O` of `I/O-bound` links to nothing, and the last `I/O` links to `io`
- **AND** a second `append-only` later in the same section is left as text, and the same text inside a `<code>` element, a heading or a table cell links nothing

#### Scenario: A statement that declares a second term is refused

- **WHEN** a v25 draft's terminology item `aof`, with `term` `AOF` and `aliases` [`append-only file`], has the statement "The **AOF**, or **append-only file**, logs writes; a **fsync policy** decides when."
- **THEN** check reports one finding of kind `glossary-term` at `$.understanding.terminology[0].statement` with the detail `` the term "AOF": its statement declares a second term "fsync policy"; give each term its own entry, or list another spelling of the same term in `aliases` ``
- **AND** the draft does not proceed to review; with the statement "The **AOF**, or **Append-Only File**, logs writes." and the scope "Applies to the **WAL**." check reports one `glossary-term` finding, at `$.understanding.terminology[0].scope`, naming "WAL"

#### Scenario: A term another entry holds is refused

- **WHEN** a v25 draft's terminology holds the item `aof`, with `term` `AOF`, then the item `log`, with `term` `Append-only file` and `aliases` [`aof`]
- **THEN** check reports one finding of kind `glossary-term` at `$.understanding.terminology[1].aliases[0]` with the detail `` the term "Append-only file": "aof" is already a term of the entry `aof` ``
- **AND** where instead the item `aof` alone has `term` `AOF` and `aliases` [`aof`], the finding is at `$.understanding.terminology[0].aliases[0]` with the detail `` the term "AOF": "aof" is already a term of the entry `aof` ``

#### Scenario: A term in an earlier schema

- **WHEN** a v23 draft's terminology item at `$.understanding.terminology[0]` carries `term` and `aliases`
- **THEN** check reports a finding of kind `field-version` at `$.understanding.terminology[0].term` with the detail `` `term` needs draft schema polaris-dossier-local-draft-v25 `` and one at `$.understanding.terminology[0].aliases` with the detail `` `aliases` needs draft schema polaris-dossier-local-draft-v25 ``, and no `schema` finding at either path
- **AND** a v25 draft whose item at `$.understanding.terminology[0]` lacks `term` takes a `schema` finding at `$.understanding.terminology[0].term` with the detail `is required`, and one whose `term` holds U+202E takes a `schema` finding at that path

#### Scenario: A stored draft keeps its glossary and is told why

- **WHEN** a stored v23 draft that passed check under version 2.75, holding the terminology items `append-only_file` and `AOF`, is checked and rendered under this version
- **THEN** it takes the findings version 2.75 gives it, none, and every page and `machine.json` render as version 2.75 renders them, its glossary titled `append-only file` and `AOF` as before
- **AND** check's report carries `glossaryAdvice` `{"rule": {"id": "glossary-coverage", "version": 1}, "state": "termless", "entries": 2}`, its check record holds no `glossaryAdvice`, and a stored v23 draft with no terminology item gets `{"rule": {"id": "glossary-coverage", "version": 1}, "state": "empty"}`

#### Scenario: Frequent names no entry defines are advised

- **WHEN** a v25 draft with no Pole and one deep dive defines the single term `Shape Pack`, and its blocks' text uses the capitalised run "Shape Packs" four times mid-sentence, the code name `derive_rules` three times, the words "the Fidelity Review" three times mid-sentence, the sentence-initial run "Fidelity Review" twice more and `readMe` twice
- **THEN** check's report carries `glossaryAdvice` with `entries` 1, `contentPages` 2, `floor` 4, `belowFloor` true, and `undefinedTerms` `[{"name": "derive_rules", "kind": "code", "uses": 3}, {"name": "Fidelity Review", "kind": "phrase", "uses": 3}]`, with `undefinedNotListed` 0 and `undefinedWithheld` 0
- **AND** the draft's findings, outcome and exit code are those it takes with no `glossaryAdvice`

#### Scenario: Quoted words are not the author's names

- **WHEN** a v25 draft's sections quote, three times, `The project states: "the Build Graph is rebuilt"`, and write "Build Graph" nowhere else
- **THEN** no `glossaryAdvice` entry names `Build Graph`, and `undefinedTerms` holds no name drawn from inside a quotation

#### Scenario: Withheld names are taken out before the list is cut

- **WHEN** a v25 draft's text uses 22 distinct undefined code names three times each, one of which a secret detector of the run's screen matches
- **THEN** `undefinedWithheld` is 1, `undefinedTerms` lists 20 names, none of them the matched one, and `undefinedNotListed` is 1

#### Scenario: A failed computation is Unknown, never absent

- **WHEN** computing `glossaryAdvice` for a v25 draft that parses throws
- **THEN** check's report carries `{"rule": {"id": "glossary-coverage", "version": 1}, "state": "unknown", "reason": "computation-failed"}` and check's findings, outcome and exit code are unchanged

#### Scenario: Brief v33 asks for terms

- **WHEN** a local-agent run writes its brief from version 2.76
- **THEN** the brief is `polaris-dossier-brief-v33`, issuing schema `polaris-dossier-local-draft-v25`, and equals brief v32 for the same run except its version line, its draft-schema line and its terminology paragraph, which asks for `term`, `aliases`, one term to an entry and no bold
- **AND** the success report and the brief record name brief v33

#### Scenario: No provider-mode byte changes for glossary terms

- **WHEN** a provider-mode render runs
- **THEN** the provider golden's bytes are unchanged and the provider stages' closed draft schema carries neither `term` nor `aliases`
'''
text = '\n'.join(lines).rstrip('\n') + '\n' + SCENARIOS
out.write_text(text, encoding='utf-8')
