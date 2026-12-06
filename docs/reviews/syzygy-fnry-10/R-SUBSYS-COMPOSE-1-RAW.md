# Review: syzygy-fnry.10 composition as 2.101 over profile flamegraphs 2.100
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: 33980dc52a5969d19b8c6450a852100197c3d2fc
Reviewer: fresh-context general-purpose agent, 2026-12-07

Subject: `openspec/changes/dossier-subsystem-exploration/proposed/polaris-generation/spec.md` at the reviewed commit,
sha256 `d1cbdd1ad2108ce1c7602f5dedca739f1bc7aa634e8bbf443ca243b0ea81546f` (computed in this session, matches the brief).
Inputs: tag `polaris-dossier-page-chrome-v2.99` (commit `0c7f6885b0b1`), tag `polaris-dossier-profile-flamegraphs-v2.100`
(commit `da7321f9d4bf`), reviewed 2.100 spec at `8266398d5` (sha256 `73fc44f966344117fe6b1db31cbd887d5a9315b549c139eeacec9ae2f297ea9c`, computed).
Line numbers below are file lines of the subject spec unless named otherwise. No finding is blocking; the exceptions are notes.

## Findings

1. note [Observed] — `docs/evidence/syzygy-fnry-10/compose_proof.py` passes and its selftest passes.
   `proof PASS: {'runs (lines)': [18, 1, 55], 'junctions (block lines)': [691, 2687, 4185], 'substitutions': 2, 'composed sha256': 'd1cbdd1a…546f'}`;
   `--selftest`: `selftest PASS: 8 of 8 negative controls refused; the positive case holds`. Soundness, read from the script:
   it reads the predecessor through `git show <tag>:<path>` (`NEW_PRED_TAG`, `OLD_PRED_TAG`, compose_proof.py:44-47, `inputs()`),
   never the working tree; it reads the reviewed runs from `REVIEWED_COMMIT = 8266398d574c…` and refuses them unless their digest is
   `REVIEWED_SHA` (`reviewed_runs`); the diff admits insertions only; each junction is asserted to follow flamegraphs' edit
   (`junctions`); the J3 separator is asserted to be owed (page chrome's block ends blank, flamegraphs' does not); each substitution
   must apply exactly once; the composed bytes must equal the recorded digest.

2. note [Observed] — One input the proof does not bind: the spec head (lines 1-6, title, banner, `## MODIFIED Requirements`) is
   copied from the reviewed spec and compared with nothing else (`compose`, `out = [head]`). Independently checked: the head is
   byte-identical between `8266398d5` and the subject, and holds no version number. Not a defect in this composition; a proof gap only.

3. note [Observed] — Independent rebuild (own script, own diff, not the lane's): our three runs, diffed `8266398d5` vs the page chrome
   2.99 block, are insertions only at page chrome block lines 685, 2681, 4150 (18, 1 and 55 lines). Flamegraphs vs page chrome is:
   insert 685→685-691 (F1), replace 2676-2679→2682-2685 and 2680→2686 (F2, two opcodes), insert at 4150→4156-4185 (F3).
   Rebuilding as head + flamegraphs block with R1 at block line 691, R2 at 2687, R3 at 4185, after the two substitutions (each
   found exactly once; `2.100` then occurs 0 times in the runs), equals the subject byte for byte **only with** a `"\n"` before R3.
   Without it, the one difference is the blank line at line 4211 (between flamegraphs' last `- **AND** drafts before schema v28…`
   at 4210 and `#### Scenario: A workspace monorepo is partitioned into its packages` at 4212). No other difference.

4. note [Observed] — The J3 separator is semantically harmless and matches the file's convention: all 604 `#### Scenario` headings
   in the subject are preceded by a blank line (0 exceptions, swept by Python over every line). The file still ends without a
   trailing blank line (last line 4266, `- **AND** the provider golden has no changed byte`), as both flamegraphs' tag and `8266398d5` end.
   The separator adds no text, belongs to neither run, and only restores the blank line page chrome's block-final blank used to supply.

5. note [Observed] — J2 stacking. Line 2711 is flamegraphs' rewritten `- **Falsifier:**`, line 2712 our
   `- **Case, oracle and falsifier (subsystem exploration, version 2.101):** …`, then the blank line and the `yaml` warrants block.
   Within REQ-034 ours is the only stacked `Case, oracle and falsifier (…)` bullet (earlier versions, flamegraphs included, folded
   into the four bullets), but the stacked form is the repo's convention elsewhere (e.g. page chrome tag spec lines 4675-4678:
   `(coverage hold)`, `(verdict screening)`, `(newcomer probe, version 2.82)`, `(newcomer questions by reading depth, version 2.98)`),
   and it is the form reviewed at 2.99/2.100. Consistent. R2's last clause, "a changed byte of a v30 or provider-mode render
   falsifies it", agrees with flamegraphs' falsifier "or a pre-v28 draft, withheld draft layer, or provider golden byte changes".

