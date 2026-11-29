# Verdict screening code review 1: dispositions

Review: `R96-CODE-REVIEW-RAW.md` in this directory, verdict `REVISE` (line 2), over `f9d1a248c`. It has 2 blocking findings and 6 notes. This is one round, and no confirmation review follows it (D10). The repairs are on `agent/syzygy-3efd.96`:

- the code and test commit `8766634cf`;
- the commit that lands this file, the round 4 mutation record and the corrected row A-352.

The review holds over the A-352 renumber. The branch's earlier move of its row from A-350 to A-352 (so it follows A-349 and A-351 on the other lanes) changed only `AGENT-ADOPTIONS.md`, no code or test. The raw names the row A-350 because it read the row before that move. The code the review read at `f9d1a248c` is unchanged by it.

The mutation records sit beside the runner in `docs/evidence/syzygy-3efd-96/`. Round 3 is the record of the code the review read; it is not edited.

## 1. Blocking: a verdict's prose is unscreened, and reaches a store and a send

Repaired, by the review's first repair: every string of the verdict is screened.

- **What is screened.** `withheldVerdictValues` screens every string of the verdict at any member, with the run's secret detectors alone (`detectorsOnly`). That includes `reason`, `message` and a quotation that does not verify. It also screens every member name. The list of identity members is gone, so no member is left out by name.
- **What a match does.** It is a `schema` problem at its path, with fixed words that name no value, so the verdict never counts.
- **Where the text could go.**
  - The frozen verdict is a fixed document (`WITHHELD_VERDICT_BYTES`) that carries none of the verdict's bytes (finding 3).
  - The repair message is built only from a verdict whose check validated (`polaris.ts`, `fidelityState === 'blocking'`). A verdict with anything withheld never validates.
  - Even so, the repair message built from the frozen verdict of a withheld one lists no entry.
- **The comment and the row.** The module comment at `verdict-screen.ts:5-13` now says what the code does. The test that pinned prose as unscreened is gone: its assertion was the old member list, and the code no longer has one. Row A-352 is corrected on this branch before it lands. It now states that every string and member name is screened.
- **Tests (`review.test.ts`).**
  - A verdict whose 51 strings are all tokens (32 distinct values), plus a member the schema does not know and a token member name: a problem at each of the 52 paths and at the one object. Neither the report, the repair message nor any file review-check wrote carries any of the 34 tokens.
  - A verdict whose only tokens are one inventory `reason` and one finding `message`: it is refused, the frozen verdict is the fixed document, and the repair message names neither token.
- **Mutants.** `prose-unscreened`, `enum-unscreened` and `unknown-member-unscreened` each leave members of that kind unscreened.

## 2. Blocking: enum members and unknown members are frozen as written

Repaired by the same change. A string at an enum member (`schemaVersion`, `readiness` and the rest) or at a member the schema does not know (`notes`) is screened like any other. The frozen verdict of a withheld verdict is the fixed document, so no value the schema refused is frozen either. The test in finding 1 plants both kinds.

## 3. Note: an undecided screen replaces the record's own member names

Repaired, by both of the review's repairs.

- **The record's skeleton.** The record is no longer passed through `withoutWithheldIdentities`. Only values taken from the verdict are scrubbed:
  - each problem's `at` and `detail`, with the fixed words in each withheld value's place;
  - `session.sessionId` and `verdict.packetSha256Named`, which are `null` where the value is withheld. An identifier under a withheld member name is `null` too, since that member's value is never read.
- **Collisions.** Where any string or member name is withheld, the frozen verdict is the fixed document. No member names are merged, so none can collide. `verdict.sha256` and `verdict.bytes` name those bytes.
- **Not read under a withheld name.** The screen does not read a value under a withheld member name. So a path in a problem never spells a withheld name.
- **Test.** An end-to-end test runs review-check with a screen whose detectors throw on every string and member name of the verdict, and on nothing else.
  - The record keeps all thirteen of its top-level member names, and its `verdict` and `session` keep theirs.
  - The outcome is `refused`, and both identifiers are `null`.
  - The frozen verdict is the fixed document, and the record names its digest.
  - There are nine member-name problems at `$` and none below it.
  - No output carries the quoted session handle.
