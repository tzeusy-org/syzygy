# Orrery — Per-Codebase Live-Service Generator & 3D City Surface

Instance CLI, offline Three.js 3D low-poly city diorama UI, and read-only VCS observers for Orrery ([vision.md](../../.syzygy/governance/doctrine/vision.md) `D15`–`D17`, [security.md](../../.syzygy/governance/doctrine/security.md) `D18`–`D19`, [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009/README.md), [orrery-map-surface](../../openspec/changes/orrery-map-surface/proposal.md)). All HTTP/SSE routes and `SEC-1`/`RFC5-2..5`/`RFC5-8..10` admission live in the consolidated shared-kernel daemon ([surface.ts](../syzygy/src/orrery/surface.ts)).

## Quick Start

### 1. One-Shot CLI (`orrery <repoPath>`) & Per-Codebase Live Instances (`orrery-<slug>`)
```bash
npm run build
# Optional once: link global `orrery` binary on your machine
npm link

# One-shot against any local git repository (runs from any cwd, even inside the target repo!)
orrery /path/to/any-repo --dev-no-auth
# Or from inside the Syzygy checkout without linking:
npm run orrery -- /path/to/any-repo --dev-no-auth

# Fast bounded-history mode for very large repositories (explicit RFC9-49 declared-commit-range):
orrery /path/to/large-repo --max-commits 300 --dev-no-auth

# Explicit lifecycle commands (accepts either <instanceDir> or <repoPath>):
orrery init /path/to/repo [--out /path/to/orrery-myrepo] [--max-commits 300] [--no-timelapse] [--port 4173]
orrery refresh /path/to/repo
orrery serve /path/to/repo --dev-no-auth --bind tailnet
orrery pr /path/to/repo --base main --head feat/my-pr [--lcov coverage/lcov.info] [--notify-url http://127.0.0.1:4173]
orrery list
orrery status /path/to/repo
```
- `orrery <repoPath>` (shorthand for `orrery open <repoPath>`) resolves a collision-safe instance directory strictly outside the target repo (`$ORRERY_HOME`, `$XDG_DATA_HOME/orrery`, or `~/.local/share/orrery`, hash-disambiguated if another repo shares the basename), runs `init` on first sight or fast idempotent `refresh` on repeat runs without overwriting `classifier.json`, picks an available loopback port (or `--port <N>`), and launches `serve` immediately unless `--no-serve` is set.
- `orrery init` reads the target repo strictly read-only (`SEC-3`/`SEC-4`), extracts multi-language static imports (Rust, TS/JS relative + workspace/tsconfig aliases, Python, Go) and honest test linkage (`VIS-2` `unknown` for unsupported languages), writes `orrery.instance.json`, auto-bootstraps an editable unadopted deterministic `classifier.json`, generates `SEC-5`-screened `snapshot.json` and `timelapse.json` (full history or explicitly declared `--max-commits <N>`), emits a credential-free `.mcp.json` bound to `orrery-<slug>`, and writes a non-deployed D19 `k3s-envoy-authentik.yaml` template.
- `orrery refresh <instanceDir|repoPath>` fast-paths when `HEAD` is unchanged, incrementally appends commits since `lastObservedCommit` (or atomically rebuilds on rebase/force-push divergence per `CC-PERF-2`), preserves last-good artifacts with `freshness: "broken"` if the repo becomes unreadable, and notifies an online daemon via `SEC-1`-authenticated `POST /api/instances/refresh-notify` -> live SSE `snapshot-refreshed`.
- `orrery serve <instanceDir|repoPath>` defaults to strict authenticated loopback (`SEC-1`); pass `--dev-no-auth` (plus `--bind tailnet` if desired) for D19 local dev access on loopback or your host's `100.64.0.0/10` WireGuard IP.
- **Multi-repo read-only benchmark harness (`CC-PERF-3`):**
  ```bash
  node apps/orrery-study/benchmark-cli.mjs --repo myrepo=/path/to/repo --max-commits 300
  ```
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
