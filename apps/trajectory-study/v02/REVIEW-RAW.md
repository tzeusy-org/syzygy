REVISE — `a41dd0216d7e6d94907e6fafc32880f45225bdc0`

[Observed] `v02/build.mjs:34–53` skips issuer authorization on reopen. Removing an issuer from the catalog while retaining the capture, identity and digest makes import refuse but still permits HTML export from the existing index. The digest binds the graph, while the allowed issuer list is a separate operator decision. Check every stored issuer against the current catalog before projection or export, preserving the capture-local exception. Require an array of exact IRIs. `v02/input.mjs` currently also accepts a string’s substring match via `.includes()`.

[Observed] `v02/input.mjs:159–169` leaves unrecognized references unchanged and deduplicates after rewriting. An observation with two `subject` values, one local handle and its derived IRI absent from the offered subject set, becomes a single valid reference. This admits an ambiguous, dangling input and produces the same digest as the valid graph. Validate reference membership and scalar cardinality before resolution, allowing the declared scope as context.

[Observed] Static inspection found engine-backed key preconditions, revision-specific replay and withdrawal, and calendar-guarded day subtraction. [Unknown] Runtime behavior was outside this read-only review.
