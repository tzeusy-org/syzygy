# Dossier example premise — version 2.71

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over size and coverage 2.70 (design D1, D7).

## Why

- [Observed] Bead syzygy-3efd.55 (pursuit 2026-11-21, Q14 S2) asks that check verify the running example's premise cites a test, an example or a documentation file, so the example is the project's own and not invented. It is a path-class check only and does not judge the example's quality.
- [Observed] Version 2.66 (syzygy-3efd.54) names the first step the premise. It leaves this rule to a later version, in the sentence "whether its citations name a test or an example file of the project is not checked by this version". Its design says the same: "syzygy-3efd.55 checks what that paragraph cites".
- [Observed] Brief v30 already asks the author to "Start from a real test or example of the project". So a draft written to that brief passes the new rule without change.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`:

- one paragraph after 2.66's example-findings paragraph;
- three scenarios after "A page the example does not pass through is declared passed by";
- five carried lines amended in place: 2.66's deferral sentence, the first running-example scenario's WHEN line, and the Case, Oracle and Falsifier lines.

## Non-goals

[Inferred] The following are left out:

- reading the cited file, or judging whether it shows the case the premise states: that is the fidelity review's judgement;
- any new structure-record rule or version, or any change to the record's `rules` list. The classes are composed from rules the record already names;
- any rule for the later steps, which may cite any source;
- a new draft schema or brief version: the brief already asks for the premise this rule tests;
- re-checking stored drafts at render: the render keeps version 2.66's findings, so no stored run stops rendering.
