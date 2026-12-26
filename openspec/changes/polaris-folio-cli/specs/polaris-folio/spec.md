# Specification — polaris-folio

> **Behavioral version 1.0.0**, adopted under VIS-4 (D10) via `AGENT-ADOPTIONS.md`.
> See [proposal](../../proposal.md) and [design](../../design.md).

## Purpose

Produces, for one local or cloned Git repository at one pinned commit, a self-contained offline interactive Editorial Folio site from a validated structured `edition.json`, with automatic diagram layout, fail-closed secret screening, two-decision branch verification, and reproducible geometry and accuracy benchmarking.

## ADDED Requirements

### Requirement: PFOL-REQ-001 — Versioned edition schema fails closed with structured diagnostics

The core validator SHALL accept only `version: 1` editions whose required fields (`subject`, `prelude`, `groups`, `scenes`) and cross-references (`group`, diagram `from`/`to`, scenario `activeNodes`/`activeEdges`, `tensionRef`, `map` / `tensions` / `checks` scene keys, and exactly one `correct` choice per self-check) are well-formed, returning machine-readable diagnostics (`code`, `path`, `message`) on every failure.

#### Scenario: Missing required field or dangling graph edge fails closed
- **WHEN** an edition omits `subject.commit` or includes a diagram edge referencing a node id not present in `diagram.nodes`
- **THEN** validation fails with `ok: false` and emits structured diagnostics naming the exact field path and code (`schema-invalid`, `dangling-node-ref`) without emitting a bundle

#### Scenario: Valid coordinate-free edition passes schema validation
- **WHEN** a well-formed `version: 1` edition omits pixel coordinates (`x`, `y`, `w`, `h`) on all `flow`, `tree`, `state`, and `map` diagrams
- **THEN** validation succeeds and the bundler emits a complete site

### Requirement: PFOL-REQ-002 — Every source anchor and quotation resolves against the pinned commit and never cites redacted lines

The validator SHALL verify every `{ file, lines: [start, end] }` anchor and `file:start-end` reference against the pinned source snapshot (`1 <= start <= end <= lineCount`), reject any anchor overlapping a `redactedLines` entry, and reject any explicit `quote` that does not match the whitespace-normalized text of its cited lines.

#### Scenario: Out-of-bounds line range or quotation mismatch fails validation
- **WHEN** an edition cites line 9999 of a 100-line file or includes a `quote` differing from the pinned lines
- **THEN** validation fails with `anchor-out-of-bounds` or `quotation-mismatch` naming the exact anchor path

#### Scenario: Citing a SEC-5 redacted line fails closed
- **WHEN** a pinned source file has line 42 redacted by secret screening and an edition anchors lines `[40, 45]`
- **THEN** validation fails with `redacted-line-citation` and refuses publication

### Requirement: PFOL-REQ-003 — SEC-5 secret screening covers sources and every authored string fail-closed

The capability SHALL screen pinned source files under the declared secret-classification policy (span redaction on eligible classes, whole-file withholding otherwise) and SHALL screen every authored string in `edition.json` before bundling, failing closed without echoing matched secret text when any detector matches or when the policy is unreadable.

#### Scenario: Secret planted in source is redacted and never appears in bundled edition.js
- **WHEN** a pinned repository file contains a synthetic secret-shaped token on line 10
- **THEN** line 10 is replaced with a redaction marker in the bundled source, recorded in `redactedLines`, and the raw token never appears in any emitted file

#### Scenario: Secret planted in authored prose refuses the edition without echoing the secret
- **WHEN** an edition contains a synthetic secret-shaped string inside scene prose or a scenario note
- **THEN** validation fails with `secret-detected` naming only the field path and detector id, never the matched value, and writes no bundle

### Requirement: PFOL-REQ-004 — Automatic diagram layout produces overlap-free geometry without author coordinates

The core layout engine SHALL compute deterministic non-overlapping node rectangles and curved back-edges for `flow`, `tree`, `state`, and `map` diagrams lacking explicit coordinates, sizing every box to contain its labels and returning identical output across repeated runs on the same input.

#### Scenario: Cyclic state machine lays out deterministically with zero box overlaps
- **WHEN** `layoutDiagram()` is given a cyclic `state` graph with 6 nodes and 10 edges (including backward transitions) and zero `x`/`y`/`w`/`h` fields
- **THEN** every laid-out node has positive width/height sufficient for its labels, zero pairs of node boxes intersect, and repeated runs produce byte-identical geometry

### Requirement: PFOL-REQ-005 — Offline Editorial Folio Reader and Atlas bundle with zero external requests

