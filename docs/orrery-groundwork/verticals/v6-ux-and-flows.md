# Vertical 6 (V6): User Experience, Navigation Ergonomics & 5 Real-World UX Flows

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical grounding (`[Observed]`):** [design-tokens.ts](../../../apps/three-surface-poc/src/design-tokens.ts), [RFC-0009](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract.md) (`RFC9-1..54`), and `/home/orca/orca/projects/ontological/ontological` (`cc3ff462ac90`: `25` `openspec/specs/` capabilities, `14` entries in `openspec/unbuilt`, `frontend/` holding only `README.md`, recent agent fleet commits `6a306aa` / `cc3ff46` / `3cac93c`).

## 1. Core UX Principles & Information Architecture

- **Existing design system (`[Observed]`):** [design-tokens.ts](../../../apps/three-surface-poc/src/design-tokens.ts) establishes reserved dual-carrier claim tokens (`Observed` `#78e1d1`/`●`, `Unknown` `#f3c56f`/`?`, `Proposed` `#aa90ee`/`✧`), freshness glyphs (`▲ △ ✕ »`), `prefers-reduced-motion: reduce`, and a disjoint focus ring (`--focus #b98eff`, ~7.7:1 contrast) so UI focus never collides with claim color.
- **Five binding UX principles (`[Inferred]`):**
  1. **Truth beats polish and frame rate (`VIS-1`, `RFC9-49`):** Never hide Unknowns, never turn missing metrics into `0` or green (`RFC9-27`), degrade only via declared narrowing scopes mirrored identically across 3D and Table.
  2. **Mode honesty (`RFC9-10`, `RFC9-11`):** Home Geography is the capability-anchored default; analytical views always show a persistent non-dismissible not-home strip with one-key `H` return.
  3. **Low-chrome workspace (`llm-ui-smells.md`):** The city/table *is* the workspace — no KPI card walls, no `01 //` eyebrows, no pulsing `LIVE` badges on snapshots (`RFC9-50`), no floating `"Drag to orbit"` hints, no prose explaining self-named controls.
  4. **Accessible & non-visual parity (`RFC9-46`, `RFC9-48`):** Co-equal Tabular view, full keyboard operation without camera skills, textual epistemic labels on every state, zero ambient motion.
  5. **Discoverable accelerators (`RFC9-53`):** Visible controls advertise single-key bindings; `/` jump accepts `file:line_number`, paths, symbols, or capabilities.

### Viewport Hierarchy (`[Inferred]`)

- **Desktop (`1440×900`):** 44px top command bar (`Project`, `1–5` View switcher, `/` Quick Jump, `Overlays`, `T: 3D | Table`) → 32px persistent non-dismissible context strip (`snapshotRevision`, `as-of`, active analytical-plane marker + `H Return to Home`, hidden-by-filter count) → flex primary stage (3D canvas or co-equal Table + compact generated legend pill + bottom story step transport) + collapsible 380px right drawer (`Inspect` / `Story` / `Legend`).
- **Narrow / Mobile (`390–412px`):** Compact 2-row top bar + sticky context strip; defaults to **Tabular / District List** on `≤480px` with one-tap `3D` toggle; Inspector/Story/Legend opens as a snap bottom sheet (`35%` peek / `80%` full), never squeezing the canvas below `360px`.

### Keyboard & Camera Grammar (`[Inferred]`)

| Input | Scope | Action |
|---|---|---|
| Left-drag / Shift-drag / Wheel | 3D Stage | Orbit (clamped `15°–85°` pitch) / Pan / Zoom to cursor |
| `W A S D` or Arrows (`Shift` fast) | 3D Stage | Pan camera along grid (`Q`/`E` snap `45°`, `+`/`-` zoom, `0` reset) |
| `/` | Global | Focus Quick Jump (`file:line_number`, path, symbol, capability; `RFC9-53`) |
| `1` `2` `3` `4` (`5`) | Global | Switch view: Home, Lines of Code, Code Maturity, Import Clusters (Crate Anatomy) |
| `H` | Global | Return immediately to Home Geography & restore Home camera (`RFC9-10(c)`, `RFC9-11`) |
| `T` | Global | Toggle co-equal **3D ↔ Tabular** surface preserving selection/filter/story (`RFC9-46`) |
| `P` / `F` | Global | Pin/unpin selected building / Focus camera (or scroll Table) onto pinned building |
| `[` / `]` | Story active | Previous / Next story step |
| `L` / `I` / `S` | Global | Open Legend, Inspector, or Story drawer tab |
| `Esc` | Layered | Close menu → clear story highlight → clear selection (never dismisses not-home strip) |

