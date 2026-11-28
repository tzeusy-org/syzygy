# R-SALIENCE-1 — syzygy-5dhm.77 salience ranking v2.63
Reviewed commit: 0e193c4b84bbc1c90b09020091d759c27208cfeb
Verdict: REVISE
Scope: `git diff 9d2577e16 0e193c4b84bbc1c90b09020091d759c27208cfeb`, 25 files (3783 insertions, 56 deletions); proposed spec `openspec/changes/dossier-salience/proposed/polaris-generation/spec.md` SHA-256 31f77752db625de238fa55a6c2d7c9ac2fdd08388210bad2bc9ba8fd2314c634 (computed by `sha256sum`); governing references AGENTS.md (hard prohibitions, epistemic discipline, verification rules 1-11), VIS-2, SEC-5, predecessor REQ-polaris-generation-034 v2.56 (`openspec/changes/dossier-code-excerpts-errata/proposed/polaris-generation/spec.md`, SHA-256 99dc606ae36ac2dc8f59b364adaaaef597610adf43b3ee03874f7a2828159799), bead syzygy-5dhm.77 (read with `bd show`, read-only).

## What I ran and what it printed

All in a detached shared clone at the reviewed commit (`/home/orca/.tmp/w77/review/snap`, `npm ci` exit 0), with a second clone at the base `9d2577e16` (`/home/orca/.tmp/w77/review/base`) for comparisons.

1. `npx vitest run` over `packages/polaris-dossier/src/salience.test.ts`, `imports-corroboration.test.ts`, `render.test.ts`, `cli.test.ts`, `apps/three-surface-poc/src/polaris-generation/dossier-salience.test.ts`, `dossier-render-provider-golden.test.ts`: `Test Files 6 passed (6)`, `Tests 331 passed (331)`, exit 0. [Observed]
2. `npm run typecheck`: exit 2, one error: `packages/polaris-dossier/src/salience.test.ts(80,77): error TS2352: Conversion of type 'SalienceImports' to type '{ facts: ... }[] }' may be a mistake`. The same command at the base: exit 0. [Observed]
3. `python3 scripts/check_governance.py`: `21 OK, 17 WARN, 1 FAIL (39 checks)`; the FAIL is `CG-1b code-span path references resolve — 15796 references examined, 16 findings`, every listed finding in the proposed spec (`cli/package.json`, `core/a/package.json`, `core/package.json`, `docs/package.json`, `web/package.json`, `web/sub/package.json`). At the base: `22 OK, 17 WARN, 0 FAIL`, `CG-1b ... 15774 references examined, 0 findings`. [Observed]
4. `python3 scripts/check_spec_reconciliation.py --check`: R1-R4, R7 OK; R5 FAIL with exactly one finding, `openspec/README.md: 0 rows for tracked change dossier-salience, expected 1` (declared out of scope); R6 WARN (two pre-existing PWB pins). [Observed]
5. `python3 scripts/check_spec_reconciliation.py --selftest`: `SELFTEST FAIL: the unmutated scratch copy does not pass`, the scratch copy's only FAIL being the same R5 index-row finding. So the wiring's mutation selftest could not be evaluated at this commit. [Observed] Whether the SAL wiring's mutants are killed is [Unknown].
6. `python3 docs/evidence/syzygy-5dhm-77/salience_inverse.py . openspec/changes/dossier-code-excerpts-errata/proposed/polaris-generation/spec.md`: `inverse equals the predecessor: True`, `scenarios 350 357 prefix identical: True`. (Run with no arguments it raises `IndexError`; the usage line in its docstring names the two arguments.) [Observed]
7. An independent check sharing no literal with the builder (`/home/orca/.tmp/w77/review/s/indep.py`, `difflib` over lines): six change regions only, namely line 1 (title), line 3 (banner), 6 lines inserted after predecessor line 246, predecessor lines 2203, 2204 and 2206 each a strict prefix of their successor line (one sentence appended to each of Observable, Oracle, Falsifier), and 38 lines appended at the end. 349 of the 350 predecessor scenario blocks are found verbatim as whole blocks in the successor; the 350th is the last scenario block, whose split runs into the trailing event-response lines that gained the appended sentences, and whose own lines lie in the unchanged region. [Observed] So the 350 predecessor scenarios are byte-identical. Predecessor SHA-256 matches SEMANTIC-DELTA's figure; `SAL_SUBJECTS` in `scripts/check_spec_reconciliation.py:3867` carries the proposed spec's digest computed above. [Observed]
8. Hand arithmetic for every literal in the seven new scenarios (bits(n) = binary digits): scenario 1 core 4×2+bits(40)=6+2×bits(12)=8 → 22; web 4+5+2 → 11; docs 0+4+0 → 4; cli 0+2+0 → 2 (web/sub and core/a collapse to their first segments, core/a→core is same-unit, the root fact and the `same-unit` fact count nowhere, the 4 root test names count nowhere). Scenario 2: docs 4+4 → 8 above web 0+5+2 → 7. Scenario 3: a 4+1 → 5 beats b 0+5 → 5 on inbound; e, c, d all 2, e first on 3 files, then c before d by name. Scenario 4: 6, 5, 4, 2. Scenario 5: `4 × 2 + 1 × bits(40) = 8 + 6 = 14; the test-name count is Unknown and adds nothing.` matches the code's sentence form at `apps/three-surface-poc/src/polaris-generation/dossier-salience.ts:47-51`. All correct. [Observed]
9. Read `salience.ts`, the `render.ts` hunk (`importFactsOfRecord` `complete`), `derive-rules.ts` `SALIENCE_RANK`, `local-render.ts`/`live.ts` types, `dossier-salience.ts`, the `dossier-site.ts` wiring, `import-facts.ts` and `test-names.ts` (the inputs), the new tests, and the change package prose. [Observed]

