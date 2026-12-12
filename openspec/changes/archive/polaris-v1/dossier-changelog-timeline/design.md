# Design

## Why headings alone

[Inferred] The bead asks for a version timeline "classified by heading only". A changelog's body under a heading is free prose: bullets, links, prose that names other versions ("Upgrading from 0.9 to 1.0"). Reading it would mean guessing which version a line belongs to. A heading line is where a maintainer states the version and, often, the date, so the recognizer reads the lines each form names as headings and takes one as an entry only when its whole text matches the published grammar. A heading that names no version (`Unreleased`, `Bug Fixes`) is no entry, and nothing under a heading is read. The quotable reasons inside an entry's body are slice 4's (syzygy-5dhm.48).

## Why three forms, chosen by extension

[Inferred] Markdown (Keep a Changelog, conventional-changelog, GitHub release dumps), reStructuredText (towncrier, Sphinx projects) and plain text (GNU NEWS, Express-style `History`) cover the common changelog files. The extension picks the form, so a line is a heading by that form's rule alone: an ATX or setext heading outside a fence in Markdown, a section title over an underline in reStructuredText, any line not indented in plain text. A file with no extension is read as plain text, which also drops an opening run of `#`, since such files are often Markdown in fact.

[Observed] The Markdown setext rule takes a version line directly under a list or paragraph line. CommonMark would read that line as the paragraph's continuation, but real changelogs write version lines so: lib/pq's changelog has five version headings, each directly under a list line, and a rule that required a blank line first took none of them (`docs/evidence/syzygy-5dhm-47/changelog-timeline-before-after-2026-11-28.json`). The whole-line grammar keeps the wider rule from taking prose.

## Why this grammar, published whole

[Inferred] An entry is a version heading's whole text: an optional `[`, one optional word (`Version`, `Release`, a project name such as `pytest`), an optional `v`, a version of two to four numeric parts with an optional PEP 440 or SemVer pre-release and build part, an optional `]`, an optional link target with no space (conventional-changelog's compare link), an optional date with an optional separator (`-`, en or em dash, `/`, `:` or `,`) and optional parentheses, and an optional bracketed tag such as `[YANKED]`. Requiring the whole line keeps out list lines, prose and headings like `Upgrading to 2.0`. The cost: one optional word also admits a plain-text line such as `Fixed 1.9` standing alone; the requirement names it, and the entry still states only that the file writes that line. A heading with a parenthesised word (`v0.10.0 (unreleased)`) is no entry. `docs/evidence/syzygy-5dhm-47/changelog_timeline_patterns_published.mts` checks that the grammar, the date forms and the two Markdown line patterns appear in the requirement verbatim.

## Why dates are as written, and a bad one is null

[Inferred] Three date forms are read: ISO `YYYY-MM-DD`, `Month D, YYYY` and `D Month YYYY`, with English month names. The written text is kept as `writtenDate`, and `date` is its ISO form only where it names a day of the Gregorian calendar: `2009-13-01` stays written and its `date` is null, and the page says it is no calendar date. No date is compared with a tag or a commit, and the page never orders by date: each timeline keeps the file's order, since a changelog's order is the maintainer's statement and a date can be wrong.

## Why Observed, and never "released"

[Inferred] A row states that the blob at a path and revision holds that heading line. That is read from the bytes, so it is Observed, and the quote and blob id let any reader re-check it. It is never a claim that the version was released, or released on that date: no tag, commit or registry is read, and the page says so in its note.

## Why Unknown for a file with no heading

[Inferred] A changelog read whole that gives no entry may be empty, may use a form the grammar does not take, or may be a file named `NEWS` that holds no release history at all. An empty timeline would say "no releases", which nothing established, so the file is Unknown `no-version-heading` and named under "Files whose timeline is Unknown" (VIS-2).

## Why 200 files, and what the screen decides

[Inferred] A repository has few changelogs; a monorepo may have one per package. The recognizer reads at most 200 and lists at most 2000 entries across them, counting the rest. [Observed] The bound screening policy decides which candidates are read: under declared-source policy 2.0.0 a nested extensionless `NEWS` is `unknown-extraction-class`, while a nested `CHANGES.txt` is admitted as project documentation, and every admitted changelog is project documentation, so a run whose statement does not list that class withholds every one (`class-not-consented`). Over Syzygy's own tree at `5d1f3c680` the one candidate, a `HISTORY.md` under `.syzygy`, is `unknown-extraction-class`. Over four Go module changelogs from the local module cache, three were read and gave 40 entries against 41 version headings counted by hand (the one missed is `v0.10.0 (unreleased)`), and the fourth was excluded whole by the secret detectors, so its 51 headings are Unknown, never zero.

## Why render-only

[Inferred] As with the test names and the rough-edge markers, the member is derived at render only: check writes none and the brief says nothing of releases. Citing an entry as evidence, and the dated rationale cards, are syzygy-5dhm.48's slice.