`bundleFolio()` SHALL emit a self-contained offline directory (`index.html`, `polaris.css`, `polaris.js`, `edition.js`, `manifest.json`) supporting the 3-pane Prelude, synchronized multi-file Code Desk with Focused Lens on long files, vermilion thread, Scenario Pills, Symbol Cards, in-place Asides, Map/Glossary/Tensions/Provenance overlays, self-check puzzles, keyboard navigation, and raw-read disclosure; `bundleAtlas()` SHALL link multiple Folios via a collection index and back-arrows.

#### Scenario: Bundled site opens offline in Chromium with zero external requests and zero errors
- **WHEN** a bundled site is opened from `file://` in headless Chromium with offline network emulation at `1440x900` and `390x844`
- **THEN** zero external network requests are made, zero console or page errors occur, horizontal overflow is false at both viewports, and clicking a Scenario Pill updates active diagram nodes and highlighted Code Desk lines in lockstep

### Requirement: PFOL-REQ-006 — Multi-language offline syntax highlighting covers common repository languages

The core highlighter SHALL tokenize Go, TypeScript/JavaScript, Python, Rust, C/C++, Java, Ruby, Shell, SQL, JSON, and YAML locally without external dependencies and with HTML-safe escaping of all source characters.

#### Scenario: HTML metacharacters inside source code are safely escaped alongside syntax tokens
- **WHEN** source lines containing `<script>`, `&`, and language keywords in Python, Rust, Go, or TypeScript are highlighted
- **THEN** all raw `<`, `>`, and `&` characters are HTML-escaped and keyword/comment/string tokens are emitted cleanly

### Requirement: PFOL-REQ-007 — One-shot CLI pins commits safely, discloses unscreened reads, and bounds mechanical repair

`polaris <repo-or-url>` SHALL pin the target commit without writing into the target repository (`SEC-4`) or executing its code (`SEC-3`), disclose unscreened tracked-file reads in `manifest.json` and Provenance (`D11` / `OWNER-RULING-SYZYGY-SKILL-TRACKED-READS-2026-12-25`), and when authoring via a session tool or stand-in, run at most one targeted mechanical repair pass on structured validation errors before stopping cleanly.

#### Scenario: Stand-in author with an invalid anchor recovers in one repair turn without mutating the repo
- **WHEN** `polaris` runs with a stand-in whose first edition cites an out-of-bounds line and whose repair edition fixes the anchor
- **THEN** the CLI feeds structured diagnostics to the repair turn, succeeds on attempt 2, emits the offline bundle, and leaves the subject repository's git tree unchanged

#### Scenario: Persistent defects stop cleanly after the single repair budget
- **WHEN** both initial and repair editions fail validation
- **THEN** the CLI exits non-zero, writes no `index.html`, and reports every remaining diagnostic

### Requirement: PFOL-REQ-008 — Local serve refuses non-loopback and non-tailnet bind addresses fail-closed

`polaris --serve` SHALL bind only to loopback (`127.0.0.1`, `::1`, `localhost`) or an explicit Tailscale CGNAT IPv4 address (`100.64.0.0/10`) and SHALL refuse `0.0.0.0`, `::`, and all other addresses before opening a listening socket (`SEC-1`).

#### Scenario: Binding to 0.0.0.0 or a LAN IP is refused before listen
- **WHEN** an operator passes `--serve --host 0.0.0.0` or `--serve --host 192.168.1.50`
- **THEN** the command exits non-zero with a `SEC-1` refusal message and opens no socket

### Requirement: PFOL-REQ-009 — Two-decision branch verification distinguishes true, false-comment-trap, and unknown variants

`polaris verify-branches` SHALL verify scenario and self-check branch claims against their cited code windows and SHALL pass its built-in synthetic two-decision fixture test separating a true explanation, a false comment-conflation variant, and an explicit `unknown` variant (`syzygy-3c97`).

#### Scenario: Synthetic two-decision fixture separates true, false-comment-trap, and unknown variants
- **WHEN** `verifyBranches()` runs over the synthetic two-decision fixture's true, false-comment-trap, and unknown editions
- **THEN** the true edition passes with 0 branch defects, the false-comment-trap edition fails with `comment-gate-conflation`, and the unknown edition preserves `unknown` status without marking it failed or proven

### Requirement: PFOL-REQ-010 — Reproducible benchmark harness measures structural integrity, mutation kill rate, and browser geometry

`polaris benchmark` SHALL execute deterministically over a pinned multi-repository corpus, asserting 100% anchor resolution, 100% mutation kill rate across injected defects, and (with `--browser`) headless Chromium geometry metrics (0 overlaps, 0 clipping, 0 console errors, 0 external requests, 0 mobile overflow), outputting machine-readable JSON and a human-readable Markdown report.

#### Scenario: Offline benchmark kills all five injected mutants and passes geometry checks
- **WHEN** `polaris benchmark` runs over the pinned corpus with mutation checks enabled
- **THEN** every baseline subject passes with 0 errors and all 5 injected defect classes are killed (5/5)
