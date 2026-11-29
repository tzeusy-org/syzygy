# Reading depth code review 1: dispositions

Review: `R51-CODE-REVIEW-RAW.md` in this directory, verdict `CONFIRM WITH EXCEPTIONS` (line 2), over `f6f8bbad7`, with no blocking finding and seven notes. One round; no confirmation review follows (D10).
The repairs are in `baab2ee5d` and `db7ecb31e` on `agent/syzygy-3efd.51`. The mutation record for them is `docs/evidence/syzygy-3efd-51/reading-depth-mutation-r3-2026-11-29.json`, run at `db7ecb31e`.

## 1. Note: a worth-knowing block is unwrapped, pinned by no test

Repaired. The `callout` fixture variant names `p1` as the worth-knowing block. The test "never wraps a block the worth-knowing callout renders, and counts the section as before (N1)" asserts that `p1` sits in no wrapper, that the next block is at depth 2 and that the counts are unchanged. The round 3 mutant `site-callout-wrapped`, the reviewer's M4, is killed.

## 2. Note: notice promotion is tested only for an omitted figure

Repaired. The `notices` variant adds an unresolved figure `fu` and a figure `fd` homed on the omitted deep dive `gone`. The test "promotes an unresolved figure's notice to 1 and keeps a produced figure homed on a dive with no page at 2 (N2)" pins both depths as literals. The mutant `site-notice-omitted-only`, the reviewer's M1, is killed.

## 3. Note: a later figure that draws a shared Unknown element stays at 2

Repaired, in the code. A figure is also promoted when its drawing marks a node, an edge or an edge's label Unknown: `<g class="node unknown">`, `edge unknown` or `edge-text unknown`. No ledger row changes.

- The `shared` variant draws model element `m` in views `f1` and `f4`. The test "promotes a later figure that draws a shared Unknown element, whose list item there carries no marking (N3)" pins `f4` at depth 1.
- Round 3 kills three mutants of the rule:
  - `site-drawn-unknown-ignored`;
  - `site-drawn-edge-only`;
  - the first run's survivor `site-drawn-unknown-blocks-too`. After that run the test was simplified to read any part, since only a figure draws.

## 4. Note: a glossary term's pop-up carries `data-epistemic`

Answered, and pinned by a test. The code needed no change.

- An Unknown glossary entry renders no pop-up: the term links nothing. So no block can be promoted by a term's Unknown.
- An Inferred or Observed entry's pop-up carries its own marking, which is never `unknown`.
- The test "promotes no block for a glossary term it uses: an Inferred entry's pop-up is no Unknown, and an Unknown entry links nothing (N4)" pins both cases. The `term` variant uses `glossary/mystery` in `p2` and again in `p7`, and the mutant `site-term-pop-promotes` is killed.
- An exclusion of `.term-pop` would have been dead code, so none was added.

## 5. Note: a withheld non-normative block stays at its place

Repaired, in the code. A non-normative block that a secret detector matched is promoted to depth 1, so it matches the brief's "so does anything Syzygy withholds". A non-normative block the detector did not match keeps its place's depth.

- The `framing` variant has `p2`, matched, and `p8`, not matched.
- The test "promotes a non-normative block a secret detector matched, which renders Syzygy's withheld words, and no other (N5)" pins `p2` at 1 and `p8` at 2.
- Round 3 kills `site-framing-ignored` and the first run's survivor `site-framing-every-non-normative`.
- Residual, stated in the PR body: the ledger's `depths` reads the draft's labels, not screening. A withheld framing block or a withheld item is therefore counted at its place's depth there, though the page shows it at 1.

## 6. Note: depth inclusion was checked by counts

Repaired. `depth.browser.test.ts` now collects the indexes of displayed `main *` elements at each depth and asserts that each set includes the set before it and holds more.

- The `.depth-state` sentences are left out of the sets. Each depth shows its own state sentence and hides the others, so they are not part of the inclusion the spec states.

## 7. Note: the mutation record predates the reviewed head

Repaired. Mutation round 3 ran at `db7ecb31e`, the repaired head, over the eleven subject files whose digests the record stores.

- It ran 55 mutants: the earlier fragments re-anchored to `holdsUnknown(markup)`, plus seven new ones.
- 54 were killed, all of them by an assertion.
- One, `site-switch-after-legend`, survived and is recorded as equivalent. The reading legend's evidence-view span stands immediately before its first `<ul>`, so both insertion points give the same bytes.
- An earlier run at `baab2ee5d` left two survivors, both repaired in `db7ecb31e` as items 3 and 5 say. Its record was overwritten by the rerun, and the record kept is the one at `db7ecb31e`.
