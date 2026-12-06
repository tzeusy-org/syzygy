# Dossier blob sessions for the remaining single-blob readers

## Patterns

- `syzygy-5dhm-141/R-BLOB-SESSIONS-.*-RAW\.md`

## What was under review

[Observed] The performance refactor of bead syzygy-5dhm.141: the render's manifest facts, test names and changelog timeline, and the check's manifest, import, test-name, reference-table and harvest readers, moved onto `openBlobSession` sessions (`packages/polaris-dossier/src/body-reads.ts`, `render.ts`, `check.ts`), with its tests and the evidence under `docs/evidence/syzygy-5dhm-141/`, bound by the commit range in the raw's head. No specification changes; the review establishes no adoption.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm-141/R-BLOB-SESSIONS-1-RAW.md:2`, the copy the reviewer sent by message; its final handback, retained beside it as `syzygy-5dhm-141/R-BLOB-SESSIONS-1-HANDBACK-RAW.md:2`, carries the same verdict and findings and differs only by one sentence noting that copy) with one should-fix (finding 1) and five notes (2 to 6). All six were repaired on the branch: error-path close tests in `body-reads.test.ts` and `check.test.ts` with mutants M16 to M18 in the harness (1), the sequential-read sentence on `BodyReads.read` (2), the bound helper renamed `openBoundBodyReads` so it no longer shares the render wrapper's name (3), a comment on why the render's manifest facts keep their own session (4), the `deriveCheckBodyFacts` comment naming who omits `read` (5) and the timing record's `before.reads` saying what the before check timing ran (6). None was overruled and no confirmation round was run (one non-gating review under D10); no review has read the repaired bytes.
