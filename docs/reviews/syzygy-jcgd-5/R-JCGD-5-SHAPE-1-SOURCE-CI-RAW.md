# Source CI review for Polaris topology PR #1128

VERDICT: CORRECTIONS REQUIRED

[Observed] The verdict binds source `25a002c9f00ef02fd22b6e7b00ed9723c58c1f8f` and packet SHA-256 `d1ba68f9385ae9a8b3cb86030ec683f948cccf11662f683884f6cec220a1ecd9`. The two original content findings are resolved in the separate independent correction confirmation. Exact dual-parser source census passed with 39 requirements and 888 scenarios.

[Observed] GitHub governance workflow run 47169748024 on the exact source reported failure for job 144479518759 (`checks (governance 1/7)`) at `build_contract_index --check`. Running that command on the same source in the isolated review clone returned `DRIFT: 05-CONTRACT-INDEX.yaml differs from regeneration`. The denominator was 11 contracts, 39 modules, 368 clauses, 11 implementation-boundary declarations, and 11 phase-rule clauses. The native Node workflow had not returned success at observation.

[Observed] A scratch regeneration changed exactly four governance-source rows in the derived `05-CONTRACT-INDEX.yaml`. These describe topology view 03, working manifest, README, and tracking note word counts and VIS-4 references. The candidate currently carries their predecessor projections. After regeneration the contract index, dependency index, budget report, active manifest, task router, and Capability 1 view checks passed in the isolated clone. The source failure requires regenerating and tracking `05-CONTRACT-INDEX.yaml` in the same reversible content unit and rebinding the A-388 ledger hash and rollback proof to that unit. No implementation or published source was changed by the reviewer.

[Observed] Native failure: https://github.com/tzeusy-org/syzygy/actions/runs/47169748024/job/144479518759. The exact source remains ineligible for READY.
