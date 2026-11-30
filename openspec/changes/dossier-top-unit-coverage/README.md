# Dossier top-unit coverage

[Inferred] This amendment succeeds REQ-polaris-generation-034 v2.83 (the claim-ledger equality, syzygy-5dhm.35, A-361), which stands on v2.67 (the state figures, A-362), v2.66 (the running example, A-359) and v2.80, the salience ranking (syzygy-5dhm.77, A-360). It adds rule `top-unit-coverage` version 1, which decides for each of the ten units the salience ranking puts first whether the dossier's reading content cites it, the author declined it, or neither; `syzygy dossier check`'s advice member `topUnitAdvice`, naming each uncovered top unit; and the review page's `review-top-units` group, which states the coverage as a count. All of it is in the operator-agent mode. Specification version 2.84 binds through its agent adoption row and the annotated tag `polaris-dossier-top-unit-coverage-v2.84`.

The full requirement is in [the proposed specification](proposed/polaris-generation/spec.md). [SEMANTIC-DELTA.md](SEMANTIC-DELTA.md) accounts for the change and its reversal. [GOVERNING-DEPENDENCIES.json](GOVERNING-DEPENDENCIES.json) repeats only the requirement's warrant union. The build, inverse and wiring scripts, the mutation runs and the revert trial are under `docs/evidence/syzygy-5dhm-78/`.

- [Proposal](proposal.md)
- [Design](design.md)
- [Delivery tasks](tasks.md)
