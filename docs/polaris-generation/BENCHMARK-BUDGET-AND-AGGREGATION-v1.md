# Polaris benchmark budget-matched arm and corpus aggregation rule, version 1

Protocol addendum `polaris-benchmark-budget-aggregation/1`, for pursuit
2026-11-21b R1 slice 8 (`syzygy-5dhm.113`), moving R1 (`syzygy-5dhm.1`):

> A fourth plain arm is budget-matched: the full-reach session given the tokens
> and wall time the dossier used, with free follow-ups up to that budget, which
> separates the mechanism from the compute it spends. The aggregation is fixed
> before the first pass: the number of repositories, a win on at least a stated
> share of shapes, and no claim from a single repository. ... A benchmark result
> never rests on one dossier run: the six stored runs of one commit share 10 of
> 545 supported-claim clusters, so a single run is one draw. Each corpus
> repository gets at least two dossier runs and the win rule is applied to the
> weaker.

This addendum binds over `docs/polaris-generation/BENCHMARK-v4.md` (protocol
`polaris-benchmark-protocol/4`, SHA-256
`1b5d29ef3733a25f7091c7f07a06f9c09d4e8498d8f6503a359d9da97885693b`, frozen by
`docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`, SHA-256
`0fb0a498ce51cb3686a8403b152fa1fd95220048e680bdf4e55becbcf6e63b34`). It is an
experiment's procedure addendum, not a specification: it changes no adopted
requirement, binds no render or run, and modifies no file frozen by
`protocol-freeze-v3.json`, `protocol-freeze-v4-r5.json`, or
`tightening-schedule-freeze-v1.json`.

## Freeze commitment

This file and its pure evaluator and scorer,
`packages/polaris-dossier/src/benchmark-budget-aggregation.ts`, are frozen by
their SHA-256 digests in
`docs/evidence/syzygy-5dhm-113/budget-aggregation-freeze-v1.json` before the
first full corpus pass begins. The commit that adds that record is the freeze.
A change to either part is a new version with a new freeze record; results
scored under different freeze digests are never compared.

## Part 1: The `budget-matched` plain arm

The `budget-matched` plain arm separates the Polaris mechanism from the compute
it spends by running a plain session over the verified full-reach copy of a
public corpus repository with free follow-ups bounded strictly by the matched
dossier run's recorded token budget and wall-time span.

### Public corpus and full-reach alignment

1. **Public corpus only (fail-closed):** the arm runs ONLY on a verified,
   sealed public corpus entry (`visibility: "public"` in
   `docs/polaris-generation/dossier-corpus-v2.json`, checked by
   `checkPublicCorpusSubject`). Non-corpus, `private`, `synthetic` (such as
   `C14`), or unpinned repositories are refused.
2. **Full-reach copy required:** every `budget-matched` session record carries
   a verified `polaris-benchmark-full-reach-manifest/1` bound to the same
   subject repository and pinned commit, ensuring unchanged SEC-5 secret
   detector screening with no `.git` metadata.
3. **Explicit arm naming:** every `budget-matched` record and verdict stamps
   its arm explicitly as `'budget-matched'` and is never conflated with
   `'equal-reach'` or `'full-reach'`.

### Strict budget derivation from dossier `sessionUsage`

The arm's ceiling `(maxTokens, maxWallMs)` is derived strictly from the matched
dossier run's recorded `sessionUsage` (`polaris-dossier-session-usage/1`):

- `maxTokens` is `sessionUsage.total.tokens.total.value` (counted tokens:
  `input + output + cacheCreation + cacheRead`, `state: "counted"`).
- `maxWallMs` is `sessionUsage.total.spanMs.ms` (`state: "measured"`).
- **Fail-closed on Unknown or invalid figures (VIS-2):** if `sessionUsage` has
  `label: "Unknown"`, if `total.tokens.total` or any component token field is
  `unknown`, if `total.spanMs` is `unknown`, if either ceiling is missing, zero,
  negative, non-finite, non-integer, or unsafe, or if the four counted token
  fields disagree with `total.tokens.total.value`, derivation fails closed as
  `Unknown` and no `budget-matched` session may be admitted against that run.

### Turn-by-turn and cumulative budget enforcement

A `budget-matched` session consists of one initial turn (`turnIndex: 0`,
`kind: "initial"`) followed by zero or more free follow-up turns
(`turnIndex: 1, 2, ...`, `kind: "follow-up"`):

- Every turn must record positive safe-integer `tokens` and `wallMs`; zero,
  negative, `NaN`, infinite, fractional, or missing counters are refused.
- Before dispatching any next turn, `canDispatchNextTurn` refuses if cumulative
  tokens have reached `maxTokens`, if cumulative wall time has reached
  `maxWallMs`, or if an optional projected turn cost would exceed either
  ceiling.
