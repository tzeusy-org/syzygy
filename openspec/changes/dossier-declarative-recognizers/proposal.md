# Dossier declarative recognizers — version 2.72

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over CLI and library packs 2.69 (design D1).

## Why

- [Observed] The 2026-11-21 vision pursuit (`docs/pursuits/2026-11-21-vision-pursuit.md`, Q9) asks that a dossier of any codebase be asked the questions that suit its shape. Slices 1 and 2 (versions 2.4 and 2.69) moved technology dimensions and page plans into versioned shape packs.
- [Observed] Bead syzygy-3efd.45, slice 3, asks that a pack may declare simple recognizers, a path pattern plus a JSON, TOML or YAML field, that yield derived reference tables such as commands, routes or configuration keys. Its proof is a key-value server's command files recognized with no code specific to that project. Its exclusions: recognizers are data, never code in a pack; the same staging as other recognizers (fixtures and a mutation run before Observed).
- [Observed] Version 2.69's text fixes a pack's members per format, and no clause lets check derive anything from a pack. So the slice is a spec change, not code only.

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Three paragraphs follow version 2.69's page-plan paragraph:

- the third pack format and a recognizer's members, including the path-pattern grammar (design D2, D3);
- the candidates, dispositions, parsing, faults and rows (D4, D5);
- the report member `referenceTables` and its limits (D6).

Six scenarios are added after "Excluded paths and near misses hold no trait" (D8). The Case, Observable, Oracle and Falsifier lines each gain one clause. REQ-034 goes from 438 to 444 scenarios, and Polaris from 768 to 774.

## Non-goals

[Inferred] Left out:
- any shipped pack declaring a recognizer, so any table on a real run: a later version, staged with its own fixtures and mutation run (D7);
- a pack read from a file at run time, or written by an operator: the one route for a pack of format 3 is a pack set injected under test (D11);
- a check finding from a table, or a table in a check record, brief, page, figure or `machine.json`;
- recognizers over any format but JSON, TOML and YAML, any pattern beyond one `*` per segment, any value but a string cell;
- any draft schema, brief version, rendered page or provider-mode byte.
