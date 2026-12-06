# Design — per-session closed model agreement in sessionUsage (version 2.103)

## D1. Version and predecessor

- [Observed] The predecessor for REQ-polaris-generation-033 is its complete effective text in the ordinary-close cost ledger amendment, version 2.95 (row A-390, tag `polaris-dossier-ordinary-close-cost-ledger-v2.95`), which carries the version 2.45 `sessionUsage` contract and its 30 inherited scenarios.
- [Observed] Version 2.103 (`polaris-dossier-session-usage-model-label-v2.103`) composes over the current effective composition (version 2.101, row A-415); version 2.102 is reserved for a parallel REQ-034 amendment.

## D2. Closed vocabulary and SEC-5 boundary

- `sessionUsage` admits only numbers, closed labels and fixed reasons (REQ-polaris-generation-033 v2.45, SEC-5).
- `readDeclaredModel(run)` reads `run.json` under the version 2.18 reader rule (`readBoundedText` under 65,536 bytes, non-blocking, regular files only) and validates it through `readRunRecord`. The declared model string is kept transient in memory solely for exact equality comparison against non-synthetic assistant `message.model` strings and is never copied into `Tally`, `RoleUsage`, `SessionUsage`, `costLine`, `status`'s cost line, or the review-status cost item in rendered HTML; no transcript model string appears anywhere in rendered HTML or status output (`run.json`'s existing declared-model disclosure in `status` configuration and rendered pages under paragraph 8 remains unchanged).
- Each `Inferred` `RoleUsage` carries `model: RoleModelAgreement`:
  - `{ state: 'all-on-declared-model' }`
  - `{ state: 'some-differ' }`
  - `{ state: 'unknown', why: 'no-declared-model' | 'declared-model-unreadable' | 'no-responses' | 'response-without-model' }`
- `sessionUsage.total` carries `model: TotalModelAgreement`, adding `'session-unknown'` when any role row is `Unknown`.
- An `Unknown` role row carries no `model` member.

## D3. VIS-2 precedence and backwards compatibility

- Precedence on an `Inferred` role row: missing/unreadable `run.json` (`no-declared-model` / `declared-model-unreadable`), then zero counted non-synthetic responses (`no-responses`), then any counted non-synthetic assistant line lacking a nonempty string `message.model` (`response-without-model`), then any differing model (`some-differ`), else `all-on-declared-model`. `<synthetic>` assistant notices are ignored as before.
- `isSessionUsage` accepts both version 2.103 records (`model` present on `total` and every `Inferred` role row) and pre-version-2.103 records (`model` absent on `total` and every `Inferred` role row), and refuses mixed shapes, extra keys, free-text strings, unknown states/reasons, `session-unknown` on a role row, and `model` on an `Unknown` role row.
- `costLine`, rendered pages and provider mode are unchanged.
