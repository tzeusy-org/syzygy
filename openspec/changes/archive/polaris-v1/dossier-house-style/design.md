# Design — house style (version 2.104)

[Inferred] This is version 2.104 of REQ-polaris-generation-034, for syzygy-5dhm.36 (pursuit 2026-11-21b, R6 slice 3). Originally drafted as 2.85 over claim-ledger equality 2.83 and top-unit coverage 2.84 while the brief code still issued v29, then composed as 2.102 over computed-count basis 2.101; re-composed on `agent/syzygy-5dhm.36` over main's newest REQ-034, subsystem exploration 2.102 (A-417), together with the implementation issuing brief v40 over schema v31 from `packages/polaris-dossier/src/brief.ts` (version 2.103 is held by sibling REQ-033 session-usage-model-label).

## D1. The version label, the predecessor and the numbers

- [Observed] Main's newest REQ-034 is subsystem exploration 2.102 (row A-417, `dossier-subsystem-exploration`, tag `polaris-dossier-subsystem-exploration-v2.102`). This version takes 2.104, tag `polaris-dossier-house-style-v2.104`, and adoption row A-421.
- [Observed] This version is built over 2.102 by the anchored script `docs/evidence/syzygy-5dhm-36/house_style_build_spec.py`: its two paragraphs come after 2.102's subsystem-exploration bytes paragraph, and its three scenarios come last.
- [Observed] Main's newest operator-agent brief is `polaris-dossier-brief-v39` (subsystem exploration, issuing schema `polaris-dossier-local-draft-v31`); brief v40 (`polaris-dossier-brief-v40`) changes no schema, so it issues schema v31 too. Historical v1/unmarked runs continue to issue brief v35 and schema v27, and retained brief v39 and v38 runs stay valid at reverification.
- [Observed] REQ-034 goes from 607 to 610 scenarios, and Polaris from 965 to 968 (over `dossier-session-usage-model-label` 2.103 / A-420), as `scripts/count_polaris_effective_scenarios.py` counts once row A-421 lands.

## D2. A versioned record, pinned by digest

- [Inferred] The house style is data, not prose inside the brief code, so two briefs can carry the same bytes: the author's brief now, the editor's brief in R6 slice 2. Comparing two house style versions through R1 is R6 slice 5's job, and that needs each version to be a distinct, named thing.
- [Inferred] The record follows the shape packs' pattern (REQ-034 version 2.4): a TypeScript constant wrapped in `deepFreeze`, so the `syzygy` binary reads no file to compose a brief, and a JSON file a test holds byte-identical to the constant's encoding (two-space JSON, one trailing newline). The specification pins the encoding's SHA-256 (`2c24593d612f5fc088b6c249ff51b17d7e2f21415f01dd018a0b3b885a38e8f4`), so the pairs cannot drift without a new version and a new adoption.
- [Inferred] Each pair carries `id` (the habit tag the bead asks for), `habit` (the label the brief prints), `replaces` (the brief rules it stands for), `weak` and `strong`. `replaces` is never printed. It lets a test show that every dropped rule has a pair, and it lets a reviewer see why each pair exists.

## D3. The twelve pairs

- [Inferred] The pairs are written from the brief's own rules, one habit each, over Brindle, a background-job runner that does not exist. A job runner was chosen because every habit has a natural example in it: a store, a hand-off, a crash, a retry and a configuration key. No pair comes from a stored run, and no run directory was opened to write them.
- [Inferred] They cover voice rules 1, 2, 3 and 5 (category first, plain facts, no source talk, why each hand-off); readability rule 1 in four pairs (everyday words first, define terms, one idea a sentence, example first); readability rule 4 (code in backticks); and the titling sentence of readability rule 7 (titles explain). Two pairs illustrate rules brief v40 keeps: "point first" shows the reading-depth paragraph's "Make each section's first paragraph state its point", and "name the gap" shows dossier rule 7, "Thin evidence stays Unknown".
- [Inferred] Voice rule 4, a judgement marked `judgement: true`, gets no pair. The labelling rules carry it in full ("Mark it `judgement: true`. It stays `inferred`, may cite nothing, and renders with a `judgement` mark"), so dropping it from the voice section loses nothing, and a pair could not show the mark, which is a field and not text.
- [Inferred] A strong paragraph obeys every rule the brief keeps. Identifiers are in backticks, no paragraph talks about its source, and none carries a double quotation mark, because a double quote is reserved for a verified quotation. The weak title "Inside claim_next" has no backticks because a title is a plain label; its weakness is that it names a function.
- [Inferred] "Names no real project" is tested against a named population. That population is Syzygy's product names (Syzygy, Polaris, Butlers), every repository on the owner's list, and every repository a `github.com/<owner>/<name>` address names in the dossier package's sources and in the pursuit reports. That last group includes Redis, the subject of the stored runs, and the fixture name Kestrel. One-word fixture placeholders are left out: any name shorter than four characters, and `name` and `other`. Names are matched as whole words in any case. A test puts each of Redis, Butlers and Syzygy into a pair and sees it refused.

## D4. Brief v40 and readability guidance v7

