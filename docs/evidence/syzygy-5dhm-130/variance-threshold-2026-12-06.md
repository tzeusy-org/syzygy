# Pre-Registered Variance Threshold — `syzygy-5dhm.130` (R28 S1)

Recorded: 2026-12-06 (prior to reading `syzygy-5dhm.127` or any R27 measurement artifact).

## Decision Rule

Before inspecting R27's recorded variance and pooled-ceiling measurements (`syzygy-5dhm.127`), we fix the threshold that decides whether to proceed with the R28 S1 offline merge experiment on two stored Redis drafts:

- **Proceed with R28 S1 (offline merge + coverage/conflict measurement)** if R27's stored-run measurements satisfy **both**:
  1. **Pairwise overlap ceiling**: mean pairwise Jaccard overlap on cited paths is **<= 0.70** (equivalently, mean pairwise non-overlap >= 0.30); **and**
  2. **Marginal coverage gain**: adding a second run adds **>= 25%** more supported-claim clusters (or distinct cited spans/paths, matching the unit R27 uses for the pooled ceiling) over a single run — or equivalently, a single run covers **<= 75%** of the pooled ceiling, leaving at least 25% of the pooled ceiling recoverable by pooling.
- **Stop and report closure recommendation** if R27's stored-run measurements fall below this threshold (mean pairwise Jaccard > 0.70 or single-run coverage > 75% / marginal second-run gain < 25%).

## Rationale

1. **Cost-to-gain bar**: A two-author run roughly doubles author-session cost (one extra author session plus merge and editor reconciliation). Paying ~2x author cost is only worth exploring if a single run misses at least a quarter of what independent drafts find (>= 25% marginal gain).
2. **Alignment with R28 move prerequisite (`syzygy-5dhm.111`)**: `syzygy-5dhm.111` states the R28 S2 prerequisite as: for two fresh runs at one brief and schema version, the second run must add at least 25% more supported-claim clusters to the first under both clustering rules. Applying the same >= 25% marginal-gain floor to R28 S1 keeps the offline experiment aligned with the production gate.
3. **Confounder caveat (`[Inferred]`)**: As noted in `syzygy-5dhm.111`, the six stored Redis runs span brief versions 1 to 7, so stored-run variance mixes brief evolution with author variance. Passing this threshold on stored runs justifies building the deterministic offline merge and measuring its coverage gain and conflict rate (S1), while S2 remains gated on two fresh runs at the same brief and schema version.
