# Rank a repository's units by signals Syzygy can compute, with the formula printed

## Why

[Observed] Pursuit move R19 (`docs/pursuits/2026-11-21b-vision-pursuit.md`) asks Syzygy to rank units by signals it can compute: how many other units depend on a unit, its size, how many tests name it, and, where history is admitted, its churn, as a derived table with its formula printed. Coverage of a dossier is today measured against an inventory a session wrote; a ranking computed from the pinned tree alone is independent of every session. This is the move's first slice (syzygy-5dhm.77); advising when a top-ranked unit is cited nowhere, and the review page's top-ten coverage, are later slices. Churn is left out: no history is admitted.

## Change

[Inferred] Amend REQ-polaris-generation-034 in full. Each operator-agent render computes a `salience` member from what it already holds: the derived structure's top-level units and their file counts, the rendered revision's stored import facts, and the render's own test names. Rule `salience-rank` version 1 scores each unit as `4 × inbound + 1 × bits(files) + 2 × bits(tests)`, an Unknown term adding nothing and never counted as 0, and ranks by score with a stated tie-break. A reference page, `reference/salience.html`, prints the formula, says which terms are floors or Unknown, and lists every unit with its rank, score and inputs, each row's evidence giving the sum. The ranking is Inferred and says where the formula puts a unit, never that a unit matters. A render without the member, and every provider-mode render, is unchanged. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
