# `@syzygy/trajectory-core`

One-shot Trajectory CLI, pure core graph/delta/site-contract library, Profile 0.2 RDF exporter, self-contained offline 4-tab HTML renderer, and zero-cookie loopback preview server for Git, Beads, and GitHub repositories.

## Quick start

Build from the repository root (`npm run build`), then run against any local repository:

```sh
# Generate an offline 4-tab site + snapshot.json in XDG state (never writes inside any Git checkout)
node packages/trajectory-core/bin/trajectory.mjs /path/to/repo

# Generate and serve on loopback with origin-scoped #auth= token + local advisory feedback
node packages/trajectory-core/bin/trajectory.mjs open /path/to/repo

# Inspect latest generated snapshot, list all generated sites, or validate a snapshot file
node packages/trajectory-core/bin/trajectory.mjs status /path/to/repo
node packages/trajectory-core/bin/trajectory.mjs list
node packages/trajectory-core/bin/trajectory.mjs validate /path/to/snapshot.json

# Export site-contract v1 JSON or Profile 0.2 RDF N-Triples slice (outside any Git checkout)
node packages/trajectory-core/bin/trajectory.mjs export-site /path/to/snapshot.json --out /tmp/trajectory.json
node packages/trajectory-core/bin/trajectory.mjs export-v02 /path/to/snapshot.json --out /tmp/v02-slice

# Run synthetic + real-repository benchmarks
node packages/trajectory-core/bin/trajectory.mjs benchmark --synthetic --repos /path/to/repo1,/path/to/repo2
```

## Tracker modes

- `auto` (default): reads local `.beads` via `bd --readonly --sandbox` if present; otherwise queries GitHub via `gh` when `origin` points to `github.com`; otherwise falls back to `git-only`.
- `beads`: requires `.beads` in the target repository (note: server-backed Dolt Beads may contact its configured Dolt server).
- `github`: reads GitHub issues and PRs for a `github.com` `origin` remote (`GH_HOST` pinned to `github.com`).
- `git-only`: strictly offline; scans Git history only and reports work-item totals as `Unknown` (`VIS-2`).

## Editorial overlay (`--overlay <file>`)

Optional JSON file layering editorial framing on top of observed tracker data (all strings pass `SEC-5` screening; regex patterns pass `compileSafePattern` guards; bets are always presented as proposals, never tracker commitments):

```json
{
  "projectName": "Custom display name",
  "areas": [
    { "name": "Storage", "epics": ["proj-e1"], "labels": ["storage"], "pattern": "sqlite|wal" }
  ],
  "bets": [
    {
      "title": "Harden storage path",
      "why": "Unblocks three dependent tasks.",
      "goal": "Ship crash-safe writes",
      "focus": "proj-12",
      "was": ["proj-1"],
      "next": ["proj-14"],
      "risk": ["proj-12"],
      "test": "Recovery test passes after simulated crash.",
      "cost": "Defers UI polish by one cycle."
    }
  ],
  "guidance": {
    "proj-12": { "title": "Pick write boundary", "ask": "Confirm crash recovery target.", "after": "Unlocks proj-14." }
  },
  "capability": {
    "pattern": "\\bC[0-9]{2}\\b",
    "names": { "C01": "Core API" }
  },
  "syntheticUsage": {
    "label": "Illustrative model & tool usage",
    "note": "Synthetic demonstration data — not measured from this repository.",
    "rates": {
      "example-model": [3.0, 15.0, 0.3, 3.75]
    },
    "events": [
      { "kind": "model", "model": "example-model", "input": 12000, "output": 2400, "cacheRead": 8000, "cacheWrite": 1000 },
      { "kind": "tool", "tool": "read_file", "outcome": "succeeded" }
    ]
  }
}
```

`syntheticUsage.rates` maps each model name to a 4-tuple of USD-per-million-token rates `[input, output, cacheRead, cacheWrite]`. `events` accepts `kind: "model"` entries (`model`, optional non-negative token counts) and `kind: "tool"` entries (`tool`, `outcome`). All fields pass `SEC-5` screening and are rendered strictly under an explicit illustrative disclosure.

