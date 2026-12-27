# Proposal — Polaris Folio CLI (`polaris-folio`)

> **Behavioral version 1.0.0**, adopted by agent decision under VIS-4 (D10) in `AGENT-ADOPTIONS.md` (`A-552`, hardened under `A-554`).

## Problem

Post-rewrite `polaris-explanation` (0.2.15) asks an LLM author to emit raw HTML, CSS, and SVG from scratch inside a strict allow-list and stamps inline compliance chrome onto every sentence. Empirical trials (`psf/requests` paired v13, `go-chi/chi` M5, `sindresorhus/p-queue` Protocol 2) showed three structural failures:

1. **Author budget goes to layout fights instead of code truth:** minor CSS/SVG allow-list slips refuse whole pages, and `shell.css` degrades legibility below a plain session.
2. **Evidence inspection breaks reading flow:** clicking a citation teleports the reader out of the explanation into a flat list of detached snippets.
3. **Narrative prose hides branch-logic errors:** both assessed `p-queue` drafts passed all static link checks while conflating a timer check with an admission gate (`syzygy-3c97`).

## Solution

Introduce a focused, reusable **Polaris Folio** package (`@syzygy/polaris-folio`) and one-shot CLI (`polaris <repo-or-url>`):

- **Invert the shell split:** a single hand-crafted, offline Editorial Folio Reader owns 100% of typography, synchronized multi-file Code Desk, Focused Lens (folding boilerplate in long files), vermilion thread, Scenario Pills, Symbol Cards, in-place Asides, keyboard-accessible overlays, mobile source-drawer navigation, and Provenance disclosure.
- **Structured `edition.json` v1 contract:** the author outputs pure structured JSON without HTML chrome or hand-coded pixel coordinates; a deterministic automatic layered layout engine lays out `flow`, `tree`, `state`, and top-level `map` graphs with zero overlaps, and `sequence` renders swimlane timelines automatically.
- **Fail-closed verification & SEC-5 screening:** every file materialized for live authoring, every bundled source file, every `file:line` anchor, commit/tag identity, quotation, graph reference, redacted-line exclusion, and authored string is screened and verified fail-closed under the adopted SEC-5 policy before egress or publication, with structured diagnostics enabling at most one targeted mechanical repair turn.
- **Two-decision branch verification & reproducible benchmarking:** verify that scenarios and self-checks trace predicates to executable code rather than comments or uncalled helpers (`syzygy-3c97`), and run a reproducible structural, injected-defect, and headless-Chromium geometry benchmark across pinned subjects.

## Non-goals and preserved boundaries

- **Leaves `packages/polaris-explanation`, `apps/syzygy/src/explain`, and `compatibility/v0.0.0/` untouched.** Both systems coexist cleanly so empirical comparisons stay apples-to-apples.
- **No owner-class changes (VIS-4):** edits no doctrine; enforces the adopted `SEC-5` policy fail-closed (excluding unclassifiable/indeterminate files and screening every snapshot before provider egress so no raw unscreened repository reads reach an external provider); never executes observed repository code, hooks, or promisor fetches (`SEC-3`); never writes into observed repositories (`SEC-4`, including `file://` targets); binds `--serve` strictly to loopback (`127.0.0.1`, `::1`, `localhost`) with XSSI/origin guards (`SEC-1`; tailnet access uses `tailscale serve` for authenticated TLS); and performs no release or deployment.