- **Mutants.** `withheld-key-read`, `rc-unread-member-kept` and `rc-problem-path-unscrubbed`.

## 4. Note: the fixed words can pass for a session identifier

Repaired by the review's second repair, in a form that needs no change to `waiting-sessions.ts`. The check record never holds the fixed words as an identifier: a withheld `sessionId` is recorded as `null`, and `continuationOf` compares strings. A test checks a record written for a withheld `sessionId`: a later verdict declaring the literal handle `withheld-identity` continues nothing.

## 5. Note: lines and behaviours without a test or a mutant

Repaired.

- **The loaded screen differs from the run's binding.** A test makes review-check's own screen load return a screen with another policy digest, then one with the other visibility. It asserts the refusal stage and words for each, and that nothing is frozen. The mutant `rc-screen-load-ignored` is kept.
- **The member-drop mutants.** These no longer apply, because there is no member list to drop from. Members left out by kind are mutated instead (finding 1).
- **Undecided, end to end.** This is the test in finding 3. With every string undecided, quoted-form replacement inside a sentence is covered by the assertion that no output carries `"reviewer-1"`.
- **The `verdict === undefined` disjunct.** It has gone from the frozen-bytes choice. A verdict that is not JSON has no strings, so nothing is withheld and its bytes are frozen as written, as before. *(Superseded 2026-11-29 by spec review R-VERDICTSCR-SPEC-1 finding 1, repaired at `22ebb6602`: such a verdict's text is now screened whole, and a match, an undecided case or bytes that are not UTF-8 freeze the fixed document.)*
- **Key collision.** This is covered by finding 3's test.

## 6. Note: fail-closed holds otherwise

No change needed. The mutants `detector-throw-admitted` and `detector-undecided-matched` keep that polarity pinned.

## 7. Note: downstream digest bindings hold

No change needed. A verdict with anything withheld still never validates. Only validated, byte-identical verdicts are read downstream. The byte-for-byte test now also asserts the recorded `sessionId`.

## 8. Note: a specification statement is needed

Accepted. The REQ-polaris-generation-035 wording is verdict screening version 2.63 (`openspec/changes/dossier-verdict-screening/`) on its own branch from `main`, `agent/syzygy-3efd.96-spec`. Its spec is at `ae6c54fa2` and its adoption, row A-355 with the tag `polaris-dossier-verdict-screening-v2.63`, at `8eee10b14`, as CC-SPEC-10 requires. *(2026-11-29: after spec review R-VERDICTSCR-SPEC-1 the spec and row A-355 were rebuilt on that branch; read the row for the commit it binds now.)* It follows the review's draft, with the repair chosen here: every string and member name is screened, a withheld verdict is frozen as a fixed document, and a withheld identifier is recorded as `null`.

It was drafted as 2.62 and A-354. Those were taken first on `agent/syzygy-3efd.62-spec` (HTML figure kinds), so it moved before it was pushed. On 2026-11-29, 2.63 appears in `openspec/README.md` or `PROJECT-STATUS.md` on none of the 469 remote refs. The same sweep finds 2.62 on one ref, so it can find a version. A-355 appears on none of the 234 remote refs that carry `AGENT-ADOPTIONS.md`; the rows at or above A-350 there are A-350 to A-354.

## Mutation

Round 4, at the code commit `8766634cf`, is in `review-check-screen-mutation-r4-2026-11-29.json`. Its mutant list was rewritten for the repaired code, and the record states each mutant's `old` and `new` fragments. All 24 mutants were killed, each by an assertion, and none is marked equivalent. The runner's record also used to name the wrong bead (`syzygy-3efd.35`); it names `syzygy-3efd.96` from round 4.
