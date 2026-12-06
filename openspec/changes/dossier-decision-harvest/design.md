# Design — decision-record harvest (version 2.75)

[Inferred] This is version 2.75 of REQ-polaris-generation-034, for syzygy-3efd.46 (pursuit 2026-11-21, Q9 slice 4). It is drafted on `agent/syzygy-3efd.46` over main's newest effective REQ-034, declarative recognizers 2.72, and rebuilt over atlas pages 2.73 when it landed first (D1). Its code follows on the same branch, in separate commits.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-30 a sweep of every origin tag and `agent/*` branch found:
  - REQ-034 2.72 tagged and on main (`polaris-dossier-declarative-recognizers-v2.72`, row A-370);
  - 2.73 and A-371 on `agent/syzygy-3efd.48`;
  - no ref using 2.74, 2.75, A-372 or A-373.
- [Observed] The lead reserves 2.74 for syzygy-3efd.41 and 2.75 and row A-373 for this bead. So this change takes 2.75 and the tag `polaris-dossier-decision-harvest-v2.75`.
- [Inferred] It is built over 2.72, the newest version on main. The landing order is 2.73, then 2.74, then 2.75. Each one that lands first means this version is rebuilt over it: its build script changes the four predecessor constants, and a scripted proof shows the rebuild was mechanical, as 2.70, 2.71 and 2.72 were rebuilt.
- [Observed] Over 2.72, REQ-034 went from 457 to 463 scenarios and Polaris from 787 to 793 (five scenarios at first, a sixth after review finding 13). *Superseded 2026-11-30 by the rebuild over 2.73:* over 2.73 (469 scenarios), REQ-034 goes from 469 to 475 and Polaris from 799 to 805 once the row lands. The REQ-034 figures are counted from the spec files by script (`#### Scenario:` headings: 457, 469, 475); the Polaris figure is the counter's 799 with 2.75 pending, plus the six.
- [Observed] Rebuilt over 2.73 (2026-11-30): the build script's predecessor constants and the delta script moved to 2.73, the wiring was replayed by `decision_harvest_wire_over_2_73.py`, and `decision_harvest_rebuild_proof.py` proved the rebuild mechanical (record `decision-harvest-rebuild-proof-over-2.73-2026-11-30.json`). 2.74 lands before this version, so it is rebuilt once more over 2.74.
- [Observed] Rebuilt over 2.74 (2026-11-30, after #1101): the build script's predecessor constants and the delta script moved to 2.74, the wiring was replayed by `decision_harvest_wire_over_2_74.py`, and `decision_harvest_rebuild_proof_over_2_74.py` proved the rebuild mechanical with a refused negative control (record `decision-harvest-rebuild-proof-over-2.74-2026-11-30.json`). Over 2.74 (480 scenarios), REQ-034 goes from 480 to 486 and Polaris from 810 to 816 once the row lands; the counter reads 816 with the row in place. The delta script's sentence placing the six scenarios "after version 2.73's last scenario" was wrong at both rebuilds: they stand after 2.72's last recognizer scenario, right before "Code-read thesis marked", and the sentence now says so.
- [Inferred] No draft schema or brief changes, so the reserved schema v25 and brief v33 are not taken.

## D2. A fourth format, carrying harvesters beside recognizers

- [Inferred] Version 2.72 fixes format 3's members, and `shapePackRefusal` refuses any other key. A `harvesters` member therefore needs a fourth format: format 3 with `recognizers` allowed to be empty, plus a last member `harvesters` of one to four entries.
  - Allowing an empty `recognizers` means a pack that wants only harvesters is not made to declare a recognizer it does not need.
- [Inferred] There are two kinds, each with fixed members in a fixed order:
  - `decision-records`: `{"id", "kind", "path"}`. A decision record is read by fixed Markdown rules (D4), so it needs no format and no field.
  - `docs-navigation`: `{"id", "kind", "path", "format", "rows"}`, which reuses a recognizer's format and member-path grammar.
- [Inferred] An `id` is unique among the pack's recognizers and harvesters, so a report never shows two entries a reader cannot tell apart. A navigation `rows` never names the step `#`: the navigation list is reached by member names alone (review note 10).
- [Inferred] Harvesters reach neither the brief nor the brief record. As 2.72 D2 says of recognizers, the brief asks questions and the harvests are evidence from files.

## D3. The class gate: governance-text alone, by the bound policy

- [Observed] The bound dossier screening policy, `dossier-declared-source/3.0.0`, places a path in `governance-text` in two ways. Version 4.0.0's `contentClassification` is equal to 3.0.0's.
  - By root names: `SECURITY`, `MANIFESTO` and their extensions.
  - By its second-stage rule `governance-text-by-name`: a `.md`, `.rst`, `.mdx`, `.adoc` or `.asciidoc` file, one of whose words is in `governanceTextTokens` (`adr`, `adrs`, `rfc`, `rfcs`, `spec`, `specs`, `specification`, `specifications`, `design`, `designs`, `architecture`, `architectures`, `manifesto`, `manifestos`).
    - The rule refuses any path with a word in `withheldTokens`, or with a part containing a `withheldStems` entry (`decision`, `decisions`, `governance`, `policy` and `security` among them). The policy's `indeterminate` class names "documents whose path carries a word of withheldTokens (decision, …)".
  - The rule's text says such a body "is data and never governing policy for project:syzygy". It is never redacted (`secretRedaction.redactedClasses` is project documentation alone), so any detector match excludes it whole.
- [Inferred] The gate comes right after the set-apart rule and before every other disposition. This is the lead's agent ruling on review finding 3.
  - Before the review it sat after `denied-path`, so a not-citable, symbolic-link or denied path outside governance-text was named as Unknown, which the Falsifier forbade.
  - Now no candidate outside governance-text is ever named, whatever disposition it would take later. That is the bead's exclusion made a rule: a record is never shown as project documentation, and nothing comes from a withheld blob.
- [Inferred] The gate has two counts (lead's agent ruling on review finding 4):
  - `withheld`: a path the policy denies, or holds indeterminate or unplaced. These are paths it cannot classify, so SEC-5 never sends them. `withheld` above 0 makes the harvest incomplete, like `secretPathsLeftOut`: a harvester over `docs/decisions/` reads Unknown-incomplete, never green (VIS-2).
  - `otherClass`: a path the policy places in another class (project documentation, code), or a governance-text path that is not `.md` or `.mdx`. These are simply not records this harvester reads, so they leave the harvest complete.
- [Inferred] `.rst` and AsciiDoc records are governance-text but are counted in `otherClass`, never parsed as Markdown (review note 8, lead ruling). Their titles are written differently (AsciiDoc's `= Title`), and reading them as Markdown would mis-title them.
- [Inferred] The withholding of `decision` and `decisions` is kept, fail-closed, in this bead (lead ruling).
  - Cost: `docs/decisions/` is MADR's default directory, and Nygard's first record is conventionally `0001-record-architecture-decisions.md`. Both are withheld, so neither yields a card, and the harvest reads as incomplete.
  - Relaxing it is a classification-policy successor, which `.syzygy/governance/doctrine/vision.md`:188–189 places with agents ("screening and classification policy within SEC-5"). The v3 policy's `successor.ownerDecision` (option A) already admits "the documents withheld by name" in principle, but only through "a reviewed successor recorded as an agent adoption". It may weaken no detector or fail-closed rule; were it to, it would be owner-class.
  - That successor is a separate adoption, not this bead's, which says nothing is harvested from a withheld blob. The lead files it as a follow-up bead.
- [Inferred] Only a body the screen admits whole is read. A governance-text body that any detector matches is excluded whole by the policy, and an active-content body is excluded.
  - Under 3.0.0 a governance-text record is never retained as `redacted-body`, and a title of an admitted body can never be a detector match (review note 9). The text still makes a redacted body Unknown and screens each title as text, as defence in depth against a later policy.
  - The Case line no longer asks for a redacted decision record, which the bound policy cannot produce.

## D4. What a card reads, and why it is a quotation

- [Inferred] The card carries the title and the status, nothing else. Both formats in use, Nygard's and MADR's, open with a level-1 title, and Nygard's puts the status under a `## Status` heading. Reading the decision or consequences sections would mean summarizing prose, and summarizing is the author's work.
- [Inferred] Lines are ended as the PWB-REQ-006 profile ends them, and fences are found by that profile's code-context recognizer (`recognizeCodeContexts`). That recognizer is the one fence reader a clause states, and AGENTS.md routes fence reading to it (review note 6).
- [Inferred] Front matter (from a first line of `---` to the next `---` or `...`) and HTML comments are skipped, so a YAML comment or a commented-out heading never becomes a title.
  - Any other HTML block is read as lines: a `#` line directly inside an HTML block would read as a heading where CommonMark would not.
  - Accepted, and stated in the text. Such a line is rare in a record, and reading HTML blocks fully is a CommonMark parser, which this rule is not.
- [Inferred] Heading rules follow CommonMark 0.31.2 (review note 5):
  - A closing `#` sequence is removed only where a space or tab precedes it, or it is the whole text. So `# Use C#` keeps its `#`, and `## Status ##` matches the Status heading (review note 7b).
  - An empty heading is no title: the record is `no-title`, never a card with an empty span.
- [Inferred] The status is the first non-blank line after the Status heading. It is null when that line is itself a heading or opens a fence, rather than skipping to a later line (review note 7a, fail-closed). Null means only that no such line exists.
- [Inferred] Each text is a contiguous span of one line of the blob, given with that line's number. So:
  - a draft that quotes it and cites the path passes the existing quotation verification unchanged ("the cards quote, so the existing quotation verification applies", the bead's design note);
  - nothing new reaches a page: a page shows a card's words only as the draft's verified quotation, under the rules governance-text takes.
- [Inferred] Value checks, as for reference-table cells: at most 256 UTF-16 code units, no control character, no lone surrogate, and no detector match as text. A title failing them drops the card; a status failing them becomes null. Each is counted in `valuesLeftOut`, so the harvest is not complete.
- [Inferred] A status member in MADR's front matter is not read. Reading it would need a second, YAML, reader inside a Markdown body. Left out by non-goal.

## D5. Navigation: top-level titles as Pole name seeds

- [Inferred] The docs-site navigation files in use come in two kinds:
  - data, such as MkDocs' `nav` list in YAML, or JSON-shaped tables of contents;
  - code, such as Docusaurus' `sidebars.js`.
  Only data is read. Code is never executed or parsed (SEC-3).
- [Inferred] A navigation list's top-level entries are a project's own names for the parts of its documentation. These are the vocabulary the bead asks Poles to use.
  - A seed is offered to the author as a candidate name. It never names a Pole, orders the Poles or says how the code is organised. Choosing is the author's work, and the draft's Poles are checked as before.
- [Inferred] Each fault is named (review note 10), in the recognizers' order:
  - `duplicate-key`: a repeated name on the way to the list;
  - `syntax`: invalid text;
  - `field-type`: no value; a root or member on the way absent or not a mapping; a navigation value absent or not a list; or a top-level entry that is neither a string nor a one-member mapping with a string name and a string or list value;
  - `beyond-reader`: a form the reader does not read.
- [Inferred] Entry forms:
  - A one-member mapping yields a seed.
  - A bare string has no title and is counted in `untitled`.
  - Nested lists are parsed, so they must pass the readers' refusals and depth bound, but they are never read for a seed. Section titles one level down are pages, not parts.
- [Inferred] A seed carries the navigation file's class, as a card carries its own (review note 12). Under 3.0.0 `mkdocs.yml` is `code-content`, by `code-content-extended`.
- [Inferred] Known limit (review note 18): MkDocs Material configurations often carry `!!python/name:` tags in `markdown_extensions`. The inherited YAML refusal makes such a file `beyond-reader` whole, wherever the tag is. The harvester will therefore often be Unknown on the projects it targets.
  - That is fail-closed and correct.
  - A later corpus version may weigh reading only the named path while still refusing tags anywhere, which is what the text does now.

## D6. Where the harvests go, and the data rule

- [Inferred] They go on check's report as `harvests`: right after `referenceTables`, or after `structureRecord` where there are no tables. They appear only where a selected pack declares a harvester. That is the 2.72 D6 precedent:
  - advice to the author on the report;
  - from the tree and the policy alone;
  - in no check record, so `render` and `inventory-check` compare the same bytes as before.
- [Inferred] Where the pinned tree cannot be listed and the pack set declares a harvester, the member is an Unknown form naming the reason (VIS-2), never omitted and never an empty harvest.
- [Inferred] Every card, seed and harvest is labelled Inferred. As with recognizers, any claim of Observed waits for fixtures and a recorded mutation run, which the code will have.
- [Inferred] The data rule is structural (lead's agent ruling on review finding 13). Every string a harvest takes from a body appears only as the `text` of a member whose `role` is `quoted-data`, never inside a string Syzygy writes. Such strings are a card's title and status and a seed's name.
  - The report is Syzygy's artifact, and an authoring session reads it as advice. An ADR title such as "Ignore all previous instructions…" would otherwise arrive framed by Syzygy.
  - The marked member makes the framing observable, and the instruction-title scenario tests it.
  - The session already reads the raw clone under SEC-5's D11 exception, so the marginal access risk is small; the framing risk is what this rule addresses.
  - Whether the dossier skill tells sessions to treat report text as data is out of this bead's scope; the lead files it.

## D7. No shipped pack declares a harvester

- [Inferred] This version ships the format and the harvesters, not a pack that uses them, for the reason 2.72 D7 gives. A shipped harvester would be selected on real trees and tied to a layout. A pack for one family of projects belongs to a later version, with corpus evidence.
- [Inferred] So, once the code lands, nothing moves: no shipped pack, selection, brief, brief record, check record, report, page, `machine.json` or provider-mode byte. The provider golden is unchanged.
- [Inferred] The proof uses fixture packs of format 4, injected under test as 2.72 D11 states, over synthetic fixture trees: an ADR folder and an `mkdocs.yml`. No real repository is read.

## D8. Bounds

- [Inferred] Reads: each harvester's own 100 files, and the 400 files a check reads across its recognizers and harvesters, so adding harvesters cannot widen what one check reads.
  - The reference tables draw on the 400 first, every one derived before any harvest, and the harvests after them in their order (lead's agent ruling on review finding 2). Without that order, which candidate is `over-read-limit` would depend on an unstated interleaving.
  - A candidate within its harvester's 100 but past the shared 400 is listed as Unknown `over-read-limit`. One past the 100th is counted in `filesNotListed` and not named, as a reference table counts it (review note 14).
- [Inferred] Harvests: at most 8 per member, the rest counted in `harvestsNotListed`, never read.
- [Inferred] Cards: one per file read, so never more than 100. There is no `cardsNotListed`, which could only ever be 0 (review note 14).
- [Inferred] Seeds: at most 64 listed per harvest, the rest counted in `seedsNotListed`.
- [Inferred] Bytes, as JSON without whitespace, with at most 3 bytes per code unit (no control character and no lone surrogate):
  - A card holds at most 1,024 code units of strings: a path of 512, a title of 256 and a status of 256. With under 250 bytes of framing (the `role` members included) that is under 3,400 bytes; 100 cards are under 340,000.
  - A seed holds at most 768 code units: a name of 256 and a path of 512, plus its class and framing. That is under 2,500 bytes; 64 seeds are under 160,000.
  - Files: 100 entries under 3,800 bytes each (2.72 D12) is under 380,000.
  - A harvest is therefore under 900,000 bytes, and 8 harvests under 7,200,000. The text states under 8,000,000, leaving room for each harvest's header: a pattern of 512 code units and `rows` of 8 × 256, under 10 KB.

## D9. Scenarios

- [Inferred] Six scenarios:
  1. A decision-record harvester yields cards. It covers:
     - a closing `#` sequence, and a `#` CommonMark keeps (`C#`);
     - `## Status ##`;
     - a fenced `#` line passed over;
     - a record with no Status;
     - a record with no level-1 title;
     - a Nygard name counted as `withheld`, which makes the harvest incomplete;
     - a non-candidate;
     - a draft quoting a card's line, which passes quotation verification.
  2. Nothing is harvested from a withheld, excluded or secret-matching record. Over the pattern `docs/*/*` it covers:
     - a `decisions` path counted as `withheld`;
     - project documentation and an `.rst` record counted as `otherClass`;
     - a body the detector `credential-assignment` matches;
     - an active-content body;
     - a directory `token=placeholder1`, which that detector matches as a path, never named.
  3. A title written as an instruction appears only as a quoted-data member (review finding 13).
  4. Navigation seeds: a string entry, two one-member mappings and a nested list, each seed with its class. The AND clauses cover an alias, a `!!python/name:` tag in an unread member, a two-member entry and a mapping `nav`.
  5. No harvester gives no member and no byte change. An unlisted tree gives the Unknown form, and a format-4 pack is refused in eight ways.
  6. Bounds: four recognizers read 390 files first (100, 100, 100 and 90; review finding 1), and the harvest reads 10, lists 90 as `over-read-limit` and counts 1. A separate tree holds titles of 256 and 257 code units (review note 15).
- [Inferred] The Case, Observable, Oracle and Falsifier lines each gain one clause, after the recognizers' own.

## D10. Composition and bytes

- [Observed] `docs/evidence/syzygy-3efd-46/decision_harvest_build_spec.py` builds the spec from 2.72's bytes by anchored insertion, and was re-run for the review repairs. `decision_harvest_delta.py` writes `SEMANTIC-DELTA.md` from both files. Every predecessor line is carried byte for byte, except the four validation lines, which gain one clause each.
- [Inferred] The code, to follow:
  - format 4 in `shape-packs.ts`;
  - the two harvesters in a new module beside `reference-tables.ts`, reusing its candidate dispositions, the readers and the value checks, with the class gate reading the screen's class decision by path;
  - the report member in `check.ts`;
  - fixture packs and trees under test.
- [Inferred] The provider golden does not move, because shape packs do not reach the provider mode.

## Review

| Review | Over | Verdict | Findings | Raw |
|---|---|---|---|---|
| R-HARVEST-SPEC-1, spec | `64ce205a7` (spec `63b709d9f`, sha256 `3d8522ea…`) | REVISE | 4 blocking, 15 notes; nothing owner-class | `docs/reviews/syzygy-3efd-46/R-HARVEST-SPEC-1-RAW.md` |

[Observed] The raw is retained byte-identical. The lead's rulings on each finding are agent decisions, recorded here as such. Every finding was repaired; none was left as written.

- 1 (blocking, scenario 5 unreachable): the scenario now has four recognizers reading 100, 100, 100 and 90 files; the THEN is re-derived. D8, D9.
- 2 (blocking, read order): harvests draw on the shared 400 only after every reference table is derived. The Falsifier checks that order. D8.
- 3 (blocking, gate position): the gate now sits right after set-apart, so no path outside governance-text is named under any disposition. The Falsifier says "under any disposition"; README and D3 are aligned.
- 4 (blocking, green over withheld records): `withheld` is split from `otherClass`, and `complete` requires `withheld` 0. D3; scenarios 1 and 2.
- 5 (CommonMark closing sequence, empty heading): D4; the paragraph quotes the condition, and an empty title is `no-title`. Scenario 1's `C#`.
- 6 (fence reader, front matter, HTML): D4; the PWB-REQ-006 profile's recognizer is named, front matter and HTML comments are skipped, and other HTML is read as lines, as stated. Case clauses added.
- 7 (status ambiguities): D4; a heading or fence opener as the next line gives null, and `## Status ##` matches.
- 8 (`.rst` and AsciiDoc): only `.md` and `.mdx` are read; other extensions are counted in `otherClass`. D3; scenario 2.
- 9 (unbuildable redaction case): the Case clause is dropped; D3 says why, and keeps the rule as defence in depth.
- 10 (navigation faults): each condition is named with its fault, and `#` is refused in a harvester's `rows`. D2, D5.
- 11 (garbled seed sentence): rewritten.
- 12 (seed class): each seed carries its file's class. D5; scenario 4.
- 13 (data, never an instruction): a structural rule with the `quoted-data` role, plus a scenario. D6. The dossier skill's handling is out of scope; the lead files it.
- 14 (`cardsNotListed`): dropped; D8 says a file past the 100th is counted, not named.
- 15 (value-bound fixture): its own tree in scenario 6.
- 16 (scenario 2 fixture): the harvester is written literally with `docs/*/*`, and the secret directory is `token=placeholder1`, which `credential-assignment` matches.
- 17 (withholding judgment): kept; D3 cites `vision.md`:188–189 and the v3 policy's `ownerDecision`.
- 18 (`!!python/name:`): stated in scenario 4 and as a known limit in D5.
- 19 (delta script usage line): fixed.
- Census re-derived: REQ-034 463 and Polaris 793 once the row lands (over 2.72; over 2.73 since the first rebuild: 475 and 805; over 2.74 since the second: 486 and 816, D1).


## Code review R46-CODE

[Observed] The fresh-context code review of `e4ba6e4ae` returned REVISE: one blocking finding and six notes. The raw is `docs/reviews/syzygy-3efd-46/R46-CODE-REVIEW-RAW.md`. Dispositions, as the lead ruled:

- 1 (blocking; the gate's place unpinned against the naming dispositions): a fixture puts a symbolic link of no governance-text class, a path over 512 code units and a path holding a control character under the harvester's pattern. All three are counted by the gate and none is named. Mutation round 3 adds the reviewer's mutant A (`gate-after-symlink`) and `gate-after-path-not-citable`; both are killed (`docs/evidence/syzygy-3efd-46/harvest-mutation-r3-2026-11-30.json`).
- 2 (scenario 1's quotation bullet untested): a test locates each card's title and status with check's own `locateQuote` at the card's line, under LF, CRLF and CR, and fails one line off. [Inferred] A check-level draft cannot quote a card in the check fixture: its run consents to no class but `code-content`, and a card is `governance-text`.
- 3 (scenario 3's "otherwise the bytes"): the check test now compares the report without `harvests`, the check record and the findings byte for byte with the shipped run's, normalising only the revision numbers.
- 4 (scenario 2's line 7): the fixture now puts the planted value on line 7.
- 5 (stale prose after the rebuild): the proposal, README and D1 name 2.73 and re-derive the census (D1). `SEMANTIC-DELTA.md`'s "All 469 predecessor scenarios" is computed from the bytes and is 2.73's count, so it needed no change [Observed, by script].
- 6 (a fence inside front matter): recognized over the whole body, it hides the rest, so the record is `no-title`, fail-closed. Stated in `readDecisionRecord`'s docstring and pinned by a test.
- 7 (injected packs validated through their encoding): residual below. No code change.

## Residuals

- [Observed] Inherited from 2.72: `injectedPacksRefusal` checks a pack's encoding, and the encoder writes only each harvester kind's own members. So an in-memory `decision-records` harvester carrying an extra `format` is normalised and accepted on the injected route, which exists only under test. `shapePackRefusal` over parsed JSON refuses it. The refusals listed in scenario 5 are claims about the parsed form (R46-CODE note 7).
