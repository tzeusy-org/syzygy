# Ordinary-close cost ledger verification

| Scenario | Executable witness |
| --- | --- |
| Ordinary close keeps one bounded cost-ledger row | packages/polaris-dossier/src/close-step-measures.test.ts uses literal elapsed, counted zero, paired fidelity and design, and distinct Unknown values through ordinary close. packages/polaris-dossier/src/close-session-usage.test.ts uses synthetic attended session counts. packages/polaris-dossier/src/close.test.ts tests the losing concurrent close. apps/three-surface-poc/src/polaris-generation/dossier-render-provider-golden.test.ts checks both provider goldens. |
| Ledger row follows the close-record capacity decision | packages/polaris-dossier/src/close-step-measures.test.ts checks the inclusive boundary with the full row, the capacity fallback with the reduced row, and the first excess byte. |
| Offline ledger checks persisted rows and reads prior records | scripts/dossier_cost_ledger.test.mjs checks earlier records, same-run deduplication, alternate stored member order, disagreement refusal and a synthetic secret-canary non-echo. |

The tracked test population is synthetic. Live provider spend and stage controls remain Unknown.
