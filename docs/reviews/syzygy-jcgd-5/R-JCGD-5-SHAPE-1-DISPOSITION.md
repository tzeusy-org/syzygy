# Polaris topology and index review disposition

The independent review of the frozen shape delta at
`e1db4c1b6883797a60f5568a40ad8c2e420cfbfa` returned `REVISE`.
The [verbatim review](R-JCGD-5-SHAPE-1-RAW.md) has SHA-256
`2ab67fa16ddd84316ebaab5adbded4f9fcc62e6ecd90a4687cc7d2ffed3cd134`.

1. View 03 now links both checked-in instruction entries, Claude Code and
   Codex. The CLI placement still links the dispatcher and core package.
2. The act-3 installation and retention text now identify the old procedure
   and point to the pinned restyle commit. The candidate README and view 03
   date the prior workflow and link the current dossier placement. The
   working manifest includes the updated README and view 03 bytes. The
   full bundle retains candidate status.

The [frozen inputs](R-JCGD-5-SHAPE-1-INPUTS.json) preserve the original
review packet and local artifact locator. To recheck the original six
reviewed member bytes from the corrected branch, reverse
[R-JCGD-5-SHAPE-1-CORRECTIONS.patch](R-JCGD-5-SHAPE-1-CORRECTIONS.patch)
in an isolated index and compare those members to the packet's digest
map. The patch is limited to the review corrections. The unaffected chart
runtime files landed separately in #1127.

The [independent correction confirmation](R-JCGD-5-SHAPE-1-CORRECTION-CONFIRMATION-RAW.md)
returned CONFIRMED on the two content findings at published source
`25a002c9f00ef02fd22b6e7b00ed9723c58c1f8f`. The
[independent source CI review](R-JCGD-5-SHAPE-1-SOURCE-CI-RAW.md) separately
returned CORRECTIONS REQUIRED on that source's generated contract index.

The author reproduced the hosted failure of `build_contract_index --check`
and ran the canonical generator. Its diff matched the independent scratch
regeneration in the four affected candidate topology rows. The regenerated
index travels with the content so the A-388 rollback restores both the
topology documents and their prior projection. Readiness for the corrected
source depends on its own hosted checks and canonical delivery receipt.
