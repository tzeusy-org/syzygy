# Review: syzygy-3efd.54 running example code
Verdict: REVISE
Reviewed commit: 4d89062fa2781fd26ae3eb7eec088251b482748c
Reviewer: fresh-context general-purpose agent, 2026-11-29

Scope: the diff `git diff 192b1ee0cc HEAD` (merge base with origin/main), 32 files, checked against
REQ-polaris-generation-034 version 2.66 as it stands in
`openspec/changes/dossier-running-example/proposed/polaris-generation/spec.md` lines 398-412 at tag
`polaris-dossier-running-example-v2.66`.

What I ran, in a detached worktree at the reviewed commit after `npm ci`:
- `npm run check`: exit 0, 262 test files passed, 6170 tests passed and 1 skipped. [Observed]
- `npx vitest run` over `running-example.test.ts`, `dossier-example.test.ts`, `review.test.ts` and `brief.test.ts`: 4 files, 170 tests passed. [Observed]
- `example.browser.test.ts` (e2e project): skipped, because this host has no Chrome or Chromium. The browser scenario was not re-run by this review. [Observed]
- Provider golden: `dossier-render-provider-golden.test.ts` and `dossier-render-provider-golden.json` show no diff against origin/main or the merge base. [Observed]
- Rule-6 spot mutations. Each was applied in place, run, then restored with `git checkout`. All four were killed. [Observed]
  1. `running-example.ts:149` order test `<` changed to `<=`: 5 tests fail.
  2. `running-example.ts:72` likeness label check disabled: 2 tests fail.
  3. `identity-screen.ts:18` with `steps` removed from IDENTITY_MEMBERS: 1 test fails (the secret-shaped step).
  4. `dossier-site.ts` ribbon guard reduced to `at.length > 0`, so a step drawn off its page no longer matters: 1 test fails.
- Mutation records: every `subject` digest in `running-example-mutation-r2-2026-11-29.json` matches the reviewed bytes (15 of 15). The record says 74 mutants, 71 killed and 3 survivors. [Observed]

Checked and conforming. [Observed] unless marked otherwise:
- Schema v22:
  - `example` is `{title, steps, passesBy?}`: a short label, 2 to 12 handles, and 1 to 20 `{sectionId, reason}` entries.
  - The analogy is `{kind, id, likeness, limit}`, with each half a paragraph form.
  - A missing limit is reported at `$.…limit` as `is required`.
  - The analogy is admitted in `content` and `detailContent`. It is refused inside a callout.
- Example findings follow the spec's exact details and order:
  - a step that names nothing is `unresolved-reference`;
  - then, at that step, repeat, uncited and undrawn;
  - then reading order, compared with the previous clean step;
  - then the passesBy findings (unresolved, undrawn, stepped page, second entry for a page);
  - then coverage, only when this paragraph reported nothing, over produced-section pages in page order.
- A step must be a claim block held directly by a section's or a subsection's `paragraphs`: entries with a `kind` are skipped, and answers, deep dives and the introduction are never read.
- `basis: 'source'` is required by the paragraph schema, so the `citedInferred` test cannot misfire on an Inferred block that omits it.
- Finding order in `check.ts:394-399`:
  - the new findings come after `htmlFigureFindings`, the last finding version 2.80 reports;
  - analogy findings come before example findings;
  - both come before the identity screen;
  - `render.ts` re-derives both sets.
- The ribbon:
  - it sits after the depth legend, inside `legended`, on narrative pages only;
  - a page's own steps get `example-here`, an underline, weight 600 and the visually hidden words; other links get `text-decoration:none`;
  - links are relative and carry `#block-<id>`;
  - the passed-by sentence is present;
  - it renders nowhere when a step is drawn off its page or not at all, or when the draft layer is Unknown;
  - pages are drawn late, so the ribbon sees every drawn block;
  - no `<script>`; no linked target inside `<details>` in the tested fixtures.