Spec against code, clause by clause [Observed unless marked]: formula string, weights 4/1/2, tie-break words and comparator (score, inbound with null below every count, files with null below, code-unit name), 1-based rank, first-segment unit mapping and the root and same-first-segment exclusions, `edge`-only facts, distinct importing units, `files` Observed-only and its unknown/partial/complete rule, `tests` "0 where no row", `importFactsSha256` null exactly when the term is unknown, the member's shape and its `unknown` form, `machine.json` `{page, ...member}`, the page's section opening, note contents, formula line, term notes and their reason codes, header row, caption, `<dir>/` naming, `Derived by Syzygy`, the evidence sum, `Unknown` cells, the empty-ranking sentence, the Unknown-member sentence, and page placement after docs-and-code: all agree, except as F5 and F7 below. Determinism: the output order is a total order over the listed units and every map is keyed and read by unit name, so input order cannot change bytes (the shuffle test pins it). Purity: `salience.ts` imports types and `derive-rules.ts` only; the no-network sweep in `cli.test.ts` now lists `salience.ts` and passes. Escaping: every unit name and every prose string goes through `escapeHtml`, which escapes `& < > " '` (`draft-preview.ts:23`), including the `data-salience-unit` attribute; numbers are typed integers. No `<script>`; the only links on the page are the legend's two view-switch anchors (`#evidence-view`, `#content`), as the spec says. Provider golden: passes unchanged; the page, link and member are gated on `local.salience` and `local.derivedStructure`.

## Findings

### F1 — Important — `npm run typecheck` fails at this commit

Evidence: [Observed] `packages/polaris-dossier/src/salience.test.ts:80` casts `IMPORTS` (type `SalienceImports`, a union with `{ state: 'unknown' }`) straight to `{ facts: ... }`; TS2352. `npm run typecheck` exits 2 here and 0 at `9d2577e16`. vitest does not typecheck, so the test run is green while `npm run check` (typecheck plus unit tier) is red; the bead's acceptance asks for `npm run check:all` to pass.

Repair: narrow instead of casting, e.g. `const facts = IMPORTS.state === 'derived' ? IMPORTS.facts : []`, or cast through `unknown`; re-run `npm run typecheck`.

### F2 — Important — the proposed spec makes the governance battery's CG-1b fail

Evidence: [Observed] `check_governance.py` CG-1b: 16 findings, all in the proposed spec, from the scenario fixture paths written as code spans (`web/package.json`, `web/sub/package.json`, `core/package.json`, `core/a/package.json`, `cli/package.json`, `docs/package.json`, in the paragraph and scenarios added after line 2417). The base is 0 FAIL. The predecessor writes fixture paths bare (for example "whose one Unknown file is web/open.ts"), which CG-1b does not read. Fixing this changes the spec's bytes, so `SAL_SUBJECTS`' digest and the builder's literals must move with it.

