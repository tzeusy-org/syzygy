# Semantic delta for attended operator view 2.87

[Inferred] Normative change under VIS-4 and CC-REV-2. The retained
[review and dispositions](../../../docs/reviews/syzygy-zwja/R-ZWJA-OPERATOR-VIEW-1-DISPOSITION.md)
bind the corrected subject to its frozen review. The complete MODIFIED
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

## Impact sweep at the v2.85 base

[Observed] At protected `687d1bfe88d0dda90764e909295062627931f649`,
`git grep -l -I -F` and independent byte scans of Git's `ls-tree -rz`
and `cat-file --batch` blob enumeration compared the exact 048 identity,
the predecessor package path, the URL-alignment binding and count symbols,
and the reconciliation, count and warrant reader path names. The methods
agree over 11,939 tracked blobs, 11,854 of them text by the NUL-byte test.
They found 65 literal 048 paths, six predecessor-package paths and two
paths for each binding/count symbol. Then the composer, effective overlay,
projections, count/status assertions, dependency union readers, and their CI
entry points were inspected for reliance rather than mention.

| Readers and records | Disposition |
| --- | --- |
| Effective/spec comparison and projection | `scripts/check_spec_reconciliation.py` adds the versioned 048 whole-member replacement after the A-378 subject, and rejects another subject, lost predecessor scenarios or mismatched source. The two existing composition paths consume the same independently compared member. |
| Effective count and status/index | `scripts/count_polaris_effective_scenarios.py` applies the same bound member and verifies its specific scenario increment. The default routes point to the versioned record at adoption and retain prior arithmetic separately. |
| Warrants and derived dependency union | The proposed member retains the exact warrant block. R7 reads the successor union, and its requirements and clause anchors resolve against the existing identifier homes. The scoped contract consequences are recorded with the [verification witnesses](VERIFICATION.md). |
| Dossier runtime and test references | The direct source references in `polaris.ts` and `run-tree-readers.test.ts` exercise the predecessor's state-read bound. Its scenario body stays byte-identical. Scope, implemented terminal behavior, and independent integration stay in the existing work records. |
| Installed contract, historical and other package references | The RFC3-16 trace, prior reviews, and archived 2.1/040–045 citations retain their original referents. Current parent and sibling member identities resolve as before. No historical source, new endpoint, packet schema or shared-model behavior is introduced by this successor. |
