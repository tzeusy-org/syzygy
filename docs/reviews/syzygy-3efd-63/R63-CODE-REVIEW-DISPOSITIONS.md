# State figures code review 1: dispositions

Review: `R63-CODE-REVIEW-RAW.md` in this directory, verdict `CONFIRM WITH EXCEPTIONS` (line 2), over `ed16a3661`, with no blocking finding and seven notes. One round; no confirmation review follows (D10).
The repairs are in `c21a46286` on `agent/syzygy-3efd.63`, after the merges of `agent/syzygy-3efd.54` at `adc29d3a6` (`7c75fe129`) and of main at `d5386d622`. The mutation record for them is `docs/evidence/syzygy-3efd-63/state-figure-mutation-r3-2026-11-29.json`, run at `c21a46286`: 8 mutants, 8 killed, each by an assertion.

## 1. Note: a skip from a state before its step survives `b >= a + 1`

Repaired. `state-layout.test.ts` "gives a skip from a state that has not yet stepped a lane, and leaves that state its step" lays out states a, b, c with [a→c, a→b, b→c] and expects a→c on lane 0 at x = 224 (`M 200 44 L 224 44 L 224 268 L 200 268`, badge (224, 156)), and a→b and b→c as steps; W = 484, H = 312, key at 244, worked by hand from the 2.67 constants. Round 3 kills `dl-skip-as-step`, the reviewer's mutant.

## 2. Note: the member field-version findings are pinned only on a state diagram

Repaired. "in a v22 draft, reports field-version at a graph diagram's `transitions` too, whatever its kind" checks a v22 `flow` diagram carrying `transitions` and expects exactly one finding under that path, the `field-version` finding with the detail `` the diagram "map": `transitions` needs draft schema polaris-dossier-local-draft-v23 ``. Round 3 kills `sf-members-state-only`, the reviewer's mutant.

## 3. Note: a v23 draft with no state figure is not compared with v22

Repaired. "checks and renders a v23 draft with no state figure as the same draft in schema v22, every file" compares the sequence draft's findings and every rendered file in the two schemas: equal findings, the same file set, and no file differs.

## 4. Note: a label matched by a secret detector is not pinned

Repaired. "withholds a state's and a transition's label that a secret detector matches, keeping each one's marking" puts a GitHub-token-shaped sentinel in the `done` state's label and the `t4` transition's label, and asserts no rendered file and no `machine.json` holds it, the box shows the withheld words, and the phone form's head and item for `t4` read the withheld words with the item still `inferred`. Round 3 kills `rd-state-label-unscreened` and `rd-transition-label-unscreened`, which bypass the screened label for each.

## 5. Note: no mutation record is bound to the final `brief.ts`

Repaired. Round 3 re-runs the four `br-*` mutants at `c21a46286`, whose `brief.ts` carries the errata 2.68 paragraph, together with the mutants of notes 1, 2 and 4: all eight killed. Rounds 1 and 2 are not edited; their `ranAt` and subjects stay true for the bytes they ran on.

## 6. Note: .63 forks from `0b42150e9`, not the .54 head with R54 B1 and B2

Repaired by merge, not rebase. `7c75fe129` merges `agent/syzygy-3efd.54` at `adc29d3a6` (R54 B1 and B2 in `check-derive.ts` and `review-packet.ts` auto-merge; `cli.test.ts`'s sources list resolves to the sorted union), and main at `d5386d622` follows. On the combined tree every state figure test passes. The 2.66 byte-identity digests were bound to `0b42150e9`'s pages; on this tree top-unit coverage 2.84 (from main) moves `machine.json`, `review.html`, `size-report.html` and `size-report.json` of both drafts, so they are recaptured with the same harness on `adc29d3a6` merged with `d5386d622` (the 2.66 code as it composes with main), twice, the same bytes both times. The test's comment names that capture and its first one.

## 7. Note: the brief golden test's title understates its swaps

Repaired. The title now also names the running-example and state paragraphs and the readability heading and rule 2.
