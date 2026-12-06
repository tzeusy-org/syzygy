# Design — newcomer questions by reading depth (version 2.98)

## D1. Version and predecessor

- [Observed] The predecessor is REQ-polaris-generation-035 as the dossier newcomer probe amendment 2.82 states it (row A-399, tag `polaris-dossier-newcomer-probe-v2.82`), the newest effective REQ-035 on main when this change was drafted.
- [Observed] The newest version tag on main was `polaris-dossier-review-reports-v2.97`, so this change takes 2.98. The adoption row records the version actually taken.
- [Observed] The lean rescope keeps this work. The A-384 backlog disposition for syzygy-3efd.53 is `"disposition": "keep"` (`docs/evidence/syzygy-jcgd-10/dispositions-2026-12-03.json:187-193`), and the rescope's design (`openspec/changes/polaris-lean-rescope/design.md`) removes neither the reading depths of version 2.65 nor the newcomer probe.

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

A reader of the raw HTML cannot be relied on to apply the CSS switch, so the packet carries each shorter read already applied. The copies are byte-subsets of pages already in the packet, so they widen no egress, but they can roughly triple the pages' share of the packet and so a reader's context. The copies add at most twice the bytes of the pages they copy, and the pages are read under the site bound of version 2.18. No further packet bound is set in this version. For a page that holds a deeper part, the copy has each wrapper of a deeper depth removed, with everything inside it. A page with nothing deeper needs no copy, which keeps the packet small. The copy is a token walk over `div` start and end tags. Tags are read as HTML reads them: names without regard to case, attributes separated by white space or `/`, and comments and raw-text content skipped. The code review found that a regular expression let upper-case or slash-separated wrappers leak deeper content (R53-CODE finding 1). The renderer emits only `<div class="depth" data-depth="<d>">`, but the packet must not depend on that. A second, case-insensitive scan is a backstop. A `div` start tag it takes for a wrapper, which the reader did not, refuses the packet. A `</div` inside raw text or an attribute value refuses it too. A wrapper is a `div` with the class token `depth` or a `data-depth` attribute. Each of these leaves the packet unbuilt rather than guessing: a wrapper of any depth that does not close, a `div` end tag that closes no open `div`, and a wrapper whose depth is absent or not 1, 2 or 3 (review finding 2: such a wrapper could keep deeper content in a shorter read). An end tag of any other element is not read. The packet's shape is literal in the requirement, so two implementations give the same bytes. A site that marks no depth, such as a pre-v21 draft, is not an error. The packet says so, and the region line says every read was the whole page.

## D4. One mechanical check, the rest Inferred

Syzygy can check that a shorter-read answer cites a section present on that read's copy. The check is section-granular. It fires only where a section sits inside a removed wrapper, and the requirement says so. [Inferred] The renderer of version 2.65 wraps blocks and figures, never a section, so on current renders the check guards a later renderer. The test fixture puts a section inside a 5-minute wrapper so that the check is exercised. Syzygy cannot check that the reader looked no deeper, and the report says so.

## D5. Grading and bytes unchanged

Grades stay Unknown, `not-graded`. A figure by read counts the reader's own answers and is no grade. While no answers count, every region, review-page and machine-view line is the 2.82 text, so no golden digest of a run without a probe moves. The one exception is a packet left unbuilt by a depth wrapper. The region's why then names the wrapper, as it already names any other reason a packet is unbuilt. The packet's bytes change: format `/2`, a depth and read on each question, the copies and the criteria. Answers bound to a 2.82 packet therefore no longer count at the next render. Every packet change retires answers in the same way. The provider-mode golden does not move.