Repair: in `salience_build_spec.py`, write the fixture paths unquoted (or as "web's package.json"), rebuild, re-run the inverse, and update the digest in `SAL_SUBJECTS` through `salience_wire_reconciliation.py`.

### F3 — Important — the inbound term renders "no evidence" as a plain 0 per cell, and its `complete` predicate is falsely satisfiable

Evidence:
- [Observed] The import facts read only blobs whose path ends in `.ts` (`packages/polaris-dossier/src/import-facts.ts:213`; so not `.tsx`, `.js`, `.mjs`, `.cts`) and the member names only two languages, `typescript` assessed and `python` unevaluated (`import-facts.ts:309`).
- [Observed] With zero `.ts` candidates, the member is still `derived`, `coverage` is `complete` (every term of the condition at `import-facts.ts:302-303` is 0) and `facts` is empty. `deriveSalience` then gives every unit `inbound: 0` (`salience.ts:100-108`), state `partial` only because Python is named unevaluated.
- [Observed] The page writes each such value as a bare `<td>0</td>` and the row's evidence as `4 × 0` (`dossier-salience.ts:33-34, 41`); the only qualification is one page-level `Not established.` paragraph. AGENTS.md's governance-prose lessons record exactly this pattern ("A page-level ... banner discharges CG-27 while a false sentence stands": mark staleness at the sentence).
- [Inferred] For a JavaScript, TSX, Go, Rust or Java codebase, the column "Units importing it" therefore shows 0 for every unit where Syzygy read no import at all. VIS-2 says no evidence yields Unknown, never zero. "Works on any codebase" (acceptance criterion 2) then holds for the arithmetic but not for the column's honesty.
- [Observed] `importFactsOfRecord`'s `complete` (`render.ts:441-444`) needs every *named* language to be `assessed`. Languages present in the tree but not named (JavaScript, TSX, everything but TS and Python) never enter it. Today `complete` cannot be reached because Python is always unevaluated. [Inferred] But as soon as a later version assesses Python, a JS-only or Go-only repository gets `inbound: complete` with all zeros: a false `complete`. The spec wrote this predicate in as normative text ("`inbound` unless every language the `importFacts` member names is `assessed` ..."), so the latent defect is in the spec, not only in the code.
- [Observed] The `imports-corroboration.test.ts` addition sets `complete: true` from `languages: [typescript assessed]` alone, which pins the false-complete form as expected behaviour.

Repair:
- Make the term `unknown` (null, adds nothing) where the member scanned no candidate (`candidates === 0` or `scanned === 0`), or where no unit fact has a `package.json` to join.
- Mark each partial count in its cell as a floor (for example `data-epistemic` plus a visible "at least" form, or `≥ 0`) rather than relying on the page paragraph.
- In spec and code, define `complete` against the tree's candidate population rather than the member's own `languages` list. Or state that the inbound term is never `complete` until the import rules declare which file kinds they cover. Change the corroboration test to match.

### F4 — Important — the change package claims mutation runs and a revert trial that are not in the tree

Evidence: [Observed] `openspec/changes/dossier-salience/README.md:5` says "The build script, mutation runs and revert trial are under `docs/evidence/syzygy-5dhm-77/`". `tasks.md` ticks "[x] Mutate each new predicate and the reconciler wiring, and record the runs". `git ls-files docs/evidence/syzygy-5dhm-77/` lists only `salience_build_spec.py`, `salience_inverse.py` and `salience_wire_reconciliation.py`. No mutation record (with each mutant's old/new fragment and commit, per the AGENTS.md rule-6 guardrail) and no revert-trial record exists. The bead's design says the ranking is "Inferred until fixtures and a recorded mutation run exist". The reconciler selftest cannot run green at this commit (run item 5), so the wiring has no mutation evidence at all. [Unknown] Whether such runs were made and not committed.

Repair: run and commit the mutation record (salience predicates: the inbound same-unit/root exclusion, the distinct-unit set, the `complete` conjuncts, each term-state rule, each tie-break key, `bits`; page: the null cell, the term notes; reconciler: the SAL binding and delta), and the revert trial, or untick the task and correct the README sentence.

### F5 — Minor — the tests term can claim `complete` while recognized test names were refused

Evidence: [Observed] `test-names.ts:205-213` drops every recognized name refused by `refusedValue` (empty, over the value limit, control characters, or a secret-detector match) from `kept`, counting it only in the file's and recognizer's `valuesLeftOut`. Unit rows count `kept` names only (`unitsOf`, `test-names.ts:176-186`). `salience.ts:116-117` marks the term partial only on `unknown > 0`, `secretPathsLeftOut > 0` or `unitsNotListed > 0`, so a render with `valuesLeftOut > 0` reports `tests: complete` over counts that are floors. The spec's partial rule has the same gap. [Inferred] It is rare in practice (refused names are mostly secret matches), but it is a false `complete`.

Repair: add `r.valuesLeftOut > 0` to the partial condition in spec and code, with a test.

### F6 — Minor — an `Unknown` cell's reason code does not follow its term's state

Evidence: [Observed] `dossier-salience.ts:34` gives every null cell `data-unknown-reason="mapping-coverage-absent"`. Where the whole term is `unknown`, its term note on the same page says `source-uncaptured-or-unreachable` (`dossier-salience.ts:57`). The fixture's expected row pins the mismatch (`dossier-salience.test.ts`, the `core` row's tests cell under a `tests: unknown` term). The spec does not fix the cell's reason, so this is an internal inconsistency in the RFC2-24 marking rather than a spec violation.

