# Dossier changelog timeline 2.61

## Patterns

- `syzygy-5dhm-47/R-CHANGELOG-TIMELINE-.*-RAW\.md`

## What was under review

[Observed] The MODIFIED REQ-polaris-generation-034 version 2.61 (numbered 2.47 when reviewed, then built over the v2.44 rough-edge markers; rebuilt over the v2.48 docs and code, the v2.49 imports corroboration and the v2.50 view levels, then renumbered 2.61 and rebuilt over the v2.54 code excerpts, the v2.55 view levels errata, the v2.56 code excerpts errata, the v2.57 identity screening and the v2.58 walk coverage, after review, its additions unchanged but for the repairs below), in `openspec/changes/archive/polaris-v1/dossier-changelog-timeline/` (recognizer `changelog-heading` v1, the render's `changelogTimeline` member and `reference/timeline.html`; bead syzygy-5dhm.47), its implementation, evidence scripts and reconciler wiring, bound by the commit in the raw's head. The adoption row A-341 existed at the reviewed commit and was re-bound to the rebuilt spec after it. The review establishes no adoption.

## Last verdict of record, and where the findings landed

[Observed] Review 1 records `CONFIRM WITH EXCEPTIONS` (`syzygy-5dhm-47/R-CHANGELOG-TIMELINE-1-RAW.md:3`) with five findings.

- F1 (Important; a heading the value checks refuse left its file's timeline with no `Not established.` statement, and "No changelog file gave an entry" was said when every entry was withheld): each timeline now carries its file's `valuesLeftOut`; the page states a refused heading under its file's timeline and on the floor, each opened by `Not established.`, and says `No changelog file gave an entry the value checks admit` when that is why no timeline is shown. The requirement states all three, a scenario asserts them, and a page test pins the literal markup.
- F2 (the page's note named six of the eight candidate names): the note names all eight, pinned by the page test.
- F3 (a Markdown sub-heading or a commented-out heading naming another product's version is read as an entry): disclosed, not changed: the requirement names both cases and the page note names the sub-heading case. Narrowing the grammar is a new recognizer version.
- F4 (the coverage line said "read for headings" for the Observed files; the evidence sentence omitted the byte-order mark): the coverage line says `Observed`, and the evidence sentence names the byte-order mark.
- F5 (the version tag does not exist yet): recorded, not repaired here: the tag is created at the commit A-341 names when the change lands, which this branch does not do.

[Observed] Rule-6 run 1 (`docs/evidence/syzygy-5dhm-47/changelog-timeline-mutants-run1-2026-11-28.json`) killed 49 of 53 at the repaired code; fixtures were added for its four survivors (an indented setext text line, an indented reStructuredText title, a redacted body and the per-quote secret check, the last two through screen doubles because the real screen excludes such a body whole first). The spec was rebuilt by its script for F1, F3 and F4, then rebuilt over v2.48, v2.49, v2.50 and, renumbered 2.61, v2.54, v2.55, v2.56, v2.57 and v2.58, so the adopted digest differs from the reviewed one, and no review has read the repaired bytes.

[Observed] Rule-6 run 2 (`docs/evidence/syzygy-5dhm-47/changelog-timeline-mutants-run2-2026-11-28.json`) killed 52 of 53; its survivor, the timeline page swapped with the docs-and-code page, is now pinned by a contents-order test. Run 3 (`docs/evidence/syzygy-5dhm-47/changelog-timeline-mutants-run3-2026-11-29.json`) killed 53 of 53 at the v2.61 head before the last merge of main, which changed no file of this change but the merged call site in `render.ts`.

[Observed] The reconciler wiring mutants (`docs/evidence/syzygy-5dhm-47/changelog-timeline-reconcile-mutation-2026-11-29.json`) killed 11 of 12 under `--check`. The survivor drops the changelog row filter from the code excerpts selftest cases; those cases run only under `--selftest`, never under `--check`, so this harness cannot kill it. It was not run under `--selftest`. The `--selftest` at the same commit passed 793 of 793 mutants with 240 of 240 controls.
