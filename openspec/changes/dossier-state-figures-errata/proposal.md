# Dossier state figure errata — version 2.68

[Inferred] Candidate agent-decided change under VIS-4 as amended by GOVERNANCE-SIMPLIFICATION-D10, built over claim-ledger equality 2.83 (design D1), and named as errata over the wordings of state figures 2.67 and running example 2.66.

## Why

- [Observed] Implementing 2.67 (syzygy-3efd.63) found two places where its text contradicts the requirement it amends:
  - in a draft that takes the model of version 2.24 (schema v12, and v14 or later; v13 takes none) a graph kind's members are a `view`, never `nodes` and `edges`, yet 2.67 names the graph record as "`nodes` and `edges`" four times, in the kind table, in the brief v31 paragraph and in two scenario details, and says a state figure carries its members "in place of `nodes` and `edges`";
  - the old-names scenario says the v23 copy of a v20 draft renders the v20 bytes "apart from any byte that names the draft's schema or digest", but a v21 or later schema asks for reading depth (version 2.65), so the overview and the size report differ in more than that.
- [Observed] The code review of the running example (syzygy-3efd.54) found that 2.66 contradicts itself on the fidelity packet: its analogy paragraph puts the analogy's likeness and limit in the packet's list of claims for every v22 draft, while its earlier-schemas paragraph says a v22 draft with no example and no analogy has the v21 packet "apart from ... the packet's analogy sentence".

## What changes

[Observed] One MODIFIED requirement, REQ-polaris-generation-034 ("Agent brief and mechanically checked draft"), with its complete text in `proposed/polaris-generation/spec.md`. Seven wordings change, each quoted before and after in `design.md` D2 to D4; nothing else.

## Non-goals

[Inferred] The following are left out:
- any change to the state figure itself, its schema v23, its findings or its layout;
- any change to reading depth, so that a v23 copy renders a v20 draft's overview: a v21 or later draft asks for depth by its schema, as 2.65 decided;
- removing the analogy sentence or the analogy's halves from the packet of a v22 draft with no analogy: 2.66's analogy paragraph decided that, and the code does it.
