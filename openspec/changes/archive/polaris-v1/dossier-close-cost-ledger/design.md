# Ordinary-close cost ledger design

The existing operator-agent Execution Record remains the single close destination. Close derives the cost row from the measurements it will actually retain and includes that row in the existing exclusive write. Format capacity is settled on the entire encoding. When step measures fall back to capacity Unknown, the row derives from that fallback. A separate cross-run ledger file would introduce a second write with different failure timing and is unnecessary for comparing explicit closed records.

The offline command uses the same numeric projection. Older records supply the retained fields directly. For a newer record, the command verifies the stored row and then emits its recomputed projection. It accepts an equivalent member order and rejects divergent values. Its existing explicit-input, file-read and deduplication rules continue to govern the report.

[Inferred] This is an additive machine-readable member under the existing /2 record format. Derived data spends part of the existing cap. At the limit, existing members retain their authority and the documented capacity refusal applies. A source reversal restores the previous writer and verifier. Previously written records remain readable because the earlier reader projects the retained measurements independently.
