# R-TOPUNIT-1 — syzygy-5dhm.78 top-unit coverage v2.84
Reviewed commit: 4cb987cf983f4e591e52a1fc32adefc1b86db109
Verdict: CONFIRM WITH EXCEPTIONS
Scope: `git diff 733a6bccc 4cb987cf983f4e591e52a1fc32adefc1b86db109`, 19 files; proposed spec `openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md` SHA-256 110576a5d8fc2e882abfb1a47047472804f8b23b1123013c14973dc9c07a7fa6

Reviewer: fresh-context agent, one round. All runs in a detached shared clone at the reviewed commit (`npm ci` exit 0), TMPDIR outside the repository. No consent-asking command was run; no run-*.agents/ or run-*.sessions/ directory was opened.

## What I ran and what it printed

1. `git diff --stat 733a6bccc HEAD | tail -1`
   ```
    19 files changed, 3512 insertions(+), 11 deletions(-)
   ```
2. `sha256sum` of the proposed spec and the predecessor:
   ```
   110576a5d8fc2e882abfb1a47047472804f8b23b1123013c14973dc9c07a7fa6  openspec/changes/dossier-top-unit-coverage/proposed/polaris-generation/spec.md
   87274b00d2899055f80499bed94108e85d678612806d2182b3e095c238a572ee  openspec/changes/dossier-salience/proposed/polaris-generation/spec.md
   ```
   The predecessor digest equals the one SEMANTIC-DELTA.md states.
3. `npx tsc --noEmit -p tsconfig.json` -> exit 0, no output.
4. `npx vitest run --project unit --project integration packages/polaris-dossier apps/three-surface-poc/src/polaris-generation packages/polaris-generation-core` -> exit 0:
   ```
    Test Files  191 passed (191)
         Tests  6257 passed | 4 skipped (6261)
   ```
   This population includes `apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts` (provider golden byte-identical).
5. `python3 docs/evidence/syzygy-5dhm-78/top_units_inverse.py . openspec/changes/dossier-salience/proposed/polaris-generation/spec.md`
   ```
   inverse equals the predecessor: True
   scenarios 399 406 prefix identical: True
   ```
6. Independent rebuild (not in the brief): ran `top_units_build_spec.py` over the predecessor with the label recovered from the proposed banner (`version 2.80 (the salience ranking, syzygy-5dhm.77, A-360)`), then `cmp` against the proposed file:
   ```
   wrote .../rebuilt.md: 915768 bytes
   REBUILD-IDENTICAL
   ```
7. `python3 scripts/check_governance.py` -> exit 0:
   ```
   22 OK, 17 WARN, 0 FAIL (39 checks) — counts derived, not asserted
   ```
   No FAIL lines; no WARN line names `top-unit`, `5dhm-78` or `dossier-top-unit`.
8. Mutation probe (rule 6) in the scratch clone, restored afterwards: in `checkSalience` (check.ts) I forced `imports` to `{ state: 'unknown' }` and `testNames` to `state: 'unknown'`, then ran `npx vitest run --project integration --project unit packages/polaris-dossier/src/check.test.ts -t "top-unit advice"`:
   ```
    ✓ |integration| packages/polaris-dossier/src/check.test.ts (326 tests | 323 skipped) 301ms
         Tests  3 passed | 323 skipped (326)
   ```
   The mutant survives (see F1).

## Findings

### F1 (Important) — check's ranking inputs are unpinned: cutting import facts and test names from check's ranking passes every test

- Anchor: `packages/polaris-dossier/src/check.ts:663-672` (`checkSalience`), `packages/polaris-dossier/src/check.ts:309-312` (the new test reader), `packages/polaris-dossier/src/check.test.ts:2342` (the only check-level tests).
- [Observed] Probe 8: with both the imports and the test-name inputs of check's ranking replaced by Unknown, the three check-level top-unit tests pass. The check fixture's ranking is decided by file counts alone (no import fact and no test name reaches a score), so nothing pins the spec's sentence that check ranks over "the import facts it derived, and test names it derives from the same tree by the render's test-name rules". The new fourth reader, which is the change's one new blob-reading path, is also unexercised by any assertion on its output (nothing would notice if it read nothing, or read a different bound).
- Repair: add a check-level fixture where a test name or an import edge changes the rank order (for example two units with equal file counts where only one holds a recognized test name), assert the advisory's `rank`/`score` literals, and record the mutants (the `tasks.md` mutation item is still unchecked; this is the predicate it should cover).

### F2 (Minor) — README states evidence that does not exist at this commit

- Anchor: `openspec/changes/dossier-top-unit-coverage/README.md:5`.
- [Observed] It says "The build, inverse and wiring scripts, the mutation runs and the revert trial are under `docs/evidence/syzygy-5dhm-78/`." At the reviewed commit that directory holds only `top_units_build_spec.py` and `top_units_inverse.py`: no wiring script, mutation record or revert trial. `tasks.md` correctly leaves the mutation and adoption items unchecked, so the README sentence is the false one.
- Repair: say what is there now and name the rest as pending, or land them before adoption.

### F3 (Minor) — check's advice note overstates the decline rule

