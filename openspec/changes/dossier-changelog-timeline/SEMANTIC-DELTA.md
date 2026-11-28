# REQ-polaris-generation-034 changelog timeline semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.54, the code excerpts (syzygy-3efd.33, A-345), at `3f04944bbe4de384cb0bd5c231ae36a01fda1a58`, `openspec/changes/dossier-code-excerpts/proposed/polaris-generation/spec.md`, SHA-256 `24132cde379082c2667057c3a2e326f22fe0cf89426b256436dc84d8a92facd3`, 348 scenario headings. It is the effective REQ-034 on `origin/main`. This change was numbered 2.47 and built in turn over v2.44 (the rough-edge markers), v2.48 (the docs and code), v2.49 (the imports corroboration) and v2.50 (the view levels) as each landed; it was renumbered 2.61 so that it follows v2.54, and rebuilt over v2.54 by the same script. Row A-341 is unchanged.

## Amended in place

- The title and the banner paragraph name version 2.61, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the changelog timeline; their predecessor bytes are kept as each line's prefix.

## Added

- Three paragraphs immediately after the docs-and-code page paragraph: recognizer `changelog-heading` version 1, its candidate names and the extension that picks each of the three forms, the headings each form names, the version-heading grammar and the three date forms as published regular expressions, and what an entry states; the render's `changelogTimeline` member, its dispositions, the `no-version-heading` Unknown, value checks, listing limits and constant Observed label; and the reference page `reference/timeline.html`, its timelines in each file's order, its `Not established.` statements for Unknown files, its fit at 390 pixels, and the machine view's `changelogTimeline` member.
- Eight scenarios immediately after the last scenario: timelines in three forms; a changelog with no version heading Unknown; headings by form, never in a fence or under a heading; files left out, set apart or Unknown; headings the value checks refuse; the page rendered; the member Unknown; and no page without the member. The proposed requirement has 356 scenarios; the 348 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-47/changelog_timeline_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-47/changelog_timeline_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly. The warrants are the predecessor's. No finding, brief, schema, gate or provider-mode byte changes; an operator-agent render that holds the member gains one page, its item on `contents.html`, its link in the reading order on every page, and one machine member. No other recognizer changes. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
