# R-FIRST-SCREEN-1 — syzygy-5dhm.76 first-screen rating and recall
Reviewed commit: 60a266ddabe15da4b1f1421e51ec2909334a4748
Verdict: CONFIRM WITH EXCEPTIONS
Scope: `git diff 60a266dda~1 60a266dda`

Reviewed in fresh context against bead syzygy-5dhm.17 "What", the slice 1
requirements (syzygy-5dhm.76) and its three acceptance criteria. Files:
`docs/polaris-generation/FIRST-SCREEN-RATING-PROTOCOL.md`,
`packages/polaris-dossier/src/first-screen-rating.ts`,
`packages/polaris-dossier/src/first-screen-rating.test.ts`,
`scripts/score_first_screen_ratings.mjs`,
`packages/polaris-dossier/src/cli.test.ts` (one literal).

## What holds

- [Observed] `npx vitest run packages/polaris-dossier/src/first-screen-rating.test.ts`
  (TMPDIR=/home/orca/.tmp/w76) at this commit: 1 file, 19 tests, 19 passed.
- [Observed] Acceptance criterion 3: `git diff --quiet 60a266dda~1 60a266dda --
  apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts`
  exits 0; the diff stat names five files and that test is not one of them.
- [Observed] Acceptance criterion 1: each response carries `session.id`,
  `reader` and `model` and names one subject; a subject names its first-screen
  (and optional full-page) screenshot by SHA-256 (`first-screen-rating.ts:35-59`).
  A session id appearing twice is refused (`:162`).
- [Observed] Acceptance criterion 2, within the score: a model group carries
  `epistemic: 'Inferred'` and its recall and ratings sit inside that group
  (`:288`); model and human responses are never pooled (`:311-312`).
- [Observed] Unknown, never zero (VIS-2): a group with no response is
  `{state:'unknown', reason}` (`:273`); a group whose every response has
  `recall: null` gives recall Unknown (`:277-278`); a record with no response
  is `unknown` as a whole (`:315-316`). Thesis and Pole denominators cannot be
  zero because empty lists are refused (`:116`, `:118`), so no division by zero
  reaches a mean. `partsOnKey` is `null` (not 0) when no reader named a part
  (`:283`), as the protocol says (protocol:128-129).
- [Observed] Medians and means: the median sorts numerically (`:267`, numeric
  comparator), takes the middle two for an even count (`:223`, tested at
  test:105-108); means round to three places; the hand-checked fixture values
  (3.667, 0.333, 0.25, 0.667) agree with the fixtures.
- [Observed] Recall overlap matches the protocol text (protocol:109-117 vs
  `:190-214`): NFKC, lower-case, split at non-letter/non-digit, term recalled
  when every word is in the answer's word set; a Pole by name or alias.
- [Observed] Determinism: pure functions, no clock, no randomness, no I/O in
  the module; output key order fixed by object literals; subject order is the
  record's. The byte-stability test is weak (same input twice) but the code
  has no nondeterministic input.
- [Observed] No LLM grading: the module and script import only `@syzygy/support`
  and `node:` modules; the script hashes and scores.
- [Observed] Screenshots named only by digest: `firstScreen`/`fullPage` must
  match `^[0-9a-f]{64}$` (`:138-139`), any extra subject member is refused
  (`:129`, tested with `label: 'Syzygy'`), and a digest named twice is refused.
- [Observed] The new source is inside the package build (`tsconfig.json`
  includes `src`, excludes only tests and the listed testkits), so
  `dist/first-screen-rating.js`, which the script loads, is emitted by
  `npm run build`. The `cli.test.ts` literal adds `first-screen-rating.ts` in
  sorted position and nothing else.
- [Observed] No spec change: nothing under `openspec/**` or `.syzygy/**` is
  touched.

## Findings

