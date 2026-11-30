# Dossier term order — version 2.78

[Inferred] A candidate change, decided by an agent under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10. It is built over deployment view 2.77, the newest effective REQ-034 on main; it was first drafted over glossary terms 2.76 and rebuilt over 2.77 when that version landed (design D7).

## Why

- [Observed] Bead syzygy-3efd.52 (pursuit 2026-11-21, Q8 S3) asks two things:
  - glossary terms record where they are introduced;
  - check advises when a term is used before that point.
  - Its exclusion: advice only.
  - Its acceptance: the advisory fires only for a use before the introduction point, and the provider golden stays byte-identical.
- [Inferred] A glossary pop-up helps a reader only once a term has a link. The argument still has to introduce a term before it relies on the term.
  - Since version 2.65, a reader may stop after the first block of each section. A term introduced deeper than its first use is then never introduced for that reader.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034. Its complete text is in `proposed/polaris-generation/spec.md`. The change adds three paragraphs and twelve scenarios and amends no line (`SEMANTIC-DELTA.md`).

- Draft schema `polaris-dossier-local-draft-v27`: each terminology item may carry `introducedIn`, the `id` of the block that introduces its term.
  - Check reads it; nothing publishes it.
  - It is a `field-version` finding in an earlier schema.
- Check's report gains `termOrderAdvice`, from rule `term-order` version 1. It is advice only, never a finding.
  - It lists each block that uses a term before the term's introduction in the reading ledger's order (`before`), or at a shallower reading depth than the introduction (`shallower`). A `shallower` use is a use before the introduction for a reader who stops at that depth, which is how this change reads the bead's acceptance criterion 1 (design D4).
  - It also lists introductions that name no block (`unresolved`) and introducing blocks that never use their term (`unused`).
  - It counts entries whose term a secret detector matches (`withheld`).
  - An earlier draft gets `undeclared`; a failed computation gets `unknown`.
- Brief v35 issues schema v27 and asks for `introducedIn`.

## Non-goals

[Inferred] This version leaves out:
- any finding from the rule, and any rendered or recorded byte (design D6);
- deriving the introduction from the text (design D2);
- reading task routes or the worth-knowing callout as places of their own (residual R2);
- render-time depth promotion (residual R1);
- the provider mode.
