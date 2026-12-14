# Vertical 4 (V4): `file:line_number` Source-Coordinate Resolution & LLM Story Backend

> **Status:** Groundwork research synthesis (not adopted authority; agent-facing decision input).  
> **Empirical grounding (`[Observed]`):** [server.ts](../../../packages/http-host/src/server.ts), [credentials.ts](../../../packages/http-host/src/credentials.ts), [browser-origin.ts](../../../apps/three-surface-poc/src/browser-origin.ts), [resolver.ts](../../../packages/orrery-core/src/resolver.ts), [story.ts](../../../packages/orrery-core/src/story.ts), and `/home/orca/orca/projects/ontological/ontological` (`cc3ff462ac90`).  
> **Governing context:** [vision.md](../../../.syzygy/governance/doctrine/vision.md) (`D15`, `D16`), [security.md](../../../.syzygy/governance/doctrine/security.md) (`SEC-1`, `SEC-5`), [RFC-0005](../../../.syzygy/governance/contracts/rfcs/RFC-0005-trust-boundary-and-access-control.md), [RFC-0009 Module 3](../../../.syzygy/governance/contracts/rfcs/RFC-0009-orrery-spatial-and-visual-contract-module-3-operations-scale-and-governance.md) (`RFC9-53`, `RFC9-54`).

## 1. Zero-Friction LLM Protocol (`D16`, `RFC9-53`, `RFC9-54`)

LLMs and scripts must never be required to know Syzygy's inferred capability IDs (`D16`). One canonical loopback HTTP core serves five thin entry surfaces `[Inferred]`:

| Entry Surface | Target Caller | Ergonomics | Governance Fit |
|---|---|---|---|
| **(a) `text/plain` shorthand** (`POST /api/stories/shorthand`) | Any LLM / `curl` / shell | Lowest token cost (`core/engine/src/engine.rs:584 # Engine::commit`, optional `@1 ->` branch prefix); zero JSON escaping errors. | Machine-class credential (`RFC5-5`) in daemon mode. |
| **(b) Minimal JSON** (`POST /api/stories`) | Programmatic agents, MCP | `{ title, summary?, baseRevision?, steps: [string \| { id?, parent?, ref, symbol?, label?, note? }], edges? }`. Supports DAG fan-out and symbol assertions. | Strict schema + byte cap (`<= 64 KiB`, `<= 100` steps). |
| **(c) MCP tools** (`@syzygy/orrery-mcp`) | Claude Code, Codex, Gemini CLI, IDEs | `orrery_resolve`, `orrery_render_story`, `orrery_switch_view`, `orrery_clear_story` — zero manual auth or curl boilerplate. | Machine-class per `RFC5-3`/`RFC5-5` with scoped token (`RFC5-6`). |
| **(d) CLI** (`syzygy orrery story`) | Shell agents without MCP, CI | Reads stdin shorthand or `--file`, authenticates via `<stateDir>/machine-credential.token`, prints compact feedback. | Named machine client (`RFC5-5`). |
| **(e) Offline URL hash / embedded presets** | Standalone HTML demos, offline review | Compiled client-side via `@syzygy/orrery-core` (`VIS-6(a)` ephemeral state). | Purely client-side; strict escaping + `<= 16 KiB` cap. |

**Compact self-correction response (`~40–60` tokens/step):** Returns `resolved` (with read-only district/symbol metadata), `unresolved-line-out-of-range` (with `observedLineCount` + `snapshotRevision` so the LLM fixes in one turn), `unresolved-path` (with up to 3 non-secret suffix/Levenshtein suggestions), `excluded-by-filter` (names the toggle without silently widening filters), or `secret-excluded` (sealed `SEC-5`/`RFC9-29` refusal with zero hints) `[Inferred]`.

## 2. Transport & Loopback Security (`SEC-1`, `RFC5-4..6`)

- **Primary live-push transport — SSE (`GET /api/events`) + HTTP `POST` `[Inferred]`:** Native `EventSource` auto-reconnect, `Last-Event-ID` hydration for new tabs, clean operation behind `tailscale serve` (`Cache-Control: no-cache`, `X-Accel-Buffering: no`), and clean `RFC5-3` class separation (browser UI/SSE vs. Bearer-credentialed LLM/CLI/MCP `POST`). WebSockets add unnecessary CSWSH risk and dependency weight; filesystem watching cannot return synchronous resolution feedback to the LLM.
- **Loopback / DNS-rebinding hardening (`SEC-1`, `RFC5-4`):** Bind strictly to `127.0.0.1` (`::1`), enforce `Host` allowlist (`127.0.0.1:<port>`, `localhost:<port>`, `[::1]:<port>`, or configured `TAILNET_HOST`), validate `Origin` and `Sec-Fetch-Site` (`same-origin`/`none`), require per-session CSRF proof on browser-class mutations in daemon mode, escape all untrusted LLM text (`textContent` / `escapeHtml` / `\u003c` in script islands), and enforce strict CSP (`default-src 'self'`) `[Inferred]`.

## 3. Defects Found in Prototype `story.ts` / `resolver.ts` & 4-Tier Verification Ladder

