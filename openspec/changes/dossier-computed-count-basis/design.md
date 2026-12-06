# Design — computed-count basis (version 3.00)

## D1. Version and predecessor

- [Observed] The predecessor is REQ-polaris-generation-034 as the dossier review reports amendment 2.97 states it (row A-392, tag `polaris-dossier-review-reports-v2.97`). That was the newest effective REQ-034 on main when this change was drafted; the newcomer probe 2.82 that follows it replaces REQ-035 alone.
- [Observed] 2.98 is used by an open branch (`polaris-dossier-newcomer-depth-v2.98`), and no tag or branch used 2.99 or 3.00 when this change was drafted. The coordinator expected 3.00 or later.

## D2. Why the basis, and not a new number

- [Observed] `docs/evidence/syzygy-5dhm-146/not-found-trace-2026-12-06.json` traces all 52 not-found sentences of the calibration to rendered pages, and none to a draft revision. Its script, `locate_not_found.py`, sits beside it.
- [Inferred] The counts are correct for the population they were counted over. A reader who holds the screened copy counts fewer files, because the screen withholds some. Changing the counts to the screened population would hide part of the tree. Saying the population next to each row lets both readers agree.

## D3. One note per table, a short marker per row

The lead asked for rows that stay readable. Each table or list gets one note before it, with an identifier (`basis-<id>`), and each row ends with a marker: rules and versions, the first seven characters of the revision, and a few words of population, for example `top-level-unit 1 · 498ecd0 · every file listed`. The populations are a closed set in `dossier-basis.ts`, so a page cannot write its own description.

The derived top-level facts appear on the overview's region and on the directory map's page. They use one identifier, `basis-derived-facts`, so both lists keep identical entries, which the computed-maps test already pins. The region is rendered on the overview alone, so the identifier is never repeated within a page.

## D4. Earlier schemas

The notes are drawn at every render, whatever the draft's schema, as the 2.88 legacy notice was. The byte-identity tests now remove exactly the notes and markers with a fixed pattern and compare with the earlier digests, so they still prove that nothing else moved. The size report's page sizes move and are re-pinned.

## D5. Not in this version

- Figure box labels (`src/ (687 files)`) are drawings with their own derived note above them, not table rows. They take no marker.
- The changelog timeline lists dated entries, not counts.
- The check guard against agent-authored statistics (proposal, last paragraph).
