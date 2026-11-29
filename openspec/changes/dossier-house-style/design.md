# Design — house style (version 2.85)

[Inferred] This is version 2.85 of REQ-polaris-generation-034, for syzygy-5dhm.36 (pursuit 2026-11-21b, R6 slice 3). It is drafted on `agent/syzygy-5dhm.36` over main's newest REQ-034, top-unit coverage 2.84 (first over claim-ledger equality 2.83; rebuilt when 2.84 landed first). Its specification and the house style record land together; the brief code that issues brief v32 follows later (D6).

## D1. The version label, the predecessor and the numbers

- [Observed] The lane that dispatched this bead holds the block 2.80 to 2.89 and gave this change 2.85 and the tag `polaris-dossier-house-style-v2.85`.
- [Observed] On 2026-11-29 a sweep of `AGENT-ADOPTIONS.md` on main and on the 40 most recently updated `origin/agent/*` refs and every open pull request's head found A-362 as the highest row, so this change first took A-363. The top-unit coverage 2.84 (syzygy-5dhm.78, #1085) then landed as A-363, and a second sweep found A-364 on `origin/agent/syzygy-3efd.63-errata-spec` (state figure errata 2.68); this change takes A-365.
- [Observed] Main's newest REQ-034 is top-unit coverage 2.84 (row A-363, `dossier-top-unit-coverage`), itself over claim-ledger equality 2.83. This version is rebuilt over it by the same anchored script: its two paragraphs still come after 2.83's comparison paragraph, which 2.84 carries unchanged, and its scenarios come last.
- [Observed] The newest brief the specification defines is v31 (state figures 2.67), issuing schema v23; brief v32 changes no schema, so it issues schema v23 too.
- [Observed] REQ-034 goes from 432 to 435 scenarios, and Polaris from 762 to 765, as `scripts/count_polaris_effective_scenarios.py` counts once the row lands.

## D2. A versioned record, pinned by digest

- [Inferred] The house style is data, not prose inside the brief code, so two briefs can carry the same bytes: the author's brief now, the editor's brief in R6 slice 2. Comparing two house style versions through R1 is R6 slice 5's job, and that needs each version to be a distinct, named thing.
- [Inferred] The record follows the shape packs' pattern (REQ-034 version 2.4): a TypeScript constant, so the `syzygy` binary reads no file to compose a brief, and a JSON file a test holds byte-identical to the constant's encoding (two-space JSON, one trailing newline). The specification pins the encoding's SHA-256, so the pairs cannot drift without a new version and a new adoption.
- [Inferred] Each pair carries `id` (the habit tag the bead asks for), `habit` (the label the brief prints), `replaces` (the brief rules it stands for), `weak` and `strong`. `replaces` is never printed. It lets a test show that every dropped rule has a pair, and it lets a reviewer see why each pair exists.

## D3. The twelve pairs

- [Inferred] The pairs are written from the brief's own rules, one habit each, over Brindle, a background-job runner that does not exist. A job runner was chosen because every habit has a natural example in it: a store, a hand-off, a crash, a retry and a configuration key. No pair comes from a stored run, and no run directory was opened to write them.
- [Inferred] They cover voice rules 1, 2, 3 and 5 (category first, plain facts, no source talk, why each hand-off); readability rule 1 in four pairs (everyday words first, define terms, one idea a sentence, example first); readability rule 4 (code in backticks); and the titling sentence of readability rule 7 (titles explain). Two pairs illustrate rules brief v32 keeps: "point first" shows the reading-depth paragraph's "Make each section's first paragraph state its point", and "name the gap" shows dossier rule 7, "Thin evidence stays Unknown".
- [Inferred] Voice rule 4, a judgement marked `judgement: true`, gets no pair. The labelling rules carry it in full ("Mark it `judgement: true`. It stays `inferred`, may cite nothing, and renders with a `judgement` mark"), so dropping it from the voice section loses nothing, and a pair could not show the mark, which is a field and not text.
- [Inferred] A strong paragraph obeys every rule the brief keeps. Identifiers are in backticks, no paragraph talks about its source, and none carries a double quotation mark, because a double quote is reserved for a verified quotation. The weak title "Inside claim_next" has no backticks because a title is a plain label; its weakness is that it names a function.
- [Inferred] "Names no real project" is tested against a named population. That population is Syzygy's product names (Syzygy, Polaris, Butlers), every repository on the owner's list, and every repository a `github.com/<owner>/<name>` address names in the dossier package's sources and in the pursuit reports. That last group includes Redis, the subject of the stored runs, and the fixture name Kestrel. One-word fixture placeholders are left out: any name shorter than four characters, and `name` and `other`. Names are matched as whole words in any case. A test puts each of Redis, Butlers and Syzygy into a pair and sees it refused.

## D4. Brief v32 and readability guidance v7

- [Inferred] The house style takes the voice section's place, between the understanding record and the labelling rules, so the habits come before the rules they must not break, as the voice rules did.
- [Inferred] It prints as one line per pair: the number, the label, " Weak: ", the weak paragraph, " Strong: " and the strong paragraph. A two-line or quoted form costs more words, and the brief must get shorter.
- [Inferred] Readability guidance v7 drops what the pairs teach or what another rule already says:
  - rule 1 (the reader): four pairs teach it;
  - rule 4 (code): dossier rule 3 says it, and a pair shows it;
  - the titling sentence of rule 7: a pair shows it;
  - rule 3 (lists): rule 6 overlaps it. Its remedy, a lead block with one child block per item, at most twelve, and several lead blocks for more, moves into rule 6's list of what an enumeration becomes.
