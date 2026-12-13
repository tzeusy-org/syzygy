# Polaris explanation 0.2.15 · what the checks establish

This amendment to [0.2.14](SEMANTIC-DELTA-0.2.14.md) addresses
`syzygy-x0j4.54` under VIS-4, CC-REV-2 and CC-SPEC-10. The
[specification](specs/polaris-explanation/spec.md) retains 24 requirements
and 40 scenarios. The [adoption log](../../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md)
and version tag identify the adopted bytes.

[Observed] The second audit at `d93b0fdf7` reported missing checks on
refused pages, an equivalent that repeated its own drawing and a lost
over-budget assessment. The amendment baseline is `635b5bb55`. Its
`rounds.ts` already matches findings by class and subject. Its
[design](design.md) previously told builders to discard even an invalid
assessment on overrun.

[Inferred] This is a medium amendment. VIS-1 and VIS-2 require that a
reader can distinguish observed failure from missing evidence. Preserve
the existing core and command boundary, recipe, threat model, closed
list and independent browser oracle. The shape scan flagged
`docs-exceed-code`, `oversized-doc` and `governance-lines`. Amend existing
checks in place without adding a surface, guard or service.

## Decisions by requirement

| PEX-REQ | Ambiguity at 0.2.14 | Reading at 0.2.15 and reason |
|---|---|---|
| 002 | Digest of an unread item | Unknown with the intake reason. Computing it would defeat the read limit. A malformed policy fails closed before intake. |
| 003 | Git mask, extra directories and declared provider | Permit only the empty read-only mask over git data. Even an empty untracked directory exposes its name. Check Git modes too. Compare actual destinations independently with the pre-send binding. |
| 005 | Replica probe | Probe the attempt's own mounted directories. A replica can pass while the actual bind is wrong. |
| 010 | Notice without a legal path, local assets and inert text | Use contents for invalid paths and refused non-pages. Only HTML or HTM names count as pages. Local CSS and inline SVG require admitted constructs. A script element differs from comment text. A failed required shell is a recipe defect. |
| 012, 034 | A drawing could supply its own equivalent | Require independent nonblank prose even before a label can be checked. |
| 013 | Static admission appeared to certify visibility | Refuse direct hiding. Record uninspected rendering as Unknown. Cross-rule contrast, tiny positive sizes, clipping and overpainting still face the independent visible-focus and keyboard test. |
| 020, 022 | Which references survive refusal and what a quote means | Exclude pages refused before checking. Preserve later results and failures without evidence links. Mark the actual row group. Compare decoded characters with literal source. Preserve the existing letter, number and underscore rule for reproducibility, including cuts beside combining marks or apostrophes. A NUL excludes the entire source file under PEX-REQ-002. |
| 031 | Duplicate inputs and backtracking | One ordered sequence, then branches or limits locally or through onward links. A return to the opening cannot supply them. |
| 032, 034 | Unnamed gap in prose | Require a containing figure even when the name is implicit. This gives the reader a local referent. |
| 040 | An aggregate mentioned in free text | Reject aggregate score fields and generated judgments. Screened prose is evidence of what was said. Its wording cannot decide a score. |
| 050, 052 | Ceiling as kill switch and lost returns | Gate starts and charge missing usage at the ceiling. Charge reported use in full. Retain screened coach outcomes after overrun for accountability without acting on them. |
| 051 | Double counting and skipped checks | Pair by exact class and subject one to one. Distinct subjects stay distinct even when prose is similar. A later candidate with a check not run cannot win on scores. Include final shell links before readiness. |
| 052 | Planted files and lineage | Only verified site bytes enter the manifest and digest set. Record discrepancies. Subject and pin already identify a lineage. |

## Handoff and rollback

[Unknown] Conformance of the integrated implementation. Use
[tasks 3.8–3.10](tasks.md) and the existing independent review and
mutation requirements. Review this delta and its companions together
under CC-REV-6, binding findings to the reviewed commit. The
[capability table](CAPABILITY-COVERAGE.md) updates O-13, O-23 and O-29.
The same contract consequences and warrants apply.

The [proposal](proposal.md) boundaries remain. No change to owner
rulings, detector policy, provider permissions, raw-read scope, sandbox
authority, exposure or release. Keep earlier records under their own
versions. Roll back the amendment and any dependent implementation
together, retaining the adoption history. Missing observations in old
records remain Unknown.
