# Dossier decision-record harvest — version 2.75

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over page views 2.74 (design D1): first drafted and reviewed over declarative recognizers 2.72, and rebuilt over 2.73 and then 2.74 as each landed first.

## Why

- [Observed] The 2026-11-21 vision pursuit (`docs/pursuits/2026-11-21-vision-pursuit.md`, Q9) asks that a dossier of any codebase be asked the questions that suit its shape, in the project's own words. Slices 1 to 3 (versions 2.4, 2.69 and 2.72) moved dimensions, page plans and recognizers into versioned shape packs.
- [Observed] Bead syzygy-3efd.46, slice 4, asks that a pack can harvest a repository's own decision records as cited cards, and read its docs-site navigation to name Poles in the project's vocabulary. Its exclusions: decision records are governance-text, so they are sent and rendered as that class, never as project documentation; and nothing is harvested from a withheld blob.
- [Observed] Version 2.72's text fixes a pack's members per format, and its recognizers read only JSON, TOML and YAML fields into tables. So the slice is a spec change, not code only.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Three paragraphs follow version 2.72's reference-tables report paragraph:

- the fourth pack format and a harvester's members (design D2);
- the candidates, the class gate, the reading rules and the faults (D3 to D5);
- the report member `harvests` and its bounds (D6, D8).

Six scenarios follow version 2.72's last recognizer scenario (D9). The Case, Observable, Oracle and Falsifier lines each gain one clause. REQ-034 goes from 480 to 486 scenarios, and Polaris from 810 to 816.

## Non-goals

[Inferred] Left out:
- any shipped pack declaring a harvester, and so any harvest on a real run: a later version, staged with corpus evidence (D7);
- a card or seed on any page, figure, brief, check record or `machine.json`: they are advice on check's report. A card reaches a page only as a quotation the author's draft makes, verified and classed as every quotation is;
- a record the policy withholds, such as one under a `decisions` directory: harvesting it would need a policy change, which this version does not make (D3);
- MADR front matter, a status written other than under a `Status` heading, `.rst` and AsciiDoc records, nested navigation entries, and a navigation file in any format but JSON, TOML and YAML (so no `sidebars.js`, which is code);
- any draft schema, brief version, rendered page or provider-mode byte.
