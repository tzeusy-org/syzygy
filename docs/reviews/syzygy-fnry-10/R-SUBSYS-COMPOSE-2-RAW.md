# Review: syzygy-fnry.10 composition as 2.102 over computed-count basis 2.101
Verdict: CONFIRM
Reviewed commit: b90456fea46ea7c8bae7c862bc0e87bea4d4c4e4
Reviewer: fresh-context general-purpose agent, 2026-12-07

Subject: `openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md` at the reviewed commit, sha256
`1be3c048aedc6a65bc567755d9b2495e333d2c441bb093ee255291b2c09f554d` [Observed: `sha256sum` in a detached worktree at that commit;
`origin/agent/syzygy-fnry.10` resolves to the same sha].

Inputs: basis tag `polaris-dossier-computed-count-basis-v2.101` -> `e66e4d6f9603af0cedfe3dc1a4b5e2980013518d` (basis spec sha256
`24217462…6bc5`); flamegraphs tag `polaris-dossier-profile-flamegraphs-v2.100` -> `da7321f9d4bfc35666d9b7d5f9936c388e7af317` (spec
sha256 `df226a1749c117fe595df1797b273762467e9d6a3645a3bad365d5222052eab9`); reviewed 2.101 spec at `33980dc52`
sha256 `d1cbdd1ad2108ce1c7602f5dedca739f1bc7aa634e8bbf443ca243b0ea81546f` [Observed].

## Findings

