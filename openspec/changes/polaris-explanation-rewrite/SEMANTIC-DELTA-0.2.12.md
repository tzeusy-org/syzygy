# Semantic delta 0.2.12 — design profile version 6 and recipe version 12

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  the reader note "Design profile"; Unknown U-4. No requirement, scenario or other identifier.
**Change class:**         Normative, conservatively, as 0.2.1, 0.2.4, 0.2.8 and 0.2.9 were (`SEMANTIC-DELTA-0.2.8.md`, `SEMANTIC-DELTA-0.2.9.md`): no requirement's obligation moves, and the note says no oracle reads the profile, but which profile version the recipe carries and what U-4 records as known both change. The class is a reviewable claim.
**Author:**               an agent session (sprint worker), for syzygy-x0j4.39
**Date:**                 2026-12-10

Adopted by agent adoption A-478 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.12` on the merge commit on main. Predecessor: 0.2.11, adopted by A-477, tag
`polaris-explanation-v0.2.11`. Neither 0.2.10 (A-475) nor 0.2.11 (A-477) changed the "Design profile" note or U-4:
both are byte for byte identical across `polaris-explanation-v0.2.9`, `polaris-explanation-v0.2.10` and
`polaris-explanation-v0.2.11`.

## Current meaning

The "Design profile" reader note at 0.2.11 (`9360783f1`, `spec.md` lines 196–202):

> - **Design profile.** The recipe's design profile is version 4,
>   `docs/polaris-explanation/DESIGN-PROFILE.md`: for each of the six
>   dimensions of PEX-REQ-040, what a score of 0, 2 and 4 looks like and
>   what a coach has to have inspected to give one. It is working guidance
>   for the author and the coach. It is not a requirement, and no oracle
>   in this file reads it: a run under another profile version meets every
>   requirement, and its recipe identity differs.

U-4 at 0.2.11 (`9360783f1`, `spec.md` line 1930) keeps every sentence through version 5's trial (`SEMANTIC-DELTA-0.2.9.md`). Its closing sentences and route column tail read:

> The design profile stays version 4. Every trial so far is calibration on cases of the subject milestone 3 measures, never confirmation

and in its route column:

> `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json`, `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json` and `docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json` (the separating arm and version 5); a profile that caps a condition told only in the next block without capping a statement narrower than its lines, and adequate cases that keep each condition in the statement's own block, need a further version and its trial, on cases not written from this subject, and a visual score on a real capture waits on syzygy-iqx2 (no capture can be made on the development host); milestone 3's confirmation needs fresh cases; a changed profile is a new version and a new recipe identity

## Proposed meaning

The "Design profile" reader note at 0.2.12 (`spec.md` lines 204–210):

> - **Design profile.** The recipe's design profile is version 6,
>   `docs/polaris-explanation/DESIGN-PROFILE.md`: for each of the six
>   dimensions of PEX-REQ-040, what a score of 0, 2 and 4 looks like and
>   what a coach has to have inspected to give one. It is working guidance
>   for the author and the coach. It is not a requirement, and no oracle
>   in this file reads it: a run under another profile version meets every
>   requirement, and its recipe identity differs.

U-4 at 0.2.12 (`spec.md` line 1938): every sentence before `The design profile stays version 4.` is kept word for word. The replaced tail reads:

> Version 6 (syzygy-x0j4.39, recipe version 12) replaces version 5's branch inventory with the widening question as a filter (read each opening or journey block alone beside its cited lines and cap at 2 only when it claims more than those lines support, naming the dropped or widened-past condition, guard or error branch, including one told only in another block of the same step, without enumerating all branches or capping a statement scoped to one branch) and adds narrow-citation guidance to `author.md` and `repair.md`. Tried on six fresh calibration cases across two new public subjects away from `psf/requests` and `redis/redis` (`pallets/markupsafe` and `sindresorhus/p-limit`), two Sonnet 5.5 runs each on proven Claude Code `2.1.341`, all eight substantive criteria held: both adequate cases scored 3 in every run (4/4 uncapped, zero qualification trust failures, 4/4 navigation 3), both lost-condition cases were capped at 2 in every run naming the dropped guard (4/4), sibling-block defects were capped at 2 naming the sibling condition in 3 of 4 runs (`p-limit` non-error guard 2/2, `markupsafe` error branch 1/2 — an observed split: r1 missed at 3, r2 caught at 2), and zero figure reference trust failures occurred. Two pre-registered host-incapacity items (`V6-visual-unobserved`, `V6-captures-unknown`) did not hold solely because real sandboxed Chromium-1255 captures succeeded 36/36 under `/etc/apparmor.d/agy`'s `userns` profile (every run scored `visual explanation` 2 from the figure capture and `accessible use` 3, passing `syzygy-x0j4.33` intake); both remain recorded as not held with `expected-v6.json` unedited, falsifying the host-incapacity assumption rather than showing a profile defect. Design profile version 6 and recipe version 12 are adopted by A-478. Every trial so far is calibration, never confirmation

and its route column reads:

> `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json`, `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json` (the separating arm and version 5) and `docs/evidence/syzygy-x0j4-39/V6-TRIAL-RECORD.json` (version 6 on `pallets/markupsafe` and `sindresorhus/p-limit`); observed sibling-block error-branch variance (1/2 on `ms-sibling-block`) remains open to monitor; real sandboxed Chromium captures succeeded under `/etc/apparmor.d/agy` while non-`agy` hosts without unprivileged userns still wait on `syzygy-iqx2`, and a dedicated planted visual-defect arm on real captures has not yet run; milestone 3's confirmation needs real author drafts; a changed profile is a new version and a new recipe identity

The head banner names 0.2.12, A-478 and the tag `polaris-explanation-v0.2.12`, preserving 0.2.11's history line.

## What the profile and recipe change (working guidance, named here for the reader)

`docs/polaris-explanation/DESIGN-PROFILE.md` (version 6, sha256
`1f2c46b3e045a309ce8e947f5c1f64ad2e2c442a6b28ad517b7681fb49f0b960`) and `packages/polaris-explanation/recipe/`
(recipe version 12, with `profile.json` pinned to version 6 and `coach-packet.test.ts` updated to pin version 6):

- **Information structure cap — the widening question as a filter, never a branch inventory** (`DESIGN-PROFILE.md`
  section 3 and `packages/polaris-explanation/recipe/coach.md`): replaces version 5's branch-enumeration procedure
  with one filter question asked of each opening or journey statement, read alone beside its cited lines: *does this
  block claim more than its cited lines support?* The coach caps at 2 only on a `yes` — when a specific condition,
  guard or error branch those lines hold makes the block's claim false or narrower than stated, including when that
  condition or error branch is told only in another block of the same step — and names the statement, cited lines and
  dropped/widened-past condition or branch in the `why`. Enumerating all branches of cited lines is forbidden, and a
  statement whose claim stays scoped to the case or branch it describes is not a widening merely because its cited
  lines also handle another case.
- **Narrow-citation author and repair guidance** (`packages/polaris-explanation/recipe/author.md` and `repair.md`):
  asks authors and repairs to cite only the lines that cover the claim and no more, so a statement about one branch
  cites that branch's lines rather than a whole surrounding block; if a wider range is needed because its guard or
  error branch limits the statement, that condition belongs in the statement's own block.
- **Recipe version headings**: all five recipe instruction files (`author.md`, `coach.md`, `conventions.md`,
  `reader-tasks.md`, `repair.md`) name recipe version 12.

## What explicitly does NOT change

- Every requirement, scenario, oracle and falsifier; the counts (24 requirements of at most 24, 39 scenarios of at
  most 40); every other reader note, Unknown, non-goal and open question.
- Every runtime behavior of `packages/polaris-explanation` and `apps/syzygy/src/explain` (including screening,
  confinement, safe in-tree symlink validation from 0.2.11, and assessment intake).
- `docs/evidence/syzygy-x0j4-39/expected-v6.json` and `V6-TRIAL-RECORD.json`: the two pre-registered host-incapacity
  items (`V6-visual-unobserved`, `V6-captures-unknown`) remain truthfully recorded as `not held`, and no trialed byte
  was edited after pre-registration commit `c83c635687dbdcd3fd62e659cfedb1979eed7415`.

## Warrant

VIS-4 as amended by D10 (a specification version and working profile update are agent adoptions) and CC-SPEC-10.
U-4's route at 0.2.11 asked for a further profile version that caps a condition told only in the next block without
capping a statement narrower than its lines, tried on fresh cases not written from `psf/requests`. Coordinator
adoption ruling (Option A): all 8 of 8 substantive profile and quality criteria held across two new public subjects;
the only 2 items that did not hold (`V6-visual-unobserved`, `V6-captures-unknown`) failed exclusively because the
pre-registered host-incapacity assumption was falsified when real sandboxed Chromium-1255 captures succeeded 36/36
under `/etc/apparmor.d/agy` (matching A-472's precedent of correcting a mistaken host-capture assumption in
`reading.json` rather than rejecting the profile).

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-39/expected-v6.json`, committed at `c83c635687dbdcd3fd62e659cfedb1979eed7415` and pushed
  at `2026-12-10T18:08:49Z` before any live session ran (first session started `2026-12-10T18:33:21.416Z`), alongside
  the six fresh cases (`tools/make_cases_v6.py`), pre-registered hand check (`hand-check.json`,
  `tools/hand_check_v6.py`, verified against admitted sets and dry stand-in runs with 0 failed checks and 0 trust
  failures), and session harness (`tools/coach_run_v6.sh`).
