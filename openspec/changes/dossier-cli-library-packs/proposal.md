# Dossier CLI and library packs — version 2.69

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over state figure errata 2.68 (design D1).

## Why

- [Observed] The 2026-11-21 vision pursuit (`docs/pursuits/2026-11-21-vision-pursuit.md`, Q9) asks that a dossier of any codebase be asked the questions that suit its shape. Slice 1 (syzygy-3efd.43, version 2.4) moved RS-11's server-only dimensions into versioned shape packs and shipped a neutral default pack.
- [Observed] Bead syzygy-3efd.44, slice 2, asks for two more packs, for command-line tools and for libraries, each with a page plan suited to it. Its acceptance: the Rust CLI and the Python library synthetic shapes of syzygy-3efd.23 each select their pack and get its page plan, and two traits compose into one brief with no duplicated topic.
- [Observed] Version 2.4's text ships exactly two packs and one trait rule, fixes a pack's members, and has nowhere for a page plan. So the slice is a spec change, not code only.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Three paragraphs follow the shape-pack paragraph that places RS-11's composed dimensions:

- the second pack format with its `pagePlan`, and the two packs byte for byte (design D2, D3);
- the trait rules `cli-entry` and `library-entry`, version 1 (D4);
- the page plan's composition, where it goes in the composed standards text, and the members the brief record and check's structure record gain (D5).

Six scenarios are added, after "Pack selection recorded and deterministic" (D6). Seven carried lines are amended in place: two 2.4 sentences name their version, version 1's equality names the page plan, and the Case, Observable, Oracle and Falsifier lines cover the new behaviour. REQ-034 goes from 432 to 438 scenarios, and Polaris from 762 to 768.

## Non-goals

[Inferred] Left out:
- declarative recognizers, a pack read from a file at run time, and any pack an operator writes: syzygy-3efd.45;
- a check finding that a draft follows, or departs from, a page plan: the plan is advice;
- any draft schema, brief version, rendered page or `machine.json` byte; any provider-mode byte;
- more shapes (Node packages, Terraform modules), each a later pack with its own trait rule; the corpus's survey of the new traits.
