# Review: syzygy-3efd.95 identity screening spec (REQ-034 2.57)
Verdict: REVISE
Reviewed commit: 97c3a784efb4edd2a9c59733dbb20993a2389574
Reviewer: fresh-context general-purpose agent, 2026-11-29

Subject: `openspec/changes/dossier-identity-screening/` on `agent/syzygy-3efd.95-spec` at `97c3a784e` (install commit `0c5e26ae1`, row A-350). Code compared: `agent/syzygy-3efd.95` at `64c0ed9b4776d3a50cb67f9346f1aa3b182597ef`, read and probed in a separate detached worktree after `npm ci`.

## Checks run

- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: "7 of 7 predicates without FAIL; PASS". R6 WARN, 2 findings, both behaviour-contract pins on the PWB spec (syzygy-2g0d), which this change does not touch.
- [Observed] `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)".
- [Observed] `python3 scripts/check_docs_review_campaign_partition.py --check`: "partition PASS: denominator=1098; assigned=1098; ... unmatched=0; overlaps=0".
- [Observed] `identity_screening_build_spec.py . <scratch>` writes a file byte-identical (`cmp`) to `proposed/polaris-generation/spec.md`. `identity_screening_delta.py .` rewrites `SEMANTIC-DELTA.md`, and `git status` afterwards is clean, so the delta is reproduced byte for byte.
- [Observed] The predecessor `dossier-code-excerpts-errata/.../spec.md` hashes to `99dc606a…9799` both in the worktree and at `origin/agent/syzygy-3efd.94` (`eefa44cca`). The new spec hashes to `f2a70a62…d602`, the digest in `IDSCR_SUBJECTS` (`check_spec_reconciliation.py:3867`) and in SEMANTIC-DELTA. `git diff 0c5e26ae1 HEAD` does not touch the spec.
- [Observed] Census, checked two ways. First, `^#### Scenario` counts 350 in the predecessor and 351 in the new spec. Second, `count_polaris_effective_scenarios.py` gives "TOTAL: 39 requirements, 675 scenarios", which matches the PROJECT-STATUS assertion; R3 also passes.
- [Observed] `diff` of predecessor and new spec. Lines 1 and 3 are title and preamble. Line 282 extends only its last sentence. One paragraph is inserted (line 284). One scenario is inserted at the end (2420–2425). `GOVERNING-DEPENDENCIES.json` is byte-identical to 2.56's.
- [Observed] Free label: 459 origin refs were swept for "Candidate version 2.57" or "| A-350 |". The only hits are on `agent/syzygy-3efd.95-spec`.
- [Observed] Row A-350 (`AGENT-ADOPTIONS.md:145`): 7 columns. It names install commit `0c5e26ae…`, links the spec at that commit, has revert `git revert 0c5e26ae15671e0243cb9a9a311a53ffa45a587b` and tag `polaris-dossier-identity-screening-v2.57`. All of these agree with `IDSCR_TAG`, the status prefix and the index row.
- [Observed] `npx vitest run packages/polaris-dossier/src/view-level.test.ts -t "secret-shaped identities"` at `64c0ed9b4` passes 10 tests: the member-derivation test and 9 cases (3 drafts × 3 forms).
- [Observed] A throwaway probe test, deleted after the run, called `withheldIdentityFindings`, `withoutWithheldIdentities` and `screenFindingDetails` with a stub `admit`. Its results are cited in the findings below. Values were redacted in the output; the stub token is fixture-built.

## What the text states exactly [Observed]

- **Partial-match rule.** It agrees with `identity-screen.ts:54`, with `HANDLE_PARTS` `[A-Za-z0-9_.:-]+` (:70) equal to the handle pattern's character set (`source-model.ts:5`). Probe: `"<T> x"` withholds both `"<T> x"` and `<T>`.
- **Scrub of matched values.** It agrees with `identity-screen.ts:100-124`: whole-string or whole-member-name equality, plus word-boundary occurrences over `[A-Za-z0-9]`. Probe: `see <T>.` → `see withheld-identity.`; `<T>_x.html` → `withheld-identity_x.html`; `q<T>` unchanged; a hex digest `ffabcdef12ff` holding a withheld `abcdef12` unchanged; `x-abcdef12_y` scrubbed.
- **Scrub of undecided values.** Replaced whole only (:101). Probe: `und-x` unchanged; a string `und` and a member name `und` both replaced.
- **Detectors only versus denied-path words.** `blockId` and `citationId` use detectors only (`finding-names.ts:57-58`, `clear(…, false)`). `at` member names use both (:48, `clear(word, true)`). Identities use `admitOf(screen)` with no denied-path test (`check.ts:386`). Probe: `blockId` `id_rsa` kept under a denied-path stub; `$.foo.id_rsa[0]` → `$.foo.withheld-member[0]`.
- **Fail-closed.** A throw or `unavailable` becomes `undecided` (`identity-screen.ts:35-38`). In `clear`, a throw means not admitted (`finding-names.ts:36`). Probe: `target` `boom` (throws) gives a finding; `citationId` `und` or `boom` is dropped.
- **Order and population.** Findings come after every other finding (`check.ts:385-387`, after `codeMarkFindings`), over the document as submitted (`submitted = doc` before the walk, level and mark strips). `IDENTITY_MEMBERS` (`identity-screen.ts:16-17`) equals the test's `ID_KEYS`. The test derives every key but `scope` from the published schema and its earlier forms (`view-level.test.ts:640-686`).
- **Scenario.** It matches the middle form of `view-level.test.ts:620-742`: 4-character prefix + 4 digits + 32 letters = 36 letters and digits, then ` x`. It names no secret literal and describes how the token is built.

