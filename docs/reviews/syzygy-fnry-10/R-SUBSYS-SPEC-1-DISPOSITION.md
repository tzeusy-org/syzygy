# Disposition: R-SUBSYS-SPEC-1 (syzygy-fnry.10 subsystem exploration spec)

Raw: `R-SUBSYS-SPEC-1-RAW.md` in this directory, retained verbatim (CC-REV-6).
The raw's verdict, copied from its line 2: `Verdict: REVISE`. It reviewed
commit `2fcbbf9f7d94781ca13c2a6d1662f42ef3ec670e`, spec sha256
`4249e43fcd71cbbccf0da389920b094ba49d477e89ec22e65a782cc666566fc8`.

The repair changes the spec's bytes. The digest at the repair commit is
printed by `python3 docs/evidence/syzygy-fnry-10/build_spec.py --check` and
pinned in `scripts/check_spec_reconciliation.py` (`SUBEXP_SUBJECTS`); the
adoption row pins that commit. Under D10 a review is one round and gates
nothing: no confirmation round is dispatched to chase a bare CONFIRM.

Finding numbers are the raw's.

| # | Class | Disposition |
| --- | --- | --- |
| 1 | blocking | Repaired. Check reads `cards`, then `deferred`, each in array order. The first entry naming a subsystem decides it. A `subsystem-unknown` or `subsystem-duplicate` entry takes part in no other subsystem rule and counts in no figure, so a carded subsystem's duplicate deferral raises no order finding (stated, and in scenario 5). The receipt counts subsystems by first naming entry, so `carded + deferred + uncovered = subsystems`. The scenario now puts `subsystem-9` in `deferred` with counts that sum. Code: `subsystem-coverage.ts`; tests in `subsystem-coverage.test.ts`. |
| 2 | blocking | Repaired, stricter than the precedent, so no owner question arises. A directory names a subsystem only where no detector matches it or a leading directory, as a path and as text (`secretPathOf`). It must also hold at least one admitted regular blob: the screen admits its path (no denied path, no detector match, a content class admits it) and no detector matches it or its leading directories. Every other directory is counted in `leftOut` and named nowhere, at both bases. The screen has no undecided outcome: an unloadable screen refuses check at its screen stage, so no partition is written. Code: `admittedDirectories` in `subsystem-partition.ts`; design D4a. |
| 3 | note | Repaired. Scenario 5 names `subsystem-4` (`libs/web`). |
| 4 | note | Repaired. The body states the 2/500 directory and 2000/2001 blob edges, and which blobs count: every blob entry, screened or not, never a gitlink. Only admitted directories count toward 2 to 500, with the reason. Each edge is tested with literals. |
| 5 | note | Repaired. The render reads check's member from the rendered revision's record under the record read bound and a closed form, and re-screens each path against its own listing. A member that is absent, Unknown, malformed or withheld, or that the draft does not match, makes the partition Unknown. The page is still published in an Unknown form listing every card, so no card in the fidelity packet goes unrendered. Code: `subsystem-record.ts`. |
| 6 | note | Repaired. A bounded record carries neither member. The report gives the Unknown form, why `the check record was written in its bounded form`, and a null receipt, and the revision does not pass. |
| 7 | note | Repaired. Under an Unknown partition, check raises no coverage finding and the receipt is null. The revision may pass, but its coverage reads Unknown wherever shown, never complete. |
| 8 | note | Repaired. The brief now says which subsystems to give up (the least central first) and that the order of entries within either list is free. |
| 9 | note | Repaired. The brief and the skill tell the author to name its own model explicitly when it starts a scout. A v31 render's appendix carries one run disclosure: Syzygy did not observe scouts, and their model and tool are Inferred. |
| 10 | note | Repaired. Check takes the edges from the `importFacts` member it derives in memory, so no record or `edges` list is read. The relation-witness sentence stays true, and no malformed member can reach the rule. The render reads no edge for this rule. An edge ending under a left-out directory is not counted. |
| 11 | note | Recorded. Design D7 states the choice: an automatic page route on the retained quantitative-figures form, not the lean form, under A-384. The adoption row is to restate it. |
| 12 | note | Open for the lead. Neither the adoption row nor the tag exists yet; both are added at adoption, pinning the repair commit. |
