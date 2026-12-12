# Dossier size and coverage — version 2.70

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over CLI and library packs 2.69, rebuilt from state figure errata 2.68 after review (design D1).

## Why

- [Observed] Bead syzygy-3efd.47 (pursuit 2026-11-21, Q10 slice 1) asks that Syzygy pick a size tier from first-party bytes and the unit count, partition the tree, and show a coverage map with deep-read, derived-only and withheld bands, counted in first-party bytes so that vendored code does not flatter it; for a private repository no size of an excluded or withheld blob is used or shown (the policy's code-structure rule).
- [Observed] The effective REQ-034 says nothing of a size tier, a partition or a coverage map, and its structure record reads "no file body, size or object id", so a byte measure needs a rule of its own.
- [Inferred] Q10's scale ladder (read everything; partition; deep-read the central units and give the rest derived-only cards; atlas pages) needs this measurement first, and a reader of any dossier gains an honest statement of how much of the first-party code the session reports reading.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034, with its complete text in `proposed/polaris-generation/spec.md`: two lines amended in place, five paragraphs and ten scenarios added (`SEMANTIC-DELTA.md`).

## Non-goals

[Inferred] Left out of this version:
- any scout session, atlas page, brief change or page plan chosen by the tier: the tier is stated and chooses nothing;
- reading a file body to measure it, or a line count;
- deep-read evidence beyond the discovery account's `inspected` list (citations, excerpts): a later version may widen the band's evidence;
- in a private repository, the size of any blob: its bands and parts count files, and its tier is Unknown (design D4).
