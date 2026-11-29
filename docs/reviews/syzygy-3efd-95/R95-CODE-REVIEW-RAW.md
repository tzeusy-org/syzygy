# Review: syzygy-3efd.95 secret-shaped identity screening
Verdict: REVISE
Reviewed commit: 5045ee9ee09ef9cfac4350f4c2d9f4cb67e5a637
Reviewer: fresh-context general-purpose agent, 2026-11-29

Scope: the five syzygy-3efd.95 commits in `origin/agent/syzygy-3efd.93..5045ee9ee` (f52cdaedd, 90f5d5431, c12f7ca02, eb1f79245, da43552c6); main's merge content was not reviewed. Governing text: AGENTS.md ("never let a secret be indexed, rendered or sent"), and SEC-5 in `.syzygy/governance/doctrine/security.md`: line 84 says that anything written "back into a Syzygy surface or store is still bound by SEC-5: a secret reproduced there breaks the trust floor", and line 172 says "Secrets are never indexed". So the check record and the report count as outputs under criterion 1. REQ-034 was read at `openspec/changes/dossier-code-excerpts/proposed/polaris-generation/spec.md`, the latest version on main (2.54).

Probes were run in the worktree as throwaway vitest files and then deleted. Tokens were built as the fixtures build them: `['gh','p_'].join('')` followed by digits and a repeated letter. The integration probe used the branch's v17 walking draft, its live-policy `SCREEN`, `checked()` and `renderRun()`, and scanned every file under the run directory except the ones whose bytes equal the submitted draft.

## Checks run

- [Observed] `npx vitest run` over `finding-names`, `view-level`, `derived-base` and `dossier-render-provider-golden`: 4 files, 128 tests passed.
- [Observed] The `check*`, `walk*`, `system-model*`, `figure-plan*`, `code-marks*` and `cli.test` files: 7 files, 622 tests passed.
- [Observed] `npm run typecheck` is clean.
- [Observed] `git diff --stat origin/agent/syzygy-3efd.93 5045ee9ee -- apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` is empty, so the golden test is unchanged.

## Denominator (criterion 1)

[Observed] I derived the identity members by walking `draftSchemaDocument` (the published v18 document, with walk, base views, levels and excerpt marks), plus `localDraftSchema` over every combination its options admit, plus `HIGHLIGHTS_SCHEMA`, `NOTES_SCHEMA`, `BASE_SCHEMA` and `BASE_END_SCHEMA`. A member counts as an identity when its schema is a string with `pattern === handle.pattern`, or a list or `oneOf` of such strings.

Result: 20 handle-typed draft members, `assetIds, block, blockId, element, elements, entryId, executionIds, figure, from, id, lane, parent, quotations, relationships, repeatsDiagram, sectionId, sections, target, to, whySection`. Adding `scope` (`SCOPE_SCHEMA`, a string with no pattern) gives `IDENTITY_MEMBERS` exactly: 21 of 21.

- No handle-typed draft member is missing.
- Walk ids, view ids, deep-dive ids, subsection ids, asset ids (`assetIds`), definition and term entries, and base ends all resolve to `id`, `assetIds`, `from`, `to` or `element`.
- Base maps are `choice(BASE_MAPS)` enums and paths are `basePath`, so neither is an identity.
- The closed schema has no map-keyed objects, so no map key is an identity.

