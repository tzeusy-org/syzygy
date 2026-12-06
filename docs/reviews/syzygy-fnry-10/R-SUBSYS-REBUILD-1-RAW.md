# Review: syzygy-fnry.10 rebuild as 2.100 over page chrome 2.99
Verdict: CONFIRM
Reviewed commit: ee73aede997625473a820b9ecdefa6cf8516398a
Reviewer: fresh-context general-purpose agent, 2026-12-06

Subject: `openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md` at ee73aede9, sha256
73fc44f966344117fe6b1db31cbd887d5a9315b549c139eeacec9ae2f297ea9c (recomputed, matches). Reviewed bytes: same path at 29ac5870a, sha256
a28903d56139d29be340aa5509b51d9a6be226a7eb898450911124908f303faf (recomputed, matches). Predecessor: tag `polaris-dossier-page-chrome-v2.99`
(commit 0c7f6885b), `openspec/changes/dossier-page-chrome/proposed/polaris-generation/spec.md`.

Findings: 0 blocking, 7 notes.

1. note [Observed] The lane's proof passes, and its selftest refuses all its negative controls.
   `docs/evidence/syzygy-fnry-10/rebuild_proof.py` printed `proof PASS: {'inserted runs': [18, 1, 55], 'substitutions': 4, 'rebuilt sha256': '73fc44f9…ea9c'}`.
   `--selftest` printed `selftest PASS: 5 of 5 negative controls refused; the positive case holds`.
   The proof is sound in its logic:
   - it uses an insert-only opcode filter over the whole body after the head;
   - it requires equal heads and three runs each;
   - each substitution must apply exactly once, followed by full equality.

   Two gaps, neither of which changes the result:
   - (a) `rebuild_proof.py:96` reads the page-chrome predecessor from the worktree, not from the tag. I confirmed separately that the worktree file is byte-identical to the tag's blob (`cmp`).
   - (b) `rebuild_proof.py:88-89` prints the rebuilt sha256 but does not assert it equals 73fc44f9…; the digest was checked by hand here.

2. note [Observed] My independent comparison agrees: the rebuild is mechanical.
   - Method: GNU `diff` plus Python, not difflib over the lane's split.
   - Heads (lines 1–6) are byte-identical to the reviewed spec's.
   - The page-chrome REQ-034 block is predecessor lines 188–4337, 4150 lines. Diffed against the new body, every operation is an append (`686a687,704`, `2681a2700`, `4150a4170,4224`) and there are 0 deleted lines. So the predecessor block is carried byte for byte, and only insertions occur.
   - The reviewed spec against the review-reports block at 29ac5870a shows the same shape (18 + 1 + 55 = 74 inserted lines).
   - The 74 inserted lines of the new and the reviewed spec differ on exactly four lines, all others equal:
     - `spec.md:693`: "From version 2.99" → "From version 2.100".
     - `spec.md:707`: "linked in the reading order and on `contents.html` immediately after `atlas/index.html`" → "linked in the reading order and in the persistent navigation immediately after `atlas/index.html`".
     - `spec.md:709`: "one item in every page's navigation, its item on `contents.html`, its path" → "one item in every page's persistent navigation, its path".
     - `spec.md:2706`: "(subsystem exploration, version 2.99)" → "(subsystem exploration, version 2.100)".
   - So the version label changes twice. No other `2.99` remains in the inserts; the remaining version references are 2.10 ×2 and 2.73 ×1, which are correct historical citations. `contents.html` occurs 0 times in the new inserts (it occurred 2 times in the reviewed ones).
   - Precision: the fourth substitution is two edits in one clause. It adds "persistent" and drops "its item on `contents.html`", not only the drop. The proof's SUBSTITUTIONS row lists both.

3. note [Observed] The new navigation clause is unambiguous and testable. It does not conflict with page chrome's rules.
   - The new clause (`spec.md:707`): "It is linked in the reading order and in the persistent navigation immediately after `atlas/index.html` where the atlas pages are published, and otherwise immediately after `reference/coverage.html`."
   - Page chrome 2.99 (`spec.md:575`, predecessor line 756): "every operator-agent rendering omits `contents.html` and its navigation and reading-order entry (`dossier.json`, `machine.json`'s `pages` list and the size report exclude `contents.html`): the persistent navigation provides the contents, and every section and produced deep dive remains reachable from the navigation or `index.html`." The same paragraph adds: "The provider mode is unaffected: `contents.html` stays rendered".
   - The general navigation order (`spec.md:160`, predecessor line 341): "Each page's navigation SHALL list, in this order, `index.html` with the word "Overview", `find-by-task.html`, `name-index.html`, each Pole page in Pole order, `contents.html`, each deep dive's page, `glossary.html` and `sources/index.html`, and SHALL end with one collapsible entry, `<details class="about-this-run">` … No run page is linked from a page's navigation outside that entry."
   - The subsystems page is not a run page, and the new clause no longer names `contents.html`, so the two rules do not conflict.
   - Ambiguity inherited from the predecessor, not introduced here:
     - "persistent navigation" is used only in the page-chrome paragraph and is never defined against `<nav aria-label="Dossier">` / `(mobile)`.
     - Where `atlas/index.html` and `reference/coverage.html` sit in the navigation is stated only by their old "on `contents.html` immediately after …" clauses (`spec.md:341`, `:349`; predecessor 522, 530) plus "one item in every page's navigation".
     - So the anchor positions are fixed by the code's `referenceLinks` order (`apps/three-surface-poc/src/polaris-generation/dossier-site.ts:1470`), not by an explicit page-chrome sentence.
   - Both navigation elements render the same `${nav}` (`dossier-site.ts:369`), so the item appears in both.

