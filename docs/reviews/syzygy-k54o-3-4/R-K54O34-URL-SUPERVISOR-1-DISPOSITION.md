# Attended URL supervisor review disposition

[Observed] The independent review returned `REVISE` on
`3bbd844dd09aba34efb84f2610262f4f4e10f039`. The
[verbatim review](R-K54O34-URL-SUPERVISOR-1-RAW.md) has SHA-256
`835e2388565658c2227dbd62d64f572c822ae9dc0c80535203e990caf6ff5d6c`.
The dispositions below apply to the v2.85 successor and its exact text
comparison. The review verdict remains attached to its original bytes.

| Finding | Specification disposition | Implementation evidence and status |
|---|---|---|
| 1. Inventory input conflicts with SEC-2 and D11 | [Inferred] 033 limits the raw input to the authoring exception. 035 and 048 require verified, screened, admitted inventory inputs, forbid raw clone or draft access, and refuse before handoff if those guarantees cannot be established. D11 remains author-only. | [Observed] At `8b8450462`, `session-view.ts:63–71`, `polaris.ts:536–538,607–612` and `session-handover.ts:400` pass or expose the raw clone. #1050's workspace-trust decision governs prompts for authorized inputs. [Unknown] No inventory provider transmissions were measured. `syzygy-fclj` owns the runtime repair. |
| 2. Stop reports unsupported certainty | [Inferred] 048 distinguishes a stopped run from observed termination of each owned session. Refusals or missing evidence remain failed or Unknown, including on automatic cleanup. | [Observed] At `8b8450462`, `polaris.ts:274–281,948–950` ignores the kill result. [Unknown] A stored stopped state cannot establish that the sessions terminated. Runtime repair is in `syzygy-54m3`. |
| 3. Actual model selection origin is lost | [Inferred] 033, 035 and 048 require the actual explicit or supported-default selection origin through the run and its role contexts, distinguish it from delivered model identity, and leave the latter Unknown without evidence. | [Observed] At `8b8450462`, `polaris.ts:225–230,471–481` collapses explicit and default inputs before init and `session-handover.ts:250–263` attributes inherited configuration to the operator. [Unknown] Existing records without source provenance cannot establish it. Runtime repair is in `syzygy-54m3`. |

[Inferred] The normative change restores consistency with the governing
authority and identifies the implementation gaps. The review found no
basis for a D11 expansion. The adopted operator-started execution
choice and the authoring exception continue under SEC-3 and SEC-2.

[Observed] No observed repository was passed to a provider for this review.
