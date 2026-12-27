# Specification — polaris-folio

> **Behavioral version 1.0.0**, adopted under VIS-4 (D10) via `AGENT-ADOPTIONS.md` (`A-552`, hardened under `A-554`).
> See [proposal](../../proposal.md) and [design](../../design.md).

## Purpose

Produces, for one local or cloned Git repository at one pinned commit, a self-contained offline interactive Editorial Folio site from a validated structured `edition.json`, with automatic layered diagram layout, fail-closed `SEC-5` secret screening before egress and publication, two-decision branch verification, loopback-only `SEC-1` local preview, and reproducible geometry and accuracy benchmarking.

## ADDED Requirements

### Requirement: PFOL-REQ-001 — Versioned edition schema fails closed with structured diagnostics

The core validator SHALL accept only `version: 1` editions whose required fields (`subject`, `prelude`, `groups`, `scenes`), exact commit/tag provenance (when verified against a resolved Git commit), spine `groups[].start` partition alignment, coherent optional `authorProvenance` (`authorReadUnscreenedTrackedFiles: boolean | "unknown"`, rejecting contradictory `sourceMode` / read-status / `provider` combinations), and cross-references (`group`, diagram `from`/`to`, scenario/beat `activeNodes`/`activeEdges` including rejection when no diagram exists, `tensionRef`, top-level `map` / `tensions` / `checks` scene keys, and exactly one `correct` choice per self-check) are well-formed, returning machine-readable diagnostics (`code`, `path`, `message`) on every failure.

#### Scenario: Missing required field, commit mismatch, or dangling graph edge fails closed
- **WHEN** an edition omits `subject.commit`, declares a `subject.commit` differing from the resolved Git commit, or includes a diagram edge referencing a node id not present in `diagram.nodes`
- **THEN** validation fails with `ok: false` and emits structured diagnostics naming the exact field path and code (`schema-invalid`, `commit-mismatch`, `dangling-node-ref`) without emitting a bundle

#### Scenario: Valid coordinate-free edition passes schema validation
- **WHEN** a well-formed `version: 1` edition omits pixel coordinates (`x`, `y`, `w`, `h`) on all `flow`, `tree`, `state` diagrams and its top-level `map`
- **THEN** validation succeeds and the bundler emits a complete site

### Requirement: PFOL-REQ-002 — Every source anchor and quotation resolves against the pinned commit and never cites redacted lines

The validator SHALL verify every `{ file, lines: [start, end] }` anchor and `file:start-end` reference against the pinned source snapshot (`1 <= start <= end <= lineCount`), reject any anchor overlapping a `redactedLines` entry, and reject any explicit `quote` whose whitespace-normalized substring segments (split on `[…]`) do not appear in order within the cited lines.

#### Scenario: Out-of-bounds line range or quotation mismatch fails validation
- **WHEN** an edition cites line 9999 of a 100-line file or includes a `quote` differing from the pinned lines
- **THEN** validation fails with `anchor-out-of-bounds` or `quotation-mismatch` naming the exact anchor path

#### Scenario: Citing a SEC-5 redacted line fails closed
- **WHEN** a pinned source file has line 42 redacted by secret screening and an edition anchors lines `[40, 45]`
- **THEN** validation fails with `redacted-line-citation` and refuses publication

### Requirement: PFOL-REQ-003 — SEC-5 secret screening covers snapshots, sources, and every authored string fail-closed

The capability SHALL compile the adopted canonical secret-classification policy fail-closed (recording `policyId` and `policySha256` in `manifest.json` without allowing public CLI policy overrides), SHALL exclude unclassifiable (`indeterminate`) files fail-closed (`unclassifiable-excluded`), SHALL apply span redaction with double re-screening only to policy-eligible classes (`code-content`, `project-documentation`) while withholding all other matches whole, and SHALL screen every authored string, object key, prompt, and surfaced child-process diagnostic without echoing matched secret text.

#### Scenario: Secret planted in source is redacted and unclassifiable files are excluded fail-closed
- **WHEN** a pinned repository contains a synthetic secret-shaped assignment on line 10 of a `code-content` file and an unclassifiable YAML configuration file
- **THEN** line 10 is replaced with `[REDACTED:SEC-5]` and recorded in `redactedLines`, the raw token never appears in any snapshot or emitted file, and the unclassifiable YAML file is withheld fail-closed as `unclassifiable-excluded`

#### Scenario: Secret planted in authored prose refuses the edition without echoing the secret
- **WHEN** an edition contains a synthetic secret-shaped string inside scene prose, an object key, or a scenario note
- **THEN** validation fails with `secret-detected` naming only the field path and detector id, never the matched value, and writes no bundle

### Requirement: PFOL-REQ-004 — Automatic diagram layout produces overlap-free geometry without author coordinates

