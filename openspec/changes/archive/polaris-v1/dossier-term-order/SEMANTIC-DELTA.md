# Version 2.78 semantic delta

[Inferred] Candidate agent-decided amendment under VIS-4. No adoption is claimed; this file states exactly what changes so the change is reviewable as one delta (`NORMATIVE-CHANGE-WORKFLOW.md`). Every quoted text and count below was extracted from the bytes by script (a line diff of the requirement block and a word diff of each changed line), not transcribed: `docs/evidence/syzygy-3efd-52/term_order_delta.py` writes this file.

## Change class

Normative: one MODIFIED requirement, REQ-polaris-generation-034, in one home (the specification). No line is amended in place. Three paragraphs and twelve scenarios added after the brief v34 paragraph of version 2.77: draft schema `polaris-dossier-local-draft-v27`, a v26 draft whose terminology items may carry `introducedIn`, the `id` of the block that introduces the term, read by check alone and never published, with `field-version` findings for the member in an earlier schema; rule `term-order` version 1 and the check report member `termOrderAdvice`, advice never a finding, listing the blocks that use a term before its introducing block in the reading ledger's order or at a shallower place depth, the introductions that name no block or never use their term, and counting the entries a secret detector withholds, an earlier draft taking an `undeclared` state and a failed computation an `unknown` one; and brief v35. This changes what the text requires where it was silent: a new draft schema, new findings for its member in earlier schemas only, a new report member and a new brief; no page, `machine.json` or check record byte moves.

## Composition

