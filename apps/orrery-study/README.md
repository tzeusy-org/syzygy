# Orrery — Per-Codebase Live-Service Generator & 3D City Surface

Instance CLI, offline Three.js 3D low-poly city diorama UI, and read-only VCS observers for Orrery ([vision.md](../../.syzygy/governance/doctrine/vision.md) `D15`–`D17`, [security.md](../../.syzygy/governance/doctrine/security.md) `D18`–`D19`, [RFC-0009](../../.syzygy/governance/contracts/rfcs/RFC-0009/README.md), [orrery-map-surface](../../openspec/changes/orrery-map-surface/proposal.md)). All HTTP/SSE routes and `SEC-1`/`RFC5-2..5`/`RFC5-8..10` admission live in the consolidated shared-kernel daemon ([surface.ts](../syzygy/src/orrery/surface.ts)).

## Quick Start

### 1. One-Shot CLI (`orrery <repoPath>`) & Per-Codebase Live Instances (`orrery-<slug>`)
```bash
npm run build
# Optional once: link global `orrery` binary on your machine
npm link

# One-shot against any local git repository (SEC-1 authenticated loopback default; runs from any cwd, even inside the target repo!)
orrery /path/to/any-repo
# Or from inside the Syzygy checkout without linking:
npm run orrery -- /path/to/any-repo

# Explicit opt-in D19 local dev mode (skips app-level browser bootstrap token on loopback / tailnet IP):
orrery /path/to/any-repo --dev-no-auth

# Fast bounded-history mode for very large repositories (explicit RFC9-49 declared-commit-range):
orrery /path/to/large-repo --max-commits 300

# Explicit lifecycle commands (accepts either <instanceDir> or <repoPath>):
orrery init /path/to/repo [--out /path/to/orrery-myrepo] [--max-commits 300] [--no-timelapse] [--port 4173]
orrery refresh /path/to/repo
orrery serve /path/to/repo [--bind loopback] [--dev-no-auth --bind tailnet]
orrery pr /path/to/repo --base main --head feat/my-pr [--lcov coverage/lcov.info] [--notify-url http://127.0.0.1:4173]
orrery list
orrery status /path/to/repo
```
- `orrery <repoPath>` (shorthand for `orrery open <repoPath>`) requires a readable local Git worktree with at least one commit (`HEAD`; supports both SHA-1 and SHA-256 object formats). It resolves a collision-safe instance directory strictly outside any Git worktree (`$ORRERY_HOME`, `$XDG_DATA_HOME/orrery`, or `~/.local/share/orrery`, hash-disambiguated if another repo shares the basename), runs `init` on first sight or idempotent `refresh` on repeat runs without overwriting `classifier.json`, picks an available loopback port (or `--port <N>`), and launches `serve` immediately unless `--no-serve` is set.
- `orrery init` reads the target repo strictly read-only (`SEC-3`/`SEC-4`), extracts multi-language static imports (Rust, TS/JS relative + workspace/tsconfig aliases, Python, Go) and honest test linkage (`VIS-2` `unknown` for unsupported languages), stages snapshot & timelapse artifacts into an immutable generation directory (`.orrery-state/generations/<genId>/`) before committing `orrery.instance.json` atomically, auto-bootstraps an editable unadopted deterministic `classifier.json`, emits a credential-free `.mcp.json` bound to `orrery-<slug>`, and writes a non-deployed D19 `k3s-envoy-authentik.yaml` template. Direct invocations of `observe.mjs` / `observe-timelapse.mjs` also refuse writing inside the target repository and default `projectId`/`projectName` from the repository basename when omitted.
- `orrery refresh <instanceDir|repoPath>` fast-paths when `HEAD`, shallow/full fidelity, and any target-repo file-identities manifest (.syzygy/map/file-identities.json) are unchanged; otherwise stages a fresh generation, validates `classifier.json` before publishing atomically via `orrery.instance.json` (preserving last-good artifacts with `freshness: "broken"` if the repo is unreadable or validation fails), and notifies a verified live daemon (checked via `listening.json` + per-process `daemonNonce`) via `SEC-1`-authenticated `POST /api/instances/refresh-notify` -> live SSE `snapshot-refreshed`. `--notify-url` accepts either a base origin (`http://127.0.0.1:4173`) or full endpoint path across both `orrery refresh` and `orrery pr`.
- `orrery serve <instanceDir|repoPath>` defaults to strict authenticated loopback (`SEC-1`), refuses launching a duplicate daemon for an already-running instance, and always refreshes `.mcp.json` with the active listener URL. Pass `--dev-no-auth` (plus `--bind tailnet` or a verified local Tailscale interface IPv4 in `100.64.0.0/10`) for explicit D19 local dev access.
- **Multi-repo read-only benchmark harness (`CC-PERF-3`):**
  ```bash
  node apps/orrery-study/benchmark-cli.mjs --repo myrepo=/path/to/repo --max-commits 300
  ```
- **Quick local dev server (bundled `ontological`):** `npm run dev:orrery`
  > **Exposure note (`SEC-1` / D19):** `npm run dev:orrery` sets `ORRERY_DEV_NO_AUTH=1` and `ORRERY_BIND_HOST=tailnet` (binding your host's verified `tailscale*`/`utun*` `100.64.0.0/10` WireGuard interface without browser session login; fails closed if no Tailscale interface is present). For authenticated loopback-only local operation, run `orrery serve <instance>` without `--dev-no-auth`.
- **MCP stdio bridge:** Run `node apps/orrery-study/mcp-server.mjs` with `ORRERY_SERVER_URL` (default `http://127.0.0.1:4173`; outbound destination URL validated fail-closed to loopback, `100.64.0.0/10` CGNAT IPv4, or `*.ts.net` hostnames — distinct from the daemon's local Tailscale interface binding verification) and `ORRERY_AUTH_TOKEN` (or `ORRERY_CREDENTIAL_FILE`).

### 2. Build UI Bundle & Standalone Offline HTML
```bash
npm run build
ORRERY_TARGET_REPO=/path/to/ontological node apps/orrery-study/build-study.mjs
```
Produces `apps/orrery-study/dist/app.js`, `apps/orrery-study/dist/live.html`, and the generated standalone offline `apps/orrery-study/index.html` (`< 2 MiB`, zero external CDN fetches; gitignored and built on demand). Omit `ORRERY_TARGET_REPO` to build the offline bundle without embedded source excerpts.

## Keyboard Accelerators
- `1`–`5`: Switch **Metric Lens** in place without moving clusters (**Arch**, **Hotspots**, **Maturity**, **Verify**, **Coupling**); use the **Cluster** selector to switch spatial grouping (**Capabilities (Home)**, **Packages / Dirs**, **Import Clusters**, **Components**)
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
