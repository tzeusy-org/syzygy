# Polaris benchmark tightening schedule, version 1

Protocol addendum `polaris-benchmark-tightening-schedule/1`, for pursuit
2026-11-21b R18 slice 2 (`syzygy-5dhm.96`), moving R18 (`syzygy-5dhm.18`):

> The win rule's ten percent tolerance on comprehension and depth becomes
> 'not worse' after two passes, and 'better on at least one of the two' after
> four.

This addendum binds over `docs/polaris-generation/BENCHMARK-v4.md` (protocol
`polaris-benchmark-protocol/4`, SHA-256
`1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b`, frozen by
`docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`, SHA-256
`0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34`). It is an
experiment's procedure addendum, not a specification: it changes no adopted
requirement, binds no render or run, and modifies no file frozen by
`protocol-freeze-v3.json` or `protocol-freeze-v4-r5.json`.

## Freeze commitment

This file and its pure evaluator,
`packages/polaris-dossier/src/benchmark-tightening-schedule.ts`, are frozen by
their SHA-256 digests in
`docs/evidence/syzygy-5dhm-96/tightening-schedule-freeze-v1.json` before the
first full corpus pass begins. The commit that adds that record is the freeze.
A change to either part is a new version with a new freeze record; results
scored under different schedule digests are never compared.

## Pass counting

The schedule is indexed by `completedPasses`, a non-negative integer counting
the number of **completed full corpus passes** finished under the protocol
before the pass being scored:

- **Pre-pass calibration** (`pass = 0`, `completedPasses = 0`) does **not**
  advance `completedPasses`. Any number of calibration runs before the first
  full corpus pass stays in stage 1 (`completedPasses = 0`).
- **Full corpus pass `k`** (`pass = k`, for integer `k >= 1`) runs after
  `completedPasses = k - 1` completed full corpus passes:
  - Pass 1 runs at `completedPasses = 0`.
  - Pass 2 runs at `completedPasses = 1`.
  - Pass 3 runs at `completedPasses = 2` (after two completed passes).
  - Pass 4 runs at `completedPasses = 3`.
  - Pass 5 runs at `completedPasses = 4` (after four completed passes).
  - Every subsequent pass `k >= 5` runs at `completedPasses = k - 1 >= 4`.
- An aborted or uncompleted pass does not increment `completedPasses`.

## The three stages

For each scored run, let `polaris.comprehension` and `polaris.depth` be the
Polaris arm's comprehension and depth shares, and let `baseline.comprehension`
and `baseline.depth` be the comparison arm's corresponding shares (the
`source-reader` arm under `BENCHMARK-v4.md`'s with-asking terms).

| Stage id | `completedPasses` | Corpus pass | Floor on each dimension | Strictly-better rule |
|---|---|---|---|---|
| `initial-tolerance` | `0..1` (`completedPasses < 2`) | Calibration, passes 1–2 | `polaris >= 0.9 * baseline` (at most 10% below baseline) | None |
| `not-worse` | `2..3` (`2 <= completedPasses < 4`) | Passes 3–4 (after two passes) | `polaris >= 1.0 * baseline` (zero negative tolerance) | None |
| `better-on-at-least-one` | `4+` (`completedPasses >= 4`) | Pass 5+ (after four passes) | `polaris >= 1.0 * baseline` on both | `polaris.comprehension > baseline.comprehension` OR `polaris.depth > baseline.depth` |

Exact boundary rules:

1. **Stage 1 (`initial-tolerance`, `completedPasses < 2`)**:
   - Comprehension passes iff `polaris.comprehension >= 0.9 * baseline.comprehension`
     (within 10% below baseline, inclusive of the exact 10% boundary).
   - Depth passes iff `polaris.depth >= 0.9 * baseline.depth`
     (within 10% below baseline, inclusive of the exact 10% boundary).
   - Matches `BENCHMARK-v4.md` and `packages/polaris-dossier/src/benchmark-win-rule-v4.ts`.
2. **Stage 2 (`not-worse`, `2 <= completedPasses < 4`)**:
   - Comprehension passes iff `polaris.comprehension >= baseline.comprehension`.
   - Depth passes iff `polaris.depth >= baseline.depth`.
   - An exact tie (`polaris === baseline`) on both dimensions passes.
3. **Stage 3 (`better-on-at-least-one`, `completedPasses >= 4`)**:
   - Both dimensions must still meet the `'not worse'` floor:
     `polaris.comprehension >= baseline.comprehension` AND
     `polaris.depth >= baseline.depth`.
   - Being strictly better on one dimension does **not** excuse being worse on
     the other: if one dimension is below baseline, that dimension is a `loss`
     and the schedule outcome is `loss`.
   - When both dimensions meet the floor, Polaris must also be strictly better
     on at least one of the two:
     `polaris.comprehension > baseline.comprehension` OR
     `polaris.depth > baseline.depth`.
   - If both dimensions tie (`polaris.comprehension === baseline.comprehension`
     AND `polaris.depth === baseline.depth`), both comprehension and depth fail
     (`loss`) because Polaris is strictly better on neither.

## Missing, unscored, and Unknown figures (VIS-2)

- A missing, unscored, or `null` comprehension or depth figure on either arm
  yields `unknown` for that dimension — never `0`, never `pass`, and never
  assumed equal or better (VIS-2).
- A non-integer or negative `completedPasses`, or a non-finite or negative
  score, is refused (fail-closed) rather than coerced.
- **Combining dimensions**:
  - If either dimension is `loss`, the schedule outcome is `loss` (a loss
    stands even when the other dimension is `unknown`).
  - Otherwise, if either dimension is `unknown`, the schedule outcome is
    `unresolved` (never `pass`).
  - Only when both dimensions pass (including the strictly-better check in
    stage 3) is the schedule outcome `pass`.

## Unchanged win-rule clauses

Every other clause of `BENCHMARK-v4.md` and `benchmark-win-rule-v4.ts` remains
unchanged by this addendum, including:

- **Truth / claim precision**: the 80-claim sample, Newcombe one-sided 95%
  upper bound against the 0.05 margin, one-sided Fisher exact test at
  `alpha = 0.05`, the `derivedShown` rule, and `truthIfDerivedCounted`.
- **Answer economy**: tokens and wall seconds per correct answer against
  `source-reader`.
- **Cost and disclosure**: the 10x token multiple cap, counted-token budget
  reporting, and wall-time and operator-minute disclosure.
- **Subject and corpus rules**: the weaker-run rule across at least two dossier
  runs per subject, two-thirds corpus-shape aggregation, sensitivity arm
  reporting, and publication of every named loss dimension.
