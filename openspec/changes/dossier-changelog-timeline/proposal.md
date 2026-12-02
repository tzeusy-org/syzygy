# Read a repository's release history from its changelog headings

## Why

[Observed] Pursuit move R9 (`docs/pursuits/2026-11-21b-vision-pursuit.md`) found that the why of a project lives partly in its release notes, and that the newest stored draft cites release notes only as what changed, never as a dated history. A changelog's version headings can be read exactly from admitted blobs, without running anything, fetching a tag or contacting a registry.

## Change

[Inferred] Amend REQ-polaris-generation-034 in full. Each operator-agent render derives a `changelogTimeline` member: every version heading recognizer `changelog-heading` version 1 reads in the admitted changelog and release-notes files of the pinned tree (CHANGELOG, CHANGES, HISTORY, NEWS, RELEASES and release-notes names, in Markdown, reStructuredText or plain text). A heading is an entry only when its whole text matches a published version-heading grammar, with an optional date in one of three published forms; the lines under a heading are never read. Each entry is an Observed row with its heading quoted from the blob read, and each file is one timeline in its own order. A file that writes no version heading is Unknown, never an empty timeline. A reference page, `reference/timeline.html`, renders each timeline and the files whose timeline is Unknown, and says that an entry never means a version was released. A render without the member, and every provider-mode render, is unchanged. REQ-polaris-generation-033 and REQ-polaris-generation-035 are not amended. The dated "how it got here" cards that quote an entry's reason are slice 4 (syzygy-5dhm.48).
