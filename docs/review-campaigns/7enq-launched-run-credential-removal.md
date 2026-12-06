# Launched-run credential removal

## Patterns

- `syzygy-7enq/01-REVIEW-RAW\.md`

## What was under review

[Observed] The removal of each launched dossier run role home's agent-credential copy when the run's sessions end, and the black-box test of the benchmark session runner (`syzygy-7enq`), at commit `36e819b8c`.

## Last verdict of record, and where the findings landed

[Observed] The one fresh-context review returned `CONFIRM WITH EXCEPTIONS` (`syzygy-7enq/01-REVIEW-RAW.md:2`). The repair commit answers findings 2, 3, 4 and 6 in code and tests; finding 1 is met by merging the runner from main before the push; findings 5 and 4's unobserved-kill residual are stated in `agent-credential.ts`; finding 8 is reported for a separate bead; finding 9 is answered by an `AGENT-ADOPTIONS.md` row and no specification amendment. No confirmation round was run (D10).