- The reason is never read by `runningExampleOf`. Tests show it absent from every page and from `machine.json`.
- A secret-shaped title renders as `Withheld item`. A secret-shaped step is a `schema` finding at its own path and appears in no run file.
- The analogy markup matches the spec's template. The likeness is non-normative and uncounted; the limit is counted as Inferred. Depth promotion applies.
- The review-packet sentences match the spec text exactly. The passes-by sentence appears only where `passesBy` is present.
- Brief v30's paragraph matches the spec. The brief test splices it after the depth paragraph.
- Conformance expected values are literals in `running-example.test.ts` and `dossier-example.test.ts`.

## Findings

1. **Blocking.** `packages/polaris-dossier/src/check-derive.ts:1130`
   - Problem: the new `case 'analogy'` in `contentClaims` has no version guard.
     - In any v8 to v21 draft that holds an entry of kind `analogy`, check now runs the claim-block rules over that entry's `likeness` and `limit`.
     - The draft therefore gains findings that version 2.80 never reported. Example: `citation-by-kind` at `$.sections[1].subsections[0].paragraphs[1].likeness.citations`, beside the expected `schema` finding.
     - It can also read the blobs those halves cite.
   - Evidence [Observed]:
     - I probed v8 and v21 drafts with such an entry. Both report `schema` plus `citation-by-kind`.
     - With the case renamed so it never matches (the base behaviour), both report `schema` alone.
   - Why it matters: spec line 412 says a v21 or earlier draft "SHALL be checked and rendered exactly as version 2.80 checks and renders it, the same findings". Its only stated exception is the identity screening of `steps`. The PR body also says "Earlier schemas … keep their bytes."
   - Repair:
     - Visit an analogy's halves only for a v22 draft. Either pass the schema version, or `hasExampleForm`, into `contentClaims`, or filter at its callers.
     - Add a test asserting a v21 draft holding an analogy reports exactly one `schema` finding. The existing test at `running-example.test.ts` ("refuses one in schema v21") already reads `earlier.map(f => f.kind)` as `['schema']`, but only for an analogy whose likeness is framing and whose limit is Unknown, so no claim rule fires. Use an Inferred likeness with no citation.

2. **Blocking.** `docs/evidence/syzygy-3efd-54/running-example-mutation-r2-2026-11-29.json:486` (`re-analogy-any-version`), and the guard it mutates at `packages/polaris-dossier/src/running-example.ts:67`
   - Problem: the record argues this survivor is equivalent ("an analogy in a v21 or earlier draft is a schema finding at its own path … so the version guard removes nothing a draft can reach"). That is false.
     - In a v7 or earlier draft, `subsections` is a `field-version` finding at `$.sections[i].subsections`, in place of the schema finding, and nothing below it is read.
     - So an analogy in a subsection's `paragraphs` has no `schema` finding at or below its path.
     - With the guard removed, check reports two `analogy` findings for a v7 draft.
   - Evidence [Observed]: I ran a v7 probe with the mutant applied. It reported `field-version` at `$.sections[1].subsections`, then `analogy` at `…subsections[0].paragraphs[1].likeness` and `analogy` at `….limit`. Without the mutant it reported the `field-version` finding alone.
   - Consequence: the guard is load-bearing, and no test pins it.
   - Repair:
     - Add a test over a v7 draft with an analogy in a subsection, asserting no `analogy` finding.
     - Re-run the mutant, and correct the record: a new round record, or a dated correction. The r2 record should not be edited if it is digest-cited.

3. **Note.** `docs/evidence/syzygy-3efd-54/running-example-mutation-r2-2026-11-29.json:1061` (`site-ribbon-with-withheld-layer`)
   - Problem: the equivalence argument says the ribbon "is reached only through legended". It is also called from `draw`'s stylesheet expression (`ribbon(path) === '' ? '' : RIBBON_CSS`) for every page.
   - The conclusion still holds [Inferred]: with the draft layer withheld, no step block is drawn, so `drawnAt` is empty, and a draft has at least two steps, so `ribbon` returns `''`. The Unknown-layer test passing under the mutant agrees.
   - Repair: restate the argument to cover both call sites.