## Findings

1. **Blocking.** `openspec/changes/dossier-identity-screening/proposed/polaris-generation/spec.md:284` ("the hero's identity keeps the screen refusal of version 2.17"), and the same claim at :2423, `design.md:26` and `proposal.md:26`.
   - **Problem:** the citation points to a rule no specification states. [Observed] Version 2.17 is `dossier-raw-read-disclosure` (its spec line 3, "Candidate version 2.17"), an initialization raw-read rule. The hero arrives at version 2.20 (`dossier-hero-figure`). A sentence-level sweep of all 477 `.md` files under `openspec/` asked for "hero" with "refus" and "screen/secret/withh" in the same sentence. Its only hits are this package's own text and one false positive in `dossier-hero-figure/SEMANTIC-DELTA.md` (a multi-line split with no such rule).
   - The behaviour does exist in code. `check.ts:233-235` refuses at stage `screen` with reason `the hero identity is withheld by screening` before any finding. That happens when `hasWithheldHeroIdentity` (`draft-schema.ts:182-186`) matches `hero.figure`, or `hero.omitted.id`, under `secretPathOf`. The same refusal is in `review-packet.ts:163`.
   - So the text points to a refusal that no specification version states. [Inferred] A reader cannot tell what "keeps" preserves.
   - **Repair:** state the refusal in this paragraph: which hero members, the `secretPathOf` reading, stage `screen`, before every finding. Alternatively, cite the clause that actually states it if one exists outside `openspec/`. In either case drop "version 2.17" from the spec, the scenario, design D3 and the proposal non-goals.

2. **Blocking.** `spec.md:284` ("check SHALL screen every string at an identity member of the submitted draft"), together with SEMANTIC-DELTA "Effect on bytes" and `design.md` D7.
   - **Problem:** the text leaves out a command the code also screens. [Observed] The identity screen (`check.ts:385-387`), the location, `blockId` and `citationId` screen (`check.ts:404`), and the record and report scrubs (`check.ts:448-451`, `:508-517`) are all in `checkSubject`, and none is gated by `plan.command === 'check'`. `checkSubject` is also the inventory check (`inventory.ts:289-337`, `INVENTORY_PLAN`, command `inventory-check`). An inventory carries `sessionId` at its root (`inventory.ts:302`), and any member named in `IDENTITY_MEMBERS` there is screened too.
   - So since .95, an inventory check with a secret-shaped `sessionId` gets the withheld-identity finding, and its record and report are scrubbed. REQ-034 elsewhere separates inventory check records explicitly ("an inventory check record carries none", four places). The 2.57 text names only the draft, and its bytes claim ("no brief, schema, page or provider-mode byte moves") is silent on inventory check records.
   - **Repair:** add one sentence saying that inventory check runs the same screen, finding, scrub and location rules over the submitted inventory, and add inventory check records to the bytes statement. Alternatively, gate the code to `check` and say so. If it is stated, consider a test that pins it; R95 did not probe inventory check (no "inventory" in the R95 raw or dispositions).

3. **Blocking.** `spec.md:284` (last sentence, "A string at any other member is not an identity under this rule; the rules that show it screen it where they show it"), and `proposal.md` "Non-goals".
   - **Problem:** the out-of-scope gap is not named. [Observed] No file in the package names review-check `blockIds` or `spanIds`, or syzygy-3efd.96: a grep of the six package `.md` files and the spec for `review-check`, `3efd.96` and `spanId` returns 0 hits. Bead syzygy-3efd.96 (open, P2) records that the review verdict's `blockIds` and `spanIds` in review-check are handle-typed and unscreened (R95 note 9).
   - [Inferred] The closing sentence invites the reading that every other draft-supplied string is screened where it is shown, which is false for those two members until .96 lands.
   - **Repair:** add to the spec paragraph and to the proposal non-goals: "A review verdict's `blockIds` and `spanIds`, which review-check records, are not screened by this rule (syzygy-3efd.96)."

