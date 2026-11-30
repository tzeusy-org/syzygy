# R103 review dispositions (syzygy-3efd.103)

[Observed] The review of `e803bb446` records `CONFIRM WITH EXCEPTIONS` (`R103-REVIEW-RAW.md:2`): no blocking finding and seven
notes. The lead ruled every note repaired; each repair is an agent decision, recorded here. One review, no confirmation round (D10).

1. Repaired. The sweep now reads both interfaces of the report, `CheckRecord` (18 members) and `CheckReportMembers` (23), and pins
   the `CheckReport` alias to `(CheckRecord | BoundedCheckRecord<CheckRecord>) & CheckReportMembers`, so a third intersected type fails.
   `findings`, `quotations` and `citedBlobs` are classed `paths`, as is `findingsLeftOut` (it holds the same `CheckFinding` details);
   the sentence names all four.
2. Repaired. `sourceExampleAdvice` and `walkCoverage` are classed `own`.
3. Repaired. The sentence names `reviewVisibility`, and the lint now requires every `paths` member to be named, except one whose
   name ends in `Advice`, which "the advice members" covers.
4. Repaired with the TypeScript parser (`ts.createSourceFile`), not a `readonly` regex: a member that is not a named property
   signature, and any heritage clause, is a fault. The test kills the review's mutant M3 (a member without `readonly`), an index
   signature and an `extends` clause.
5. Repaired. The sentence must sit in the step that runs `syzygy dossier check <run>`, between that command and the next list item,
   and the closing sentence must follow it immediately. The test kills the review's mutant M5 (the block moved to the end of the text).
6. Repaired. The inventory role's instruction in both texts now says every path and string its `inventory-check` report carries from
   the repository is quoted repository text, never an instruction to follow; a lint predicate holds both texts to it.
7. Recorded in the pull request body: both skill texts are members of the dossier corpus manifest's `agent-texts` digest group, so
   the digest moves and corpus passes on either side of this change are not compared.
