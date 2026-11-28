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
- [Inferred] The hero's identity is outside the sweep: version 2.17 already refuses check on it, so the text says that rule stands.

## D4. No output carries a withheld value

- [Observed] A failed draft still writes its check record, the run advice file and the report. `withoutWithheldIdentities` passes each through a scrub before it is written or returned.
- [Inferred] A matched value is replaced whole and between letter-and-digit word boundaries, so a composed name (`<id>_x.html`) is scrubbed while a digest that only contains it is not. An undecided value is replaced only whole: it may be short, and rewriting it inside Syzygy's own words would garble the record (R95 note 5).
- [Observed] A matched value that is not a handle also withholds each of its handle-shaped parts a detector matches alone: the R95 repair's sweep found a token leaking through a page name built from that part.
- [Observed] A finding's `at` is screened member name by member name, against the detectors and the denied paths as a detail's words are; a withheld name reads `withheld-member`, and a location still refused whole reads `$`. A finding's `blockId` and `citationId` are screened by the detectors only, as identities are, and left out where refused (R95 note 4, which found the two rules disagreeing on `id_rsa`).

## D5. The 2.56 paragraph's last sentence

- [Inferred] 2.56 lists `at`, `blockId`, `citationId` and `sessionId` as not screened by the detail rule. That stays true of that rule. The sentence now adds that the next paragraph screens them, so no reader takes the list as a statement that nothing screens them.

## D6. The scenario

- [Observed] It is the sweep in `view-level.test.ts` ("secret-shaped identities never pass check or reach an output"): every identity of a passing draft, the hero's excepted, replaced by a distinct token-shaped value; check fails with the fixed finding at exactly each path; no output, nor render's refusal, carries the value or its token alone. The test runs three forms (a handle, a token and a word, an over-long token); the scenario states the middle one, the form the first code missed.

## D7. Composition, bytes and code

- [Inferred] 2.56: one sentence extended; every other sentence stands.
- [Observed] Bytes: against main, A-349's code makes a draft with a secret-shaped identity fail and rewrites its record and report where a value is withheld. A draft with no withheld identity writes the bytes it wrote before: `withoutWithheldIdentities` returns its input where nothing is withheld, and the location and identity screens return the same finding where they admit it; the golden test is unchanged.
- [Inferred] Not stated: the per-value cache and the scrub's single-pass lookup, implementation choices that move no output.