F1 (non-blocking) — The score turns a failed calibration into `calibrated`
and drops the outcome. [Observed] `first-screen-rating.ts:285` counts a check
as run when it is `agrees` *or* `disagrees`, and `:291` then reports only
`calibrated`/`uncalibrated`; the per-response `agrees`/`disagrees` values
never reach the score (test:98-103 asserts `calibrated` for
`ownerSpecimen: 'agrees', humanPanel: 'disagrees'`). [Inferred] A reader of
the score sees a model group labelled `calibrated` whose ratings the human
panel contradicted, with no way to tell from the score. The binding text asks
that model ratings be calibrated against two references; reporting the
agree/disagree counts per check (or a third state) would keep the result
visible. The protocol (protocol:140-142) describes the same rule, so code and
doc agree; the gap is in what the score shows.

F2 (non-blocking) — The protocol's leakage claim is stronger than the record
enforces, and its own example contradicts it. [Observed] protocol:57-59 says
"A path, a title or a project name never enters the record, because a record
is read beside the responses and a label there could leak into a later
session's prompt." But subject and answer-key ids are free lower-case names
(`:69`, `:113`, `:134`): the test fixture's answer key id is `syzygy` (the
project name, test:12), the protocol example's subject id is `dossier-1`
(protocol:153, the arm), the record carries `arm` itself (`:136`), and the
answer key necessarily holds the thesis terms and Pole names. Session ids are
any non-blank text (`:159`). [Inferred] No code path sends the record to a
reader, so the actual blinding rests on the administrator rule
(protocol:28-30), not on the record. Either state that the record is never
shown to a reader (it cannot be, since it holds the answer key) or constrain
ids; as written the rationale is false.

F3 (non-blocking) — Relative scoring against the reference arm is not
addressed. [Observed] The binding text says "the dossier is scored relative
to them, not on an absolute scale"; the score gives absolute per-subject
medians, means and recall fractions (`:305-314`) and neither the protocol nor
the module says these figures are not the measure or which slice computes the
dossier-to-reference comparison. protocol:44-45 defers the other arms to slice
2 but not the relative comparison. [Inferred] A reader of a slice-1 score
could take the absolute figures as the verdict. A sentence naming where the
relative score lands would close it.

F4 (non-blocking) — The session order departs from the binding text without
saying so. [Observed] The binding text reads "Each rates trust and clarity
... then answers two recall questions after ten seconds of the first screen";
the protocol runs recall first and ratings second (protocol:72-96).
[Inferred] The reorder is defensible (ratings show the full page, which would
contaminate recall), but it is an undisclosed deviation from the task's text;
one sentence giving the reason would make it a recorded choice.

F5 (non-blocking) — Pole recall and parts-on-key read the parts answer by
different rules. [Observed] `scoreRecall` matches a Pole against the union of
all parts' words (`:209`, `:212`) but `partsOnKey` against each part alone
(`:213`). A multi-word Pole name (e.g. "control plane") is recalled when
"control" is one part and "plane" another, while neither part counts as on
the key. The protocol (protocol:114-117) states each rule separately, so code
and doc agree. [Inferred] Matching Poles per part as well would make the two
figures consistent and avoid crediting a Pole the reader never named as one
part.

F6 (non-blocking) — Some refusals are weaker than their messages.
[Observed] (a) A reason must be "one sentence" by its refusal message and
protocol:95-96, but only one line and length are checked (`:83`); "One. Two."
passes. (b) A Pole name or alias, or a thesis term, with no letter or digit
(e.g. `"—"`) passes `isText` but has an empty word set and can never be
recalled (`:193`), silently lowering a denominator-bearing score; duplicate
Pole names within a key are not refused and double-count. (c) A human
exposure must be exactly `10000` ms (`:93`), so the field records the
protocol constant, not a measured exposure; a timer reading 10012 is refused.
None changes a valid record's score.

F7 (non-blocking) — The command wrapper is untested and adds a strict decoder
inline. [Observed] `scripts/score_first_screen_ratings.mjs` has no test of
its exit codes (0 measured/unknown, 1 refused, 2 error) or of `--digest`.
It loads `dist/` (`scripts/score_first_screen_ratings.mjs:19`, `SCORER`), so a stale
build scores with stale rules; the protocol says to build first
(protocol:168-171). It constructs `new TextDecoder('utf-8', { fatal: true })`
inline rather than the shared `decodeUtf8` from `@syzygy/support`, adding a
site to the inline-decoder population AGENTS.md says is pending conversion.