4. note [Observed] The tests pass and assert the new placement.
   - `npx vitest run` over `dossier-subsystems.test.ts`, `packages/polaris-dossier/src/render.test.ts` and `dossier-render-provider-golden.test.ts` gave 3 files and 208 tests passed.
   - `dossier-subsystems.test.ts:94-97` asserts `contents.html` absent and the coverage→subsystems adjacency. `:99-110` asserts the atlas→subsystems adjacency. `render.test.ts:3655` asserts the coverage→subsystems adjacency end to end.
   - Rule-6 mutation: I swapped the ATLAS_PAGE and SUBSYSTEMS_PAGE order in `dossier-site.ts:1470`, and `dossier-subsystems.test.ts` failed 1 test (the atlas one). I restored the file with `git checkout`.
   - Weaknesses:
     - The render.test subsystem block (`render.test.ts:3639-3667`) does not itself assert that `contents.html` is absent; that absence is asserted for other fixtures at `render.test.ts:770` and `:795`.
     - Every adjacency assertion checks only `index.html` and uses `toContain`, which one occurrence satisfies. Neither "every page" nor the mobile navigation is pinned by these tests.

5. note [Observed] The provider golden is unchanged and passing. `dossier-render-provider-golden.test.ts` and `dossier-render-provider-golden.json` are identical between origin/main (ba021a989) and ee73aede9 (`git diff --quiet`), and the test passed in the run above.

6. note [Observed] Version 2.100 is parsed safely: no float parse, and no ordered comparison of version labels.
   - `scripts/check_spec_reconciliation.py` holds no `float`.
     - `SUBEXP_VERSION = "2.100"` (:4581) is a string label.
     - `VERSION_LINE` (:467) is `\d+\.\d+`.
     - `int()` is applied only to row ids and counts (:1129, :4636, :14109ff).
     - The only `sorted` over versions (:7761) is for duplicate reporting.
   - `scripts/check_adoption_collisions.py` captures versions as strings: `TAG` (:25) is `v([0-9]+\.[0-9]+)` and `VERSION` (:28) is `([0-9]+\.[0-9]+)`. Collisions compare `(family, series, version)` string tuples for equality (:216), so "2.100" ≠ "2.10" ≠ "2.99".
   - `scripts/count_polaris_effective_scenarios.py` holds no `float`.

7. note [Inferred] A possible dangling link, out of this review's scope and unchanged from the reviewed bytes.
   - `dossier-site.ts:1470` adds the SUBSYSTEMS_PAGE navigation item whenever `subsystemPages` is defined.
   - `dossier-site.ts:2009` publishes the page only when `sizeCoverage` is also defined.
   - A v31 local input with a partition but no `derivedStructure` or `sizeMap` would therefore link a page that is never written.
   - The condition is identical at 29ac5870a (line 2008), so the rebuild did not introduce it; it was covered by the 2.99 code review. Whether such an input can arise was not checked.

Checks [Observed]:
- `python3 scripts/check_spec_reconciliation.py --check`: "8 of 8 predicates without FAIL; PASS — counts derived, not asserted". R6 is a WARN, report only, and pre-existing (PWB pins, syzygy-2g0d).
- `python3 scripts/count_polaris_effective_scenarios.py --check`: "CHECK PASS: recomputed total 945 matches expected 945." (41 requirements).

Not verified:
- `npm run check` / `check:all`, `check_governance.py`, and `check_adoption_collisions.py` were not run (its source was only read).
- The rest of the merge's conflict resolutions outside the navigation and spec, for example `scripts/check_spec_reconciliation.py`'s SUBEXP chaining after PCHROME, beyond the passing `--check`.
- The `AGENT-ADOPTIONS.md` state after the A-412 revert.
- `build_spec.py`, `mutate.py` and the mutation evidence under `docs/evidence/syzygy-fnry-10/`.
- Every-page and mobile-navigation presence of the item, other than by reading `dossier-site.ts:369`.
