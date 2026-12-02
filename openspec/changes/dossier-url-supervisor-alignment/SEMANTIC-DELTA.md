# Version 2.85 semantic delta

[Inferred] This is a normative specification amendment under VIS-4 and
CC-REV-2. Three complete MODIFIED requirements replace the effective members
enumerated below. A-340 identified these as the remaining clauses tied to
the unimplemented 2.1 URL-supervised form.

## Exact texts

[Observed] [Full requirement comparison](REQUIREMENTS.diff) carries both
complete texts for each member. The [successor](proposed/polaris-generation/spec.md)
SHA-256 is `a0202209d46672d1b99ef91fff223d9c9a7f190b0392e700c5b587ff94d100d1`. The predecessors below are their effective source
files at commit `8b8450462`. The two scenario parsers agreed on the scenario
populations shown here. The affected members go from 108 to 71 scenarios.
The complete Polaris composition goes from 39 requirements and 852 scenarios
to 39 requirements and 815 scenarios.

## Member changes and scenario census

### REQ-polaris-generation-033

[Observed] Predecessor [2.45](../../changes/dossier-session-usage/proposed/polaris-generation/spec.md) in A-339, tag `polaris-dossier-session-usage-v2.45`. SHA-256 `e0de4aa4a0667fae7bbb4dc6cf86bb053ea3bab8211fefab025ebcdf52c1f826`. Scenarios 28 → 27.

[Inferred] Replace the checked relay, transport receipts and distinct URL
core projections with attributed local agent launch and explicit Unknowns for
unobserved traffic. Preserve the Git and committed policy bindings, finite
limits, strict rechecking, withheld content and private visibility, D11 raw-read
disclosure, D9 execution choice for eligible operator-started runs, and the
bounded-record, verify, question-file, scripted benchmark, step measure and
per-session usage amendments. The D11 disclosure still covers a run with no
site and every output of a multi-page run.

Removed scenario titles

- Checked relay evidence does not stand for raw-read traffic

Rewritten scenario titles

- URL projection does not inherit a false local dispatch reason

### REQ-polaris-generation-035

[Observed] Predecessor [2.63](../../changes/dossier-verdict-screening/proposed/polaris-generation/spec.md) in A-355, tag `polaris-dossier-verdict-screening-v2.63`. SHA-256 `238b5db13a3416057bbacecbe2b503ac804562e54c6a2b9898eaf3d637b4d96f`. Scenarios 52 → 35.

[Inferred] Replace the MCP-only and ordered design envelope with local
role-scoped delivery of the existing review packet. Keep the packet's
subject, digest, governing criteria and complete review denominator. Keep
the protected review-status exception, changed-block pointers, revalidation,
launch provenance, bounded files, version 2.28 coverage hold and version
2.63 verdict-screening and refusal outcomes. Inventory receives
only its screened admitted pinned population under SEC-2 and SEC-5.

Removed scenario titles

- Codec rejects a stream BOM and preserves embedded data
- URL design view preserves the exact original subject
- Renderer origins cover every actual input byte
- Raw secrets cannot be laundered through entity encoding
- Raw active finding stays failed at the generic boundary
- Full renderer sink verification is mandatory
- Inert view still fails residual generic scanner findings
- View expansion and parent limits are independent
- Complete ordered delivery precedes the dependent verdict
- Ordered design transport exhausts its budget
- Closed canonical ordered transport survives UTF-8 and escaping boundaries
- Final part actual send and admitted response determine verdict eligibility
- Ordered verdict eligibility follows the complete protected acknowledgment
- History projection, lifetime budget and retirement are fail closed
- Design verdict binds original and current representation separately
- Design view is not a decoded raw artifact channel
- Supervised packet delivery uses only admitted MCP tools

Rewritten scenario titles

- Supervised launch record missing or mismatched
- Matched supervised helper is not rejected as operator-started
- Printed pre-approval for a waiting session
- Review launch provenance matches actual mode in both forms

### REQ-polaris-generation-048

[Observed] Predecessor [2.18](../../changes/dossier-run-tree-read-bounds/proposed/polaris-generation/spec.md) in A-53, tag `polaris-dossier-run-tree-read-bounds-v2.18`. SHA-256 `84fc7c71221705b6a2b614e3acf4496d10bb2e3ba4815c1e776ad450b3bc19a5`. Scenarios 28 → 9.

