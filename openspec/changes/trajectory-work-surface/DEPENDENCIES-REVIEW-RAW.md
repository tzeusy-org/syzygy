[Observed] **PASS WITH FINDINGS** at `fbbe68018288d63ddde6aac8950fa814d81bf17b`. Regeneration and both tests passed. Independent YAML and table comparison matched 228 distinct citation edges across 11 requirements and 111 authorities. The six classes contain 7 doctrine, 80 contracts, 0 policies, 7 decisions, 0 topology and 17 parent requirements. Each cited parent resolves to exactly one active POC heading. The source digest matches.

[Observed] Removing the space after the first `### Requirement:` silently dropped requirement 001 on regeneration. Extra malformed `ID:` and `Source:` lines alongside valid lines also passed.

[Inferred] Count raw heading, ID, Source and warrant markers before validating their syntax. Reject unassigned markers and add these mutations to the tests.
