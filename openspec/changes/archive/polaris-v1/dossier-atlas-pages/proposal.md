# Dossier atlas pages — version 2.73

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over size and coverage 2.70 and rebuilt over declarative recognizers 2.72 (design D10).

## Why

- [Observed] Bead syzygy-3efd.48 (pursuit 2026-11-21, Q10 slice 2) asks that very large repositories get atlas pages: derived-only cards (name, path, dependents) for the units nobody read in depth, grouped by domain, with derived facts only, no authored prose, and no size shown for a withheld blob in a private repository.
- [Observed] Version 2.70 names the `atlas` tier ("where the tree needs pages of its own per domain") and says the tier chooses nothing yet. The effective REQ-034 has no page that states the units a session did not read.
- [Inferred] In a tree of hundreds of packages, a dossier that explains ten of them says nothing of the rest. A page of cards, each derived by rule, shows the reader the whole population and which part the session read, without a word of the session's own.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034, with its complete text in `proposed/polaris-generation/spec.md`: four lines amended in place, four paragraphs and twelve scenarios added (`SEMANTIC-DELTA.md`).

## Non-goals

[Inferred] Left out of this version:
- any scout session, brief change or draft schema change: the atlas is computed by the render and needs nothing from the author;
- cards for units no manifest file marks (a bare top-level directory): the derived structure's directory map already states those;
- dependents in any language but TypeScript, or from manifest dependency declarations, since a name match is a claim that a declaration resolves (version 2.9);
- any size, line count or object identifier on a card, in either visibility, and any prose but a declared name that passed the value checks (design D2, D6);
- domains below the top-level directory (design D7).