## Safety & epistemic posture

- **`VIS-2` / `VIS-7`:** Preserves observed vs inferred vs unknown vs withheld states; never renders missing/unavailable totals as `0`; canonicalizes snapshots, unordered overlay dictionaries (`guidance`, `capability.names`, `syntheticUsage.rates`), and rendered HTML independently of host timezone or input object/item enumeration order (while preserving intentional editorial array order on `areas`, `bets`, and `syntheticUsage.events`).
- **`SEC-1`:** `open` / `--serve` binds strictly to loopback (`127.0.0.1`, `localhost`, `::1`), uses split 48-hex `pageToken`/`apiToken` with zero cookies, and isolates concurrent loopback ports via origin-scoped `sessionStorage`.
- **`SEC-3` / `SEC-4` / `SEC-5`:** Never executes observed repository code, hooks, or repo-local binaries; refuses writing inside any Git checkout or target directory; screens all outward text fail-closed.

## Operational recovery & publication boundaries

Output directories use a flat `<outDir>/{index.html,snapshot.json,baseline-snapshot.json,.trajectory-published.json}` layout guarded by canonically ordered `feedback-notes.lock` locks:

- **Normal rollback:** Generation preflights destinations, stages temporary files and hardlink backups across all target directories (requiring a filesystem that supports POSIX hardlinks within each output directory), and publishes `.trajectory-published.json` (bound to the exact serialized-byte SHA-256 of `snapshot.json` and `baseline-snapshot.json`) as the final transactional rename. Synchronous rename/write failures—including failing to commit the completion marker—roll back replaced files and restore the prior completion marker. After a clean commit succeeds, Trajectory sweeps orphaned `.tmp.<dead-pid>.<16-hex>` staging files belonging strictly to Trajectory's own published filenames (plus `feedback-notes.lock.claim.<dead-pid>.<16-hex>` inside `outDir`); unrelated files and preserved `.bak` rollback recovery backups are never auto-deleted.
- **Failed recovery:** If rollback itself fails to restore a backup, remove a newly created destination, or restore/remove `.trajectory-published.json`, Trajectory throws a `PublicationRecoveryError` preserving backup files on disk, naming each affected basename/action alongside the original cause, and leaving `.trajectory-published.json` flagged for reconciliation.
- **Legacy migration & snapshot digest compatibility:** Upgrading an existing pre-marker directory or a completed digest-only `.trajectory-published.json` validates on-disk snapshots against their verified declared digests, materializes `baseline-snapshot.json` from a verified committed complete `snapshot.json` whenever no admissible baseline exists on disk before non-baseline runs (such as `--tracker git-only`), and records exact serialized-byte hashes on the new marker; ambiguous interrupted legacy publications fail closed. The earliest supported and tested historical v1 snapshot producer is commit `1f955e285` (spanning legacy schemas through `53bf513ff`); earlier snapshots have no compatibility guarantee and may fail with `DIGEST_MISMATCH` and require regeneration.
- **Indeterminate filesystem read failures (`EIO` / `EACCES`):** When `.trajectory-published.json`, `snapshot.json`, or `baseline-snapshot.json` in `outDir` cannot be read due to permissions or filesystem I/O errors, both automatic prior comparison and publication preflight abort before modifying output files—including when `--no-since` is passed (which only disables automatic prior selection on readable directories)—so existing comparison baselines are preserved. Check file permissions and disk health before retrying, or write to a different `--out` directory.
- **Abrupt interruption (`SIGKILL` / power loss) & baseline verification:** The flat layout does not guarantee crash-atomic multi-file switching across `index.html` and `snapshot.json`. If a process terminates mid-rename, any untouched previously committed `baseline-snapshot.json` or `snapshot.json` remains admissible by its recorded SHA-256, while uncommitted or tampered `snapshot.json` / `baseline-snapshot.json` bytes—even with unchanged tracker content—are refused as automatic `--since` baselines and flagged by `status` and `list` (including interrupted first runs before `snapshot.json` exists and missing/tampered `baseline-snapshot.json`). Rerun Trajectory to reconcile.