- [Inferred] The house style takes the voice section's place, between the understanding record and the labelling rules, so the habits come before the rules they must not break, as the voice rules did.
- [Inferred] It prints as one line per pair: the number, the label, " Weak: ", the weak paragraph, " Strong: " and the strong paragraph. A two-line or quoted form costs more words, and the brief must get shorter.
- [Inferred] Readability guidance v7 (`polaris-dossier-readability-v7`) drops what the pairs teach or what another rule already says:
  - rule 1 (the reader): four pairs teach it;
  - rule 4 (code): dossier rule 3 says it, and a pair shows it;
  - the titling sentence of rule 7: a pair shows it;
  - rule 3 (lists): rule 6 overlaps it. Its remedy, a lead block with one child block per item, at most twelve, and several lead blocks for more, moves into rule 6's list of what an enumeration becomes.
- [Inferred] Rules 2 (diagrams lead), 5 (elements), 6 (few words) and the rest of 7 (few, broad pages) stay, numbered 1 to 4. They state schema and layout facts, such as homes, element kinds and limits, that no paragraph pair can show.
- [Inferred] The audience sentence the brief prints after the declared audience names "its readability and voice rules"; brief v40 names "its readability guidance and house style" instead, so no sentence points at a section the brief no longer has. Design-review criteria and historical brief v35 keep the original wording.
- [Inferred] Readability rule 1's reader sentence, "a software engineer new to this project and its domain, such as a recent graduate", leaves with rule 1. The reader standards and the run's declared audience still name the reader. The house style's pairs are written for that reader.

## D5. The measurement

- [Observed] Counted as runs of characters that are not white space, the text brief v40 drops is 358 words: the voice heading, its sentence and its five rules, readability rules 1, 3 and 4, and the titling sentence of rule 7. The text it adds is 327 words: the printed house style (307), the 19 words rule 6 gains ("steps or a diagram" -> "steps, a diagram or a short lead block with one child block per item (at most twelve; group more under several lead blocks)") and the 1 word the audience sentence gains. The brief is 31 words shorter.
- [Observed] Measured directly on the full rendered brief for the standard fixture run (`packages/polaris-dossier/src/brief.ts`, `historical: false`): brief v39 on `origin/main` (`3725df99a`) holds **10,156 words** (61,727 bytes), and brief v40 holds **10,125 words** (61,636 bytes) — **31 words (91 bytes) shorter**. Historical brief v35 remains **9,311 words** (56,256 bytes, byte-identical). `house-style.test.ts` and `brief.test.ts` compute and pin both the delta and the full-brief comparison.

## D6. Composition, bytes and code

- [Observed] `packages/polaris-dossier/src/pillars.ts`, `audience.ts`, `brief.ts`, `reverify.ts`, and `house-style.ts` land together with this specification: `BRIEF_VERSION` is `polaris-dossier-brief-v40` (issuing schema v31 with house style v1, readability guidance v7, and brief v39's subsystem paragraph verbatim), `reverify.ts` binds both v40 and retained v39 to schema v31 with `quantitativeBrief: true` and `subsystemBrief: true`, and historical v1/unmarked runs continue on brief v35 (`READABILITY_GUIDANCE_V6` and `VOICE_RULES`).
- [Observed] `GOVERNING-DEPENDENCIES.json` is 2.102's, byte for byte. The ID, Source line, Scope line, name and warrants block are unchanged.

## D7. Scenarios

- [Inferred] Three scenarios: brief v40's content, continuity and length against brief v39; the record's digest, its twelve pairs, and that it names no real project; and that no check, page or provider byte moves. `brief.test.ts`, `house-style.test.ts`, `render.test.ts` and `dossier-render-provider-golden.test.ts` pin all three.

## Review

[Observed] One independent fresh-context review (CC-REV-4), `docs/reviews/syzygy-5dhm-36/R-HSTY-SPEC-1-RAW.md`, over `3f2fc94d7` with the initial v2.85 spec at sha256 `f966ea666794779c0ffc3663561003b10952f93f616e726b383f0795d903b00f`, records `CONFIRM WITH EXCEPTIONS` (line 2): one blocking finding and seven notes. Each is dispositioned below. The repaired house-style text, re-composed by the same anchored script over 2.102 with brief v40 wired in `brief.ts`, is the one adoption row A-421 binds; no confirmation round is run (one non-gating review under D10).

1. Blocking, repaired. The lead said "every rule above holds", but the house style sits before the labelling, citation, quotation and readability rules. It now reads "every other rule here holds". The record is re-encoded, and its new digest is in the spec and the test.
2. Note, repaired. `tasks.md` ticked the adoption row only once it existed.
3. Note, resolved. Brief v40 is now wired directly in `brief.ts` alongside this specification (no code lag remains).
4. Note, partly repaired. The folded rule 6 now says what to do past twelve items: "(at most twelve; group more under several lead blocks)". The other two losses stay. The sources qualifiers of readability rule 1 are still bound by dossier rule 1 and by the running example paragraph. The voice intro's sentence on the rendered-design review is still in the requirement ("open to the rendered-design review and to no mechanical check").
5. Note, repaired. The audience sentence's "its readability and voice rules" reads "its readability guidance and house style" in brief v40, now one of the listed differences (D4).
6. Note, repaired. The titling sentence goes with the space before it. The first scenario says the readability heading "names" v7, as the paragraph does.
7. Note, partly repaired. The "everyday words first" strong paragraph now names the term after the everyday words ("which is called at-least-once"), so the pair teaches the order and not avoidance. "Name the gap" stays: an Unknown block's text says what is not known, and its reason is a field. Whether a public project named Brindle exists stays [Unknown]. The test checks the registered population only.
8. Note, carried out. The bound digest and the semantic delta are regenerated with the re-composed v2.104 spec.