- After each turn, `admitBudgetMatchedTurn` strictly refuses any turn whose
  cumulative tokens exceed `maxTokens` OR whose cumulative wall time exceeds
  `maxWallMs`.
- A completed `polaris-benchmark-budget-matched-record/1` is validated by
  replaying every turn from zero against the ceiling derived from
  `dossierSessionUsage` and verifying that `totals.tokens` and `totals.wallMs`
  equal the exact cumulative sums.

## Part 2: Corpus aggregation rule (frozen before the first pass)

The corpus aggregation rule is enforced deterministically by
`scoreCorpusAggregation` / `evaluateCorpusPass` in
`packages/polaris-dossier/src/benchmark-budget-aggregation.ts` using exact
integer/rational arithmetic (`BigInt` cross-multiplication, zero IEEE-754 float
drift).

### Scope and committed corpus binding

- Every aggregation binds to a sealed corpus document (validated with
  `corpusRefusals` and `corpusSeal`). For `docs/polaris-generation/dossier-corpus-v2.json`
  (format `polaris-dossier-corpus/2`, seal
  `69f579d00afa05db95a76a7d153408c1c74a504060927f2b6eab1c69b6d2a255`), the
  corpus holds 14 entries: 13 `public` entries (`C01`–`C13`, 13 distinct
  shapes) and 1 `synthetic` entry (`C14`, 1 shape).
- Default scope is `public-corpus` (the 13 public entries and 13 shapes in
  `dossier-corpus-v2.json`). `full-reach` and `budget-matched` refuse any
  scope containing a non-public entry.
- **No single-repository claim:** any scope with fewer than 2 repositories or
  fewer than 2 distinct repository shapes is refused outright and can never
  produce a corpus win.

### Per-repository multi-run weaker-run rule

- Every repository in scope MUST have at least **2 distinct dossier runs**
  (`minRunsPerRepository = 2`, matching `RUNS_PER_SUBJECT` in
  `benchmark-win-rule-v4.ts`).
- Duplicate run IDs for the same repository are refused so a single run cannot
  be duplicated to fabricate two runs.
- When a repository has 2 or more distinct runs, its outcome is determined by
  the **weaker** run via `subjectVerdict` (`loss` < `unresolved` < `win`, with
  artifact-alone comprehension, claim error rate, and run ID tie-breaking).
- When a repository has 0 runs (missing/unscored) or 1 run (a single draw), its
  repository outcome is `unresolved` — never silently dropped and never counted
  as a win (VIS-2).

### Shape grouping and exact rational threshold

- Scoped repositories are grouped by their corpus `shape` label.
- A shape's outcome is:
  - `loss` if any repository of that shape is `loss`;
  - else `unresolved` if any repository of that shape is `unresolved`;
  - else `win` (only when every repository of that shape is `win`).
- The required shape win share is fixed at **2/3** (`numerator = 2`,
  `denominator = 3`), matching `BENCHMARK.md` ("at least two thirds of the
  repository shapes in the corpus").
- Exact integer cross-multiplication decides the threshold with zero float
  drift: `shapesWon * 3 >= 2 * totalShapes`. On the 13 public shapes of
  `dossier-corpus-v2.json`, 8/13 (`24 < 26`) fails and 9/13 (`27 >= 26`) meets
  the threshold.

### Corpus verdict rules and strict input validation

- **Single opponent arm per aggregation:** every per-run verdict must carry the
  same `opponent` arm (`equal-reach`, `full-reach`, or `budget-matched`) and
  the same frozen `protocolSha256`. Mixed opponent arms, unknown repositories,
  or forged/inconsistent per-run verdicts (mismatched `terms`, `lost`, `open`,
  `against`, or `verdict`) are refused.
- **Zero truth losses:** if any run of any scoped repository loses on the
  `truth` dimension, the corpus verdict is `loss`.
- **Unreachable shape threshold:** if even turning every `unresolved` shape
  into a `win` cannot reach 2/3 (`(shapesWon + shapesUnresolved) * 3 < 2 * totalShapes`),
  the corpus verdict is `loss`.
- **Missing or open repositories (VIS-2):** if no `loss` condition holds, and
  any scoped repository has fewer than 2 runs OR has an `unresolved`/`unknown`
  truth term, the corpus verdict is `unresolved` (never `win`).
- **Corpus win:** `win` is produced ONLY when there are zero truth losses, zero
  missing/under-run repositories, zero open truth terms, and
  `shapesWon * 3 >= 2 * totalShapes`.
- Otherwise (no loss, all repositories have >=2 runs with passing truth, but
  `shapesWon * 3 < 2 * totalShapes` while `2/3` remains reachable via
  non-truth unresolved shapes), the corpus verdict is `unresolved`.
