# Design — decision-record harvest (version 2.75)

[Inferred] This is version 2.75 of REQ-polaris-generation-034, for syzygy-3efd.46 (pursuit 2026-11-21, Q9 slice 4). It is drafted on `agent/syzygy-3efd.46` over main's newest effective REQ-034, declarative recognizers 2.72. Its code follows on the same branch, in separate commits.

## D1. The version label, the predecessor and the numbers

- [Observed] On 2026-11-30 a sweep of every origin tag and `agent/*` branch found:
  - REQ-034 2.72 tagged and on main (`polaris-dossier-declarative-recognizers-v2.72`, row A-370);
  - 2.73 and A-371 on `agent/syzygy-3efd.48`;
  - no ref using 2.74, 2.75, A-372 or A-373.
- [Observed] The lead reserves 2.74 for syzygy-3efd.41 and 2.75 and row A-373 for this bead. So this change takes 2.75 and the tag `polaris-dossier-decision-harvest-v2.75`.
- [Inferred] It is built over 2.72, the newest version on main. The landing order is 2.73, then 2.74, then 2.75. Each one that lands first means this version is rebuilt over it: its build script changes the four predecessor constants, and a scripted proof shows the rebuild was mechanical, as 2.70, 2.71 and 2.72 were rebuilt.
- [Observed] Over 2.72, REQ-034 goes from 457 to 462 scenarios and Polaris from 787 to 792, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.
- [Inferred] No draft schema or brief changes, so the reserved schema v25 and brief v33 are not taken.

## D2. A fourth format, carrying harvesters beside recognizers

- [Inferred] Version 2.72 fixes format 3's members, and `shapePackRefusal` refuses any other key. A `harvesters` member therefore needs a fourth format: format 3 with `recognizers` allowed to be empty, plus a last member `harvesters` of one to four entries.
  - Allowing an empty `recognizers` means a pack that wants only harvesters is not made to declare a recognizer it does not need.
- [Inferred] There are two kinds, each with fixed members in a fixed order:
  - `decision-records`: `{"id", "kind", "path"}`. A decision record is read by fixed Markdown rules (D4), so it needs no format and no field.
  - `docs-navigation`: `{"id", "kind", "path", "format", "rows"}`, which reuses a recognizer's format and member-path grammar.
- [Inferred] An `id` is unique among the pack's recognizers and harvesters, so a report never shows two entries a reader cannot tell apart.
- [Inferred] Harvesters reach neither the brief nor the brief record. As 2.72 D2 says of recognizers, the brief asks questions and the harvests are evidence from files.

## D3. The class gate: governance-text alone, by the bound policy

- [Observed] The bound dossier screening policy, `dossier-declared-source/3.0.0` (version 4.0.0 says the same), places a path in `governance-text` in two ways:
  - by root names (`SECURITY`, `MANIFESTO` and their extensions);
  - by its second-stage rule `governance-text-by-name`: a `.md`, `.rst`, `.mdx`, `.adoc` or `.asciidoc` file one of whose words is in `governanceTextTokens` (`adr`, `adrs`, `rfc`, `rfcs`, `spec`, `specs`, `specification`, `specifications`, `design`, `designs`, `architecture`, `architectures`, `manifesto`, `manifestos`). The rule refuses any path with a word in `withheldTokens` or a part containing a `withheldStems` entry (`decision`, `decisions`, `governance`, `policy`, `security` among them).
  - The rule's text: such a body "is data and never governing policy for project:syzygy". It is never redacted, so any detector match excludes it whole.
- [Inferred] A decision-record harvester reads a candidate only where the policy places it in `governance-text`. Any other path is counted in `otherClass`, and never named or read. This covers project documentation, code, an indeterminate or unplaced path, and a path the policy withholds. That is the bead's exclusion made a rule:
  - a record is never shown as project documentation, because a project-documentation path is never a record;
  - nothing comes from a withheld blob, because a withheld path is never read.
