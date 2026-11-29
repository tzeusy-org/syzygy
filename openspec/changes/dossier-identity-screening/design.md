# Design — identity screening (version 2.57)

[Inferred] This is version 2.57 of REQ-polaris-generation-034, for syzygy-3efd.95.

- It is drafted on `agent/syzygy-3efd.95-spec` over code excerpts errata 2.56 (`dossier-code-excerpts-errata`, row A-348, tag `polaris-dossier-code-excerpts-errata-v2.56`), which is unlanded on `agent/syzygy-3efd.94` at `eefa44cca`. This branch starts from that commit.
- It states the code of syzygy-3efd.95 (row A-349, on `agent/syzygy-3efd.95` at `64c0ed9b4`), which lands after #1061 and with or after this version.

## D1. The version label, the predecessor and the numbers

- [Observed] REQ-034 versions above main run to 2.56 (A-348, on `agent/syzygy-3efd.94`). A-349 is a code adoption with no version of its own.
  - The sweep covered all 458 origin refs for a spec preamble "Candidate version 2.57" to "2.59", and for an adoption row A-350. It found none.
  - So this change takes 2.57, row A-350 and tag `polaris-dossier-identity-screening-v2.57`. A new row, not the A-349 row: A-349 adopts code and has no tag, and a spec version binds by its own tagged row (CC-SPEC-10).
- [Observed] The predecessor hashes to `99dc606ae36ac2dc8f59b364adaaaef597610adf43b3ee03874f7a2828159799`, as `agent/syzygy-3efd.94` stands at `eefa44cca`. If 2.56 is rebound, this version is rebound the same way 2.56's design D1 describes: the build script's four predecessor constants, the delta script's `PRED`, the checker's `IDSCR_SUBJECTS` digest, `idscr_binding` and `idscr_delta`, and the counter's chain.
- [Observed] REQ-034 goes from 350 scenarios to 351, and Polaris from 674 to 675.

## D2. Which members are identities

- [Observed] `IDENTITY_MEMBERS` in `identity-screen.ts` lists every member name that any draft schema types as a handle or a list of handles, and `sessionId`. A test derives the set from the published schema document and its earlier forms and fails when the list misses one (R95 note 7).
- [Inferred] The text states the rule (any draft schema, any depth, a value or each item of a list there) rather than the list, so a later schema's member falls under it without a new version. `scope` and `sessionId` are named outright, as the code's list names them; `sessionId` because R95 finding 2 found it unscreened and the record and report carry it.

## D3. Every form, and what a match does

- [Observed] R95 finding 1: the first code screened a value only where it was a handle. A value of another form draws a schema finding, but the rules that read the draft still write it into the check record and report. The code now screens every string at those members.
- [Inferred] The finding is a `schema` finding at the member's path, after every other finding, with fixed words. It is not a new kind: the value is malformed as an identity, and a new kind would move the finding vocabulary. A draft carrying one fails check, so render never runs over it.
- [Observed] Screening that throws or answers `unavailable` withholds (`WithheldReason` `undecided`), failing closed.
- [Observed] The hero's identity is outside the sweep: check refuses at stage `screen`, with the reason `the hero identity is withheld by screening`, before any finding, where a detector matches its `figure` or its `omitted` member's `id` read as a path or a body (`check.ts`, `hasWithheldHeroIdentity`). No earlier version states that refusal; the first text cited version 2.17 for it, which is a raw-read rule (R-IDSCR-SPEC-1 finding 1), so the paragraph now states it.
- [Observed] The population is by member name: a member is screened wherever its name is one a schema types as a handle somewhere, at any object, and a list's items through nested lists (R-IDSCR-SPEC-1 finding 4). It only adds findings, failing closed.
- [Observed] Inventory check runs the same code (`checkSubject`), so it screens an inventory, its root `sessionId` among its identities, and scrubs its record and report by the same rules; the text says so (R-IDSCR-SPEC-1 finding 2).
- [Observed] A review verdict's `blockIds` and `spanIds` in review-check are handle-typed and unscreened; syzygy-3efd.96 holds them, and the text names the gap (R-IDSCR-SPEC-1 finding 3).

## D4. No output carries a withheld value

