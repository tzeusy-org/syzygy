# Dossier salience ranking

[Inferred] This amendment succeeds REQ-polaris-generation-034 v2.56 (the code excerpts errata, syzygy-3efd.94, A-348). It adds rule `salience-rank` version 1, which ranks each top-level unit by how many other units import it, how many files it holds and how many test names it holds, with the formula published in the requirement, in the code and on the page; the render's `salience` member; the reference page `reference/salience.html`; and the machine view's `salience` member, all in the operator-agent mode. Specification version 2.63 binds through its agent adoption row and the annotated tag `polaris-dossier-salience-v2.63`.

The full requirement is in [the proposed specification](proposed/polaris-generation/spec.md). [SEMANTIC-DELTA.md](SEMANTIC-DELTA.md) accounts for the change and its reversal. [GOVERNING-DEPENDENCIES.json](GOVERNING-DEPENDENCIES.json) repeats only the requirement's warrant union. The build, inverse and wiring scripts, the mutation runs and the revert trial are under `docs/evidence/syzygy-5dhm-77/`.

- [Proposal](proposal.md)
- [Design](design.md)
- [Delivery tasks](tasks.md)
