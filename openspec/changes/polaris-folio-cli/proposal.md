# Proposal — Polaris Folio CLI (`polaris-folio`)

> **Candidate behavioral version 1.0.0**, adopted by agent decision under VIS-4 (D10) in `AGENT-ADOPTIONS.md`.

## Problem

Post-rewrite `polaris-explanation` (0.2.15) asks an LLM author to emit raw HTML, CSS, and SVG from scratch inside a strict allow-list and stamps inline compliance chrome onto every sentence. Empirical trials (`psf/requests` paired v13, `go-chi/chi` M5, `sindresorhus/p-queue` Protocol 2) showed three structural failures:

1. **Author budget goes to layout fights instead of code truth:** minor CSS/SVG allow-list slips refuse whole pages, and `shell.css` degrades legibility below a plain session.
2. **Evidence inspection breaks reading flow:** clicking a citation teleports the reader out of the explanation into a flat list of detached snippets.
3. **Narrative prose hides branch-logic errors:** both assessed `p-queue` drafts passed all static link checks while conflating a timer check with an admission gate (`syzygy-3c97`).

## Solution

Introduce a focused, reusable **Polaris Folio** package (`@syzygy/polaris-folio`) and one-shot CLI (`polaris <repo-or-url>`):

- **Invert the shell split:** a single hand-crafted, offline Editorial Folio Reader owns 100% of typography, synchronized multi-file Code Desk, Focused Lens (folding boilerplate in long files), vermilion thread, Scenario Pills, Symbol Cards, in-place Asides, overlays, and responsive accessibility.
- **Structured `edition.json` v1 contract:** the author outputs pure structured JSON without HTML chrome or hand-coded pixel coordinates; a deterministic automatic layout engine lays out `flow`, `tree`, `state`, and `map` graphs with zero overlaps, and `sequence` renders swimlane timelines automatically.
- **Fail-closed verification & SEC-5 screening:** every `file:line` anchor, quotation, graph reference, redacted-line exclusion, and secret screen is enforced deterministically before bundling, with structured diagnostics enabling at most one targeted mechanical repair turn.
- **Two-decision branch verification & reproducible benchmarking:** verify that scenarios and self-checks trace predicates to the actual decision that triggers an effect (`syzygy-3c97`), and run a reproducible structural, mutation, and headless-Chromium geometry benchmark across pinned real and synthetic repositories.

## Non-goals and preserved boundaries

- **Leaves `packages/polaris-explanation`, `apps/syzygy/src/explain`, and `compatibility/v0.0.0/` untouched.** Both systems coexist cleanly so empirical comparisons stay apples-to-apples.
- **No owner-class changes (VIS-4):** edits no doctrine; weakens no SEC-5 secret detector or fail-closed refusal; never executes observed repository code (`SEC-3`); never writes into observed repositories (`SEC-4`); never binds `--serve` beyond loopback or explicit Tailscale CGNAT (`SEC-1`).
- **No release or deployment:** local CLI and offline static output only.
