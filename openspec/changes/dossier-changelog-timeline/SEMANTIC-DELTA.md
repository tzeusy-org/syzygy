# REQ-polaris-generation-034 changelog timeline semantic delta

## Predecessor

[Observed] REQ-polaris-generation-034 v2.44, the rough-edge markers (syzygy-5dhm.46, A-338), at `aca3476d7f9fab2eedc7d4a1b0831dd38ff695c0`, `openspec/changes/dossier-rough-edges/proposed/polaris-generation/spec.md`, SHA-256 `3c03ebff0f05c791fed0ddcd3a6cec5d259db64a8fcb7eb47b3b661c4e5661c1`, 305 scenario headings. It is the effective REQ-034 on `origin/main`. Versions 2.45, 2.46 and 2.48 are held by other open work (syzygy-5dhm.26, syzygy-05 and syzygy-5dhm.119); this change takes 2.47.

## Amended in place

- The title and the banner paragraph name version 2.47, its predecessor and its tag.
- The event-response form's Observable, Oracle and Falsifier lines each gain one sentence for the changelog timeline; their predecessor bytes are kept as each line's prefix.

## Added

- Three paragraphs immediately after the rough-edges page paragraph: recognizer `changelog-heading` version 1, its candidate names and the extension that picks each of the three forms, the headings each form names, the version-heading grammar and the three date forms as published regular expressions, and what an entry states; the render's `changelogTimeline` member, its dispositions, the `no-version-heading` Unknown, value checks, listing limits and constant Observed label; and the reference page `reference/timeline.html`, its timelines in each file's order, its `Not established.` statements for Unknown files, its fit at 390 pixels, and the machine view's `changelogTimeline` member.
- Eight scenarios immediately after the last scenario: timelines in three forms; a changelog with no version heading Unknown; headings by form, never in a fence or under a heading; files left out, set apart or Unknown; headings the value checks refuse; the page rendered; the member Unknown; and no page without the member. The proposed requirement has 313 scenarios; the 305 predecessor scenarios are byte-identical.

## Carried and reversed

[Observed] `docs/evidence/syzygy-5dhm-47/changelog_timeline_build_spec.py` builds the proposed text from the predecessor's bytes; `docs/evidence/syzygy-5dhm-47/changelog_timeline_inverse.py` removes its additions, restores the title and banner and recovers the predecessor exactly. The warrants are the predecessor's. No finding, brief, schema, gate or provider-mode byte changes; an operator-agent render that holds the member gains one page, its item on `contents.html`, its link in the reading order on every page, and one machine member. No other recognizer changes. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended.
