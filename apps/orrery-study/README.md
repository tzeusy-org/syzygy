# Orrery Study — 3D *Cities: Skylines* Codebase City POC (`ontological`)

Standalone groundwork proof-of-concept demonstrating Orrery's core vision ([vision.md](../../.syzygy/governance/doctrine/vision.md) `D15`/`D16`, [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract.md)) over a real read-only Git snapshot of `/home/orca/orca/projects/ontological/ontological` (`cc3ff462ac90`).

## Quick Start

### Option 1 — Open Standalone Offline Site (Zero Server)
Open [index.html](index.html) directly in any modern browser. It embeds the screened `ontological@cc3ff46` snapshot, the pure isomorphic [@syzygy/orrery-core](../../packages/orrery-core/src/index.ts) engine, and three verified `file:line_number` call-propagation stories.

### Option 2 — Run Live Loopback Server (`127.0.0.1`, SSE Push for LLMs)
```bash
node apps/orrery-study/build-study.mjs
node apps/orrery-study/server.mjs
# Open http://127.0.0.1:4173 in your browser
```

### Push a Live `file:line_number` Story from Any LLM or Terminal
While `http://127.0.0.1:4173` is open, push any call chain without knowing Syzygy capability IDs (`D16`, `RFC9-53`, `RFC9-54`):

```bash
curl -s -X POST "http://127.0.0.1:4173/api/stories/shorthand?title=Live+Commit+Trace" \
  -H "Content-Type: text/plain" \
  --data-binary $'1. core/engine/src/engine.rs:584 # Engine::commit acquires inner lock\n2. core/engine/src/commit.rs:328 # Inner::attempt_inner builds Event\n3. core/engine/src/journal.rs:234 # Event::digest computes SHA-256\n4. core/engine/src/outbox.rs:348 # forward_events publishes EventStream\n5. core/projection/src/projection.rs:660 # decoupled consumer (Inferred hop)'
```

Resolve a single coordinate or inspect a screened syntax-highlighted source excerpt via HTTP (`SEC-5` fail-closed):
```bash
curl -s "http://127.0.0.1:4173/api/resolve?ref=core/engine/src/commit.rs:328"
curl -s "http://127.0.0.1:4173/api/source?path=core/engine/src/commit.rs&line=328"
```

Attach an optional live annotation to any `file:line_number` (broadcast immediately over SSE to open browsers):
```bash
curl -s -X POST "http://127.0.0.1:4173/api/annotations" \
  -H "Content-Type: application/json" \
  -d '{"ref":"core/engine/src/commit.rs:328","author":"reviewer","text":"Check lock boundary before WAL write."}'
```

### Render Hollow Outlines for Proposed / In-Progress Work via MCP (`RFC9-40`, `RFC9-42`)
Run the zero-dependency stdio MCP server (`apps/orrery-study/mcp-server.mjs`) against the live loopback server (`ORRERY_SERVER_URL=http://127.0.0.1:4173`):
```json
{
  "mcpServers": {
    "syzygy-orrery": {
      "command": "node",
      "args": ["apps/orrery-study/mcp-server.mjs"],
      "env": { "ORRERY_SERVER_URL": "http://127.0.0.1:4173" }
    }
  }
}
```
Exposed MCP tools (`GET /api/mcp/tools`): `orrery_submit_domain_classifier`, `orrery_get_classification_status`, `orrery_set_classification_bar`, `orrery_submit_snapshot`, `orrery_render_proposed_work`, `orrery_list_proposals`, `orrery_activate_proposal`, `orrery_clear_proposed_work`, `orrery_resolve_ref`, and `orrery_render_story`. Hollow wireframe outlines always render strictly `Inferred` (never solid, never green) and push live over SSE (`POST /api/proposals`).

### Deterministic Domain Classification & Minimum Bar (`>= 90%` Default)
Snapshot and classifier submissions (`POST /api/snapshots`, `POST /api/classifier`, MCP `orrery_submit_domain_classifier`) fail closed (`422`) when classified code coverage falls below the configurable minimum bar (`ORRERY_MIN_CLASSIFICATION_BAR`, default `0.90`, live-adjustable via `PUT /api/settings/classification-bar` or the UI `Bar 90%` selector). Check in reusable deterministic rules (e.g., [ontological.classifier.json](classifiers/ontological.classifier.json), `95.5%` = `107/112` across every commit hash at `0` LLM tokens/commit) rather than classifying files ad-hoc with LLM tokens per commit.

Re-capture the read-only snapshot from any local Git repository (`SEC-3`, `SEC-4` read-only):
```bash
node apps/orrery-study/observe.mjs /path/to/repo apps/orrery-study/snapshots/custom.json proj-id "Project Name"
```

## Keyboard Accelerators
- `1`–`5`: Switch topology (**Home Geography**, **Lines of Code**, **Code Maturity**, **Louvain Import Clusters**, **Crate Anatomy**)
- `H`: Return immediately to Home Geography and restore Home camera
- `T`: Toggle co-equal **3D ↔ Tabular** surface (`RFC9-46`)
- `/`: Jump directly to any `file:line_number` or capability
- `P` / `F`: Pin selected building across view switches / Center camera on pinned building
- `[` / `]`: Step through active LLM story (`Esc` clears story/selection)
- `W A S D` / Arrows / `Q` `E` / `+` `-` / `0`: Pan, 45° orbit snap, zoom, reset camera

## Groundwork Research Base
See [docs/orrery-groundwork/README.md](../../docs/orrery-groundwork/README.md) for the 9-vertical research reports (`V1`–`V9`, including Smart Coverage, Deterministic Code Quality, and Branch & Cognitive Complexity), technology stack decision matrix, and 5 proposed UX flows.