Repair: pass the term state to `cell` and use the same reason as the term note.

### F7 — Minor — the files term's partial sentence does not say what the spec requires

Evidence: [Observed] The spec (paragraph inserted after predecessor line 246) requires each `partial` term's sentence to say "that each such count is a floor". The files term's partial text (`dossier-salience.ts:26`) says instead "Some units' file counts are Unknown at this render; such a count adds nothing to its score". [Inferred] The code's words are the accurate ones: a partial files term means some counts are null, not floors. The spec's generic wording is wrong for this term.

Repair: amend the spec sentence to give the files term its own wording (counts Unknown, each adding nothing), before the text is adopted.

### F8 — Minor — test gaps: a tautological assertion, no end-to-end content check, and a multi-fact "one edge" mutation

Evidence:
- [Observed] `apps/three-surface-poc/src/polaris-generation/dossier-salience.test.ts:77-78` compares `site(undefined)`'s keys with `site(undefined)`'s keys, which proves nothing.
- [Observed] Through `renderRun`, `render.test.ts` asserts only that `reference/salience.html` exists. No test asserts the member's values from a real check record and derived record, so the wiring `importFactsOfRecord(run, draftRev.revision)` and the `count` read from the derived structure are pinned only by the type system.
- [Observed] The "changes the order when one edge changes" test (`salience.test.ts:64-69`, and spec scenario 2) replaces seven facts with three. The only effective change is cli→web becoming cli→docs, so it does show one edge moving the order, but the fixture would read more clearly with one fact changed.

Repair: compare against `renderLocalDossier(readingInput())` (or drop the line); add one render-level test that reads the `salience` member from `machine.json` for a fixture run with a known check record; mutate a single fact in the one-edge test.

### F9 — Note — inbound is structurally blind inside a top-level directory

Evidence: [Observed] Units are first path segments, and a fact whose two `package.json` files share a first segment counts nowhere (`salience.ts:100-103`, design.md "Why top-level units"). [Inferred] In the common `packages/*` + `apps/*` monorepo, every package-to-package import counts nowhere. Inbound then reduces to "imported from another top-level directory", and the 4× weight favours whichever directory `apps/` imports. The design states the choice, so this is disclosed. A per-package unit is a later rule version's question.

Repair: none required; consider saying it on the page note beside "files at the repository root belong to no unit".

### F10 — Note — the banner's binding sentence reads as if bound

Evidence: [Observed] The successor banner (spec line 3) says "It binds through its agent adoption row and the annotated tag `polaris-dossier-salience-v2.63`". Every predecessor banner listed under `openspec/changes/*/proposed/polaris-generation/spec.md` says "binds nothing until its agent adoption row in AGENT-ADOPTIONS.md and its version tag". Neither the row nor the tag exists yet. [Inferred] It is not false, because it says "Candidate", but it breaks the convention a reader relies on.

Repair: use the predecessors' "binds nothing until ..." form, or confirm the reconciler expects this form (R1-R4 passed with it).

## Not checked

- Browser (e2e) tiers, per the brief. [Unknown]
- `npm run check:all`. [Unknown]
- Whether the SAL reconciler mutants are killed, because the selftest's unmutated baseline fails on the expected R5 row (run item 5). [Unknown]
