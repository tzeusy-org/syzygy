# Review: syzygy-3efd.42 deployment view code
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: ce58de8e06c8daf4eda0c04e670ab47f8883c9b6
Reviewer: fresh-context general-purpose agent, 2026-12-01

Subject: origin/agent/syzygy-3efd.42 at ce58de8e0, diffed against merge base 46aa4aaa247697eee75f530b8fc600b3b792d04b.
Spec: openspec/changes/dossier-deployment-view/ as merged into the code branch from origin/agent/syzygy-3efd.42-spec at 30754722511c4ba480c070c47712f038045ba3e8 (merge 6c7b3483d). The code branch carries the repaired spec, so it was read in the worktree.

0 blocking findings, 9 notes.

## What was run

- [Observed] `npm ci`: exit 0. `npm run check`: 271 test files passed, 6455 tests passed, 1 skipped, EXIT 0.
- [Observed] The integration file is not in `npm run check`, so I ran it directly: `npx vitest run` over deployment-view-pages.test.ts, deployment-view.test.ts, dossier-infrastructure-map.test.ts and page-views.test.ts. All 4 files and 71 tests passed.
- [Observed] `python3 scripts/check_spec_reconciliation.py --check`: 7 of 7 predicates without FAIL, PASS. R6 warns on two PWB behaviour-contract pins, which this change does not touch.
- [Observed] `python3 scripts/check_governance.py`: 22 OK, 17 WARN, 0 FAIL (39 checks).
- [Observed] Provider golden: `git diff 46aa4aaa2 HEAD -- apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` is empty.
- [Observed] v24 bytes. I wrote a scratch integration test from the harness of deployment-view-pages.test.ts and ran it unchanged at the merge base (its own worktree, after `npm ci`) and at HEAD. It renders four v24 drafts and hashes every file of the site:
  - the Compose tree with `viewOmitted`;
  - the Compose tree with the page's own placement;
  - the tree with no declaration;
  - the tree whose Compose file is unparsable.
  - Result: in all four cases, 29 of 29 files are byte-identical, `machine.json` included. v25 cannot be checked: version 2.76 is not on this branch or on main at the merge base.
- [Observed] v26 against v24 for the same draft over the Compose tree. Only five files differ:
  - `index.html`: one insertion, the figure;
  - `maps/infrastructure.html`;
  - `machine.json`: only `computedMaps.infrastructure.figures` 0 to 1, plus the added `computedMaps.deploymentView`;
  - `size-report.json` and `size-report.html`: bytes and words only.
  - So the page changes by the figure alone, and no ledger, contents or fit count moved in `machine.json`. This matches the requirement's list of changed bytes and its counting clause, which only the size report counts.
- [Observed] Rule-6 mutants of my own, each applied alone to HEAD and run over the four test files above. All 4 were killed, and the tree was clean afterwards.
  - R1, drop `if (entries.some((r) => r.valuesLeftOut > 0)) return 'values-left-out';` (deployment-view.ts:27): KILLED, 1 test failed. The only killer is deployment-view.test.ts, "Unknown for a candidate set apart, one left out for its path, and a value left out".
  - R2, join across files: `fact.path === path &&` removed from `serviceBox` (deployment-view.ts:54): KILLED, 1 test failed ("a depends-on naming a service only another file declares draws no arrow").
  - R3, two forms on a page: `deploymentFigure(view, ..., true)` changed to `false` in `deploymentOn` (dossier-site.ts:1105): KILLED, 2 tests failed, one in dossier-infrastructure-map.test.ts and one in deployment-view-pages.test.ts.
  - R4, admit a non-deployment fact kind: `default: return [];` changed to `default: return [{ id: fact.id, label: fact.fact }];` (deployment-view.ts:48): KILLED, 7 tests failed.
- [Observed] The mutation records:
  - r1 subject: deployment-view.ts and every product file it names still match HEAD by sha256. Only three test files differ, and between 835d7d961 and HEAD those take additions only (7, 15 and 25 lines, 0 deleted).
  - r2 subject: all ten files match HEAD.
  - The count is 73/80 in r1, then r2 killed 6 of 7 and left 1 equivalent.
- [Observed] The equivalent claim for `pv-pages-unproduced` (dropping `!produced(page)` in `pagesOwingView`) is sound:
  - `sectionMarkup` returns at dossier-site.ts:1463 for a section that is not produced, and at :1462 for a deferred one, both before `figures` is built;
  - deep-dive pages exist only for `draft.deepDives.filter(dive => dive.disposition.kind === 'produced')` (dossier-site.ts:406);
  - so the extra list entries reach no byte.

