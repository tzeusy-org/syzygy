# Persist the cost-ledger row when a dossier closes

[Observed] PR #1129 supplies an offline report over closed Execution Records. Ordinary close already retains the bounded step measures and the session-usage reading that the report uses. The dossier operator needs one recoverable cost row per run so comparisons over prior dossiers can use the same data that close retained. This is the ordinary-close persistence portion of R3 S3, syzygy-5dhm.27.

The cost row belongs in the existing Execution Record and follows its exclusive write and reader limits. Explicit offline inputs can contain either earlier records or the new stored row. An inconsistent stored row refuses the offline report.

The proposal serves VIS-2 because unavailable evidence yields a fixed Unknown. It serves SEC-5 by projecting only admitted numeric values, closed labels and fixed reasons, with the run identity and close instant already in the record. The operator's declared usage remains attributed under REQ-polaris-generation-033.

The stage-budget residual covers history-based budget decisions, an eligible attributed live stage measurement and a stage-specific stop with an operator question. Actual monetary and people measurements remain Unknown in the evidence available to this change.