[Inferred] Replace the native provider relay, projected machine authority,
credential issuance/rotation, ordered transport and transport audit with the
attended four-role local CLI, launch declaration, fixed local Syzygy command
scope, ordinary packet checks and one pin across stop or resume. Preserve
the version 2.18 supervisor state bound and refusal rules. Keep 2.1 as the
historical referent where 036 and 046 name that form. It supplies no authority
to this attended run.

Removed scenario titles

- Ordered design support is pinned independently by role
- Parent adoption precedes any mechanical instance authority
- Adopted rule permits only its bounded runtime instance
- Mechanical exception cannot spread to another authorization artifact
- Fixed writer cannot widen immutable instance bindings
- Rollback cannot restore retired runtime authority
- Parent withdrawal stops the next live or resumed act
- Kernel attestation is required before protected access
- Authentication and operation scope are separate
- Issuance has one lawful authoritative data home
- Rotation retires the previous instance immediately
- Revocation applies to the next act and resume
- Authority and projection disagreement fails closed
- Bridge authentication cannot launder anonymous input
- Refusal timeout and stop
- Network route cannot bypass the relay
- Strict tools and disabled customization are checked
- Unsupported thinking cannot be hidden by a signature
- Boundary and audit must survive resume
- Verified default is explicit and unsupported model never falls back

Rewritten scenario titles

- Separate contexts and unchanged packets
- Tool configuration refuses before launch
- No execution instruction in every role
- Resume retains the pin and checks

Added scenario titles

- Refusal or stop leaves downstream work incomplete

## Blast radius

[Observed] A tracked-file sweep at `8b8450462` read 9,918 Markdown, JSON,
Python, TypeScript and YAML files for the three full requirement IDs,
`dossier-url-lean-run` and `URL-supervised form`. Both Python and Git's
tracked-text search found 614 matching files. The matches included historical
reviews and legal-provenance records, tests, implementation citations,
referential specifications, the project status and OpenSpec index, and the
reconciliation tooling. Reading the 2.46 links and the 2.1 form references
located the stale governing predicates in these three successor members.
The delta leaves historical artifacts where their review bound them.

[Inferred] The live composition, requirement census and generated warrant
union depend on the three effective members and are updated by this change.
The historical screening-transition comparison reconstructs the earlier
members before applying the current overlay. The operator-started run,
identities and scope outside this overlay continue to use their existing
rules. No implementation file changes in this package.

## Implementation correspondence

[Observed] This correspondence is based on read-only source at `8b8450462`.
It establishes the product paths and recorded checks. Actual provider traffic,
a provider-served model identity and process termination need their own evidence.

| Behavior | Source and current scope |
|---|---|
| No-record URL acquisition and pin | `polaris.ts`: `runPolarisCli`, `setUp`, `resolveRevision`. Local entry and pin reverification use `run-record.ts`, `git-object-reader.ts` and `clone-head.ts`. |
| Committed screening, finite steps and exclusion reporting | `screen.ts`, `class-gate.ts`, `run-config.ts` and `limits.ts` govern binding, classes and limits. The close record and appendix preserve declared/Unknown quantities through `close.ts`, `run-record.ts` and `session-usage.ts`. |
| Four local roles, local role commands and review stages | `polaris.ts`: `supervise`, `launchSession`, `loop`. `session-view.ts`, `broker.ts` and `session-handover.ts` define role paths, command scope and delivery. Inventory input does not satisfy the screened-view rule, as described below. |
| Ordinary review packet and frozen verdict | `review-packet.ts`, `review.ts`, `design-review.ts`, `waiting-sessions.ts`, `coverage-hold.ts` and `verdict-screen.ts` implement the ordinary packet, checks, coverage hold, verdict screening and record handling. `run-tree-read.ts` applies bounded readers. |
| Separate operator authoring and execution choice | `execution-choice.ts`, `execution-rule.ts` and `brief.ts` distinguish the operator-started arms, with attended URL roles receiving no-execution instructions. |

[Observed] The independent review returned `REVISE`. The changes establish
a compliant inventory boundary in the specification and retain honest stop
and model-selection obligations. The current runtime's helper raw clone
reach, unverified stop claim and missing selection source are recorded as
unmet. Runtime fixes are tracked by `syzygy-fclj` and `syzygy-54m3`.
[Review and dispositions](../../../docs/reviews/syzygy-k54o-3-4/R-K54O34-URL-SUPERVISOR-1-DISPOSITION.md).
