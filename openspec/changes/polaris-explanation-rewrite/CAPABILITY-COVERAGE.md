# Capability coverage — polaris-explanation

> **Travels with the specification it covers, version 0.2.14**, adopted
> with it by agent adoption A-444 at 0.2.0 (VIS-4, CC-SPEC-10); 0.2.1
> (A-456) changed the design profile's version and no obligation.
> 0.2.2 (A-458) amended PEX-REQ-012 and the trust failure (c) note, and
> changed no obligation. 0.2.3 (A-459) changed PEX-REQ-005 and two
> stop-table rows and no obligation. 0.2.4 (A-463) changed the
> design profile's version and no obligation. 0.2.5 (A-461) amended
> PEX-REQ-030, 031, 032, PEX-REQ-040's second scenario and the trust
> failure (a) note, and changed no obligation. 0.2.6 (A-465) changed
> PEX-REQ-005 and one stop-table row and no obligation. 0.2.7 (A-467)
> amended thirteen requirements and four reader notes and changed no
> obligation. 0.2.8 (A-472) changed the design profile's version and
> U-4, and no obligation. 0.2.9 (A-474) changed U-4 alone, and no
> obligation. 0.2.10 (A-475) restated O-4 for the author's
> view, still covered by PEX-REQ-003. 0.2.11 (A-477) amended PEX-REQ-003
> and one stop-table row to admit safe in-tree tracked symbolic links in
> the author's view, and changed no obligation. 0.2.12 (A-478) changed
> the design profile's version (to 6) and U-4, and changed no obligation.
> 0.2.13 (A-481) amended PEX-REQ-001, PEX-REQ-002, PEX-REQ-020 and U-8
> for source-file span-level redaction under
> `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`, and changed no
> obligation.
> 0.2.14 (A-487) clarifies O-25, O-26 and O-29 for the default assessed
> draft, the optional repair handoff and the recorded limit.
> **CC-SPEC-11 coverage table.** The population is the obligations the
> specification's own `## Scope` section declares, O-1 to O-34. Each is in
> exactly one of three sets. Review R1 confirmed the table at commit
> `09ec1444b` as the party other than the author
> (`docs/reviews/syzygy-x0j4/PEX-SPEC-R1-RAW.md`, line 41); rows O-5, O-18,
> O-19, O-21 and O-33 changed after it, in answer to its findings; O-32
> was restated and O-34 added at version 0.2.0, and review R2 read those
> two at commit `763555677`. O-4 was restated on 2026-12-08 in answer to
> R2, and no review has read that row.

`python3 scripts/check_polaris_explanation_spec.py` checks that every
obligation in the specification's scope table has exactly one row here,
that every requirement named here exists, and that every requirement is
named by at least one row. It prints the three set sizes.

| # | Obligation (label only; the scope table is the text) | Set | Requirements, non-goal or what would settle it |
|---|---|---|---|
| O-1 | Pin one commit and record it | covered | PEX-REQ-001 |
| O-2 | Record admitted and excluded source; show exclusions with counts | covered | PEX-REQ-001 |
| O-3 | Screen everything sent, kept or rendered, fail closed | covered | PEX-REQ-002 |
| O-4 | Send only to a declared provider; give a session only checked content, but for an author attempt's read-only view of the pinned commit; record each send | covered | PEX-REQ-003 |
| O-5 | Disclose an author session's unscreened read, wherever one occurs | covered | PEX-REQ-004 |
| O-6 | Never execute the subject's code | covered | PEX-REQ-005 |
| O-7 | Never write into the subject repository | covered | PEX-REQ-005 |
| O-8 | Publish only inert static content; refuse the rest visibly | covered | PEX-REQ-010 |
| O-9 | Publish without changing what a page claims | covered | PEX-REQ-011 |
| O-10 | A text equivalent for every figure | covered | PEX-REQ-012 |
| O-11 | A site that works offline | covered | PEX-REQ-013 |
| O-12 | A primary reading route that works by keyboard | covered | PEX-REQ-013 |
| O-13 | References resolve at the pinned commit; quotations match | covered | PEX-REQ-020 |
| O-14 | Internal links and fragments resolve | covered | PEX-REQ-021 |
| O-15 | A failed reference is shown as failed, at the claim | covered | PEX-REQ-022 |
| O-16 | A resolving reference is never presented as proof | covered | PEX-REQ-022 |
| O-17 | The opening states the supported purpose, or says none is declared | covered | PEX-REQ-030 |
| O-18 | One representative journey, with its branches and limits | covered | PEX-REQ-031 |
| O-19 | Each required relationship drawn or reported missing; every unsupported drawn edge marked | covered | PEX-REQ-032 |
| O-20 | Kinds of statement kept apart; missing evidence is Unknown with a reason | covered | PEX-REQ-033 |
| O-21 | For intent declared in admitted source: intent, implementation and work kept apart, a marked disagreement shown at both sides | covered | PEX-REQ-033 |
| O-22 | A qualification stays with its statement | covered | PEX-REQ-034 |
| O-23 | A six-dimension scorecard, no total, inspected scope named | covered | PEX-REQ-040, PEX-REQ-041 |
| O-24 | An assessment is bound to the one candidate it inspected | covered | PEX-REQ-041 |
| O-25 | Full findings and at most three proposals, handed over only on repair | covered | PEX-REQ-042 |
| O-26 | One assessed draft by default, bounded repairs on explicit selection | covered | PEX-REQ-050 |
| O-27 | Keep the better candidate | covered | PEX-REQ-051 |
| O-28 | One stop reason; ready only on stated conditions | covered | PEX-REQ-051 |
| O-29 | Limit, proposed repairs, rounds started and usage, with missing usage Unknown | covered | PEX-REQ-052 |
| O-30 | A new lineage at a new source commit | covered | PEX-REQ-053 |
| O-31 | Measure whether a reader understood the subject | lawfully out of scope | NG-1 |
| O-32 | Write output only under the operator's output directory, outside every repository | covered | PEX-REQ-005 |
| O-33 | Read a governed subject's declared intent from its governed plane | lawfully out of scope | NG-12, for this version (U-1) |
| O-34 | Commit a kept explanation into a repository or a governed plane | lawfully out of scope | NG-13 (U-6) |

**O-21 and O-33 are two obligations on purpose.** O-21 is what
PEX-REQ-033 requires in this version: intent a subject declares in
admitted source. O-33 is what this version leaves out by NG-12.