The core layout engine SHALL unconditionally compute deterministic non-overlapping node rectangles (ignoring any input pixel coordinates), distinct parallel-edge and parallel skip/back-edge curves, non-colliding self-loops, adjacent return-label column gaps, box-clearing horizontal, vertical, upward-tree, and outer orthogonal-corridor skip/return edges verified by adaptive de Casteljau (`< 0.25px` / depth 12) + Liang-Barsky segment-vs-AABB intersection emitted as single-source SVG paths (`edge.path`, `edge.labelX`, `edge.labelY`, `edge.labelAnchor`) with viewBox margins containing every edge label both horizontally and vertically, and canonical `sequence` swimlane geometry (with uncapped message-width spacing) for `flow`, `tree`, `state`, `sequence`, and top-level `map` diagrams, sizing every box (including wide CJK and Latin `W`/`M` glyphs) to contain its labels and returning identical output across repeated runs on the same input.

#### Scenario: Cyclic state machine lays out deterministically with zero box overlaps
- **WHEN** `layoutDiagram()` is given a cyclic `state` graph with 6 nodes and 10 edges (including backward transitions and self-loops) and zero `x`/`y`/`w`/`h` fields
- **THEN** every laid-out node has positive width/height sufficient for its labels, zero pairs of node boxes intersect, and repeated runs produce byte-identical geometry

### Requirement: PFOL-REQ-005 — Offline Editorial Folio Reader and Atlas bundle with zero external requests

`bundleFolio()` SHALL emit a self-contained offline directory (`index.html`, `polaris.css`, `polaris.js`, `edition.js`, `manifest.json`) supporting the 2-column Prelude (with in-place beat-tab focus preservation), synchronized multi-file Code Desk with Focused Lens on long files, vermilion thread, in-place Scenario Pills and exact-once Self-Checks across scenes (even with multiple `isCheckScene` scenes, preserving scroll and focus), focus-trapped Symbol Cards, in-place Asides, keyboard-accessible Map/Glossary/Tensions/Provenance overlays (with focus trapping, keyboard activation, and return), mobile Provenance and focus-managed source-drawer navigation, minimum `24x24` spine targets, readable mobile diagram minimum widths, keyboard navigation (including `Escape` from `<select>`), and truthful `yes`/`no`/`unknown` provenance plus branch-verification disclosure; `bundleAtlas()` SHALL emit an offline collection index linking multiple Folios (with individual Folios opting into back-navigation via `collectionHref`).

#### Scenario: Bundled site opens offline in Chromium with zero external requests and zero errors
- **WHEN** a bundled site is opened from `file://` in headless Chromium with offline network emulation at `1440x900` and `390x844`
- **THEN** zero external network requests are made, zero console or page errors occur, element-level overflow and `#top` navigation clipping are false at both viewports, mobile Provenance and source citations are reachable, and clicking a Scenario Pill updates active diagram elements and highlighted Code Desk file/lines in lockstep without resetting scroll

### Requirement: PFOL-REQ-006 — Multi-language offline syntax highlighting covers common repository languages