## 2. Summary of the 5 Concrete Real-World UX Flows

Full step-by-step walkthroughs, Mermaid diagrams, failure states, and keyboard equivalents live in [02-ux-flows.md](../02-ux-flows.md).

1. **First-Contact Orientation (*"What is this repo & where is truth Unknown?"*):** Opens `ontological@cc3ff46` on Home Geography — surfaces `25` declared capabilities, vacant `C25 frontend-browser` (`? Unknown · mapping-coverage-absent` rather than clean empty grass), and a prominent dashed `Unmapped District` with a direct `Draft capability mapping` route.
2. **Multi-Topology Comparison (*"Code Maturity vs. Lines of Code"*):** Pins `core/engine/src/commit.rs` (`P`), switches `2` (*LOC*: `load.rs` 2,069 & `commit.rs` 1,881 tower beside `hold_ops.rs` 1,144) → `3` (*Maturity*: `hold_ops.rs` with 2 commits drops, 1-commit `composition.rs` shows hatched Unknown history band) → `4` (*Imports*: `commit.rs` clusters with `engine.rs`/`journal.rs`/`hold_ops.rs`) → `H` (instant return to Home spatial memory).
3. **Live LLM Story Walkthrough (*"Trace how a command commits & projects"*):** Agent POSTs a 5-step `file:line_number` chain (`engine.rs:567` → `commit.rs:264` → `journal.rs:238` → `projection.rs:660` → `projection.rs:912`). Hops `1→2` and `2→3` render as **solid Observed static-import sky-bridges**; hop `3→4` renders **dashed `Inferred`** (exposing `engine`'s genuine decoupling from `projection` via `EventStream`!); step `5` stays visible as **`Unresolved (line 912 > 838)`** rather than silently snapping or disappearing.
4. **End-of-Orchestration-Day Audit (*"What did my agent fleet actually touch today?"*):** Combines 24h Churn view + `RFC9-32` Work/Construction overlay on `ontological`'s real `2026-12-12` fleet commits (`6a306aa`, `cc3ff46`, `3cac93c`), showing `closed` work state alongside `merged + reconciliation-pending` chain state so closed tickets never paint unbuilt capabilities (`C07`, `C23`) green.
5. **Keyboard-Only / Screen-Reader Precision Tabular Audit (`RFC9-46`, `RFC9-48`):** Completes Flows 2 and 3 entirely via `T`, `/`, `P`, `1–4`, `H`, `S`, `[`/`]` with ARIA live announcements, frozen pinned row, identical aggregates, and `0ms` reduced-motion snaps.

## 3. Anti-Patterns Blocked & Open UX Decisions

- **Banned LLM UI smells (`llm-ui-smells.md`):** Decorative `// 01` eyebrows, pulsing `LIVE` badges on snapshots (`RFC9-50`), floating `"Drag to orbit"` overlays, instructional prose under self-named buttons, and internal daemon/queue jargon.
- **Open UX Decisions for Review:**
  1. **Theme polarity (V2 vs V6):** Default to Daylight Architectural Maquette (V2) vs. dark Syzygy POC shell (`design-tokens.ts`, V6) — or ship both with a clean toggle?
  2. **Narrow-viewport (`≤480px`) default:** Open directly in Tabular/List with 1-tap `3D`, or open in 3D with `"Show list"`?
  3. **Topology-switch animation:** Brief (`200–420ms`) labelled slide-morph showing pinned-building travel vs. instant swap?
  4. **Optional non-code docs/specs/ontologies:** Visible by default on Home Geography vs. opt-in toggle?
  5. **Arrow keys in 3D:** Camera pan (city-builder convention) while Table handles discrete stepping, or building-to-building grid stepping?
