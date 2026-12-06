# Mutation pass notes (syzygy-fnry.10)

- Records:
  - `mutation-2026-12-06.json` is the 60-mutant pass at `29ac5870a`: 54 killed.
  - `mutation-2026-12-06-survivors.json` reruns its six survivors at `b98898c16`, after tests were added for four of them: 4 killed.
- A kill counts only when a named vitest file reports at least one failed test.
- Two mutants survive. Both are judged equivalent [Inferred], so no test can tell the mutant from the original:
  - **M17.** It drops `partition.ranking === 'derived'` from the deferral-order guard in `subsystem-coverage.ts`.
    - Where the ranking is `unknown`, every centrality is null.
    - The comparison `null > least` is false for every number, so no order finding arises either way.
  - **M38.** It drops the directory's own detector test from `admittedDirectories` in `subsystem-partition.ts`.
    - A directory enters `holding` only through a file that passes `secretOrUnder` over its whole path.
    - That test already reads the directory and each of its leading directories with the same `isSecretPath`.
    - So no directory in `holding` can match.
    - The line stays as defence in depth and to keep the code beside the spec's words.
