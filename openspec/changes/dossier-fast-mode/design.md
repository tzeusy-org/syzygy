# Design: Dossier fast mode (R5 S4)

## Invariants

1. **Immutable fast flag under unchanged admission and SEC-5 gates (`run-record.ts`, `init.ts`, `brief.ts`, `reverify.ts`, `run-dir.ts`):**
   - `syzygy dossier init --fast` runs the exact same admission, consent, revision-pin, declared-source policy, D11 raw-read disclosure and SEC-5 screening gates as a full run, writing `fast: true` into `run.json` (`encodeRunRecord`) while standard runs omit `fast` entirely so non-fast bytes stay unchanged.
   - `readRunRecord` rejects any `fast` value other than literal `true` fail-closed.
   - `brief.json` binds `fast: true` (omitted on standard runs), `brief.md` adds a fast-mode header notice, and `reverifyPinnedRevision` refuses (`declared-changed`) whenever `run.json` and `brief.json` disagree on `fast`.
   - `OpenedRun` carries `fast?: true` so every downstream command observes the fast flag from the verified run record.
2. **Fail-closed anti-promotion boundary (`inventory.ts`, `review.ts`, `session-handover.ts`, `waiting-sessions.ts`, `close.ts`, `polaris.ts`, `status.ts`):**
   - `inventory-brief`, `inventory-check`, `session-prompt` (`inventory`/`review`/`all`/waiting delivery), `launch-form`, `review-packet`, `review-check`, `await` and `close` all fail closed with `stage: "fast-mode"` without writing session directories, packets, deliveries, verdicts or `record.json`.
   - `inventoryOfRecord`, `reviewOfRecord`, `designReviewOfRecord` and `newcomerProbeOfRecord` unconditionally return `{ counts: false }` on fast runs.
   - `close.ts` adds `hasFastRenderedSite(run)` inspecting every rendered `site/<n>/machine.json` for `fastMode === true`, so even stripping `fast` from both `run.json` and `brief.json` after rendering a fast site still refuses `close` with `stage: "fast-mode"`.
   - `syzygy polaris --fast` refuses combination with `--attach`, `--stop` or `--resume`, executes `fastLoopTick` (authoring + deterministic layers + `check` + `render` only), never suggests `close` in `endScreen`, and refuses resume promotion via `fastResumeRefusal`.
3. **Banner on 100% of emitted HTML pages and honest tally (`local-render.ts`, `live.ts`, `render.ts`, `dossier-render-local.ts`, `dossier-site.ts`):**
   - `FAST_MODE_BANNER` is fixed to `Draft, not reviewed: no independent inventory, no fidelity or design review`.
   - When `LocalRenderInput.fastMode === true`, `page(...)` in `dossier-site.ts` emits `FAST_MODE_BANNER_CSS` (using only design-system CSS tokens), `<div class="fast-draft-banner" role="note" data-fast-mode="true">Draft, not reviewed: no independent inventory, no fidelity or design review</div>` at the top of every emitted `.html` page, and `data-fast-mode="true"` on `<main>`, with zero `<script>` tags and no fragment targets inside `<details>`.
   - `renderRun` verifies post-render that every `.html` file written to `site/<n>/` contains both `class="fast-draft-banner"` and `FAST_MODE_BANNER`, failing closed if an injected or faulty renderer omits the banner on any page.
   - Run sentence, `review.html`, `appendix.html` (`#appendix-counts`), `RenderReport` (`fast: true`) and `machine.json` (`fastMode: true`, `fastBanner`, `reviewTally: { reviewed: false, inventory: 0, fidelity: 0, design: 0, newcomer: 0, status: "not-reviewed" }`) honestly report nothing reviewed.
   - Standard non-fast runs and provider-mode renders emit none of the fast-mode CSS, markup or fields, keeping `dossier-render-provider-golden.test.ts` byte-identical.
