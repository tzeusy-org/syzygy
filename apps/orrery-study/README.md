# Orrery Study — Local Runner & Offline Bundle (`ontological`)

Study harness and offline UI bundle for Orrery ([vision.md](../../.syzygy/governance/doctrine/vision.md) `D15`–`D17`, [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009/README.md), [orrery-map-surface](../../openspec/changes/orrery-map-surface/proposal.md)). HTTP/SSE routes and `SEC-1`/`RFC5-2..5`/`RFC5-8..10` admission live in the consolidated shared-kernel daemon ([surface.ts](../syzygy/src/orrery/surface.ts)); `server.mjs` here is a delegating compatibility facade.

## Quick Start

### 1. Build UI Bundle & Offline HTML
```bash
npm run build
node apps/orrery-study/build-study.mjs
```
Produces `apps/orrery-study/dist/app.js`, `apps/orrery-study/dist/live.html`, and the standalone offline [index.html](index.html) (`ontological@2c6711f2a7b8`, `692` commits, `98.0%` = `249/254` classified via [ontological.classifier.json](classifiers/ontological.classifier.json)).

### 2. Run Consolidated Orrery Daemon (`127.0.0.1`, `SEC-1`)
```bash
node apps/orrery-study/server.mjs
```
- **Browser UI:** Open `http://127.0.0.1:4173` and sign in with the token in `browser-bootstrap.token` (`POST /api/auth/session`, HttpOnly cookie + CSRF token).
- **Machine / CLI / MCP:** Read the machine bearer token from the printed `credentialPath` (`Authorization: Bearer <token>`). Key endpoints: `GET /api/views/:viewId`, `GET /api/resolve?ref=file:line`, `GET /api/source?path=...&line=...`, `POST /api/stories/shorthand`, `POST /api/annotations`, `GET/POST /api/proposals`, `GET/POST /api/classifier`, `GET /api/timelapse`, `GET /api/events` (SSE).
- **MCP stdio bridge:** Run `node apps/orrery-study/mcp-server.mjs` with `ORRERY_SERVER_URL` and `ORRERY_AUTH_TOKEN`.

### 3. Observe a Repository Read-Only (`SEC-3`, `SEC-4`)
```bash
node apps/orrery-study/observe.mjs /path/to/repo /tmp/custom.json proj-id "Project Name"
```

## Keyboard Accelerators
- `1`–`5`: Switch topology (**Home Geography**, **Lines of Code**, **Code Maturity**, **Louvain Import Clusters**, **Directory Anatomy**)
- `H`: Return to Home Geography and restore Home camera
- `T`: Toggle co-equal **3D ↔ Tabular** surface (`RFC9-46`)
- `/`: Jump directly to any `file:line_number` or capability
- `P` / `F`: Pin selected building across view switches / Center camera on pinned building
- `[` / `]`: Step through active LLM story (`Esc` clears story/selection)
- `W A S D` / Arrows / `Q` `E` / `+` `-` / `0`: Pan, orbit, zoom, reset camera
