# Design

## Advice, never a gate

[Inferred] R19 says the coverage "never forces prose". The advice joins the other advice members on check's report (`readerAdvice`, `inventoryCoverageAdvice`, `questionKindAdvice`): never a finding, the outcome, the exit code or the stored check record. The rendered count is Inferred, as the ranking it reads is.

## What covers a unit

[Inferred] A unit is covered where the reading content, what a reader is shown, cites a file under it: the introduction, the sections (a Pole covers what its sections cite; a Pole carries no citation of its own), the diagrams, the deep dives and the task routes. These are the parts version 2.12's inventory coverage reads, less the open questions: an open question about a unit is not coverage of it. [Observed] Version 2.66's running example names its steps by the identities of section paragraphs, and its analogies sit in section and deep-dive paragraphs, so their citations are read where those paragraphs are; the `example` member itself cites nothing. The understanding record, the discovery account, the clarifications and the omission record are the author's ledger. [Observed] The draft schema at this version has no member called an atlas card, so R19's third place is read as nothing; a later schema that adds one adds it to the reading parts in a new rule version.

## How the author declines

[Inferred] R19 lets the author decline a unit with a reason. The draft already has a place for exactly that: `discovery.excluded` and `discovery.deferred`, each a `{path, reason}` the Discovery page renders as the agent's own reasons. A unit named there, `name` or `name/`, with a reason that is not blank, is declined, and check does not advise it again. This adds no schema member and no brief paragraph, so no draft version moves; the alternative, a new draft member, would have needed a schema and brief version beside two others in flight. The decline's reason is shown where the draft's discovery reasons already are, on the Discovery page, and the review page names only which list declined the unit.

## Unknown is never covered

[Observed] VIS-2: no evidence yields Unknown. A top unit whose three terms the ranking could not measure (all null) is `unknown`, whatever the draft cites, and counts as neither covered nor uncovered; where the ranking itself is Unknown the advice and the page item are Unknown with the reason, never a count of zero. [Inferred] Where a term is partial or Unknown a unit may rank lower than its full measure would put it, so the page says so beside the count, and where the structure does not list some directories it says how many the ranking could not place.

## Check's ranking and the render's

[Inferred] Check computes the ranking from what that check derived: the tree it listed (each count Observed at that check), the import facts it derived, and test names it derives by the render's own rules from the same tree. The render computes its own from the derived structure as the currency policy lets it hold it. Where the render holds a count as Unknown that check Observed, the two rankings may differ, and each states the coverage over its own. Check reads the candidate test files that the render reads, one file per call through a pinned reader whose object bound is 1 MiB; it reads nothing the render does not.