The core highlighter SHALL tokenize Go, TypeScript/JavaScript, Python, Rust, C/C++, Java, Ruby, Shell, SQL, JSON, and YAML locally from one shared implementation (generating the Reader's browser highlighter directly) with multi-line block-comment state, language alias normalization, and HTML-safe escaping of all source characters.

#### Scenario: HTML metacharacters inside source code are safely escaped alongside syntax tokens
- **WHEN** source lines containing `<script>`, `&`, multi-line `/* ... */` comments, and language keywords in Python, Rust, Go, or TypeScript are highlighted
- **THEN** all raw `<`, `>`, and `&` characters are HTML-escaped, block comments span lines cleanly, and both the core module and generated `polaris.js` highlighter produce identical output

### Requirement: PFOL-REQ-007 — One-shot CLI pins commits safely, screens snapshots before egress, and bounds mechanical repair

`polaris <repo-or-url>` SHALL pin the target commit via isolated read-only Git operations (chunked bounded blob streaming with `AbortSignal` cancellation) without writing into the target repository (`SEC-4`, including `file://` targets) or executing its code, hooks, or lazy promisor fetches (`SEC-3`); SHALL materialize only `SEC-5` screened files before invoking a live authoring provider (`SEC-2`/`SEC-5`), recording truthful policy, `yes`/`no`/`unknown` provenance (preserving `authorProvenance` on `--save-edition` so `build` reproduces the identical `bundleDigest`), and branch-verification status in `manifest.json`, Provenance, and structured failure output; SHALL publish the 5-file bundle with a process-wide token and same-host/bootId PID-aware per-directory lock (falling back to staleness age across distinct namespaces), unified idempotent crash-recovery journal (preserving recovery state on read/rollback I/O failure, requiring journal unlink as the commit point before discarding backups or reporting success, and cleaning up interrupted newly created files on restart), zero-visibility-gap backup, and bundle-level rollback on mid-publish failure; SHALL unwind temporary directories cleanly on `SIGINT`/`SIGTERM` across cloning, materialization, authoring, benchmarking, and serving (exit `130`/`143`); and SHALL run at most one targeted mechanical repair pass on non-secret validation or `branch-verification-failed` errors before stopping cleanly.

#### Scenario: Stand-in author with an invalid anchor recovers in one repair turn without mutating the repo
- **WHEN** `polaris` runs with `--stand-in` whose `attempt-1.json` cites an out-of-bounds line and whose `repair.json` fixes the anchor
- **THEN** the CLI retries on attempt 2, succeeds, emits the offline bundle atomically, and leaves the subject repository's git tree unchanged

#### Scenario: Persistent defects or secret matches stop cleanly without writing index.html
- **WHEN** both initial and repair editions fail validation, or attempt 1 matches a `SEC-5` secret detector
- **THEN** the CLI exits non-zero (immediately on attempt 1 for secrets), writes no `index.html`, and reports structured diagnostics and disclosure

### Requirement: PFOL-REQ-008 — Local serve binds loopback only and blocks cross-site/XSSI reads fail-closed

`polaris serve` and `polaris --serve` SHALL bind strictly to loopback (`127.0.0.1`, `::1`, `localhost`), SHALL refuse `0.0.0.0`, `::`, LAN, public, and unauthenticated Tailscale CGNAT addresses before opening a socket (`SEC-1`; tailnet access uses `tailscale serve` for authenticated TLS paired with explicit `--allow-host` validating a Tailscale `*.ts.net` hostname), and SHALL enforce `Cross-Origin-Resource-Policy: same-origin`, `Sec-Fetch-Site`/`Origin` checks (allowing cross-site top-level HTML document navigation while blocking all cross-site script/subresource reads), strict `Host`+port matching, dotfile refusal, bounded file streaming, and prompt shutdown.

#### Scenario: Non-loopback host or cross-site script fetch is refused fail-closed
- **WHEN** an operator passes `--host 0.0.0.0`, `--host 192.168.1.50`, or `--host 100.64.0.1`, or a browser sends `Sec-Fetch-Site: cross-site` for `/edition.js`
- **THEN** non-loopback binds exit non-zero with a `SEC-1` refusal before opening any socket, and cross-site fetches receive `403 Forbidden`

### Requirement: PFOL-REQ-009 — Two-decision branch verification distinguishes true, false-comment-trap, and unknown variants

`polaris verify-branches` SHALL verify scenario and self-check branch claims against comment- and string-stripped executable source (requiring a non-ternary enclosing executable conditional parsed by a bracket-aware condition scanner — preserving multiline headers, slice colons, and operators/comparisons after `)` — whose complete Boolean shape and declared polarity — treating omitted `negated` as `false`, tracking `} else {` transitions, mid-line/leading `}` on action lines, cross-function scope exits, `switch`/`case` boundaries, `elif`/`else if` non-fallthrough, non-reopening `else:` ownership, `while { break }`, grouped negations, and unguarded top-level early exits excluding Ruby postfix `return if` — govern the action's final executable statement, rejecting uncalled helpers even on wide matching anchors, reporting bare mentions, ternaries, partial coverage, and unverifiable control/polarity honestly as `unknown` with exit code `3`, and checking canonical scenario distinctiveness including `state`) and SHALL pass its built-in synthetic two-decision fixture (`--synthetic`) separating a true explanation, a false comment-conflation variant, and an explicit `unknown` variant (`syzygy-3c97`).

#### Scenario: Synthetic two-decision fixture separates true, false-comment-trap, and unknown variants
- **WHEN** `verifyBranches()` runs over the synthetic two-decision fixture's true, false-comment-trap, and unknown editions
- **THEN** the true edition passes with 0 branch defects and full trace coverage, the false-comment-trap edition fails with `comment-gate-conflation`, and the unknown edition preserves `unknown` status without marking it failed or proven

### Requirement: PFOL-REQ-010 — Reproducible benchmark harness measures structural integrity, injected defect refusal, and browser geometry

`polaris benchmark` SHALL refuse an empty corpus fail-closed, distinguish `git-resolved` from `synthetic-fixture` commit provenance, emit `null` (never `0`, `VIS-2`) for browser metrics when `--browser` is omitted, and execute deterministically over a populated pinned corpus, asserting 100% anchor resolution, 0 box overlaps and 0 adaptive-subdivision + Liang-Barsky edge-to-node collisions (surfaced as `Layout (Ov/Edge)` in Markdown), 100% refusal across applicable injected validator defects (out-of-bounds anchor, dangling node/participant ref, quotation mismatch, planted prose secret without echo, redacted-line citation), the synthetic 3-way branch check, and (with `--browser`) headless Chromium geometry (both horizontal and vertical SVG text bounds across desktop and mobile) and complete scenario/self-check/reachable-foldable Focused Lens/independent linked-map/keyboard/focus interaction invariants, outputting machine-readable JSON and a human-readable Markdown report.

#### Scenario: Offline benchmark refuses all five injected defects and passes geometry checks
- **WHEN** `polaris benchmark --browser` runs over the built-in synthetic subject (or a populated `--corpus`)
- **THEN** every baseline subject passes with 0 errors, all applicable injected defect classes are refused (`5/5` on diagram-bearing subjects), and Chromium measures 0 overlaps, 0 clips, 0 console/page errors, 0 external requests, and 0 desktop/mobile overflow