4. **Note.** `docs/evidence/syzygy-3efd-54/running-example-mutation-r2-2026-11-29.json:1366` (`site-target-in-fold-counted`)
   - The argument holds as far as I traced it [Inferred]: a step must be a direct section or subsection paragraph, and `blockTarget` gives `fold !== null` only inside a collapsible or repeated list.
   - No repair needed.

5. **Note.** `packages/polaris-dossier/src/review-packet.ts:38`
   - Problem: for every v22 draft, including one with no `example` and no analogy, the support criterion's claim list changes from "a step, a definition or a card's body" to "…, or an analogy's likeness and limit".
     - Spec line 400 requires that change ("SHALL also name an analogy's likeness and limit").
     - Spec line 412, however, allows a v22 draft with no example and no analogy to differ from the same v21 draft's packet only by "any byte that names the draft's schema or digest and the packet's analogy sentence".
     - The changed list is a second difference that line 412 does not name. [Observed in code; Inferred as a spec tension.]
   - Repair: amend line 412 to name the claim-list change too (the code follows line 400), or record the reading in the adoption row.

6. **Note.** `packages/polaris-dossier/src/draft-schema.ts:277`
   - Problem: removing `'analogy'` from `PRESENTATION_ELEMENT_KINDS` survives `running-example.test.ts`, `walk.test.ts`, `check.test.ts` and `draft-schema.test.ts` (444 passed). [Observed]
   - The set decides which blocks a walk step may not name (`walk.ts:99`), the element paths (`check-derive.ts:38`) and the hero-omission check (`check-derive.ts:1151`).
   - The spec's "never … a walk step" for an analogy is therefore not pinned by any test. A walk step naming an analogy's id is probably refused anyway by another walk rule, because it has no citations [Inferred], and the round-2 record has no mutant over this set.
   - Repair: add a walk test whose step names an analogy's id and assert its exact finding; add the mutant to the next round.

7. **Note.** `packages/polaris-dossier/src/review-packet.ts:253-256`
   - Fail-closed residual: a `passesBy` `reason` is never rendered or put in `machine.json`. It is, however, carried unscreened into the fidelity packet's draft copy, and no screen runs over it at check.
   - This matches how `inventoryOmissions` reasons are handled already (the spec says the reviewer reads it), so it is not new exposure. A secret-shaped reason does reach `reviews/fidelity-packet-*/packet.json` in the run directory. [Inferred from the serializer, which replaces only withheld units and citation paths; not run.]
   - Repair: none required by 2.66. Consider screening `reason` as worth-knowing text is screened, or say in the spec's residuals that it is packet-only.

8. **Note.** `apps/three-surface-poc/src/polaris-generation/dossier-site.ts:641-653`, `running-example.test.ts`
   - Problem: the spec's case of a step lifted into the worth-knowing callout has no test. In that case the link lands in the callout, and `drawnAt` must still see only the step's own page.
   - Also, the PR body (`pr54.md`) does not state the spec's residual that one undrawn step's section removes every page's ribbon with no sentence, although the code implements it and `dossier-example.test.ts` pins it.
   - Repair: add a ribbon test over a draft whose step paragraph carries `worthKnowing: true`, and name the residual in the PR body.

9. **Note.** `apps/three-surface-poc/src/polaris-generation/example.browser.test.ts`
   - The browser test was skipped on this host for lack of a browser. Its scenario (reflow at 1440 and 390 px, landing across pages, depth reveal) is confirmed only by the author's run, recorded in the r2 `command`.
   - Repair: none; re-run on a host with Chromium before merge.

Counts: 2 blocking, 7 notes.