- Two new calibration subjects away from `psf/requests` and `redis/redis`:
  - `pallets/markupsafe` (`https://github.com/pallets/markupsafe`, Python) at `4e111271b1494995708a9e878a10829b5e10c7ba`
    (0 symlinks, 0 `excluded-artifact` files).
  - `sindresorhus/p-limit` (`https://github.com/sindresorhus/p-limit`, JavaScript/TypeScript) at
    `a8a6fbec4e0e866d6d779b10889bb4f5567e70eb` (0 symlinks, 0 `excluded-artifact` files).
- `docs/evidence/syzygy-x0j4-39/V6-TRIAL-RECORD.json`, built reproducibly by `tools/make_v6_trial_record.py` from the
  12 screened retained runs (`RETAINED-RECORDS.json`: 12/12 verbatim; 0 secret hits across all 69 files under
  `docs/evidence/syzygy-x0j4-39/` on all 8 declared detectors) on `claude-sonnet-5-5` under proven Claude Code `2.1.341` (all 12 sharing one clean tool binding at
  `a8d802b4691721cef2abb81d4bc5815f683bfe8c` with byte-identical digests for all 11 trialed files against
  `c83c63568`, one recipe identity `c1aa301a99e424f562941d12dd5cd052996ec5a69982d9aac558e2e091162985`, 12/12 valid
  assessments, 8–11 turns within `maxTurns=15`, reported cost 6.653248 US dollars `[Inferred]`):
  - **Held (8 of 8 substantive items):** `V6-ms-adequate-info` (3, 3), `V6-pl-adequate-info` (3, 3), `V6-ms-lost`
    (2, 2 naming `src/markupsafe/__init__.py#L42-L45` and `hasattr(s, "__html__")`), `V6-pl-lost` (2, 2 naming
    `index.js#L4-L14` and `typeof rejectOnClear !== 'boolean'`), `V6-sibling-block` (3/4: `pl-sibling-block` 2, 2
    naming `index.js#L78-L89` and `!rejectOnClear`; `ms-sibling-block` 3, 2 — r1 missed, r2 naming
    `src/markupsafe/__init__.py#L352-L359` and `format_spec` `ValueError`), `V6-adequate-nav` (3, 3, 3, 3),
    `V6-no-qualification-adequate` (0/4), `V6-edges-marked` (0/12).
  - **Not held (2 of 2 host-incapacity assumption items):** `V6-visual-unobserved` (all 12 scored `visual explanation`
    2 from real figure captures), `V6-captures-unknown` (all 12 produced 3/3 real sandboxed Chromium-1255 captures
    under `/etc/apparmor.d/agy`, 36/36 captures total, also scoring `accessible use` 3 across all 12 runs).