- [Observed] A failed draft still writes its check record, the run advice file and the report. `withoutWithheldIdentities` passes each through a scrub before it is written or returned.
- [Inferred] A matched value is replaced whole and between letter-and-digit word boundaries, so a composed name (`<id>_x.html`) is scrubbed while a digest that only contains it is not. An undecided value is replaced only whole: it may be short, and rewriting it inside Syzygy's own words would garble the record (R95 note 5).
- [Observed] Every withheld value, matched or undecided, is also replaced in its JSON-quoted spelling and its member path spelling (`.<value>`), wherever they occur: a detail built with `JSON.stringify` quotes an undecided value inside a sentence, which the whole-string rule alone left (spec86's finding on the .95 code, repaired at `ae38c8e6b` on `agent/syzygy-3efd.95`, with a unit test of both spellings).
- [Observed] A matched value that is not a handle also withholds each of its handle-shaped parts a detector matches alone: the R95 repair's sweep found a token leaking through a page name built from that part.
- [Observed] A finding's `at` is screened run by run, each run between `.`, `[`, `]` and `$` that is not all digits screened against the detectors and the denied paths as a detail's words are; a withheld run reads `withheld-member`; the whole, its bracketed indices written `[]`, is then screened against the detectors, and one still refused reads `$` (R-IDSCR-SPEC-1 finding 5). A finding's `blockId` and `citationId` are screened by the detectors only, as identities are, and left out where refused (R95 note 4, which found the two rules disagreeing on `id_rsa`).

## D5. The 2.56 paragraph's last sentence

- [Inferred] 2.56 lists `at`, `blockId`, `citationId` and `sessionId` as not screened by the detail rule. That stays true of that rule. The sentence now adds that the next paragraph screens them, so no reader takes the list as a statement that nothing screens them.

## D6. The scenario

- [Observed] It is the sweep in `view-level.test.ts` ("secret-shaped identities never pass check or reach an output"): every identity of a passing draft, the hero's excepted, replaced by a distinct token-shaped value; check fails with the fixed finding at exactly each path; no output, nor render's refusal, carries the value or its token alone. The test runs three forms (a handle, a token and a word, an over-long token); the scenario states the middle one, the form the first code missed. Its last clause reads "render refuses", what the test asserts (R-IDSCR-SPEC-1 finding 7).

## D7. Composition, bytes and code

- [Inferred] 2.56: one sentence extended; every other sentence stands.
- [Observed] Bytes: against main, A-349's code makes a draft with a secret-shaped identity fail and rewrites its record and report where a value is withheld. A draft with no withheld identity and no withheld run in a finding's location writes the bytes it wrote before (a draft whose unknown member name is withheld now records `withheld-member` there, R-IDSCR-SPEC-1 finding 6): `withoutWithheldIdentities` returns its input where nothing is withheld, and the location and identity screens return the same finding where they admit it; the golden test is unchanged.
- [Inferred] Not stated: the per-value cache and the scrub's single-pass lookup, implementation choices that move no output.

## Review

[Observed] One independent fresh-context review (CC-REV-4), R-IDSCR-SPEC-1, reviewed `97c3a784e` (install `0c5e26ae1`) and records `REVISE` (raw: `docs/reviews/syzygy-3efd-95/R-IDSCR-SPEC-1-RAW.md`, line 2) with three blocking findings (1 to 3) and five notes (4 to 8). All eight were taken up in one round, in the spec, its build and delta scripts and the package's files; no code moved. None was overruled and no confirmation round is run (one non-gating review under D10).

- Finding 1 (blocking), "keeps the screen refusal of version 2.17" cited a rule no version states: repaired. The paragraph now states the refusal (the hero's `figure` or its `omitted` member's `id`, read as a path or a body, a detector match refusing check at stage `screen` with the reason `the hero identity is withheld by screening`, before any finding); "version 2.17" is gone from the spec, the scenario, D3 and the proposal.
- Finding 2 (blocking), inventory check runs the same screen unstated: repaired. One sentence states that `syzygy dossier inventory-check` runs the same identity screen, finding, scrub and location rules over the submitted inventory and its record and report; the bytes statements here, in D7 and in SEMANTIC-DELTA name the inventory.
- Finding 3 (blocking), the review verdict's `blockIds` and `spanIds` gap unnamed: repaired in the paragraph and in the proposal's non-goals (syzygy-3efd.96).
- Note 4, the population is by name, not by position: repaired; the paragraph says "a member whose name any draft schema types, at some position, as a handle or a list of handles, wherever that name occurs", each string item at any depth of nesting, and its closing sentence says "a member whose name no draft schema types as a handle".
- Note 5, the location rule as the code runs it: repaired; each run between `.`, `[`, `]` and `$` that is not all digits is screened as a detail's word, and the whole, its bracketed indices written `[]`, against the detectors.
- Note 6, the bytes claim too broad: repaired; "a draft with no withheld identity and no withheld run in a finding's location writes the bytes it wrote before", after the location rule.
- Note 7, "render writes no page and no `machine.json`" unpinned: repaired by rephrasing the clause as "render refuses", which the test asserts.
- Note 8, the README omitted undecided values: repaired.
- Finding 2's test: `inventory.test.ts` on `agent/syzygy-3efd.95` (`ae38c8e6b`) checks an inventory whose `sessionId` is token-shaped: one withheld-identity finding at `$.sessionId`, and no file of the run but the submitted inventory and its frozen copy carries it; a mutant gating the screen to `check` fails it.
- Beside the review, the scrub's quoted spellings (D4) were added in the same round.
