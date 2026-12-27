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
- `orrery <repoPath>` (shorthand for `orrery open <repoPath>`) requires a readable local Git worktree with at least one commit (`HEAD`; supports both SHA-1 and SHA-256 object formats). It resolves a collision-safe instance directory strictly outside any Git worktree (`$ORRERY_HOME`, `$XDG_DATA_HOME/orrery`, or `~/.local/share/orrery`, hash-disambiguated if another repo shares the basename), runs `init` on first sight or idempotent `refresh` on repeat runs without overwriting `classifier.json`, refuses conflicting `--port`/`--bind`/`--dev-no-auth` (both directions) against an already-running listener and refuses `--classifier` or changed `--name`/`--hostname` values on an existing instance unless `--force` is passed (unchanged `--name`/`--hostname` matching the existing manifest are accepted), picks an available loopback port (or `--port <N>`), and launches `serve` immediately unless `--no-serve` is set.
- `orrery init` reads the target repo strictly read-only (`SEC-3`/`SEC-4`), refuses retargeting an existing instance directory to a different repository (and fails closed on unreadable or `targetRepoPath`-missing existing manifests even with `--force`), extracts multi-language static imports through canonical lexical-order manifest resolution (declared Cargo names outrank inferred directory slugs; colliding names remain ambiguous) and honest test linkage (`VIS-2` `unknown` on parser failures or unsupported languages; timelapse applies the requested `HEAD`'s optional `<target-repo>/.syzygy/map/file-identities.json` frame-aware so absent future owners preserve rename continuity while co-existing explicit or generated ID collisions are deterministically disambiguated per frame), stages snapshot, timelapse, validated classifier, and all top-level convenience/ancillary copies (`snapshot.json`, `timelapse.json`, `.mcp.json`, `k3s-envoy-authentik.yaml`, and any refinement prompt) inside an immutable generation directory (`.orrery-state/generations/<genId>/`) before committing `orrery.instance.json` atomically with `classifierDigest` and a schema-validated `pendingPublication` journal (verifying SHA-256 `targetRawDigest` on every staged copy and refusing malformed journals or unreadable `classifier.json` files while preserving readable post-crash user edits), and auto-bootstraps an editable unadopted deterministic `classifier.json`. Direct invocations of `observe.mjs` / `observe-timelapse.mjs` also refuse writing inside the target repository and default `projectId`/`projectName` from the repository basename when omitted.
- `orrery refresh <instanceDir|repoPath>` recovers any unfinished `pendingPublication` (or legacy `pendingClassifierMirror`) transaction under the shared `.orrery.lock` writer lock first, fast-paths only when `HEAD`, `observationPolicyVersion` (parser + `SEC-5` policy digest), verified shallow/full boundary fidelity (failing closed to fresh observation whenever shallow-boundary probing fails OR when the prior snapshot recorded `gitHistoryFidelity: "unknown"`, which is preserved through the daemon and badged in the UI as Unknown), Git tags (preserving existing tags and forwarding `tagsUnavailable: true` on both unchanged-head and advancing paths if tag enumeration fails), any target-repo file-identities manifest (`<target-repo>/.syzygy/map/file-identities.json`), and editable `classifier.json` validation + `classifierDigest` are all unchanged and valid; otherwise stages a fresh generation, validates required `classifier.json` (failing closed if missing or malformed) and copies it into the immutable generation (`committedClassifierPath`) before publishing atomically via `orrery.instance.json`, and notifies a verified live daemon (checked via `listening.json` + per-process `daemonNonce`, requiring an explicit `{ ok: true }` acknowledgment with matching `generationId` and exact full-SHA equality when a full commit SHA is expected) via `SEC-1`-authenticated `POST /api/instances/refresh-notify` -> live SSE `snapshot-refreshed`. If observation fails or `classifier.json` is missing/invalid before commit, last-good committed snapshot/timelapse/classifier artifacts are preserved and manifest freshness is recorded as `"broken"` (disk publication is distinct from daemon reload acknowledgment; `orrery status` reports the recorded manifest freshness directly without re-running classifier/artifact validation). Ordinary incremental refreshes walk only commits after `lastObservedCommit`; bounded `--max-commits` refreshes advance cached history in-memory without walking older commits when a valid integrity-verified history cache is present.
- `orrery serve <instanceDir|repoPath>` defaults to strict authenticated loopback (`SEC-1`), waits briefly only on lock contention (`ORRERY_LOCK_BUSY`, failing fast on permanent filesystem errors) for an active writer holding `.orrery.lock` before serializing any unfinished `pendingPublication` recovery and initial generation pinning under `.orrery.lock` (preventing rollback of a newer concurrent generation and protecting the pinned generation from pruning mid-read), falls back to the last-good `committedClassifierPath` labeled `freshness: "broken"` if editable `classifier.json` is missing or malformed on disk (or fails closed if no valid committed fallback exists), refuses launching a duplicate daemon for an already-running instance, verifies startup reconciliation acknowledgments (`{ ok: true }`, matching `generationId`, and exact full-SHA revision), and always refreshes `.mcp.json` with the active listener URL. Pass `--dev-no-auth` (plus `--bind tailnet` or a local `tailscale*`/`utun*` interface IPv4 in `100.64.0.0/10`, selected by interface name and CGNAT address range) for explicit D19 local dev access.
- **Multi-repo read-only benchmark harness (`CC-PERF-3`):**
  ```bash
  node apps/orrery-study/benchmark-cli.mjs --repo myrepo=/path/to/repo --max-commits 300
  ```
- **Quick local dev server (bundled `ontological`):** `npm run dev:orrery`
  > **Exposure note (`SEC-1` / D19):** `npm run dev:orrery` sets `ORRERY_DEV_NO_AUTH=1` and `ORRERY_BIND_HOST=tailnet` (binding a local `tailscale*`/`utun*` interface carrying a `100.64.0.0/10` CGNAT IPv4 address without browser session login; fails closed if no matching interface is present). For authenticated loopback-only local operation, run `orrery serve <instance>` without `--dev-no-auth`.
- **MCP stdio bridge:** Run `node apps/orrery-study/mcp-server.mjs` with `ORRERY_SERVER_URL` (default `http://127.0.0.1:4173`; outbound destination URL validated fail-closed to loopback, `100.64.0.0/10` CGNAT IPv4, or `*.ts.net` / `*.tailscale.net` hostnames — distinct from the daemon's local `tailscale*`/`utun*` interface binding check) and `ORRERY_AUTH_TOKEN` (or `ORRERY_CREDENTIAL_FILE`).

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
