# 03 — One Kernel, Three Surfaces

> **Candidate topology — non-authoritative.** Grounded in adopted doctrine
> (incl. D1, D10, D15, D16, D17) and accepted RFCs 0001–0009; VIS-4 governs
> topology updates. Where this diagram and an RFC disagree, the RFC governs.

## What this shows

One semantic kernel computes truth, and four co-equal consumers project it;
no surface is ever independently authoritative.

- **The kernel:** temporal project graph plus evaluation engine.
- **The consumers:** three human surfaces and the machine query plane.
- **The shared input:** one evidence drawer fact set per `(selection,
  evaluation, scenario context)`.

```mermaid
flowchart TB
    subgraph Kernel["One shared semantic kernel [target] — semantics in .syzygy/governance/, never forked (architecture.md)"]
        Graph["Temporal Project Graph<br/>V0-core entities + closed relations (RFC1-5/25);<br/>six state planes: desired / proposed / observed /<br/>inferred / execution / historical (RFC1-22)"]
        Eval["Evaluation engine<br/>evaluation = (source snapshot, as-of instant);<br/>deterministic layer identical across runs (RFC2-3; VIS-7)"]
        Drawer["Single evidence drawer fact set —<br/>one per (selection, evaluation, scenario context):<br/>identity, epistemic state, evidence links, provenance,<br/>warrant, challenges, policy visibility (RFC6-18/19)"]
    end

    subgraph SurfacesBox["Projections [target] — independently navigable, never independently authoritative"]
        Polaris["Polaris — intent/<br/>intent & comprehension surface"]
        Trajectory["Trajectory — work/<br/>gaps, work, convergence surface"]
        Orrery["Orrery — map/<br/>grid-like 3D city twin: capability home,<br/>deterministic rules, multi-topology views,<br/>stories, estimates &amp; A→B history (D1, D15–D17; RFC-0009)"]
        API["Machine query plane —<br/>co-equal, V0-mandatory (v1.md);<br/>agents see what the owner sees"]
    end

    Eval -->|"immutable observation records (deterministic facts only, RFC2-6)"| Graph
    Graph -->|"one fact set per selection (RFC6-18)"| Drawer
    Drawer -->|"same facts, labels, provenance"| Polaris
    Drawer -->|"same fact set"| Trajectory
    Drawer -->|"same fact set"| Orrery
    Drawer -->|"verbatim label + tier + reason + freshness (RFC6-13/14)"| API
```

## Authority boundaries

- **Single truth-computer** (`architecture.md`): surfaces render and never
  adjudicate contradictions or fork shared definitions (monorepo realization).
- **Co-equal machine plane** (`vision.md`, `RFC6-13`): no UI-only or
  endpoint-only truth.
- **One drawer & coordinate boundary** (`RFC6-1/18`, `D16`, `RFC9-53/54`):
  kernel selection references use kernel identities, while Orrery's interaction
  and LLM story interface accepts `file:line_number` source coordinates
  directly and resolves them deterministically onto the capability-mapped city.
- **Rendering equivalence** (`SDR-27`, `RFC6-22/23`, `RFC9-46`): 3D, 2D, table,
  and machine views agree over the same declared scope (disagreement is
  release-blocking).

## Polaris explanation placement

[Observed] The first-generation dossier placement is archived (A-442, tag
`polaris-v1-final`).

[target] The `polaris-explanation` capability
([specification](../../../openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md),
[design](../../../openspec/changes/polaris-explanation-rewrite/design.md#where-it-lives))
lives in two places: `packages/polaris-explanation` (pure core, importing only
`packages/support`) and `apps/syzygy` (`explain` command composition root). Its
output is derived, written outside observed repositories and governed planes,
and serves presentation only.

## [target] vs already true

- **[target]:** full shared kernel, graph, evaluation engine, drawer, and
  projections beyond shipped POC/CAP1 slices (see [`PROJECT-STATUS.md`](../../../PROJECT-STATUS.md)).
- **[Observed] today:** surface charter and codenames (`SDR §1–2`), `.syzygy/`
  directory layout (`architecture.md`), Orrery's historical scope (`D1`), 3D
  grid city vision + LLM story backend (`D15`), `file:line_number` interaction
  mandate (`D16`), deterministic mapping rules, speculative estimation surface,
  and graduated `A → B` historical timeline/diff (`D17`), and extended contract
  (`RFC-0009`, `A-518`, `A-521`).
