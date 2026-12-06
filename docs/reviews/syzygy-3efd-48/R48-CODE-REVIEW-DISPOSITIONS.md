# Atlas pages code review 1: dispositions

Review: `R48-CODE-REVIEW-RAW.md` in this directory, verdict `CONFIRM WITH EXCEPTIONS` (line 2), over `0e9cfc77c`, with no blocking finding and four notes. One round; no confirmation review follows (D10). The rulings are the team lead's (agent decisions, not the owner's). The repairs are in `8881eba24` on `agent/syzygy-3efd.48`. The mutation records are in `docs/evidence/syzygy-3efd-48/`: round 1, `atlas-pages-mutation-r1-2026-11-30.json`, run at `6c70a8429` (88 mutants, 75 killed), and round 2, `atlas-pages-mutation-r2-2026-11-30.json`, run at `971f7658d` over the 13 survivors (12 killed, one equivalent, `at-split-unknown-not-carded`, which the review confirms as its M7).

## 1. Note: no `renderRun` test renders a derived atlas

Repaired. `render.test.ts` "render: atlas pages (version 2.73)" commits the render fixture's files and `libs/p001` to `libs/p301`, each a `package.json` naming itself, admits `.json` in the fixture policy so the manifest member reads them, and renders the run. It expects the member derived by the manifest condition alone, its counts (301 units, 0 read in depth, 301 cards, 51 names Unknown past the 250 files the recognizer reads), the one `libs/` domain on seven pages, the first card literal and the last card's Unknown name, the first card's markup, the contents item after the size and coverage page, the coverage page's atlas line, `atlas/index.html` and `atlas/1-7.html` in `size-report.json`, and the atlas pages in the design packet. Three spot mutations of the render wiring were each killed by it, applied alone and restored at `8881eba24`: the structure passed as Unknown; `inspected: null`; the manifest member passed as Unknown.

## 2. Note: the split sentence follows the coverage line rather than standing in it

Answered; no code change. The split sentence carries its own `data-epistemic="unknown"` and `data-unknown-reason="missing-evidence"` marking, which the Inferred coverage line cannot hold inside it, so it is its own element placed directly after that line, and the read-in-depth sentence is left out of the line. The scenario asks only that the page hold the sentence. A later amendment may say "after the coverage line" in place of "in place of".

## 3. Note: `importEdgesOfRecord` does not hold every edge to its closed form

Repaired. The reader now refuses the whole member, as Unknown, unless every edge has exactly the members `from`, `to` and `statements`; `statements` is a positive safe integer; `from` and `to` are two different `package.json` paths, each a path of the pinned tree where the render could list it; and no pair is listed twice. The render passes the tree's paths from the same listing the atlas reads. `atlas.test.ts` "refuses the whole member for any edge out of its closed form" covers each refusal beside a well-formed edge, and the root `package.json` as an accepted end.

## 4. Note: a unit under a policy-denied directory that no detector matches is carded

Recorded as conforming. The clause leaves a unit out where a secret detector matches its path or a directory prefix, and the atlas does exactly that. A policy-denied path that no detector matches is already listed by path by the manifest member, as a `denied-path` Unknown file, so a card adds no exposure, and nothing here weakens SEC-5. Leaving such units out too would be a stricter choice open to agents; it is not taken in 2.73.
