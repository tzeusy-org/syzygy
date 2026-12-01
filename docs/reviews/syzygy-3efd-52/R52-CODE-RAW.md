# Review: syzygy-3efd.52 term order code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: fb1395d1648ad8bbbcc1adf813bef0c3377a46d8
Reviewer: fresh-context general-purpose agent, 2026-12-01

Subject: `origin/agent/syzygy-3efd.52` at `fb1395d16`. The diff is against the merge base `19c2dac61d3fff4a1327dac560f4df5bfcd4b615`. The spec is `openspec/changes/dossier-term-order/` (REQ-polaris-generation-034 2.78). The worktree was a detached clone at that sha, with `npm ci` run first.

## Checks run

- [Observed] `npm ci` passed. `npm run check` passed: 275 unit test files, 6526 tests passed and 1 skipped, exit 0.
- [Observed] The touched integration files all passed: term-order-check, glossary-terms-check, check, cli, system-model, walk, page-views, containment-figure, state-figures and reading-depth. That is 580 tests over 11 files. The provider golden (`apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts`) passed.
- [Observed] `git diff --quiet <base> HEAD -- apps/` holds, so the branch changes no byte under `apps/`. The golden and its JSON are unchanged.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check` gave "7 of 7 predicates without FAIL; PASS".
- [Observed] `python3 scripts/check_governance.py` gave "22 OK, 17 WARN, 0 FAIL (39 checks)".

### Advice only (item 2)

[Observed] I appended a scratch test to `term-order-check.test.ts`, using its own harness, and discarded it afterwards. It checked three v27 drafts:
- (a) `introducedIn: 'p-store'`, which triggers one `before` early use;
- (b) `introducedIn: 'p-start'`, the same byte length, which triggers none;
- (c) the same draft with no `introducedIn`.

Results:
- The check records `checks/rev-0.json` differ only at `.draft.sha256` between (a) and (b), and only at `.draft.sha256` and `.draft.bytes` between (a) and (c).
- The reports, with `termOrderAdvice` removed, differ only at `.run`, `.checkFile` and those draft fields.
- All three outcomes are `passed`.

A second scratch test used an unresolved sentinel `introducedIn`:
- the sentinel appears in no rendered file and not in `machine.json`;
- in the run directory it appears only in `drafts/next.json` and `drafts/rev-0.json`, the frozen draft bytes;
- it is not listed in the advice, which gives `unresolved: ["aof"]`.

### Refactor safety (item 3)

[Observed] I put the merge base's `reading-ledger.ts` beside HEAD's as `reading-ledger-base.ts`. HEAD's `readingLedger` was instrumented to compute both and log whether their JSON was equal. I then ran every unit and integration test file of `packages/polaris-dossier`. Results:
- 1664 ledger computations, all `same`, none different.
- The one failing test was the source-file list pin in `cli.test.ts`, which my scratch file broke.
- Everything was restored, and `git status` was clean afterwards.

[Observed] `reading-ledger.test.ts` itself is unchanged on the branch and passes.

### Mutants (item 6, rule 6)

Each mutant was applied to `packages/polaris-dossier/src/term-order.ts`. `term-order.test.ts` and `term-order-check.test.ts` (30 tests) were then run. Every mutant was killed.

| # | Mutant (old → new) | Killed by |
|---|---|---|
| M1 | `new Set(wordsOf(block).flatMap((value) => usesIn(value, forms)))` → `new Set(linked.flatMap((e) => wordsOf(block).flatMap((value) => usesIn(value, termForms([e])))))` (each entry matched alone) | 2 tests: "reads a shorter term inside a longer one…" and "withholds an entry…" |
| M2 | `for (const piece of ownPieces(value))` → `for (const piece of [value])` (no split at quotations) | 2 tests: "reads no use inside a quotation or a code span" and the check-level "is unknown where computing it fails…" |
| M3 | `sectionBlockDepths(doc, section)` → the same list with every non-first own block that the ledger lifts put back at depth 2 (a render-style depth, without the Unknown or worth-knowing promotions) | 1 test: "advises a use at a shallower depth…, and none where the ledger lifts the introduction" |
| M4 | `unused: unused.slice(0, TERM_ORDER_LIMIT), unusedNotListed: Math.max(0, unused.length - TERM_ORDER_LIMIT),` → `unused: unused, unusedNotListed: 0,` | 1 test: "bounds each list at 50 and counts the rest" |

These mutants ran at `fb1395d16` with an otherwise clean tree.

## Clause-by-clause reading (item 1)

[Observed] The code was read against the 2.78 rule paragraph (`spec.md` line 494) and the v27 paragraph (line 492). It matches on each of these points:
- **Reading order:** the ledger's page order (landing, Pole pages, deep-dive pages, via `sectionPlacement` and `deepDivePage`), then the units in draft order. Within a section: its own paragraphs, then each subsection's answer and paragraphs.
- **Depths:** taken from the extracted `sectionBlockDepths`, which the ledger itself now consumes. The Unknown, Unknown-child and worth-knowing promotions are included. Every deep-dive block is at depth 1.
- **Matching:**
  - the forms are built and ordered exactly as `dossier-site.ts` builds them (lines 576–585);
  - the same lookbehind and lookahead pattern is used;
  - text is escaped with the same five entities as `draft-preview.ts`'s `escapeHtml`;
  - text is split at `ownPieces` quotations and at single-line backtick spans;
  - all linked entries compete in one pattern, and the first entry in draft order owns a shared form.
- **Not read:** words inside `kind: 'table'` and inside non-normative blocks.
- **Early uses:** `before` and `shallower` follow the spec. The block that is or holds the introduction is excluded.
- **Nested ids:** they resolve to their own record, at the place and depth of their top-level block.
- **Lists and counts:** `unresolved`, `unused` and `early` are each capped at 50 with their NotListed counts. `withheld`, `notLinked`, `undeclared` and `unknown` behave as stated.
- **Screening:** the term-screen predicate (`screenBody(value) === 'secret-detector-match'`, where a throw holds the value) is the same one `render.ts` uses for `termHeld` (lines 1219–1222).
- **Stripping:** `withoutPageScaffolding` strips only string `introducedIn` members, and only in v27 drafts. The rule reads `paged`, the draft before that strip.

## Findings

1. **note** — `packages/polaris-dossier/src/term-order.ts:195-198`. An item whose citations are all withheld still competes as a linked entry.
   - [Inferred, from reading `render.ts:1223` and `withheld-items.ts:25`] The render leaves out of `local.glossary` every terminology item for which `withheldNote(value) !== undefined`, meaning an item whose cited or quoted files screening withholds. Such an item links nothing on the page.
   - The rule's `linked` set does not exclude these items. So it counts uses of a term the render never links. Through draft-order ownership of shared forms, it can also take a form that the render would give to a later entry.
   - Code and spec agree here: the 2.78 text names only the secret-detector screen. But the spec's sentence "So a use the rule counts is a match the render makes" is not true for these items, and residual R4 covers only blocks, not terminology items.
   - Repair: either drop items that `isWithheldItem` withholds (check knows the citation standing) from `linked` and count them, or add a residual next to R4 naming this case. Either way is advice only, with no security effect, because the output carries ids alone.
2. **note** — `packages/polaris-dossier/src/term-order.ts:109,121`. Children of a non-normative block are never read.
   - [Inferred] `silent()` skips the whole subtree of a block labelled non-normative, including any Inferred child.
   - The render decides linking for each block from that block's own marking (`dossier-site.ts`, the `segment` function: `own?.marking === 'non-normative'`). A labelled child of a non-normative parent is drawn through `localParagraph` with its own marking, and is linked if it is Inferred.
   - The code follows the spec's literal text ("inside a block labelled non-normative"). But the rule then misses uses the render makes, if the schema allows children under a non-normative block. I did not confirm whether it does.
   - Repair: confirm in the schema whether a non-normative block may have children. If it may, either stop the silence at a labelled child or record a residual.
3. **note** — `packages/polaris-dossier/src/term-order.ts:164-188`. The hero-omission block is not in the reading order.
   - [Observed] The ledger lays out a `hero-omission` unit on the landing page (`reading-ledger.ts`, `overviewBlocks`). The rule reads only the introduction there.
   - This matches the spec's list of blocks, which leaves the hero omission out. But an `introducedIn` naming the hero omission's id is reported as `unresolved`, and uses in it are never counted.
   - The spec says "its units in the ledger's order", which a reader could take to include that unit.
   - Repair: name the hero omission in the spec's not-read list (R2) or include it. No code change is needed if the spec states the exclusion.
4. **note** — the spec is not yet adopted.
   - [Observed] `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` has no row A-376, and no `*term-order*` tag exists at this commit.
   - The spec head says 2.78 "binds nothing until its agent adoption row". The bead's design requires adoption "before the code merges".
   - Repair: land the A-376 row and its version tag (in the same PR or before it) before merging.
5. **note** — test coverage of the differential.
   - [Observed] The differential in `term-order-check.test.ts:269-288` compares `termForms` and `usesIn` with the render's links. It does not go through `termOrderAdvice`'s entry selection: held items, Unknown items, quotation segments located by check, or table and non-normative silence.
   - M1 survived the differential and was killed only by the unit literals.
   - Repair (optional): add one differential case that goes through `termOrderAdvice` on a draft with a held alias and a lead-in quotation, and compares the set of early or unused entries with the render's `glossaryShown` entries.
6. **note** — the advisory lives in a different module from the one the bead named.
   - [Observed] The bead design names `reader-advice.ts` for the advisory. It is in the new `term-order.ts` instead.
   - That is reasonable, and the bead's acceptance does not depend on it. Record the deviation on the bead.

[Observed] The moved pins in the existing tests are: the brief version (v33→v35); the schema version and `$id` (v25→v27); the schema-version enumerations, now with v27 appended; `CheckReportMembers` length 25→26 and its anchor line; `termOrderAdvice: 'own'` classing; and the report's trailing member order. All of these are the version names and the one new report member. No v25-or-earlier fixture or expected byte moved.

No blocking findings.

## Not verified

- `npm run check:all` was not run: no e2e tier and no status battery.
- Merge-base ledger equality was measured only over the drafts the polaris-dossier test suites build (1664 calls). Corpus drafts in `docs/evidence` were not replayed.
- Whether the draft schema admits children under a non-normative block (finding 2) was not checked.
- Finding 1 was found by reading the code. No end-to-end test with a withheld citation was run.
- The SEMANTIC-DELTA, build-spec script and reconciliation evidence under `docs/evidence/syzygy-3efd-52/` were not reviewed beyond the reconciliation check passing.