Members outside the list that carry an identifier:
- `sessionId` (the draft's own, `SESSION_ID_PATTERN`, max 200), finding 2;
- the verdict schema's `blockIds` and `spanIds`, which belong to the review session, not the draft (note 9).

## Findings

1. **Blocking.** `packages/polaris-dossier/src/identity-screen.ts:39`: the `isHandle(value)` gate.
   - [Observed] Scenario: a secret at an identity member that is not handle-shaped is never screened, and the reading ledger then carries it into the report and `checks/rev-0.json`. Two probes:
     - section id `"s1"` replaced by `"<token> x"` (a space makes it no handle);
     - the same id replaced by `<token>` followed by 70 more characters (past `SOURCE_ID_MAX_LENGTH` = 100).
   - [Observed] In both, check fails with `schema` findings at `$.sections[0].id`, `$.sections[0].disposition.assetIds[0]`, `$.diagrams[0].home.target` and `$.deepDives[0].sectionId`. Render refuses. The token is still present in the report at `$.readingLedger.pages[0].units[2]` and in the check record at the same path.
   - [Observed] The same probe on an element id or a paragraph id left nothing behind. The ledger's section unit is the carrier I found.
   - [Inferred] Any other advice or record member that echoes an identity-member value of a non-handle form leaks the same way, because `withoutWithheldIdentities` only scrubs values the gate admitted to screening.
   - The code comment's premise does not hold for the record: "the schema check, not this one, answers for it" stops render, but it does not stop the value being written.
   - Repair:
     - screen every string at an identity member whatever its form: drop `isHandle` from the withhold test, or screen non-handles too and add them to `values`;
     - add the space and over-long cases to the view-level sweep at every member.

2. **Blocking** (pre-existing, inside the bead's "every draft id"). `packages/polaris-dossier/src/identity-screen.ts:13-14` (the list lacks `sessionId`); the draft schema's `sessionId` is at `draft-schema.ts:321`.
   - [Observed] Scenario: a passing v17 draft with `sessionId` set to a token passes check and renders. The token is in the report at `$.session.sessionId` and in `checks/rev-0.json` at `$.session.sessionId`.
   - [Observed] It was not found in any page or in `machine.json` in this probe.
   - [Inferred] `review-packet.ts:251` puts `declaredSessionId(draftDoc)` into the review packet, which is sent to a review session. Not probed.
   - That is a Syzygy store holding a secret (SEC-5, security.md:84).
   - The schema-derivation test misses it because it matches only `pattern === HANDLE_SCHEMA.pattern`, and `SESSION_ID_PATTERN` is a separate constant.
   - Repair:
     - screen `sessionId` with the same detectors, giving a fixed `schema` finding and withholding it in the record, report and packet;
     - widen the derivation test to every identifier-pattern string (handle or session id), or name the exclusion and its reason in the test;
     - or split this into its own P1 bead if the owner of .95 prefers. Either way the bead's acceptance ("every draft id") is not met as it stands.

3. **Blocking.** The change has no spec version, no adoption row and no tag.
   - [Observed] None of the five commits touches `openspec/**` or `decisions/AGENT-ADOPTIONS.md`. A grep for `3efd.95` finds no row.
   - The bead's own repair list asks for "a spec delta naming the rule, with a version, a row and a tag".
   - .93 landed the same way: row A-347, with REQ-034 version 2.56 under .94 / A-348.
   - This changes behaviour: drafts that passed before now fail with new findings; finding `at` values change (`withheld-member`, `$`); `blockId` and `citationId` are dropped; record and report bytes are rewritten. Strengthening screening means it is not owner-class (SEC-5 direction), but it is an agent adoption (VIS-4, AGENTS.md "Before implementing, find the adoption row or the act — or adopt, and record it").
   - Repair: a REQ-034 version after 2.56 (2.57 unless taken), plus an AGENT-ADOPTIONS row and a tag. Suggested clause:

     > "Check SHALL screen every string at an identity member of the submitted draft (a member the draft schema types as an identity or a list of identities, at any depth, and `sessionId`), whatever its form, with the secret detectors that screen finding details; a match, or a case screening cannot decide, SHALL be a `schema` finding at that member's path with the fixed detail `is withheld under source screening: a secret detector matches it, so it cannot be an identity; choose another`, and no check record, report or run advice SHALL carry the value, each occurrence being replaced by `withheld-identity`. A member name in a finding's location that screening withholds SHALL read `withheld-member`, and a location still withheld SHALL read `$`; a finding's `blockId` or `citationId` that screening withholds SHALL be omitted. Identities are screened against the secret detectors only, not the policy's denied paths: a denied-path word names a file, not a secret value. Falsifier: a draft with a secret-shaped identity at any identity member passes check, or any record, report, advice, page or `machine.json` carries it."

     Row, for example: "A-3xx | <date> | <commit> | check withholds secret-shaped draft identities (REQ-034 2.57) | a token-shaped handle passed check and rendered (R93) | strengthens screening (SEC-5 direction), agent adoption | `git revert <commits>`".

4. **Note.** `packages/polaris-dossier/src/finding-names.ts:55-56` (and :47 for `at` member names) disagrees with `identity-screen.ts:28` about denied-path words (criterion 3).
   - [Observed] `admitOf(screen)('id_rsa')` is `admitted` and `screen.screenPath('id_rsa')` is `denied-path`.
   - [Observed] A v17 draft whose section id is `id_rsa` passes check and renders it in 5 files.
   - [Observed] `screenFindingDetails` with check's `deniedWord` drops a finding's `blockId: 'id_rsa'`, because `clear(x, true)` applies denied words.
   - So the same value is an acceptable identity on the page but withheld from a finding.
   - My judgement [Inferred]: `id_rsa` as an id is not a leak. A denied-path word names a file class whose body is secret, not a secret value, and an id asserts no path exists. The .93 rule rightly applies denied words to details, because details quote paths. Detectors-only for identities is right.
   - Repair: screen `blockId` and `citationId` with `clear(x, false)` (detectors only), consistent with the identity screen, and state the split in the spec clause. Keeping denied words for `at` member names is defensible (an unknown member name is free text) but should be stated.

5. **Note.** `packages/polaris-dossier/src/identity-screen.ts:57-75` rewrites substrings everywhere, including keys and Syzygy's own strings.
   - [Inferred] Scenario: when screening throws or cannot decide, `clear()` withholds every handle, including short ones such as `a`, `p1`, `s1` or `id`. `words()` then replaces those substrings in every string and member name of the record and report: hex digests containing `a`, member names containing `id` (`sectionId` becomes `sectionwithheld-identity`), Syzygy's fixed words.
   - Still fail-closed: the draft cannot pass, and readers that refuse a malformed record refuse. But the check record stops being a well-formed record and the repair loop loses its advice.
   - Repair: replace only whole string values equal to a withheld identity, plus occurrences bounded by non-handle characters; never rewrite member names Syzygy owns. Or, when the screen is unavailable, write the bounded or refusal form instead of scrubbing.

6. **Note** (criterion 8). `packages/polaris-dossier/src/identity-screen.ts:59-62`: the scrub is quadratic.
   - [Observed] `withoutWithheldIdentities` over an output of n findings, n advice strings and 3n other strings, with n withheld ids: n = 1000 takes 69 ms, n = 5000 takes 1515 ms, n = 20000 takes 25187 ms.
   - `withheldIdentityFindings` itself is linear: 35, 78 and 314 ms on 135 KB, 675 KB and 2.7 MB drafts.
   - Check scrubs twice (record and report). A 4 MiB draft (`DRAFT_MAX_BYTES`) of token ids, about 30k, costs roughly a minute or more inside check. That is author-inflicted, but it is unbounded by any measure the step records.
   - Repair: one pass per string with a single alternation regex, escaped and longest-first, or an Aho-Corasick or prefix-set test; or skip strings shorter than the shortest withheld id. Add a scale test like the existing 200 000-finding one.

7. **Note.** `packages/polaris-dossier/src/view-level.test.ts:668` derives members from `issuedDraftSchema` only.
   - [Observed] The 3 "side" members (walk, base ends, levels and `scope`, excerpt-mark `block`) are added by hand in `ID_KEYS`, so a side schema that later gains a handle member is not caught.
   - Repair: walk `draftSchemaDocument(...)` (which includes `withWalk`, `withBaseViews`, `withBaseEnds`, `withLevels` and `withExcerptMarks`) plus the historical `localDraftSchema` forms, and match `SESSION_ID_PATTERN` too (finding 2).

8. **Note** (criterion 7). Branches no mutant or test pins [Observed: read from `identity-screen-mutation-run2-2026-11-29.json`, 17 mutants, and the tests]:
   - `identity-screen.ts:39`: the `isHandle(value)` conjunct. No mutant drops it, and no integration test plants a non-handle (finding 1).
   - `identity-screen.ts:25-31`: the `seen` cache. A unit test counts calls, but no mutant.
   - `identity-screen.ts:58`: the `withheld.size === 0` identity shortcut, which byte stability rests on. A unit `toBe` covers it; no mutant.
   - `identity-screen.ts:59`: the longest-first sort. A unit case covers it (`hush-1` and `hush-12`); no mutant.
   - `identity-screen.ts:67`: the array branch of `copy`.
   - `finding-names.ts:47`: the `/^[0-9]+$/` index exemption.
   - `finding-names.ts:48`: the `[]` normalisation of the whole-location screen.
   - `finding-names.ts:57`: the fast path that returns the same finding object. A unit `toBe` covers it; no mutant.
   - `check.ts:385`: the `parseFault === null` guard, and screening `submitted` rather than the walked or figure-stripped doc. `derived-base.test.ts`'s `$.figurePlan[1].figure` expectation would probably kill the latter [Inferred].
   - Equivalent, not gaps: `identity-screen.ts:62` (`includes` guard) and the root `member: false`.

9. **Note.** The verdict schemas' `blockIds` and `spanIds` (`localVerdictSchema`) are handle-typed and outside `IDENTITY_MEMBERS`.
   - [Inferred] They are the review session's, read by review-check, not draft check, so they are out of this bead's scope. A review verdict's token-shaped `blockIds` may still reach the review record or pages.
   - Repair: file a follow-on bead to apply the same screen in review-check.

## Criteria answered

1. Not met: findings 1 and 2. [Observed] For handle-shaped tokens at all 21 members, no output carries them, across all three branch drafts and in my probe. Checked:
   - the report and render result;
   - every run-directory file other than the draft's own bytes: record, run advice, step log, pages including index, contents and name-index, and `machine.json`;
   - an unknown member name carrying a token, which becomes `withheld-member` with no leak;
   - a dangling walk reference to a token.
2. [Observed] Excluding non-identity strings is safe on the probed path. Planting a token in every non-identity, non-enum string of the v17 draft (54 sites) gives check findings at each prose block and label, and no token in any output. Render's `clean()` (`render.ts:656`, applied to labels, titles, reasons, commands and answers) is the second line. No non-identity draft string was found to bypass screening; `sessionId` (finding 2) is the identifier that does.
3. Detectors-only for identities is right, and `id_rsa` is not a leak. The split from .93 is inconsistent at `blockId` and `citationId` (finding 4).
4. Throws and undecidable cases withhold: `identity-screen.ts:28` and `finding-names.ts` `clear`. Nothing is written before the screen: the screen runs at `check.ts:385`, and the record and report are scrubbed at :447 and :507. The collateral rewrite under an undecidable screen is finding 5.
5. Met. The identity shortcut returns the same object, and the location fast path returns the same finding. [Observed] The golden test is unchanged and passes.
6. Yes: finding 3, with wording.
7. Finding 8.
8. Finding 6.