[Observed] The predecessor is the MODIFIED text in `openspec/changes/dossier-deployment-view/proposed/polaris-generation/spec.md` (dossier deployment view version 2.77, row A-375, tag `polaris-dossier-deployment-view-v2.77`; sha256 `b0e4f57bb2f1880722fecdf431e2bd6ebba1b4632d6ec5cd63f31f5d0eec42fe`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-term-order/proposed/polaris-generation/spec.md`, sha256 `38ca0948ee5727ac1a7ad5d7afff48ecf594acac5d0ff3fc4d2e752e5cf48486`) replaces that text, composed after version 2.77. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is version 2.77's, byte for byte.

## Carried unchanged

[Observed] Of the predecessor requirement's 3522 lines, 3522 appear byte for byte and in order in the new text; 0 lines are amended in place, 0 removed and 70 inserted. Below, each edit is one item, so a line edited in several places gives several items (0 items over 0 lines). All 510 predecessor scenarios are carried unchanged. The new text was built from the predecessor bytes by a script that replaces or inserts only at anchors it asserts occur exactly once (`docs/evidence/syzygy-3efd-52/term_order_build_spec.py`, which reproduces the spec byte for byte).

## Amended in place

[Observed] The title and preamble (file head, not requirement text) name version 2.78. In the requirement, each changed line, with the displaced words and the words that replace them:

- None: no line of the requirement is amended; the three paragraphs are new lines.

## Added

[Observed] 3 paragraphs and 12 scenarios are inserted: "A term used before the block that introduces it is advised, and check is unchanged", "A use after the introduction, at its depth or deeper, is no early use", "A near-miss form is no use", "A shorter term inside a longer one is the longer one's use", "A use inside a quotation or a code span is no use", "A use at a shallower depth than the introduction is advised", "An introduction that names no block, or a block that never uses the term, is listed", "An entry whose term a secret detector matches is withheld", "An earlier draft says it cannot declare introductions, and one carrying the member is field-version", "No published byte carries the member", "A failed computation is Unknown and changes nothing else", "Brief v35 asks for introductions". Its lines, as inserted:

>
> A draft in schema `polaris-dossier-local-draft-v27` (version 2.78) is a schema-v26 draft in every respect but one: each item of `understanding.terminology`, Inferred or Unknown, MAY carry `introducedIn`, a string, the `id` of the block whose text introduces the item's term to a reader: the draft's `introduction`; an entry of the `paragraphs` of a section, of one of its subsections or of a deep dive; a subsection's `answer`; or a block nested in one of those, a child or a paragraph of a rich element. The member is the author's scaffolding, read by check alone: every other reader of the draft, the renderer, the review packet and the ledgers among them, is handed a v27 draft without it, so no page, no `machine.json` and no record Syzygy publishes carries it, and a v27 draft renders exactly as the same draft in schema v26 renders, apart from any byte that names the draft's schema or digest. A member that is not a string is a `schema` finding at `$.understanding.terminology[<i>].introducedIn`, as any member of the wrong type is; any string is admitted, and one that names no such block is the advice's, below, never a finding. In a draft of an earlier schema Syzygy SHALL report a finding of kind `field-version` at `$.understanding.terminology[<i>].introducedIn` for each item that carries the member, with the detail `` `introducedIn` needs draft schema polaris-dossier-local-draft-v27 ``, standing in place of the `schema` finding version 2.77 reports at that path, every other finding version 2.77 reports for that draft being kept; these come immediately after the `field-version` findings version 2.77 reports for `term` and `aliases`, in item order. A draft of schema v26 or earlier SHALL be checked and rendered exactly as version 2.77 checks and renders it, the same findings and the same bytes of every page, of `machine.json` and of every record check writes, except for those `field-version` findings where it carries the member; check's report alone gains the member below. The provider mode is unaffected: the provider stages' closed draft schema gains no member, and the rendered bytes the provider golden pins do not change.
>
> From version 2.78 the report of `syzygy dossier check`, for every draft that parses, SHALL carry the member `termOrderAdvice`, computed by rule `term-order` version 1. It is advice, never a finding: it changes no finding, outcome or exit code, and is written into no check record, page or `machine.json`, so two checks of the same draft bytes give the same findings, outcome, exit code and record bytes whatever this member holds, and a draft gives the same findings, outcome and exit code with or without its `introducedIn` members. For a draft of an earlier schema, or of a schema version Syzygy does not know, it is `{"rule": {"id": "term-order", "version": 1}, "state": "undeclared"}`, saying that schema v27 lets each entry name the block that introduces its term. For a v27 draft it is `{"rule", "state": "derived", "entries", "declared", "withheld", "notLinked", "unresolved", "unresolvedNotListed", "unused", "unusedNotListed", "early", "earlyNotListed"}`. `entries` is the number of terminology items and `declared` the number that carry `introducedIn` as a string. The rule reads the top-level blocks of the pages the reading ledger lays the draft out on (version 2.3), in reading order: its pages in the ledger's order, each page's units in the ledger's order, and within a unit its top-level blocks in order: the introduction; each entry of a section's own `paragraphs`, then, for each of its subsections in order, the subsection's `answer` and then each entry of its `paragraphs` (version 2.16); and each entry of a deep dive's `paragraphs`. A section or deep dive that is not produced, or that the ledger places on no page, is not read, and nor is the hero omission, the one other unit the ledger places on the landing page: it is no block an `introducedIn` names. A block nested in a top-level block, a child or a paragraph of a rich element, takes its top-level block's place in the reading order and its depth. Each top-level block has the depth at which the reading ledger places its words by the draft alone (version 2.65): 1 for the introduction, a section's first own block, each subsection answer, each block that version 2.26 renders in the worth-knowing callout, each own or subsection block that the draft labels Unknown or that holds a child so labelled, and every block of a deep dive; 2 for a section's other own blocks; and 3 for the other blocks of a subsection's `paragraphs`. The entries matched are those the render links (version 2.76): each Inferred terminology item that is not a withheld item (version 1.5: it cites at least one span and only withheld spans, or relies on a quotation from a withheld span, so the render leaves it out of the glossary) and none of whose `term` and `aliases` a secret detector of the run's screen matches or screening cannot decide. A declared item whose term or an alias a detector matches, or that screening cannot decide, is counted in `withheld` and read no further (fail closed, SEC-5); a declared item labelled Unknown, or that is a withheld item, which the render never links, is counted in `notLinked` and read no further. A block's words are each string at a member named `text`, at any depth of the block, except inside an element of kind `table` and the `text` of a block labelled non-normative, which the render never links in; a block nested in a non-normative block is read by its own label, as the render links it; each string is taken out as rule `glossary-coverage` version 1 takes out quotations and read in pieces, one between each two quotations, and each piece is split again at each inline code span, so no match runs across a quotation or a span; and each piece is escaped as the render escapes text. In each piece the forms of every matched entry compete together exactly as version 2.76 matches them in a prose segment: five forms for each name, a form naming the first entry in draft order that gives it, matched case for case under the same boundaries, read left to right without overlap, the longest form in UTF-16 code units measured before escaping taken first, and among forms of equal length the one given first. A match is a use of the entry its form names, whether or not the render would link that use, which it does for the first match of an entry in each scope only. So a use the rule counts is a match the render makes. Every other declared item is resolved where its `introducedIn` equals the `id` of a block read, top-level or nested, and is otherwise listed in `unresolved`. A resolved item's introducing block is the block its `introducedIn` names, and the item is listed in `unused` where that block's own words, read as above, hold no use of it. A top-level block that uses a resolved item is an early use of it where it neither is nor holds the introducing block and either comes before the introducing block's top-level block in the reading order, its reason `before`, or comes after it at a smaller depth, its reason `shallower`. A `shallower` use is a use before the introduction for the reader who stops at the use's depth: that reader meets the use and never the introduction, so the rule reads define-before-use at each depth a reader may stop at. `unresolved` and `unused` list item ids in item order, the first 50 of each listed and the rest counted in `unresolvedNotListed` and `unusedNotListed`. The early uses are ordered by the using block's place in the reading order, then by item order; the first 50 are listed in `early`, each `{"entry", "introducedIn", "block", "page", "depth", "reason"}`, `entry` and `introducedIn` the item's `id` and member, `block` the using top-level block's `id`, `page` its page path and `depth` its depth, and the rest counted in `earlyNotListed`. Every listed string is an `id` or a page path the author wrote or the ledger made, never a term, an alias or prose, and an `introducedIn` is listed only where it names a block read; the report classes the member as the author's own text. Where computing the member fails, the report carries `{"rule", "state": "unknown", "reason": "computation-failed"}`, never a list, and check is otherwise unchanged. A report carries no `termOrderAdvice` only where the draft does not parse. The reading order, the depths, the bound of 50 and the reasons above are rule `term-order` version 1's, and a change to any of them is a new version of the rule.
>
> Brief v35 SHALL issue schema v27; it is brief v34 changed only in its version line, its draft-schema line, which names schema v27 and that schema's digest, and one paragraph placed immediately after the terminology paragraph brief v34 carries, which reads: "Set `introducedIn` on each terminology item to the `id` of the block whose text first explains the term to a reader: the introduction, a subsection's answer, or a block of a section's, subsection's or deep dive's `paragraphs`. Introduce a term before the argument leans on it, and no deeper than the first block that uses it: a reader who stops after the first block of each section never sees the others. `introducedIn` is never published; check's report lists in `termOrderAdvice` each block that uses a term before the block that introduces it." Every statement above of what brief v34 carries, equals or differs by holds of brief v35 apart from those three differences. The success report and the brief record SHALL name brief v35, and brief v34 of the same run is byte for byte the brief version 2.77 writes.
> #### Scenario: A term used before the block that introduces it is advised, and check is unchanged
>
> - **WHEN** a v27 draft that passes check, with no `poles`, holds the Inferred terminology item `aof` with `term` `append-only file`, `aliases` `["AOF"]` and `introducedIn` `p-store`, the first block of produced section `s2`, whose text reads "The append-only file logs each write.", and the first block `p-start` of the earlier produced section `s1` reads "Writes go to the AOF."
> - **THEN** check's report carries `termOrderAdvice` `{"rule": {"id": "term-order", "version": 1}, "state": "derived", "entries": 1, "declared": 1, "withheld": 0, "notLinked": 0, "unresolved": [], "unresolvedNotListed": 0, "unused": [], "unusedNotListed": 0, "early": [{"entry": "aof", "introducedIn": "p-store", "block": "p-start", "page": "index.html", "depth": 1, "reason": "before"}], "earlyNotListed": 0}`
> - **AND** its findings, outcome and exit code are those of the same draft without `introducedIn`, and its check record holds no `termOrderAdvice`
>
> #### Scenario: A use after the introduction, at its depth or deeper, is no early use
>
> - **WHEN** the same draft's `s1` block instead reads "Writes go to the log." and the second block of `s2`, at depth 2, reads "The AOF is rewritten in the background."
> - **THEN** `early` is empty and `earlyNotListed` is 0
>
> #### Scenario: A near-miss form is no use
>
> - **WHEN** the `s1` block instead reads "Writes go to the aof file and the AOFX buffer; the append-only filesystem is separate."
> - **THEN** `early` is empty: `aof` is not a form of the term `append-only file` or the alias `AOF`, and in `AOFX` and `append-only filesystem` every form that matches at the word's start is followed by a letter
>
> #### Scenario: A shorter term inside a longer one is the longer one's use
>
> - **WHEN** the same draft also holds the Inferred item `file` with `term` `file` and `introducedIn` `p-store`, and the `s1` block instead reads "Writes go to the append-only file."
> - **THEN** `early` lists `aof` at `p-start` and nothing for `file`, and `unused` is `["file"]`: the longest form, `append-only file`, takes each position where both match, so `file` is matched inside neither block, as the render links it
>
> #### Scenario: A use inside a quotation or a code span is no use
>
> - **WHEN** the `s1` block instead holds the lead-in `The project states:` and the quotation "the AOF is fsynced", the cited text, and then the code span `AOF` and no other use
> - **THEN** `early` is empty: the quotation is taken out and the code span is not read
>
> #### Scenario: A use at a shallower depth than the introduction is advised
>
> - **WHEN** a v27 draft's Inferred item `aof` names in `introducedIn` the second block `p-detail` of section `s1`, at depth 2, and the first block `p-next` of the later section `s2`, at depth 1, reads "Each AOF rewrite forks."
> - **THEN** `early` lists `{"entry": "aof", "introducedIn": "p-detail", "block": "p-next", "page": "index.html", "depth": 1, "reason": "shallower"}`: a reader who stops at depth 1 meets `p-next` and never `p-detail`
> - **AND** where `p-detail` is instead labelled Unknown, the ledger places it at depth 1 and `early` is empty
>
> #### Scenario: An introduction that names no block, or a block that never uses the term, is listed
>
> - **WHEN** a v27 draft's Inferred item `aof` carries `introducedIn` `p-gone`, which names no block, and its Inferred item `rdb`, whose `term` is `RDB`, carries `introducedIn` `p-start`, whose text never uses `RDB`
> - **THEN** `unresolved` is `["aof"]` and `unused` is `["rdb"]`, the draft takes no finding for either, and its outcome is unchanged
>
> #### Scenario: An entry whose term a secret detector matches is withheld
>
> - **WHEN** a v27 draft that otherwise passes check holds an Inferred item carrying `introducedIn` and a `term` that a secret detector of the run's screen matches
> - **THEN** `withheld` is 1, the entry is in none of `unresolved`, `unused` and `early`, and `termOrderAdvice` holds no part of the term
>
> #### Scenario: An earlier draft says it cannot declare introductions, and one carrying the member is field-version
>
> - **WHEN** a v26 draft that passed check under version 2.77 is checked under this version
> - **THEN** it takes the findings version 2.77 gives it, and its report carries `termOrderAdvice` `{"rule": {"id": "term-order", "version": 1}, "state": "undeclared"}`
> - **AND** the same draft with `introducedIn` added to its first terminology item gets, immediately after any `field-version` findings for `term` and `aliases`, a finding of kind `field-version` at `$.understanding.terminology[0].introducedIn` with the detail `` `introducedIn` needs draft schema polaris-dossier-local-draft-v27 ``
>
> #### Scenario: No published byte carries the member
>
> - **WHEN** a v27 draft carrying `introducedIn` on every terminology item passes check and is rendered
> - **THEN** every page and `machine.json` are byte for byte those of the same draft in schema v26 without the member, apart from any byte that names the draft's schema or digest, and the provider golden's bytes do not change
>
> #### Scenario: A failed computation is Unknown and changes nothing else
>
> - **WHEN** computing `termOrderAdvice` for a v27 draft fails
> - **THEN** check's report carries `{"rule": {"id": "term-order", "version": 1}, "state": "unknown", "reason": "computation-failed"}`
> - **AND** its findings, outcome and exit code, and every byte of its check record, are those of a check of the same draft bytes whose computation succeeds
>
> #### Scenario: Brief v35 asks for introductions
>
> - **WHEN** an operator-agent run issues its brief under this version
> - **THEN** the brief is `polaris-dossier-brief-v35`, issuing schema `polaris-dossier-local-draft-v27`, and equals brief v34 for the same run except its version line, its draft-schema line and the one paragraph after its terminology paragraph, which asks for `introducedIn`
>

Every other new sentence is appended to or set inside an existing line and appears above as an amendment.

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Inferred] As `design.md` D6 states: the code of syzygy-3efd.52 adds schema v27, its `field-version` findings, rule `term-order` and brief v35. No page, `machine.json` or check record byte of any draft differs from what version 2.76 gives it, apart from any byte that names a v27 draft's schema or digest; a draft of an earlier schema takes the `field-version` findings where it carries the member, and every check report gains `termOrderAdvice`. No provider-mode byte moves.
