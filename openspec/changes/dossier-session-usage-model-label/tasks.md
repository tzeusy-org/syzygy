# Verify per-session closed model agreement in sessionUsage

- [x] Reconcile the REQ-033 block against its 2.95 predecessor, and verify the three scenario additions and the 30 unchanged inherited scenarios.
- [x] Verify `all-on-declared-model`, `some-differ` (main, subagent, multi-line), ignored `<synthetic>` notices, and all five fixed Unknown reasons (`no-declared-model`, `declared-model-unreadable`, `no-responses`, `response-without-model`, `session-unknown`).
- [x] Confirm no declared or transcript model string appears in `sessionUsage`, `costLine`, `status`'s cost line or the review-status cost item, and no transcript model string appears anywhere in rendered HTML or status output.
- [x] Confirm pre-version-2.103 records remain accepted by `status` and `cost-ledger` while mixed and malformed shapes are refused.
- [x] Run the pinned provider golden and the repository governance and reconciliation checks.