4. **Note.** `spec.md:284` ("An identity member is a member any draft schema types as a handle or a list of handles, at any depth, the member's own value or each item of a list there"); code `identity-screen.ts:57-60`.
   - **Problem:** the text reads as position-based, but the code is name-based. [Observed] A member is screened wherever its name is in `IDENTITY_MEMBERS`, at any object, whether or not a schema types that position. List membership also carries through nested lists. Probe: an unknown `$.stray.target` is withheld, and so is `$.sections[0][0]`.
   - The closing sentence ("A string at any other member is not an identity") then contradicts the code for a same-named member at an untyped position. [Inferred] The effect is only additional fail-closed findings, since closed schemas already refuse unknown members, so SEC-5 is not weakened. The text is still not exact.
   - **Repair:** "a member whose name any draft schema types, at some position, as a handle or a list of handles, wherever that name occurs in the submitted draft, its own string value or each string item of a list (at any depth of nesting) there".

5. **Note.** `spec.md:284` ("A member name in a finding's `at` that screening withholds, its indices excepted, … and a location that still does not pass whole SHALL read `$`"); code `finding-names.ts:47-50`, `:74`. [Observed] Three ways the text and code differ:
   - The code excepts every all-digit run between `.`, `[`, `]` and `$`, not only bracket indices. So an object member named in digits is never screened. Probe: `$.123` was kept while the stub withheld `123`.
   - A member name containing `.`, `[`, `]` or `$` is screened piece by piece, not as one name.
   - The whole location is screened with each index written `[]`, against the detectors only.

   **Repair:** state the rule as the code runs it: each run between those characters that is not all digits is screened as a detail's word; the whole is screened, its indices written `[]`, against the detectors. Alternatively, narrow the code's exception to bracket indices.

6. **Note.** `spec.md:284` ("A draft with no withheld value writes the bytes it wrote before"), `design.md` D7.
   - **Problem:** the bytes claim is too broad. [Observed] The location screen is new in .95 (2.56 says `at` is not screened). A draft that withholds no identity value but has an unknown member whose name a detector or denied-path rule matches (for example an unknown member `id_rsa`) now records that finding's `at` as `…withheld-member…`, so its record bytes move against 2.56. The sentence sits before the location rule and, read literally, claims otherwise. The preamble's narrower claim, "no … byte of a passing draft moves", holds.
   - **Repair:** "A draft with no withheld identity and no withheld location member name writes the bytes it wrote before", or move the sentence after the location rule and scope it to both.

7. **Note.** `spec.md:2425` ("render writes no page and no `machine.json`"); test `view-level.test.ts:733-741`.
   - **Problem:** this clause of the scenario is not pinned by the test. [Observed] The test asserts that `renderRun` answers `ok: false` and that no file under the run carries a token or its 40-character head. It does not assert that no page or `machine.json` file exists.
   - **Repair:** add `expect([...files.keys()].some((f) => f.endsWith('.html') || f.endsWith('machine.json'))).toBe(false)` to the test, or rephrase the clause as "render refuses".

8. **Note.** `openspec/changes/dossier-identity-screening/README.md:9` ("a matched `blockId` or `citationId` is left out").
   - **Problem:** the README omits undecided values. [Observed] The spec and code also drop an undecided `blockId` or `citationId`.
   - **Repair:** "a `blockId` or `citationId` that a detector matches, or that screening cannot decide, is left out".

## Criteria answered

1. Partly met. [Observed] Several rules match the code exactly; see "What the text states exactly" above:
   - the partial-match rule;
   - both scrub rules (matched values at word boundaries and never inside a digest; undecided values whole only);
   - the detectors-only versus denied-path split;
   - fail-closed behaviour;
   - ordering.

   Not met: the hero citation (finding 1) and the inventory check coverage (finding 2). Less exact: the population (4) and the location rule (5).
2. Met. [Observed] The scenario can be built, matches the middle form of the .95 sweep, which passes, and names no secret literal. Clause precision is in finding 7.
3. Not met: the out-of-scope review-check `blockIds` and `spanIds` (syzygy-3efd.96) are not named (finding 3). [Inferred] Nothing claims coverage the code lacks, apart from finding 3's closing sentence. SEC-5 is not weakened: the change only adds withholding, and the code is broader than the text (findings 2 and 4) in the fail-closed direction.
4. Met. [Observed] The census is confirmed two ways. The delta touches only the stated items. The row, checker wiring, status, index, tag and revert agree, and the build and delta scripts reproduce the spec and the delta.
5. Met. [Observed] All three checks are PASS or 0 FAIL, as quoted above.