6. note [Observed] — Inherited mislabel at J2, not this change's: flamegraphs' rewritten falsifier labels its own clauses
   `For version 2.99: a committed profile renders without …` (subject line 2711; flamegraphs tag spec line 2693), though flamegraphs
   is 2.100 and 2.99 is page chrome. It sits immediately before our `version 2.101` bullet, so a reader at J2 sees 2.99 → 2.101.
   The composition correctly keeps predecessor bytes; correcting it belongs to a flamegraphs follow-up (bead), not this delta.

7. note [Observed for the quotes, Inferred for the reading] — J1 reads coherently; no sentence of ours contradicts a flamegraph clause.
   - F1, line 693: "Syzygy SHALL derive committed-profile flamegraphs at render time by rule `committed-profile` version 1 without
     adding draft schema or brief fields". R1, line 699: "Syzygy SHALL issue `polaris-dossier-brief-v39` and digest-bind
     `polaris-dossier-local-draft-v31`." No conflict: F1's clause scopes its own derivation; both tags top out at brief v38 /
     schema v30, so v39/v31 are free.
   - F1, line 697: "Drafts before schema v28, withheld draft layers, and the provider mode golden keep their exact predecessor bytes."
     R1, line 715: "A render of a draft of schema v30 or earlier, every provider-mode render and the lean form's render publish no
     subsystems page, item or member, so the provider golden's bytes are those the replaced version renders." Consistent.
   - F1 applies to "schema v28 and later", so v31 renders also carry flamegraphs; R1 line 715 "The bytes that change are, for a v31
     render alone, …" lists this version's delta, not all bytes of a v31 render, in the file's own idiom (lines 341, 349 open the
     same way). Read in sequence it is not exclusive [Inferred]. R1's subsystems page "holds no figure"; F1 homes figures on the
     `performance-and-cost` section or pillar entry, never that page: no overlap.
   - Order: `From version 2.100` (693) then `From version 2.101` (699), ascending at this junction.

8. note [Observed, spot-check] — Merge `e69e7b690`: `render.ts` keeps both features — the resolved `built` carries
   `...(profileFlamegraphs …)` and `...(subsystemPartition …)`; `profileFlamegraphs` and `subsystemPartition` are both computed;
   version comments relabelled 2.100→2.101 only. `scripts/check_spec_reconciliation.py`: `SUBEXP_TAG = "polaris-dossier-subsystem-exploration-v2.101"`
   (4594), subexp binding "after the profile flamegraphs version" with `predecessor=flamegraph_binding`,
   `predecessor_label="v2.100 dossier profile flamegraphs"` (7213-7217). Census script not read line by line; its `--check` passes.

9. note [Observed] — Checks, after `npm ci` (exit 0) in a detached worktree at the reviewed commit:
   `check_spec_reconciliation.py --check`: "8 of 8 predicates without FAIL; PASS", exit 0.
   `count_polaris_effective_scenarios.py --check`: "CHECK PASS: recomputed total 950 matches expected 950."
   vitest: `packages/polaris-dossier/src/render.test.ts`, `apps/three-surface-poc/src/polaris-generation/dossier-subsystems.test.ts`,
   `packages/polaris-dossier/src/profile-flamegraphs.test.ts`, `apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts`
   and the four `packages/polaris-dossier/src/subsystem-*.test.ts`: "Test Files 8 passed (8) / Tests 289 passed (289)".

10. note [Observed] — Inherited, not this change's: the scenario title `#### Scenario: Earlier schema keeps its bytes` occurs twice
    (lines 1875, 1991) and in both predecessor tags and `8266398d5`.

## Not verified

- `apps/three-surface-poc/src/polaris-generation/profile-flamegraphs.browser.test.ts` (e2e tier): ran with `--project e2e`,
  "2 tests | 2 skipped", no Chrome on this host. The browser measurements are not verified.
- The census script's merge resolution was not read beyond its passing `--check`; other merge-touched files (live.ts,
  local-render.ts, svg-inert, vitest.tiers.ts, openspec README row) not inspected.
- No full `npm run check` / `check:all` and no governance battery were run (out of scope).
- The semantic content of the three runs was not re-reviewed (reviewed at 2.99/2.100); only junction coherence.
