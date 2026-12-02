# Semantic delta for attended operator view 2.87

[Inferred] Normative change under VIS-4 and CC-REV-2. The complete MODIFIED
REQ-polaris-generation-048 replaces the exact A-378/v2.85 member. The nine
existing scenario bodies and warrants are retained. Six additions make the
attended view observable across attachment, uncertain state, controlled
termination and accessible Author interaction. Requirements 033, 035 and
047 continue through their adopted versions.

| Existing behavior and proposed addition | Reason and observable change |
| --- | --- |
| Attach retains the local run and original pin/deadline; add one verified interval and idempotent attachment | The operator can tell whether an existing attempt continued. Repeated attach preserves child count and interval identity. |
| Stored evidence is attributed Inferred; add a safe Unknown view when live evidence is missing, stale or foreign | Absence cannot become observed progress or a claimed terminal effect. |
| Stop distinguishes requested termination from confirmed end; add the inspection and checked-resume cues | Recovery remains unavailable while a required termination check is incomplete, and inspection has no effect. |
| The existing brief governs an Author clarification; expose the configured keyboard path for an admitted eligible question | The operator can find the active role without color or pointer and without exposure of question or answer bodies. |
| The supervisor already reports stages; distinguish ordinary and unverified waits at their first plain-text cue | A waiting operator can tell if a stage is active or its fact is Unknown. |
| Existing operator interaction is role-specific; preserve an eligible same-attempt cue when focus is unavailable | The operator receives a reason and supported recovery; a cue sends no input. |

[Observed] The older #1022 draft uses archived v2.18 scenario bodies and carries
2.1 machine transport assumptions. Its commit
`018857da9ce36aee1f8066c1c09f0278d04dbca4` remains in this branch's
ancestry. The paired archived REQ-040 through 045 and their R3 evidence stay
intact. A-340 supplies current 025/047 and A-378 brings 033/035/048 into the
current local flow. The author-only D11 boundary, screened inventory, ordinary
packets, no observed-code execution, declared provider and current run-tree
read bound remain in the exact predecessor text.
[Older P111 candidate](https://github.com/tzeusy-org/syzygy/tree/018857da9ce36aee1f8066c1c09f0278d04dbca4/openspec/changes/polaris-dossier-p111-supervisor-composition)
[Exact predecessor](https://github.com/tzeusy-org/syzygy/blob/7cf9a2bb0f71f1d7b8f703d41efc38a8f6c71cb5/openspec/changes/dossier-url-supervisor-alignment/proposed/polaris-generation/spec.md#L526)
[Exact successor](proposed/polaris-generation/spec.md)
[Executable body comparison](REQUIREMENTS.diff)

[Observed] Both parser methods enumerate the retained nine and added six
for a 9→15 member change. The whole composition increases by six scenarios. Concurrent requirement families retain their separate counts.
The implementation report uses the protected projection at delivery.