## Clause-by-clause, security first

- [Observed] Only three recognizers feed the view.
  - `DEPLOYMENT_VIEW_RULES` (deployment-view.ts:13) is `compose-file`, `kubernetes-manifest` and `terraform-configuration`.
  - Both the facts (line 37) and the reason entries (line 23) filter on it.
  - Boxes come from `service`, `kubernetes-object`, `terraform-resource` and `terraform-module` only, and `default` gives none.
- [Observed] Labels follow the rule:
  - `service <s>`, or `service <s>: <image>` where exactly one `service-image` has the same path and service (line 38/43);
  - `<kind> <name>`, or `<kind> with no name`;
  - `<type> <name>`;
  - `module <name>`.
  - A module's `source` is never shown, and `service-port` draws nothing.
- [Observed] Arrows come only from `service-depends-on` facts. Both ends must be `service` facts of the same path (first match), so there is no join across files. Under too-many there are no arrows (line 51).
- [Observed] The six reasons are tested in this order: `manifests`, `withheld`, `set-apart`, `unread` (`unknown` or `filesNotListed`), `values-left-out`, `not-listed` (lines 21–30).
  - `none-declared` requires no box and a null reason (line 62).
  - So a non-zero `valuesLeftOut` gives Unknown and never "nothing declared". Mutant R1 confirms that a test pins this.
- [Observed] States:
  - `drawn` covers 1–25 boxes and `too-many` more than 25 (line 51), and a boundary test covers 25 and 26.
  - On the map, too-many gives the `map-note` with the count and no figure.
  - `deploymentFigure` returns undefined unless the state is `drawn`.
- [Observed] Check reads table v2:
  - `pageViewFindings` takes `deploymentView(manifestFacts).state` from check's own derivation (check.ts:444);
  - `derived` applies only to v26, a row naming a derived view, and the state `drawn` (page-views.ts:136);
  - a `viewOmitted` there draws the `derived` detail;
  - every other case follows the 2.74 path.
  - Table v1 (`PAGE_VIEW_TABLE`) is unchanged.
- [Observed] Placement:
  - A page with its own produced placement is left out by `pagesOwingView` (page-views.ts:78–92), so it gets no derived figure.
  - Only `deployment` is passed (render.ts:204).
  - Only v26 builds `deploymentView`/`deploymentPages` (render.ts:204, 322).
- [Observed] The one form: on a page, `mapFigure(..., oneForm)` emits `<div class="diagram-scroll">` followed by `<ol class="deployment-list">`, with no `map-forms` wrapper. Map CSS is added only on map paths (dossier-site.ts:1756), so 2.9's map-style sentence holds.
  - The figure-question rule is added by markup detection (dossier-site.ts:1432).
  - The index is `_deployment-<kind>-<id>`, and section and deep-dive ids are handles (`^[A-Za-z0-9][A-Za-z0-9_.:-]*$`, source-model.ts:5), so the unescaped interpolation into `id` attributes is safe and cannot collide.
- [Observed] Security:
  - Labels pass `escape` in `mapFigure`, and the SVG passes `assertInertSvg`.
  - Labels come only from member facts already admitted and value-checked by 2.7. A body a secret detector matches makes the whole file Unknown (`readAdmittedText`), and that gives `unread`.
  - A Kubernetes `Secret` yields `Secret <name>` from the recognizer's `kind` and `name` alone, and nothing reads `data`.
  - No environment value is a fact kind (manifest-model.ts:36).
  - `computedMaps.deploymentView` carries only the rule, version, state, reason and two counts, so it holds no repository string.
  - No report member is added (check-model.ts is unchanged), and the new detail interpolates only the draft's `place`, so `REPORT_MEMBER_TEXT` in agent-texts.test.ts needs no new class.
  - No script is added.
- [Observed] Moved pins. Here is the population I found, since the commits state none:
  - version literals only in check.test.ts, cli.test.ts, containment-figure.test.ts, draft-schema.test.ts, page-views.test.ts, state-figures.test.ts and system-model.test.ts;
  - brief.test.ts, for the v34 literals, the table-v2 replacement and the new paragraph.
  - No other pre-existing test changed.

## Findings

