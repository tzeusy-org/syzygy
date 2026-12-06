# Subsystem exploration acceptance coverage

| Behavior | Verification |
| --- | --- |
| A workspace monorepo partitions into its packages, a flat repository into one subsystem | `subsystem-partition.test.ts`, literal bases, identities, paths and rules over controlled tree listings |
| Thresholds and the large-tree and Unknown cases | `subsystem-partition.test.ts`: 1, 2, 500 and 501 outer unit directories; 2000 and 2001 blobs; 1, 2, 500 and 501 top-level directories; an unlistable tree |
| Directory names the screen withholds | `subsystem-partition.test.ts`: a directory matched as a path, as text, under a denied path, named like a denied file, holding a control character, or holding no admitted file is left out, counted and named nowhere, at both bases; `screen.test.ts`: denied directory names under the real screen |
| Centrality ranks a fixture graph | `subsystem-partition.test.ts`, literal centralities and ranks; null without import facts or with `scanned` 0 |
| Every subsystem has a card or a deferral; deferral order; card scope | `subsystem-coverage.test.ts` and `render.test.ts`: each finding kind, the subsystems it names, the reading order (cards, then deferrals), duplicates taking part in no other rule, and a receipt summing to the subsystems |
| Bounded record and Unknown partition | `render.test.ts` and `subsystem-coverage.test.ts`: the Unknown form and the receipt `Unknown (<why>)`, never null |
| Earlier schema under brief v39 | `render.test.ts`: a v30 draft passes unchanged with the advice line `subsystem coverage not checked: draft schema v30` |
| A card through check and render | `render.test.ts`: a carded subsystem passes check and its claims render on the page |
| Schema v31 and earlier schemas | `subsystem-schema.test.ts` and `render.test.ts`: the `subsystems` member's bounds; field-version in a v30 draft |
| Card claims are claim blocks | `subsystem-schema.test.ts`: card blocks among the claim blocks and the citations, and none in a v30 draft |
| The subsystems page | `dossier-subsystems.test.ts`: items in rank order, card or deferral text, coverage line, link order, no script, and the Unknown form listing every card |
| The render reads check's partition | `subsystem-record.test.ts`: the closed form, re-screening, a missing, Unknown, malformed or withheld member, and a draft mismatch, each Unknown |
| Brief v39 and scouts | `brief.test.ts`: v39 equals v38 but for the version and schema lines and the fixed paragraph; `session-handover.ts` unchanged: no scout role; `agent-texts.test.ts`: the skill text |
| Earlier runs and provider output unchanged | existing golden digests; `dossier-render-provider-golden.test.ts` unchanged |