Auditing initial [story.ts](../../../packages/orrery-core/src/story.ts) and [resolver.ts](../../../packages/orrery-core/src/resolver.ts) surfaced **seven defects `[Observed]`**:
1. **File-level false call upgrades:** `fromFile.imports.includes(toPath)` stamped line-to-line hops `observed`, over-claiming a verified call when two unrelated functions happen to live in importing files.
2. **Broken `#L` shorthand parsing:** Splitting on `#` mangled `docs/arch.md#L12` into `ref="docs/arch.md", note="L12"`.
3. **Silent edge dropping:** Unresolved step `i` omitted `(i-1)->i` and `i->(i+1)` from `edges[]`.
4. **Same-file jumps misclassified:** Two lines in one file (`commit.rs:328` → `:621`) became `inferred` zero-length self-loops.
5. **Linear chains only:** `i -> i+1` could not represent real fan-out call trees (`preparer.rs`).
6. **`lineCount === null` passed range checks:** Unmeasured files resolved `:999999` instead of disclosing `Unknown` line bounds (`VIS-2`).
7. **Unsalted `excludedPathDigests` in browser payloads (`RFC9-29`):** Allowed offline dictionary probing of content-classified secret paths.

**Upgraded verification ladder `[Inferred]`:**
1. **`observed-call` (`Observed`, static — never runtime `RFC9-33`):** Tree-sitter symbol+call index (V1) proves enclosing symbol `A:lineX` statically invokes `B:lineY`.
2. **`observed-file-import` / `observed-reverse-import` (split disclosure):** File `A` statically imports `B` (or trait-inversion reverse import), while the specific line-to-line call hop remains `Inferred` — legended honestly as `"Static file import Observed; specific call hop Inferred"`.
3. **`same-file-jump`:** Rendered as distinct vertical elevation pins (`line / lineCount`) on one building rather than a zero-length self-loop.
4. **`inferred` (`Inferred`):** No static import link (event bus, IPC, dynamic dispatch); dashed sky-bridge + author/model provenance (`RFC9-30`, `RFC9-54`).
5. **`unresolved-endpoint` (`Unknown`):** Preserved visibly in `edges[]` and the story status rail so broken hops are never silently hidden.

**Revision skew (`VIS-7`):** Always resolve anchors strictly against `snapshotRevision`. Never silently mutate observed coordinates for uncommitted local edits; optionally compute read-only `git diff --unified=0` drift hints labeled explicitly `Inferred (remapped)` only when requested `[Inferred]`.

## 4. Two Verified Multi-Crate `ontological` Call-Propagation Chains (`[Observed]`, `cc3ff46`)

1. **Command Commit → Event Digest → SQLite Transaction (9 steps, 7 files, 2 crates: `engine` → `sqlitestore`):**
   - `core/engine/src/engine.rs:584` (`Engine::commit`) → `core/engine/src/commit.rs:328` (`Inner::attempt_inner`) → `core/engine/src/journal.rs:234` (`Event::digest`) → `core/engine/src/commit.rs:621` (`change_at` call, same-file continuation) → `core/engine/src/engine.rs:896` (`Inner::change_at`) → `core/engine/src/store.rs:425` (`trait Store::commit`) → `core/sqlitestore/src/lib.rs:267` (`<SqliteStore as Store>::commit`, trait inversion `observed-reverse-import`) → `core/sqlitestore/src/records.rs:519` (`Records::commit`) → `core/sqlitestore/src/db.rs:247` (`Connection::rows`).
2. **Mapper Preparation → Key Normalization → Unicode NFKC_CF (6 steps, 5 files, 3 crates: `mapper` → `engine` → `valuefunctions`, plus 2 DAG branches):**
   - `core/mapper/src/preparer.rs:148` (`MapperPreparer::prepare`) → `core/mapper/src/preparer.rs:525` (`prepare_mapped_record_parts`, same-file) → `core/engine/src/normalize.rs:98` (`normalize_key_with_empty_positions`) → `core/valuefunctions/src/lib.rs:337` (`Pipeline::run`) → `core/valuefunctions/src/normalize.rs:34` (`fold`) → `core/valuefunctions/src/tables.rs:30` (`is_assigned`).
   - Verified DAG branches from `preparer.rs`: `core/mapper/src/map.rs:391` (`evaluate_for_preparer`) and `core/mapper/src/resolve.rs:664` (`resolve_identity`).

## 5. Phased Stack & Open Decisions

- **V0 POC:** Fix all 7 `orrery-core` defects (`#L` shorthand, same-file jumps, broken edges, `lineCount === null`, optional DAG `parent`, split file-import vs call-hop legend, salted/server-side secret lookup) + loopback HTTP/SSE server (`POST /api/stories`, `POST /api/stories/shorthand`, `GET /api/resolve`, `GET /api/events`) + embedded Chains 1 & 2 presets.
- **V1 Production:** Add `@syzygy/http-host` SSE + anti-CSRF (`RFC5-4`), `syzygy orrery story` CLI, thin stdio/HTTP MCP tool adapter (`RFC5-5/6`), and Tree-sitter symbol+call indexing (`observed-call` tier + `symbolMismatch` checks).
- **Decisions for Review:**
  1. **[Owner-Class 2 — Secrets (`VIS-4`/`SEC-5`)] Content-Classified Exclusion Refusal Shape:** Return explicit `secret-excluded` (`RFC9-53`, risks online existence oracle for non-pattern content secrets) vs. opaque `unavailable (absent or sealed)` (`RFC9-29` strict non-probing)?
  2. **[Agent-Adoptable]** Adopt the 4-tier edge verification vocabulary + DAG branching story schema in Orrery's OpenSpec change.
  3. **[Owner-Class 4 — Exposure (`VIS-4`/`SEC-1`)]** Keep story HTTP/SSE strictly loopback / `tailscale serve` only (no public shareable endpoints without owner decision).
