# Deciding question-kind coverage from the schema's kinds of place

Rule `question-kind-coverage` version 1 (`packages/polaris-dossier/src/question-kind-coverage.ts`) is a pure function of the draft and the tree facts of rule `top-level-unit` version 1. It reads no blob, calls no model and reads no word of the draft.

## Why the schema's kinds, not the author's declarations

Version 2.32's `question-kind-floor` counts the author's own `questionKinds` rows. The pilot dossier declared kinds for 47 blocks and still answered few where-to-change questions. This rule reads only what the schema already makes the author choose: a section's pillars and page type, a diagram's kind and home, an element's kind, a task route. So a declaration cannot fill a gap. The mapping is one table, `PLACE_KINDS`, which the specification states in full.

## Units and reach

The major units are rule `major-unit` version 1's: the whole repository, then each top-level directory holding at least 1 in 20 of the listed files, at most 8. A place answers for the whole repository. It answers for a directory only where a citation inside it, by the JSON path `collectCitations` gives, names a path under that directory. The match is a plain prefix: every place's path ends in `]` or is `$.introduction`, which no other member's name begins, so `$.sections[1]` never reaches into `$.sections[10]`.

## What the table leaves out, and what a gap means

The element kinds `table`, `definitions`, `cards`, `details` and `analogy`, a callout of another tone than `caution`, the chart kinds and the running example answer nothing: none of them says by its kind which question it answers. So a reported gap can be a limit of the table rather than of the dossier. The rule is also a presence floor: one place of a kind answers it for the whole repository. Over the stored Redis and psf/requests runs it finds no gap for `.` or `src`; it does not by itself detect the pilot's 4 and 29 percent, and its value is in the major directories the reading content cites least.

A kind the draft names is looked up only among a table's own rows, so a value such as `constructor` answers nothing and never throws.

## Unknown, never zero

Before draft schema v24 a section carries no page type, so most kinds have no place that could answer them: the coverage is Unknown with that reason. It is also Unknown where the pinned tree could not be listed, or where the computation throws.

## Report only

Check carries `questionKindCoverageAdvice` on its report, beside `questionKindAdvice` and `topUnitAdvice`. For a draft of schema v24 or later the render adds the group `review-question-kinds` after `review-top-units` on `review.html`; a draft before v24 gets no group, so its pages keep their bytes. Neither is a finding, gate, stored record or `machine.json` member; the group's one item joins the machine view's claims, as every review-page item does.

Check and render both read page types from the draft before `withoutPageScaffolding` sets them aside for every other reader.