- [Inferred] The gate sits after `denied-path` and before `unknown-extraction-class`. An unplaced path is therefore counted, not named as an Unknown file. Naming it would put a withheld path's name on the report, which the reference tables never do for a path they do not read.
- [Inferred] Cost: many projects keep their records under `docs/decisions/`, and Nygard's first record is conventionally `0001-record-architecture-decisions.md`. The policy withholds both by the word `decision`, so neither yields a card. Admitting them would be a policy change: it is within SEC-5 and the agents' to decide, but it is not this bead's, which says nothing is harvested from a withheld blob. Scenario 1 fixes the Nygard name as `otherClass`.
- [Inferred] Only a body the screen admits whole is read. A governance-text body that any detector matches is excluded whole by the policy, and an active-content body is excluded. A body retained with withheld lines (`redacted-body`) is Unknown and yields no card, even though its title line may be retained. A card is a quotation, and a quotation from a partly withheld body is not read here.

## D4. What a card reads, and why it is a quotation

- [Inferred] The card carries the title and the status, nothing else. Both formats in use, Nygard's and MADR's, open with a level-1 title, and Nygard's puts the status under a `## Status` heading. Reading the decision or consequences sections would mean summarizing prose, and summarizing is the author's work.
- [Inferred] Rules, each fail-closed:
  - The title is the first ATX level-1 heading outside fenced code (CommonMark 0.31.2). A setext heading, a level-2 heading or a heading inside a fence is not a title. A record with no title is Unknown `no-title` and yields no card, rather than a card with a guessed name.
  - The status is the first non-blank line after the first `Status` heading (any level, ASCII-folded), provided it comes before the next heading and lies outside fences. Otherwise it is null.
    - Null means only that the record has no such line, never that the decision is pending.
    - A status member in MADR's front matter is not read. Reading it would need a second, YAML, reader inside a Markdown body. Left out by non-goal.
