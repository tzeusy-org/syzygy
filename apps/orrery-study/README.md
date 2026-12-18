# Orrery — Per-Codebase Live-Service Generator & 3D City Surface

Instance CLI, offline Three.js 3D low-poly city diorama UI, and read-only VCS observers for Orrery ([vision.md](../../.syzygy/governance/doctrine/vision.md) `D15`–`D17`, [security.md](../../.syzygy/governance/doctrine/security.md) `D18`–`D19`, [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009/README.md), [orrery-map-surface](../../openspec/changes/orrery-map-surface/proposal.md)). All HTTP/SSE routes and `SEC-1`/`RFC5-2..5`/`RFC5-8..10` admission live in the consolidated shared-kernel daemon ([surface.ts](../syzygy/src/orrery/surface.ts)).

## Quick Start

### 1. Generate & Serve a Per-Codebase Live Instance (`orrery-<slug>`)
```bash
npm run build
npm run orrery -- init /path/to/repo --out /path/to/instances/orrery-myrepo --port 4173
npm run orrery -- serve /path/to/instances/orrery-myrepo --dev-no-auth --bind tailnet
```
- `orrery init` reads the target repo strictly read-only (`SEC-3`/`SEC-4`), writes `orrery.instance.json`, auto-bootstraps an editable unadopted deterministic `classifier.json`, generates `SEC-5`-screened `snapshot.json` and full-resolution `timelapse.json`, emits a credential-free `.mcp.json` bound to `orrery-<slug>`, and writes a non-deployed D19 `k3s-envoy-authentik.yaml` template.
- `orrery refresh <instanceDir>` incrementally appends commits since `lastObservedCommit` (or atomically rebuilds on rebase/force-push divergence per `CC-PERF-2`), preserves last-good artifacts with `freshness: "broken"` if the repo becomes unreadable, and notifies an online daemon via `SEC-1`-authenticated `POST /api/instances/refresh-notify` -> live SSE `snapshot-refreshed`.
- `orrery serve <instanceDir>` defaults to strict authenticated loopback (`SEC-1`); pass `--dev-no-auth` + `--bind tailnet` for D19 local dev access on your host's `100.64.0.0/10` WireGuard IP.
- `orrery pr <instanceDir> --base <ref> --head <ref> [--lcov <path>] [--notify-url <url>]` computes a read-only `merge-base..head` pull request diff (`SEC-3`), static test-delta analysis, optional LCOV executed diff-line coverage, and Coupling blast radius, optionally pushing it live to `orrery serve`.
- **Quick local dev server (bundled `ontological`):** `npm run dev:orrery`
- **MCP stdio bridge:** Run `node apps/orrery-study/mcp-server.mjs` with `ORRERY_SERVER_URL` and `ORRERY_AUTH_TOKEN` (or `ORRERY_CREDENTIAL_FILE`).

### 2. Build UI Bundle & Standalone Offline HTML
```bash
npm run build
node apps/orrery-study/build-study.mjs
```
Produces `apps/orrery-study/dist/app.js`, `apps/orrery-study/dist/live.html`, and the generated standalone offline `apps/orrery-study/index.html` (`< 2 MiB`, zero external CDN fetches; gitignored and built on demand).

## Keyboard Accelerators
- `1`–`5`: Switch **Metric Lens** in place without moving clusters (**Arch**, **LOC**, **Maturity**, **Verify**, **Coupling**); use the **Cluster** selector to switch spatial grouping (**Capabilities (Home)**, **Crates / Dirs**, **Import Clusters**, **Components**)
- `H`: Return to Home Geography and restore Home camera
- `S`: Toggle **Pure Data / Schematic Mode** (immediately strips greenery, churn cranes, and road traffic to zero ambient motion)
- `T`: Toggle co-equal **3D ↔ Tabular** surface (`RFC9-46`)
- `E`: Open surface-local **"Explain this encoding"** (`RFC9-3`)
- `I` / `B` / `G` / `O` / `L`: Open **Inspect** / **PRs** / **Stories** / **Proposed** / **Legend** panel tabs
- `M` / `Shift+M`: Jump to next / previous deterministic timelapse milestone (`Play Eras`), `,` / `.` step commits
- `/`: Jump directly to any `file:line_number` or capability
- `P` / `F`: Pin selected building across view switches / Center camera on pinned building
- `[` / `]`: Step through active LLM story (`Esc` clears story/selection/panel)
- Arrows / `W A D` / `Q` `R` / `+` `-` / `0`: Pan, orbit, zoom, reset camera
