# Tasks: Dossier changed-block fidelity packets (syzygy-5dhm.32)

1. Implement canonical block/entry digests, changed-block delta selection, transitive carry provenance verification, and third-round drift calculation in `packages/polaris-dossier/src/fidelity-delta.ts`.
2. Extend `draft-schema.ts` (`polaris-dossier-local-fidelity-verdict-v3`) and `review-model.ts` (`invalid-carried-row`, `FidelityReviewScope`, `FidelityPacketOptions`, `ThirdRoundDrift`).
3. Update `review-packet.ts`, `review-verdict.ts`, and `review.ts` for changed-block packets after round 1, third-round full cadence, `--full-packet`, fail-closed carried-row validation, R5 S1 round-context rebuilds, and `reviewOfRecord`.
4. Wire `--full-packet` into `session-handover.ts` and `cli.ts`, and render carried-row and third-round drift disclosures in `render.ts`.
5. Add unit (`fidelity-delta.test.ts`) and integration (`fidelity-delta-flow.test.ts`) tests covering 1-character mutations, literal packet membership, third-round full cadence, `--full-packet`, fail-closed carried-row refusals, transitive carries, tampered base inputs, R5 S1 interaction, and SEC-5 verdict screening.
6. Author `openspec/changes/dossier-changed-block-fidelity/` (`REQ-polaris-generation-035 v2.117`), commit + locally tag `polaris-dossier-changed-block-fidelity-v2.117` (unpushed), adopt in `A-437`, wire reconciliation/scenario scripts, and verify all governance and test suites pass.
