# R-QKIND-COVERAGE-1 review
Reviewed commit: 89010c241
Verdict: REVISE
Reviewer: fresh-context subagent

Subject: `git diff 58436ac26 89010c241` (bead syzygy-5dhm.132 part 2). Governing text: the two version 2.102 paragraphs, four scenarios and one case bullet of REQ-polaris-generation-034 in `openspec/changes/dossier-question-kind-coverage/proposed/polaris-generation/spec.md` (sha256 `6eb801b147c69fd4f197d112fb6a07623f12d3956240e4c9653d348fec534125` at 89010c241, equal to `QKCOV_SUBJECTS`), read through `REQUIREMENTS.diff`.

What I ran (worktree HEAD = 89010c241; `git diff 89010c241 -- packages scripts openspec docs` is empty; one untracked file, `docs/evidence/syzygy-5dhm-132/question_kind_mutation.mjs`, which is not part of the commit):
- `npx vitest run --project unit --project integration` over `question-kind-coverage.test.ts`, `agent-texts.test.ts`, `cli.test.ts` (207 passed) and the whole of `check.test.ts` and `render.test.ts` (528 passed).
- `python3 scripts/check_spec_reconciliation.py --check`: 7 of 8 predicates without FAIL; **R5 FAIL**, 1 finding (finding 3 below).
- `python3 scripts/count_polaris_effective_scenarios.py --selftest`: `selftest PASS`.
- A probe (`/home/orca/.tmp/w-syzygy-5dhm.132-review/probe.mts`, run with vite-node and the `source` condition) calling `questionKindCoverage` on one v30 draft in the form check hands it and in the form render hands it (finding 1).

## Findings

1. **blocking — render decides the coverage without page types, so the review page disagrees with check and reports false gaps.**
   File: `packages/polaris-dossier/src/render.ts` line 324 (with line 221).
   Evidence: render strips the scaffolding at line 221, `doc = withoutPageScaffolding(withoutFigurePlan(doc));`, and `withoutPageScaffolding` (`page-views.ts` 165-172) deletes every string `pageType` from `sections` and `deepDives`. Line 324 then calls `questionKindCoverage(doc, figureDoc, ...)` with that stripped `doc` as the written form, so `pageKinds` is always empty at render: no section or deep dive answers by page type, and no diagram inherits a page type from its home. Check, by contrast, passes `paged` (the draft before `withoutPageScaffolding`, `check.ts` 246 and 620), and the module's own test "reads ... the page types from the draft as written" (`question-kind-coverage.test.ts` 117) and `design.md` ("Check reads page types from the draft before `withoutPageScaffolding`") show that is the intended form. [Observed] Probe, v30 draft, one major directory `src`, sections `a` (`building-blocks`) and `b` (`workflow`), no citations: check form gives `.` gaps `purpose, mechanism, rationale, limits`; render form gives `.` gaps `purpose, structure, mechanism, rationale, change, limits`. The review page would tell the author that `structure` and `change` (the very kinds the pilot motivates) are unanswered when the draft answers them. The spec requires the render to "state the same coverage", by a table that includes `pageType`.
   Why the tests miss it: the render test (`render.test.ts` 3875) uses a fixture whose two sections are both `narrative`, which answers nothing, so stripping page types changes nothing there. A wrong implementation (the current one) passes.
   Repair: in `renderRun`, keep the draft before line 221 (for example `const paged = doc;` before stripping, as check does) and pass it as the first argument at line 324. Add a render test whose expected literals depend on a non-`narrative` `pageType` (a `workflow` or `building-blocks` section, and a diagram homed on it), so dropping page types fails it.

2. **should-fix — the stored evidence does not reproduce the motivating deficit, and nothing says so.**
   Files: `docs/evidence/syzygy-5dhm-132/question-kind-gaps-2026-12-06.json`; the spec paragraph's motivation sentence; `proposal.md`.
   Evidence: [Observed] over all four runs the whole repository `.` has no gap, and `src` (Redis and requests) has no gap; the only gaps are `deps` (vendored code), `tests` and `.github`. The spec and proposal motivate the rule with "4 percent of the where-to-change questions and 29 percent of the structure ones" and then say "the rule's gaps over the two stored Redis runs and the two stored psf/requests runs are recorded in" the record. A reader will take the record as the rule catching that deficit; it does not: one place of the right kind anywhere satisfies `.`, so the rule cannot see thin coverage. [Inferred] This is a property of a presence-only floor, not a bug, but the claim should be honest about it.
   Repair: add a sentence to the record (a `finding`/`reading` member) and to the spec motivation or `design.md` stating that over these runs the rule finds no gap for `.` or `src`, so it does not by itself detect the pilot's 4 and 29 percent, and that its value is in directories the reading content never reaches.

