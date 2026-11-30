# Dossier page views — version 2.74

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, drafted over size and coverage 2.70 and rebuilt over example premise 2.71, declarative recognizers 2.72 and then atlas pages 2.73 (design D1).

## Why

- [Observed] Bead syzygy-3efd.41 (pursuit 2026-11-21, Q12 slice 2) asks for a versioned table saying which view each page type owes (overview hero; building-block, runtime and deployment views; a sequence or swimlane per workflow; a matrix for named alternatives), each with an honest "omitted, with reason", and that every figure state the question it answers. Its acceptance criteria: a page missing a required view fails check unless it declares a reasoned omission; every rendered figure shows its question; the provider golden is byte-identical and `npm run check:all` passes.
- [Observed] The effective REQ-034 (2.70, and 2.71, 2.72 and 2.73 over it) has no page type and no view a page owes: a sweep of its text for "page type", "required view", "building-block", "runtime view", "deployment view", "per workflow" and "named alternatives" finds none. The one view a place owes is the overview's hero (version 2.20).
- [Observed] Version 2.33's figure plan carries a question per place, but it is never published: its falsifier names "a plan entry's text reaches a page or a published file" as a regression, and brief v22 says "The plan is not published." So no rendered figure shows its question today.
- [Inferred] A reader who meets a figure without knowing what it answers reads it as decoration (Q12's "forbid decoration"), and a runtime page with no runtime view leaves its main question to prose alone.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034, with its complete text in `proposed/polaris-generation/spec.md`: no line amended in place, six paragraphs and eleven scenarios added (`SEMANTIC-DELTA.md`).

[Inferred] The second criterion, "every rendered figure shows its question", holds for a draft of schema v24 alone: a draft of schema v23 or earlier keeps its bytes, so its figures show none, and the provider mode is unchanged. In a v24 draft it covers every figure on the dossier's pages: each diagram's own `question`, and a fixed question in Syzygy's words on each figure no diagram backs (code excerpts, the derived figure and the computed maps; design D2).

## Non-goals

[Inferred] Left out of this version:
- publishing the reason for an omitted view: `viewOmitted` is read by check alone (design D4);
- a page type for the overview, or any restatement of the hero rule (design D3);
- checking that a page's type is the right one, that a figure answers its question or that an omission's reason holds: these are the author's and the reviewer's;
- deriving a deployment view from compose, Kubernetes or Terraform (syzygy-3efd.42);
- any provider-mode change.
- a question on any figure of a v23 or earlier draft, or of the provider mode, or on the provider pipeline's draft preview (`draft-preview.ts`), which is not a dossier page;
- a quotation guard on `question`, which follows the diagram title it sits beside (design, Residuals).