1. **Note.** `docs/evidence/syzygy-fnry-10/compose_proof_2102.py` passes and its selftest refuses 9 of 9 negative controls
   [Observed]. Output: `proof PASS: {'runs (lines)': [18, 1, 56], 'junctions (block lines)': [693, 2690, 4206], 'substitutions': 2,
   'composed sha256': '1be3c048…554d'}`. Read for soundness: it reads both predecessors from their tags (never the working tree),
   binds the reviewed bytes by digest, requires the flamegraphs->reviewed and flamegraphs->basis diffs to be insertion-only with exactly
   three insertions each at the same predecessor line positions, places each run after basis's insertion, applies each substitution
   exactly once, and compares the composition byte for byte. Sound. Two minor observations, neither affecting the result: (a) the
   "changed predecessor byte" control is refused at the diff stage ("a non-insertion difference (replace) in basis's block at
   predecessor line 5"), not at the composition comparison, so it tests the insertion-only guard rather than the byte comparison;
   (b) the script does not itself assert that every remaining `2.101` in the composed spec belongs to basis; finding 2 checks that
   independently. `compose_proof_2102.py:91-104, 130-155` [Observed].

2. **Note.** Independent rebuild is byte-identical [Observed]. Method: GNU `diff` of the flamegraphs spec against the reviewed
   `33980dc52` spec gives `1c1` (title) and insertions `698a699,716`, `2693a2712`, `4191a4211,4266` (18, 1, 56 lines; run 3 begins
   with a blank line); `diff` of flamegraphs against basis gives `1c1`, `698a699,700` (B1), `2693a2696` (B2), `4191a4195,4212` (B3).
   Composed = reviewed title line + basis lines 2-700 + run 1 + basis 701-2696 + run 2 + basis 2697-4212 + run 3, then the two
   substitutions (each found exactly once). Result sha256 `1be3c048aedc6a65bc567755d9b2495e333d2c441bb093ee255291b2c09f554d`,
   equal to the file. After substitution exactly two `2.101` remain, both basis's own: spec.md:699 ("From version 2.101 every count
   Syzygy computes …") and the basis case bullet at spec.md:2714 ("computed-count basis, version 2.101"). No file trailing-newline
   difference (all three end in `\n`).

3. **Note — the scope question: `atlas/subsystems.html` is outside basis's rule; 2.102 is not non-conformant.** [Observed for the
   text and code; the conclusion is Inferred from them.]
   - Basis B1, spec.md:699: "From version 2.101 every count Syzygy computes and a reference page or the overview states in a table
     row or a list item SHALL carry its basis. Each such table or list SHALL be preceded once on its page by a basis note … in one of
     these fixed sentences and never in the page's own words: … (the derived top-level facts on the overview and on
     `maps/directories.html`, and the coverage remainder of `maps/directories.html`); … (the coverage table of
     `reference/coverage.html`) …; … (`reference/rough-edges.html`, `reference/cliffs.html` and `reference/test-names.html`); …
     (`reference/docs-and-code.html`); and, on `reference/salience.html`, …"
   - Ours, spec.md:715: "the render SHALL publish the page `atlas/subsystems.html`, titled `Subsystems`, at reading depth 1 … `<span
     class="subsystem-centrality" data-provenance="derived" data-epistemic="<mark>">` reading `Depended on by at least <n> other
     subsystems.`"
   - Why outside: (i) "reference page" is the spec's term for pages under `reference/` ("SHALL publish one reference page,
     `reference/test-names.html`" spec.md:291, likewise :303, :309, :315, :321, :327, :341); `atlas/subsystems.html` is an atlas page,
     not a reference page and not the overview. (ii) The population sentences are a closed fixed set ("in one of these fixed sentences
     and never in the page's own words") with each sentence bound to named pages; a centrality over TypeScript import edges between
     screen-admitted subsystems matches none of the five populations, so basis could not be satisfied on this page without amending
     basis itself. (iii) Basis's scenario at spec.md:4215-4219 ("Every computed count row names its basis") enumerates its trigger
     members — "the derived structure, the size map, the salience ranking, the docs-and-code, rough-edges, limits-and-defaults and
     test-name members and the manifest facts" — and `subsystemPartition` is not among them. (iv) Basis's own adopted code applies the
     marker only in `dossier-basis.ts` importers: `dossier-docs-and-code.ts`, `dossier-size-coverage.ts`, `dossier-salience.ts`,
     `dossier-rough-edges.ts`, `dossier-cliffs.ts`, `dossier-site.ts` (derived facts on overview/directories at :2509-2622, coverage
     remainder at :2677-2685), and test names; `dossier-atlas.ts:46-48` renders the existing `atlas/index.html` Domains table with
     computed `Cards` and `Not listed` counts in table rows and no `Basis` column, so basis as adopted already treats atlas pages as out
     of scope. (v) Also, the page's count-bearing coverage line (`<p class="subsystem-coverage">`) is a paragraph, not a row or item.
   - So no blocking finding. See finding 4 for the spirit gap.

4. **Note — spirit gap, follow-on candidate, not a defect of this composition.** [Inferred] Basis's motivation (spec.md:699: "of its 52
   sentences the claim checker could not find in the screened clone, every one was a computed row on a rendered page") applies equally
   to the per-item centrality sentences ours adds at spec.md:715 and to the existing atlas index counts (`dossier-atlas.ts:46-48`). The
   subsystems page's note already names the full revision and both rules and versions (`dossier-subsystems.ts:43-44`), which carries
   most of a basis note's content but without a fragment identifier, a fixed population sentence or per-item markers. Extending basis
   to atlas pages would need a new population sentence; that is a separate adoption, out of this change's scope.

5. **Note — no other contradiction found at the junctions.** [Observed text; judgement Inferred]
   - J1 (spec.md:699 then :701): version order reads 2.100 (:693), 2.101 (:699), 2.102 (:701). Ours: "The bytes that change are, for a
     v31 render alone, … A render of a draft of schema v30 or earlier, every provider-mode render and the lean form's render publish no
     subsystems page, item or member, so the provider golden's bytes are those the replaced version renders." Basis: "They … change
     nothing in `machine.json`, the brief, the draft schema, check or any provider-mode output." Basis's freeze is scoped to its notes
     and markers; ours changes the brief, schema and check by its own clause, and "the replaced version" is now 2.101 including the
     notes, so the provider-golden clause still holds.
   - J2 (spec.md:2714 then :2715): basis "any other byte moved on an earlier schema's page falsifies it"; ours "a changed byte of a v30
     or provider-mode render falsifies it". Consistent: both measured against the version each replaces.
   - J3 (basis scenarios from spec.md:4215, ours after): basis "Basis notes and markers change nothing else … only the size report's
     page sizes otherwise move"; ours adds a page only for v31 drafts, so earlier-schema pages are unaffected. No clash.

6. **Note — merge `3fc95c04a` spot check.** [Observed] `git show --cc 3fc95c04a -- packages/polaris-dossier/src/render.ts` has no
   combined hunks, and main did not change `render.ts` between merge base `58436ac26` and the second parent, so the branch's render.ts
   passed through unchanged. In `scripts/check_spec_reconciliation.py` the conflict resolution re-chains subexp after basis:
   `subexp_binding` uses `predecessor=basis_binding, predecessor_label="v2.101 dossier computed-count basis"` (:7289), `basis_binding`
   keeps `predecessor=flamegraph_binding` (:7231), and `subexp_delta` counts against `BASIS_SPEC`. At the merge commit
   `SUBEXP_SUBJECTS` still pinned `d1cbdd1a…`; at the reviewed commit it pins `1be3c048…` with `SUBEXP_TAG …-v2.102` and
   `SUBEXP_VERSION "2.102"` (:4608-4615). `scripts/count_polaris_effective_scenarios.py:1462-1500, 1640-1641, 1770-1793` runs basis then
   subexp.

7. **Note — checks.** [Observed] After `npm ci` (rc 0): `check_spec_reconciliation.py --check` "8 of 8 predicates without FAIL; PASS";
   `count_polaris_effective_scenarios.py --check` "CHECK PASS: recomputed total 953 matches expected 953" (41 requirements). 953 is
   basis's figure; subsystem exploration has no adoption row yet, so it adds no scenarios to the count [Inferred from the binding
   reading the adoption table]. Vitest, 13 files, 299 tests passed: `packages/polaris-dossier/src/render.test.ts`, and under
   `apps/three-surface-poc/src/polaris-generation/`: `dossier-subsystems`, `dossier-basis`, `dossier-render-provider-golden`,
   `dossier-cliffs`, `dossier-salience`, `dossier-size-coverage`, `dossier-test-names`, `dossier-docs-and-code`, `dossier-rough-edges`,
   `dossier-computed-maps`, `dossier-infrastructure-map`, `dossier-derived-region` (`.test.ts` each).

Counts: 0 blocking, 7 notes.

## Not verified

- `npm run check` / `npm run typecheck`, `npm run check:all`, the PROJECT-STATUS battery and `check_governance.py`.
- That a v31 render actually emits basis notes on its reference pages alongside the subsystems page (basis tests ran on their own
  fixtures; no combined v31 render inspected).
- The adoption row and the `polaris-dossier-subsystem-exploration-v2.102` tag (not yet present; not checked).
- Any other part of the merge `3fc95c04a` beyond `render.ts` and the two scripts' chain.
- Browser rendering of `atlas/subsystems.html`.