- [Inferred] Each text is a contiguous span of one line of the blob, given with that line's number. So:
  - a draft that quotes it and cites the path passes the existing quotation verification unchanged ("the cards quote, so the existing quotation verification applies", the bead's design note);
  - nothing new reaches a page: a page shows a card's words only as the draft's verified quotation, under the rules governance-text takes.
- [Inferred] Value checks, as for reference-table cells: at most 256 UTF-16 code units, no control character, no lone surrogate, and no detector match as text. A title failing them drops the card; a status failing them becomes null. Each is counted in `valuesLeftOut`, so the harvest is not complete.

## D5. Navigation: top-level titles as Pole name seeds

- [Inferred] The docs-site navigation files in use come in two kinds:
  - data, such as MkDocs' `nav` list in YAML or JSON-shaped tables of contents;
  - code, such as Docusaurus' `sidebars.js`.
  Only data is read. Code is never executed or parsed (SEC-3).
- [Inferred] A navigation list's top-level entries are a project's own names for the parts of its documentation. These are the vocabulary the bead asks Poles to use.
  - A seed is offered to the author as a candidate name. It never names a Pole, orders the Poles or says how the code is organised. Choosing is the author's work, and the draft's Poles are checked as before.
- [Inferred] Entry forms:
  - A one-member mapping (`Title: page` or `Title: [...]`) yields a seed.
  - A bare string (`index.md`) has no title and is counted in `untitled`.
  - Anything else, such as a two-member mapping or a number, makes the whole file Unknown `field-type`, never partly read. That is 2.72 D3's fail-closed rule.
  - Nested entries are parsed, and must therefore pass the readers' refusals and depth bound, but they are never read for a seed. Section titles one level down are pages, not parts.
- [Inferred] The parsers are the 2.72 recognizers' readers, with all their refusals: aliases, anchors, tags, merge keys and directives in YAML, TOML dates, and depth past 64. A navigation file may be of any admitted class, because its titles are names, not claims. It still goes through every disposition and the whole-body screen.

## D6. Where the harvests go

- [Inferred] They go on check's report as `harvests`: right after `referenceTables`, or after `structureRecord` where there are no tables. They appear only where a selected pack declares a harvester. That is the 2.72 D6 precedent:
  - advice to the author on the report;
  - from the tree and the policy alone;
  - in no check record, so `render` and `inventory-check` compare the same bytes as before.
- [Inferred] Where the pinned tree cannot be listed and the pack set declares a harvester, the member is an Unknown form naming the reason (VIS-2), never omitted and never an empty harvest.
- [Inferred] Every card, seed and harvest is labelled Inferred. As with recognizers, any claim of Observed waits for fixtures and a recorded mutation run, which the code will have.
- [Inferred] The text says a card or seed is data and never an instruction to the agent. Governance-text from another project, shown to an authoring agent, must not be read as direction: this is the policy's "data and never governing policy", carried to the report.

## D7. No shipped pack declares a harvester

- [Inferred] This version ships the format and the harvesters, not a pack that uses them, for the reason 2.72 D7 gives. A shipped harvester would be selected on real trees and tied to a layout. A pack for one family of projects belongs to a later version, with corpus evidence.
- [Inferred] So, once the code lands, nothing moves: no shipped pack, selection, brief, brief record, check record, report, page, `machine.json` or provider-mode byte. The provider golden is unchanged.
- [Inferred] The proof uses fixture packs of format 4, injected under test as 2.72 D11 states, over synthetic fixture trees: an ADR folder and an `mkdocs.yml`. No real repository is read.

## D8. Bounds

- [Inferred] Reads: each harvester's own 100 files, and the 400 files a check reads across its recognizers and harvesters, so adding harvesters cannot widen what one check reads. A candidate past either bound is a named Unknown `over-read-limit`.
- [Inferred] Harvests: at most 8 per member, the rest counted in `harvestsNotListed`, never read. Cards: at most 100 per harvest, one per file. Seeds: at most 64 listed per harvest, the rest counted.
- [Inferred] Bytes, as JSON without whitespace, with at most 3 bytes per code unit (no control character and no lone surrogate):
  - A card holds at most 1,024 code units of strings: a path of 512, a title of 256 and a status of 256. With under 200 bytes of framing that is under 3,300 bytes; 100 cards are under 330,000.
  - A seed holds at most 768 code units: a name of 256 and a path of 512. That is under 2,500 bytes; 64 seeds are under 160,000.
  - Files: 100 entries under 3,800 bytes each (2.72 D12) is under 380,000.
  - A harvest is therefore under 900,000 bytes, and 8 harvests under 7,200,000. The text states under 8,000,000, leaving room for each harvest's header.

## D9. Scenarios

- [Inferred] Five scenarios:
  1. A decision-record harvester yields cards. It covers:
     - a closing `#` sequence;
     - a fenced `#` line passed over;
     - a record with no Status;
     - a record with no level-1 title;
     - a Nygard name withheld by the policy and counted as `otherClass`;
     - a non-candidate;
     - a draft quoting a card's line, which passes quotation verification.
  2. Nothing is harvested from a withheld, excluded or secret-matching record. It covers project documentation and a `decisions` path as `otherClass`, a detector-matched body, an active-content body, and a secret-matching directory, which is never named.
  3. Navigation seeds: a string entry, two one-member mappings and a nested list. The AND clauses cover an alias, a two-member entry and a mapping `nav`.
  4. No harvester gives no member and no byte change. An unlisted tree gives the Unknown form, and a format-4 pack is refused in seven ways.
  5. Bounds: the shared 400-read bound across recognizers and harvesters, the 100-file listing bound, and a title at 256 and 257 code units.
- [Inferred] The Case, Observable, Oracle and Falsifier lines each gain one clause, after the recognizers' own.

## D10. Composition and bytes

- [Observed] `docs/evidence/syzygy-3efd-46/decision_harvest_build_spec.py` builds the spec from 2.72's bytes by anchored insertion. `decision_harvest_delta.py` writes `SEMANTIC-DELTA.md` from both files. Every predecessor line is carried byte for byte, except the four validation lines, which gain one clause each.
- [Inferred] The code, to follow:
  - format 4 in `shape-packs.ts`;
  - the two harvesters in a new module beside `reference-tables.ts`, reusing its candidate dispositions, the readers and the value checks, with the class gate reading the screen's class decision by path;
  - the report member in `check.ts`;
  - fixture packs and trees under test.
- [Inferred] The provider golden does not move, because shape packs do not reach the provider mode.