- [Inferred] Rules 2 (diagrams lead), 5 (elements), 6 (few words) and the rest of 7 (few, broad pages) stay. They state schema and layout facts, such as homes, element kinds and limits, that no paragraph pair can show.
- [Inferred] The audience sentence the brief prints after the declared audience names "its readability and voice rules"; brief v32 names "its readability guidance and house style" instead, so no sentence points at a section the brief no longer has.
- [Inferred] Readability rule 1's reader sentence, "a software engineer new to this project and its domain, such as a recent graduate", leaves with rule 1. The reader standards and the run's declared audience still name the reader. The house style's pairs are written for that reader.

## D5. The measurement

- [Observed] Counted as runs of characters that are not white space, the text brief v32 drops is 358 words: the voice heading, its sentence and its five rules, readability rules 1, 3 and 4, and the titling sentence of rule 7. The text it adds is 326 words: the printed house style (307), the 18 words rule 6 gains and the one word the audience sentence gains. The brief is 32 words shorter. `house-style.test.ts` computes both counts from the brief code's own constants and pins them.
- [Observed] Readability guidance v6 differs from v5 only in rule 2. The dropped rules are the same in v5 and v6, so the brief code's v5 constants measure them exactly.
- [Inferred] The whole issued brief's word count before and after (brief v31 and v32) can only be measured once the brief code issues v31. The follow-up records it. The pursuit's figure of 4,910 words for the newest brief came from a different counter (a lane script over `brief.md`), so it is not compared with these numbers.

## D6. Composition, bytes and code

- [Observed] The brief code on main issues brief v29 (reading depth 2.65). The running example (2.66, brief v30) and state figures (2.67, brief v31) code has not landed: `origin/agent/syzygy-3efd.54` carries the v30 code unmerged. Brief v32 is defined as brief v31 changed, so this change cannot issue v32 without issuing v30 and v31 first.
- [Inferred] So this change lands the specification, the house style record and its tests, and touches no brief byte. `HOUSE_STYLE_VERSION` exists, but nothing in the product imports `house-style.ts`, and no issued brief claims v32. A follow-up bead, filed by the lane, wires the record into `brief.ts` once v30 and v31 are there. Until then, the gap between the specification and the code is that brief v32 is specified and not issued, which `PROJECT-STATUS.md` states.
- [Observed] `GOVERNING-DEPENDENCIES.json` is 2.84's (itself 2.83's), byte for byte. The ID, Source line, Scope line, name and warrants block are unchanged.

## D7. Scenarios

- [Inferred] Three scenarios: brief v32's content and length against brief v31; the record's digest, its twelve pairs, and that it names no real project; and that no check, page or provider byte moves. The first two state what the follow-up's tests must pin; `house-style.test.ts` already pins the second.

## Review

[Observed] One independent fresh-context review (CC-REV-4), `docs/reviews/syzygy-5dhm-36/R-HSTY-SPEC-1-RAW.md`, over `3f2fc94d7` with the spec at sha256 `f966ea666794779c0ffc3663561003b10952f93f616e726b383f0795d903b00f`, records `CONFIRM WITH EXCEPTIONS` (line 2): one blocking finding and seven notes. Each is dispositioned below. The repaired spec, rebuilt by the same script over 2.84 when that version landed first, is the one the adoption row binds; no confirmation round is run (one non-gating review under D10).

1. Blocking, repaired. The lead said "every rule above holds", but the house style sits before the labelling, citation, quotation and readability rules. It now reads "every other rule here holds". The record is re-encoded, and its new digest is in the spec and the test.
2. Note, repaired. `tasks.md` ticked the adoption row before it existed; the box is ticked in the commit that adds the row. That commit also adds `PROJECT-STATUS.md`'s statement that brief v32 is specified and not issued (D6).
3. Note, no change. The code lag is stated in the README, the proposal, D6 and the module comment. The requirement text is normative, as v30's and v31's were while their code lagged.
4. Note, partly repaired. The folded rule 6 now says what to do past twelve items: "(at most twelve; group more under several lead blocks)". The other two losses stay. The sources qualifiers of readability rule 1 are still bound by dossier rule 1 and by brief v30's running example paragraph. The voice intro's sentence on the rendered-design review is still in the requirement ("open to the rendered-design review and to no mechanical check").
5. Note, repaired. The audience sentence's "its readability and voice rules" reads "its readability guidance and house style" in brief v32, now one of the listed differences (D4).
6. Note, repaired. The titling sentence goes with the space before it. The first scenario says the readability heading "names" v7, as the paragraph does.
7. Note, partly repaired. The "everyday words first" strong paragraph now names the term after the everyday words ("which is called at-least-once"), so the pair teaches the order and not avoidance. "Name the gap" stays: an Unknown block's text says what is not known, and its reason is a field. Whether a public project named Brindle exists stays [Unknown]. The test checks the registered population only.
8. Note, carried out. The bound digest and the semantic delta are regenerated with the repaired spec.
