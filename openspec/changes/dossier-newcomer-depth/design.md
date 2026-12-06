# Design — newcomer questions by reading depth (version 2.98)

## D1. Version and predecessor

- [Observed] The predecessor is REQ-polaris-generation-035 as the dossier newcomer probe amendment 2.82 states it (row A-399, tag `polaris-dossier-newcomer-probe-v2.82`), the newest effective REQ-035 on main when this change was drafted.
- [Observed] The newest version tag on main was `polaris-dossier-review-reports-v2.97`, so this change takes 2.98. The adoption row records the version actually taken.
- [Observed] The lean rescope (A-384, `openspec/changes/polaris-lean-rescope/design.md`, "Page families and component disposition") keeps this work: its backlog disposition for syzygy-3efd.53 is "keep", and it removes neither the reading depths of version 2.65 nor the newcomer probe.

## D2. The depths are the probe's, not the question file's

The question file of REQ-polaris-generation-033 names each evaluation question by a short label, and its digest is pinned. Version 2.82 already keeps the whole question Syzygy asks in REQ-035, keyed by the question's identifier. The depth goes beside it, so the question file and its digest stay unchanged.

| Question | Read | Why |
| --- | --- | --- |
| purpose, beneficiary, central thesis | 30 seconds | What a reader should take from the introduction and each section's first paragraph. |
| uncertainty | 30 seconds | Version 2.65 promotes every part holding an Unknown to the 30-second read, so the site promises its uncertainties there. |
| important capabilities, a limit | 5 minutes | Each section's further paragraphs and figures. The brief asks for a section's limit in its first paragraph, but a project-level limit may sit lower. |
| one architectural choice, with what it buys or costs | everything | A choice and its trade-off is subsection detail. |

[Inferred] This assignment is a judgement, frozen by this version. A later version may move a question, and that move changes the packet.

## D3. The shorter reads travel as copies

A reader of the raw HTML cannot be relied on to apply the CSS switch, so the packet carries each shorter read already applied. For a page that holds a deeper part, the copy has each wrapper of a deeper depth removed, with everything inside it. A page with nothing deeper needs no copy, which keeps the packet small. The copy is a plain token walk over `div` open and close tags, because the renderer emits the wrapper as `<div class="depth" data-depth="<d>">`. An unbalanced wrapper leaves the packet unbuilt rather than guessing. A site that marks no depth, such as a pre-v21 draft, is not an error. The packet says so, and the region line says every read was the whole page.

## D4. One mechanical check, the rest Inferred

Syzygy can check that a shorter-read answer cites a section present on that read's copy. Today the renderer puts no section inside a depth wrapper, so this check guards a later renderer rather than catching anything now. It cannot check that the reader looked no deeper, and the report says so.

## D5. Grading and bytes unchanged

Grades stay Unknown, `not-graded`. A figure by read counts the reader's own answers and is no grade. While no answers count, every region, review-page and machine-view line is the 2.82 text, so no golden digest of a run without a probe moves. The packet's bytes change: format `/2`, a depth and read on each question, the copies and the criteria. Answers bound to a 2.82 packet therefore no longer count at the next render. Every packet change retires answers in the same way. The provider-mode golden does not move.
