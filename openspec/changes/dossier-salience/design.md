# Design

## Why these three signals, and no churn

[Inferred] R19 names dependency count, size, tests and, where history is admitted, churn. Each of the first three is already computed from the pinned tree by an earlier version, so the ranking adds no read: the derived structure gives rule `top-level-unit`'s file count per unit from paths alone; the rendered revision's check record holds the `importFacts` member (version 2.39), whose `edge` facts join two units; and the render derives its own test names (version 2.42). No version admits history, so churn is not a term; a later version that admits it adds a term and a rule version.

## Why top-level units

[Inferred] The derived structure, the test-names page and the rough-edges page all place files by rule `top-level-unit`, the first path segment, which works on any codebase whatever its build system. Import facts name units by their `package.json` paths; the ranking reads each such path's first segment, so a nested package counts toward its top-level unit, and an import between two packages under one top-level unit counts nowhere. Inbound counts distinct importing units, not facts, so a unit imported from many files of one other unit is not inflated.

## Why this formula

[Inferred] The weights are a judgment, stated so any reader can disagree with it in the open. Inbound is linear and weighted 4 because a unit other units import is load-bearing for them. Files and tests enter by their number of binary digits, so a unit ten times larger gains about three or four points, not ten times the score: size and test volume separate small from large without letting one huge directory outrank everything imported. Tests weigh 2 because a named test is a maintainer's statement of what behaviour matters. Every term is an integer, so the score and its order are exact and the same inputs give the same bytes; the tie-break (inbound, then files, then name by code unit) makes the order total.

## Why Unknown is never 0, and why inbound is always a floor today

[Observed] VIS-2: no evidence yields Unknown, never zero. Where the check record holds no usable import facts, or the test names are Unknown, every unit's value for that term is null, shown as `Unknown`, and adds nothing to any score, and the page says so in a `Not established.` sentence. A term is `partial` where its counts are floors. [Observed] The import facts read TypeScript alone and name Python `unevaluated` (version 2.39), so at this version the inbound term is always `partial`: a Python unit imported by another is counted 0 and the page says that a unit counted 0 may still be imported. [Inferred] Ranking with a floor is still useful, provided the floor is printed beside the table; that is why each term carries its state in the member and on the page.

## Why Inferred, and what a rank does not say

[Inferred] A rank is the output of a formula a person chose over counts Syzygy computed. The counts are exact, but what they mean for importance is not read from the bytes, so every row is Inferred, and the page says a rank never says that a unit matters or does not. Using the ranking to advise on what a dossier leaves uncited is a later slice of R19.

## Why render-only and pure

[Inferred] As with the test names and rough edges, the member is computed at render only, from inputs the render already holds: it reads no blob, calls no model and fetches nothing (the no-egress sweep in `packages/polaris-dossier/src/cli.test.ts` covers `salience.ts`). Check writes none, and the brief says nothing of salience.
