# Design — newcomer reader probe (version 2.82)

## D1. Version and predecessor

- [Observed] The predecessor is REQ-polaris-generation-035 as the dossier review reports amendment 2.97 states it (row A-392, tag `polaris-dossier-review-reports-v2.97`), the newest effective REQ-035 on main when this change was drafted.
- [Observed] 2.89 was asked for and is taken (`polaris-dossier-overview-architecture-v2.89`). The coordinator assigned 2.82, from a block A-361's note had reserved and the coordinator reassigned. The change was drafted and reviewed as 2.98 and renumbered after its review; the version is recorded in the adoption row.

## D2. A third review kind, not a new mechanism

The probe reuses the review session's machinery: the session prompt, the launch-form record, `review-check`, the frozen answers, the check record and the screen. Only the packet, the answer schema and its validation are new (`packages/polaris-dossier/src/newcomer-probe.ts`). The packet is built from the same view the rendered-design packet uses, the site outside the review-status region, but it keeps only the reading pages. The machine view would hand the reader the run's own claims and labels, and the account and report pages the author's own understanding record and the reviews: a reader given them could restate the author rather than learn the project (review finding 1). The source pages stay: they are part of what a newcomer reads, and they quote admitted clone text, which the packet says.

A newcomer never waits and is never delivered a later round, and its identifier must differ from every session of the run that has seen the project (review findings 3 and 7).

## D3. Page locations are section identifiers

A citation names a page path and the identifier of a section element on that page, as `scanDossierPage` finds them. Validation can check this mechanically against the packet, so an answer that counts always points at somewhere real.

## D4. Ungraded and advisory in this slice

The bead's full review (2026-11-09) warned that grading against the understanding record would measure self-consistency, not comprehension. Grading belongs against fidelity-confirmed claims and the inventory, with a named grader. That grader, and the rule for how a failed probe affects readiness, need their own shaping, so this version grades nothing: every grade is Unknown, `not-graded`. A reader's "cannot answer" is a result and is shown as Unknown with the reader's reason, never as zero.

## D5. Rendered bytes

Every render's region gains one summary line and, on the review page, seven question lines, so every page's bytes change inside the region and nowhere else. The design packet excludes the region, so no design verdict is retired by it. The golden digests pinned by the dossier tests move. Each move was checked to fall inside the region (the comparison record is under `docs/evidence/syzygy-fnry-7/`). The provider-mode golden does not move.
