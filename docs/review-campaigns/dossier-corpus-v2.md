# Dossier corpus v2 traits

## Patterns

- `syzygy-3efd-99/R-CORPUS-V2-.*-RAW\.md`

## What was under review

[Observed] The branch `agent/syzygy-3efd.99` at `e09a34f68` (syzygy-3efd.99): version 2 of the Polaris dossier corpus (`dossier-corpus-v2.json` under the generation docs), a new sealed corpus whose surveys record the `cli-entry` and `library-entry` traits of REQ-polaris-generation-034 version 2.69 beside `server-entry`, the format-2 reading in `packages/polaris-dossier/src/corpus.ts`, and agent adoption row A-367. The review establishes no adoption.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `REVISE` (`syzygy-3efd-99/R-CORPUS-V2-1-RAW.md:2`) with one blocking finding (1) and three notes (2 to 4). All four were repaired in one round at `9d22a5e93` and the row commit after it. Finding 1: A-367's link to the v2 file is pinned to commit `704ef37ac`, so the revert no longer breaks CG-1a, and the revert names both commits. Finding 2: the v2 file's unsealed `surveyNote` states that cli-entry never holds without server-entry, with a CLI-only entry as a v3 candidate (the seal is unchanged). Finding 3: `corpusRefusals` refuses a trait stratum that disagrees with its survey, for either format. Finding 4: survey keys come from the exported `TRAIT_OF` map in `shape-packs.ts`. Mutants for 3 and 4 are in `docs/evidence/syzygy-3efd-99/corpus-strata-mutation-2026-11-30.json`. None was overruled and no confirmation round was run (one non-gating review under D10).
