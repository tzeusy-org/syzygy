# Subsystem exploration acceptance coverage

| Behavior | Verification |
| --- | --- |
| A workspace monorepo partitions into its packages, a flat repository into one subsystem | `subsystem-partition.test.ts`, literal bases, identities, paths and rules over controlled tree listings |
| Thresholds and the large-tree and Unknown cases | `subsystem-partition.test.ts`: a tree of more than 2000 blobs with no unit directory, 501 outer unit directories, a secret-matched unit directory, an unlistable tree |
| Centrality ranks a fixture graph | `subsystem-partition.test.ts`, literal centralities and ranks; null without import facts or with `scanned` 0 |
| Every subsystem has a card or a deferral; deferral order; card scope | `check.test.ts` and `subsystem-coverage.test.ts`: each finding kind, the subsystems it names and the coverage receipt as literals |
| Schema v31 and earlier schemas | `draft-schema.test.ts`: the `subsystems` member's bounds; field-version in a v30 draft |
| Card claims are claim blocks | `subsystem-coverage.test.ts`: a card claim's citation and label findings, and its presence among the fidelity claim blocks |
| The subsystems page | `dossier-subsystems.test.ts`: items in rank order, card or deferral text, coverage line, link order, no script |
| Brief v39 and scouts | `brief.test.ts`: v39 equals v38 but for the version and schema lines and the fixed paragraph; `session-handover.test.ts`: no scout role; the skill text pinned |
| Earlier runs and provider output unchanged | existing golden digests; `dossier-render-provider-golden.test.ts` unchanged |