- Anchor: `packages/polaris-dossier/src/top-unit-coverage.ts:118` (`NOTE`).
- [Observed] The note says each listed unit's "path is not among discovery's excluded or deferred paths". The rule (spec line 266 and code lines 80-88) also advises a unit that *is* listed there with a blank reason. A reader who sees `docs` advised while `docs` sits in `excluded` gets a note that contradicts the report.
- Repair: "...and its path is not among discovery's excluded or deferred paths with a reason that is not blank". The note is not quoted in the spec, so no spec change is needed.

### F4 (Minor) — the "partial or Unknown" caution is always present, and one unit test pins a state the ranking cannot produce

- Anchor: `packages/polaris-dossier/src/salience.ts:118` (`inboundState` is only ever `partial` or `unknown`), `packages/polaris-dossier/src/top-unit-coverage.ts:101`, `packages/polaris-dossier/src/top-unit-coverage.test.ts:73`.
- [Observed] Rule `salience-rank` v1 never gives `inbound` the state `complete`, so `termsIncomplete` is true for every derived ranking, and every operator-agent review page carries "A term of the ranking is partial or Unknown here, ...". The spec's sentence ("where any of the ranking's three terms is `partial` or `unknown`") is accurate, so this is not a spec/code mismatch. But the condition can never be false in practice, and the test's `termsIncomplete: false` case runs on an input `deriveSalience` cannot emit. [Inferred] That is harmless now but reads as if the caution could disappear.
- Repair: either say so in the spec or the design ("always shown while the inbound term is a floor"), or mark the test fixture as synthetic. No behaviour change is needed.

### F5 (Minor) — the render has no fallback where the coverage cannot be computed; check has one

- Anchor: `packages/polaris-dossier/src/render.ts:286` against `packages/polaris-dossier/src/top-unit-coverage.ts:121-126`.
- [Inferred] Check wraps `topUnitCoverage` in try/catch and reports `{"state": "unknown", ...}`, as the spec requires for check. The render calls it bare, so a throw fails the whole render rather than giving the Unknown item. The function is pure over a parsed draft and uses only the `list`/`text` accessors, so I found no input that throws. The spec states an Unknown page item only for an Unknown `salience` member.
- Repair: optional. Wrap the call in the render as check does, give the page's Unknown item the reason "could not be computed", and add that clause to the review-page paragraph. Or leave it and accept a failed render for an impossible throw.

## Checked and found sound

- **Spec matches the code (criterion 6).** I compared spec lines 266 and 268, sentence by sentence, with `top-unit-coverage.ts`:
  - the decision order `unknown` → `covered` → `declined` → `uncovered`;
  - an unmeasured unit is one with all three terms null;
  - the reading parts: the regex `^\$\.(?:introduction|sections|diagrams|deepDives|taskRoutes)` over `collectCitations`' `at`, which walks the `citations`, `evidence` and code-`citation` keys;
  - a root path names no unit;
  - declines are read from `excluded` then `deferred`, with one trailing `/` stripped and a blank reason declining nothing;
  - the advice detail text, character for character;
  - the member shapes `derived` and `unknown`;
  - the group id, heading and note; the count sentence, including the `is`/`are` choice on the covered count, "the 10 top-ranked units" against "the n ranked unit(s), fewer than 10,", and the two cautions;
  - the Unknown item, with `missing-evidence` and the text `... Unknown at this render: the salience ranking is Unknown (<why>).`
  - The builder rebuilds the proposed file byte for byte, and the inverse recovers the predecessor. Both scripts share literals, so they check arithmetic, not intent, as the inverse's docstring says.
- **Advice only (criteria 1–2).** `topUnitAdvice` is spread into the report alone (check.ts:555). The check test asserts that neither `checks/rev-0.json` nor `steps.jsonl` contains `topUnitAdvice`. No finding is added. The advice is computed only for `plan.command === 'check'` and `parseFault === null`. A declined unit gets no advisory, and an `unknown` unit is listed in `unknownUnits`, not in advisories.
- **VIS-2 (criterion 4).** An Unknown ranking gives the `unknown` member with its reason and an Unknown page item, never zeros. A unit with all three terms null is never covered, even when cited; this is pinned by the `dark` test and by the decision order. A zero-unit derived ranking arises only when the listed tree has no top-level directory: `unitsNotListed` is the count beyond the listed limit, so some unit is always listed if any exists. That zero is Observed, not missing evidence.
- **Check and render differ only as the spec admits.** The facts are the same (`top-level-unit` facts, `unitsNotListed`, content classes and test-name rules). The render reads import facts from the stored check record and file counts from the currency-governed structure. Where the render holds those as Unknown, or the structure is not derived, the spec's last sentence and the Unknown form cover the difference. Both use the expanded `figureDoc`.
- **Secrets (criterion 5).**
  - Unit names come only from `top-level-unit` facts, which `deriveTreeFacts` builds with `isSecretPath` excluded. This is the same population the v2.80 salience page already renders.
  - Decline reasons are read only for blankness and are never reported or rendered.
  - Page text passes through the existing escaping renderer; the render test shows `&#39;`.
  - The new reader runs under the run's consented content classes and the bound screen, as the render's does.
  - No script, link or `machine.json` member is added. The group is inserted only on `review.html`, after `review-fidelity`, which the render always emits (render.ts:1193). The provider golden passes.
- **Review page count (criterion 3).** Pinned by the unit test's full `toEqual` of the group and by the render test's literal count sentence.
- **Governance.** `check_governance.py` 0 FAIL. The SEMANTIC-DELTA's predecessor digest and its scenario counts (399/406) match what I measured.