3. **should-fix — the governance battery is red at the reviewed commit.**
   File: `openspec/README.md` (no row); wiring in `scripts/check_spec_reconciliation.py` `check_routes`.
   Evidence: `check_spec_reconciliation.py --check` prints `FAIL  R5  default routes name the terminal records — 361 examined, 1 findings` with `` `openspec/README.md`: 0 rows for tracked change `dossier-question-kind-coverage`, expected 1 ``. [Inferred] The finding names only the new change directory, so this commit introduces it.
   Repair: add the candidate index row for `dossier-question-kind-coverage` in `openspec/README.md` (not described as adopted, which the new `elif QKCOV_CHANGE in changes` branch would flag), or land it in the same push as the adoption commit, and re-run `--check` on that head.

4. **should-fix — the package cites evidence that the commit does not contain, and one design sentence is stale.**
   Files: `openspec/changes/dossier-question-kind-coverage/COVERAGE.md` (row "Rule-6 mutants"), `tasks.md` (last item), `design.md` ("Units and reach").
   Evidence: `COVERAGE.md` cites `docs/evidence/syzygy-5dhm-132/rule-6-mutants.json`; `git ls-tree -r 89010c241 docs/evidence/syzygy-5dhm-132/` lists only `question-kind-gaps-2026-12-06.json` and `question_kind_gaps.mts`. The mutation script exists only as an untracked file in the worktree, and `tasks.md` ticks "rule-6 mutants" as verified. `design.md` says "A path prefix match is bounded at `.` or `[`", but the code (`question-kind-coverage.ts` 162-164, the commit subject "plain prefix reach") uses a plain `startsWith`, justified by every place path ending in `]` or being `$.introduction`. [Observed] I agree the plain prefix is correct for the place paths the code builds; the design text is what is wrong.
   Repair: commit the mutation script and its result record (each mutant's old/new fragment and the commit it ran at, rule 6), with a mutant for finding 1 (render passing the stripped draft) that the new render test kills; correct the `design.md` sentence to the plain-prefix argument.

5. **should-fix — two mappings of `PLACE_KINDS` are weak enough to mislead, and some common places answer nothing.**
   File: `packages/polaris-dossier/src/question-kind-coverage.ts` lines 39-57 (and the same table in the spec).
   Evidence: `pillars.ts` 13 gives `runtime-and-operations` the question "What runs where, and how is it configured, operated and diagnosed?", which is mechanism and structure (what runs where) at least as much as limits; the table gives it `limits` only, while the `runtime` page type gives `mechanism`. A dossier whose operational section is covered by that pillar alone gets a `mechanism` gap it does not have. `interfaces` ("How do clients, operators and extensions interact with it?") is arguably `mechanism` and `change` (extension points), not only `structure`. Kinds of place that answer nothing: diagram kind `timeline` (events in order; the history pillar answers `rationale`), element kinds `definitions`, `analogy`, `table`, `cards`, `details`, chart diagrams (`bar`, `stacked-bar`, `line`, which `collectCitations` also drops), and the running example. [Inferred] None of these makes the rule wrong by its own table, but each yields a reported gap where an author did answer.
   Repair: either widen the table (at least `runtime-and-operations` to `mechanism, limits` and `timeline` to `rationale`) in this version, or state in `design.md` the places deliberately left answering nothing and why, so a reader of a gap knows it can be a table limit.

6. **should-fix — the check-level tests do not pin report-only for a derived coverage.**
   File: `packages/polaris-dossier/src/check.test.ts` lines 2683-2705.
   Evidence: the "moves no outcome or record" assertions (`outcome` `passed`, `checks/rev-0.json` and `steps.jsonl` free of `questionKindCoverage`) run only for the pre-v24 Unknown case. The v24 test asserts gaps alone. Scenario 1 ("Check names each kind ...") requires the outcome, findings, exit code, stored record and `steps.jsonl` to be unchanged for a v24-or-later draft. [Observed] The code path that spreads the member is the same for both states, so this is a test gap, not a defect.
   Repair: in the v24 test, also assert `result.outcome`, the findings list and that the stored record and `steps.jsonl` do not contain `questionKindCoverage`.

7. **note — any unvalidated kind equal to an `Object.prototype` member turns the whole coverage Unknown.**
   File: `packages/polaris-dossier/src/question-kind-coverage.ts` lines 108, 117, 138, 148.
   Evidence: `PLACE_KINDS.pageType[x] ?? []` on an ordinary object returns, for `x` = `constructor`, `toString` or `__proto__`, a function or `Object.prototype`, and `new Set(...)` / `for ... of` on it throws a `TypeError`. Check computes the coverage for every draft that parses, including drafts with schema findings, so such a value yields `the question-kind coverage could not be computed (TypeError)`. [Inferred] This is honest (Unknown, not a wrong count) and render only sees passed drafts, but one bad value discards every other unit's answer.
   Repair: look up with `Object.hasOwn(table, key) ? table[key] : []`, or build the tables with a null prototype.

8. **note — the evidence record is re-checkable only in part.**
   File: `docs/evidence/syzygy-5dhm-132/question-kind-gaps-2026-12-06.json`, `question_kind_gaps.mts`.
   Evidence: [Observed] each run names the draft and derived record revision and their sha256, the repository and the pinned commit, and the script names its method. But: the record's `basis` says "run with npx tsx --conditions=source" and `tsx` is not installed in the repository (`node_modules/.bin` has no `tsx`; I ran the module with `vite-node`); the run directories are named by basename only, with no root; `run.json`, from which repository and commit are read, has no digest; and the note that the reading form was built without resolved bases (`expandModel(doc)` with no derived maps) is in the script's header comment only, not in the record. The record also takes the newest draft revision, not necessarily the last that passed check.
   Repair: state in the record itself the reading-form caveat, the revision choice and a runner that exists in the repository (or add `tsx` as a dev dependency); add `run.json`'s digest.

9. **note — small text defects.**
   - `scripts/count_polaris_effective_scenarios.py` line 1463: docstring "Require the reviewed profile qkcovs version" is a mechanical clone of the flamegraphs docstring; it should say "question-kind coverage".
   - `render.test.ts` 3878-3879 checks only that the group comes after `review-top-units` (`indexOf` greater than), not "immediately after"; the unit test at `question-kind-coverage.test.ts` 171-180 does pin immediacy at the function level, so this is covered, but the render test could assert the next group id.
   - `QUESTION_KIND_COVERAGE_NOTE` (line 192) lists the kinds of place without the introduction, `whySection` and callout tone; it is shorter than the table it summarises.
   - `render.ts` computes `deriveTreeFacts(derived.listedTree, ...)` twice (324 and 347).

## Answers to the brief's questions

1. Table: deterministic and taken only from schema kinds; see findings 5 and 7. No mapping is outright wrong, two are weak, several common places answer nothing.
2. Code against spec: units, reach by a plain JSON-path prefix (correct, since every place path ends in `]` or is `$.introduction`), the never-throw form, the member's shape and the group's id, heading, note, text, details and position all match. The written-versus-reading split matches in check and is broken in render (finding 1).
3. Report-only: [Observed] no finding, outcome, exit code, stored record or `steps.jsonl` change in code; the brief and the provider golden are untouched by the diff; a pre-v24 draft gets `kindCoverage === undefined` in render and its pages pass through unchanged (render test at 517-518 checks the heading is absent). Test gap: finding 6.
4. VIS-2: no path renders zero or green for missing evidence: unlisted tree, pre-v24 schema and a throw are Unknown, and the Unknown group item carries `missing-evidence`. Finding 1 is a false gap rather than a false green.
5. Scenarios: testable and tested with literals, except that a plausible wrong render (the one committed) passes (finding 1) and scenario 1 is pinned only for the Unknown branch (finding 6).
6. Reconciler and census wiring: consistent with the flamegraphs family: `qkcov_binding` chained after `flamegraph_binding`, `qkcov_delta` against REQ-034's member in `FLAMEGRAPH_SPEC`, routes, row pins, `inputs`, `qkcov_cases` registered after `flamegraph_cases`, census reader `dossier_qkcov_amendment` with its own label, and the status-count peel order newest first. R5 fails at this commit (finding 3).
7. Evidence: names its subjects and their digests; partly honest about its method (finding 8) and silent on what its results mean for the motivation (finding 2).