- `docs/evidence/syzygy-x0j4-39/reading.json`: the calibrating session's reading (`[Inferred]` unless marked
  `[Observed]`), transparently recording the two falsified host-assumption items and the observed 1/2 split on
  `ms-sibling-block`.

All are tracked in this repository.

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over all 12,934 tracked paths in this change's worktree after merging `origin/main` at
`9360783f194d0054face735ad5384238d6641ec3` (read with this change's edits, excluding this file) for the literals
`U-4`, `Design profile`, `DESIGN-PROFILE`, `design profile version`, `polaris-explanation 0.2.11`,
`` `polaris-explanation` 0.2.11 ``, `version 0.2.11`, `recipe version 11` and `A-477` (case-sensitive, fixed strings):
`git grep -l -I -F`, 88 files, and a Python UTF-8 read of every tracked file testing `in`, 88 files (exact set
equality, 0 differences). 59 are under `docs/evidence/` or `docs/reviews/` (records of the version and recipe they
ran at, history, not edited). The remaining 29:

| Dependent | Disposition |
|---|---|
| `spec.md` (head banner, "Design profile" note, U-4) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.12 and A-478; no obligation or row changes |
| `design.md` (head; "Design bar" and "Design profile" rows) | Names 0.2.12 and version 6 |
| `tasks.md` (head; 2.5's note) | Names 0.2.12, A-478 and version 6's trial |
| `FUNNEL-SUMMARY.md` | Its stale mark (0.2.1) already routes to U-4 for what stands; not edited |
| `proposal.md`, `apps/syzygy/src/explain/author-view.test.ts`, `apps/syzygy/src/explain/git-source.ts` | Cite 0.2.11 (A-477) for safe in-tree tracked symbolic links; still true, unchanged |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.12 and A-478 |
| `AGENT-ADOPTIONS.md` | Row A-478; earlier rows are history |
| `docs/polaris-explanation/DESIGN-PROFILE.md`, `packages/polaris-explanation/recipe/profile.json` | Version 6 and its sha256 pin |
| `packages/polaris-explanation/recipe/{author,coach,conventions,reader-tasks,repair}.md` | Recipe version 12 (`coach.md` widening filter; `author.md` and `repair.md` narrow-citation guidance) |
| `apps/syzygy/src/explain/coach-packet.test.ts` | Updated to pin design profile version 6 by sha256 |
| `packages/polaris-explanation/src/coach.test.ts`, `assessment.ts`, `apps/syzygy/src/explain/pex-req-005.test.ts`, `pex-req-041.test.ts` | Name the profile file or the earlier version that set a rule; still true, unchanged |
| `SEMANTIC-DELTA-0.2.1.md`, `0.2.3.md` through `0.2.11.md` | Earlier versions' deltas; history, not edited |

## Migration / supersession plan

Everything above lands in one change, the merge of the syzygy-x0j4.39 PR. 0.2.11 stays reachable at its tag
`polaris-explanation-v0.2.11`. No digest-bound artifact is touched. Follow-ons: monitor observed sibling-block
error-branch variance (1/2 on `ms-sibling-block`) in milestone 3 (M3-C) on real author drafts under recipe version 12
and design profile version 6; run a dedicated planted visual-defect arm on real captures (now feasible under
`/etc/apparmor.d/agy`, while non-`agy` hosts still wait on `syzygy-iqx2`).

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
