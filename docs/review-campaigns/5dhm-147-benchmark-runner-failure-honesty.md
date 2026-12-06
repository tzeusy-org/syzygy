# Polaris benchmark v4 session runner: failed-turn honesty

## Patterns

- `syzygy-5dhm\.147/01-REVIEW-RAW\.md`

## What was under review

[Observed] The version 4 benchmark session runner's failure path (`scripts/benchmark_session_v4.mjs`), its integration test (`packages/polaris-dossier/src/benchmark-session-v4-runner.test.ts`), the protocol's freeze-exception sentence and "Freeze history" edits, and the republished third-freeze rule-6 record (`syzygy-5dhm.147`), at commit `5ca6ff6ea`, before the fifth freeze.

## Last verdict of record, and where the findings landed

[Observed] The one fresh-context review returned `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm.147/01-REVIEW-RAW.md:3`). All nine findings were repaired before the fifth freeze (`docs/evidence/syzygy-5dhm-147/protocol-freeze-v4-r5.json`), in commits `1f4821a46` and `f96715d84`: the usage-limit wording (1), the mutant record (2), the adoption row for the freeze exception (3), timeout only on `ETIMEDOUT` (4), gram screening of raw, JSON-escaped and percent-encoded credential forms (5), a stdout tail (6), labels and a re-checkable calibration record (7), sandbox wording (8), and the missing test cases (9). No confirmation round was run (D10).