1. Note. apps/three-surface-poc/src/polaris-generation/dossier-site.ts:2282.
   - [Observed] On a deployment page, the text form `<ol class="deployment-list">` carries `<li class="inferred">` items, but no rule on that page styles `.deployment-list li.inferred`. `.map-list>li.inferred` is only in `MAP_FORMS_CSS`, and the `.figure-outline`, `.figure-stepper` and `.figure-html` rules do not apply. So in the always-shown text form, the Inferred mark is visible only through the legend and tally, not per item.
   - [Inferred] This follows from the spec's choice of no map style rule, so it is not a code defect against 2.77.
   - Repair: either accept it, recorded in the review disposition, or give the text form a per-item visible mark in a later version, for example a non-map rule or a textual marker.
2. Note. packages/polaris-dossier/src/deployment-view.ts:23–29.
   - [Observed] `reasonOf` reads only the recognizer entries present. If one of the three entries were absent from `member.recognizers`, the view could read `none-declared` without that recognizer having run.
   - [Inferred] Today's derivation always lists every recognizer, so this cannot happen now. But it fails open by construction, against VIS-2's "absent only where nothing could hide one".
   - Repair: return `manifests` (or `unread`) unless all three entries are present, with a hand-built member test.
3. Note. deployment-view.ts:15 against dossier-site.ts:2247.
   - [Observed] `DEPLOYMENT_VIEW_MAX_BOXES = 25` and `MAP_MAX_BOXES = 25` are independent literals. If they diverge, `mapFigure` throws `not-renderable` on a `drawn` view: a refused render, not a misstatement.
   - Repair: a test pinning both to the same value, or a comment naming the coupling.
4. Note. packages/polaris-dossier/src/page-views.ts:30–35 and deployment-view.ts:11.
   - [Observed] `PAGE_VIEW_TABLE_V2_ID`, `pageViewTableOf` and `DEPLOYMENT_VIEW_RULE` are read by no product code and no test. dossier-site.ts:2620 repeats `'deployment-view'` and `1` as literals.
   - The scenario "Table v2 is table v1 with one derived view" (six rows, the same kinds and order, only `deployment` naming `deployment-view`) has no test. It holds by construction, because v2 reuses v1's rows.
   - Repair: a test over `PAGE_VIEW_TABLE`/`PAGE_VIEW_DERIVED_V2`/`pageViewTableOf` with literal expectations, or remove the unused exports.
5. Note. packages/polaris-dossier/src/deployment-view-pages.test.ts.
   - [Observed] Several spec scenarios are tested on different fixtures or only below the end-to-end level:
     - The Kubernetes plus Terraform scenario is specified as one tree with four boxes in the order `Deployment api`, `Service api`, `aws_instance web`, `module vpc`. It is tested as two separate trees, with an unnamed `Service`, so box order across recognizers in one tree is never asserted.
     - The too-many scenario (26 Compose services, `computedMaps.deploymentView` `boxes: 26, arrows: 0`, all 26 facts listed) is tested only in the unit rule test (26 Terraform resources) and on a hand-built renderer input, never through check and render with `machine.json`.
     - `withheld` and `values-left-out` are tested at unit and renderer level, not end to end.
   - Repair: add a combined deploy/app.yaml plus infra/main.tf tree, and a 26-service Compose tree, to the integration file, asserting order and `machine.json`.
6. Note. deployment-view.test.ts.
   - [Observed] My mutant R1 (drop the `valuesLeftOut` condition) is killed by exactly one assertion, in one unit test. It is a security-relevant predicate, the one that keeps a secret-dropped service from reading "nothing declared".
   - Repair: a second, independent killer, for example the end-to-end case in finding 5, or a hand-built member with only `valuesLeftOut: 1`.
7. Note. packages/polaris-dossier/src/check.ts:444 and render.ts:204/322.
   - [Inferred] Check and render each derive the member independently. Suppose the render's member were not `derived` where check's was, for example a read refused at render. Then a deployment page passes check as served by the view, renders with no figure, and reports no finding at render. The map would still say Unknown, and the spec accepts "the same tree, policy and recognizers".
   - Repair: optional. Have the render re-run `pageViewFindings` with its own state and refuse on a difference, or record this as a residual.
8. Note. Process.
   - [Observed] `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` on the branch has no row A-375, and the spec head still reads "Candidate version 2.77; binds nothing until its agent adoption row".
   - Repair: land the row, and the version tag, with or before the code merge, per the design ("pending its row").
9. Note. Unverified here:
   - `npm run check:all`, covering the e2e/browser tiers and the governance battery from PROJECT-STATUS;
   - v25 byte identity, because 2.76 is absent;
   - how the one-form figure looks in a browser;
   - check's figure fit and reading ledger in the check report itself. I inferred that they exclude the figure from the code, which builds them from the draft and never scans figure HTML, and from the unchanged `machine.json` counts.
   - a live Butlers run.
