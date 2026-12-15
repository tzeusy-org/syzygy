# Engineering Bar Acceptance & Verification Tasks (`orrery-map-surface`)

> **Gate 6 acceptance contract** importing `CC-PERF-1..3`, `CC-VIZ-1..5`, `CC-BAR-4..5`, `CC-SEC-1..5`, `CC-TEST-3`, `RFC9-45`, and `RFC9-47`.  
> **Sequencing boundary (`RFC9-52`):** Concrete production implementation beads are filed and executed after adoption of `orrery-map-surface` v1.0 under `VIS-4`.

## 1. Specification & Governance Gate (Before Scheduling Code)

- [x] Scaffold `openspec/changes/orrery-map-surface/` via `openspec new change "orrery-map-surface"` (`P-39`).
- [x] Author `proposal.md`, `design.md`, `specs/orrery-map-surface/spec.md` (`REQ-orrery-map-surface-001..015`), `CAPABILITY-COVERAGE.md` (`CC-SPEC-11`), `CONTRACT-COVERAGE.md` (`RFC9-52`, per-consequence coverage of all `66/66` `RFC-0009` clauses + applicable `RFC-0005`/`RFC-0006` seams), and `tasks.md`.
- [x] Add `scripts/build_orrery_spec_dependencies.py` (+ `scripts/tests/test_build_orrery_spec_dependencies.py`) and generate `GOVERNING-DEPENDENCIES.md` (`CC-IMPACT-1`), validating warrants, `CONTRACT-COVERAGE.md` ↔ `spec.md` set equality, and `CAPABILITY-COVERAGE.md` set counts.
- [x] Complete one independent fresh-reader review (`VIS-3`, `CC-REV-4`, `CC-SPEC-8/9/11`, `th-design` `design-bar`), record verbatim output in `REVIEW-RAW.md`, and repair all confirmed findings (`MF-1..MF-6`, `N1..N7`).
- [x] Re-run mechanical trace validation (`spec-trace-check.py --authoring`), `openspec validate orrery-map-surface`, and canonical governance battery (`python3 scripts/run_battery.py`), then adopt `orrery-map-surface` v1.0 via `decisions/AGENT-ADOPTIONS.md` + git tag `orrery-map-surface-v1.0`.

## 2. Production V0 Verification & Test-Tagging Plan (`REQ-orrery-map-surface-001..014`)

Every `v1-mandatory` requirement MUST be pinned by at least one automated behavior test or structural check citing its exact `REQ-orrery-map-surface-NNN` ID (verified under `spec-trace-check.py --strict` at milestone closeout):

- [x] **M1 — Home geography, pure layout determinism, & shared components (`REQ-001..003`):**
  - Two-run determinism (`CC-TEST-3`), declaration-permutation order-independence, append-stability, forbidden-churn fixture (refactor/metric/as-of/lens/footprint-band/extent-growth), `RFC9-9(a)` edge preservation under narrowing + explicit suppression fallback, partitioned backlog (`refresh-clearable` vs `structurally-unhonorable`), `RFC9-13` active-filter hidden count & `.syzygy/local/` isolation, stale-layout camera refusal (`RFC9-13(a)`), portfolio fail-closed re-lay (`RFC9-8(a)`), unregistered profile-relation refusal, shared-component placement/contradiction/component-analytical-plane/identity-counting (`RFC9-19..21`), and walled unavailable-repo / trust-authority overlays (`RFC9-22..23`).
- [x] **M2 — City profile, reserved palette, fail-closed registry, literal labels, & V0 lenses (`REQ-004..009`):**
  - Default Home scene, multi-topology Height/Color/Proximity view switching (*Code Maturity* vs *Lines of code*) with persistent not-home marker & legended non-code resources (`RFC9-10..12`, `RFC9-11(a)`).
  - Unregistered/unadopted/missing-window channel fail-closed refusal (`RFC9-26`), saturation-exclusively-freshness check (`RFC9-25`), `stale` desaturation & `broken` last-good fallback (`RFC9-24`), surface-local `"explain this encoding"` isolation from `RFC6-18` (`RFC9-3`), earned-emptiness `RFC4-27` coverage gate (`RFC9-27`), pairwise-distinct role-encoding table across all non-solid/special states (`RFC9-24`), plain literal label traceability sweep & `SEC-5` minimum-aggregation redaction sweep across every text/content channel (`RFC9-29`).
  - V0 Architecture & Verification lenses, freshness & two-field `RFC 0008` work scaffolding separation across all six `RFC2-18` chain values (`RFC9-31..32`), approved-intent marked vacancies (`RFC9-39`), proposed exclusivity refusal & never-solid zoom invariance (`RFC9-40`, `RFC9-42`), full `RFC6-22` aggregate tuple (`RFC9-43`), permanent unmapped district (`RFC9-44`), and fail-closed `RFC9-45` walkthrough artifact checks.
- [x] **M3 — `file:line_number` stories, deterministic classifier packages, & speculative estimation surface (`REQ-010..012`):**
  - Snapshot-bound `file:line_number` / path / line-range resolution on current and historical snapshots (rejecting `HEAD` fallback), explicit unresolved line disclosures, `SEC-5`-screened enclosing-function source cards + annotations, Observed-vs-Inferred-vs-unmeasured-runtime hop separation, `SEC-1` browser loopback origin/CSRF + machine auth + tailnet TLS refusals, and `SEC-2` undeclared-provider egress refusals (`RFC9-53..54`, `RFC5-4..15`).
  - Deterministic classifier-rule package submission gate (`>= 90%` default, fail-closed below bar with `SEC-5`-screened diagnostics & starter-rule hints, `VIS-4` bar-update gate, zero per-commit LLM tokens, zero blocking of undeclared/partial repos, `SEC-3`/`SEC-4` unowned-repo write refusal, tabular diagnostic parity, `RFC9-55`).
  - Typed MCP/API speculative estimation surface (`new-file`/`modify-file`/`new-capability`, hollow wireframes + tabular rows, exclusivity-group refusal, closed `RFC6-24` context, zero mutation of observed counts/home/Execution state, `VIS-6` session vs `.syzygy/map/**` proposal + `SEC-4` consent, `RFC9-56`).
- [x] **M4 — Deterministic commit history, `A → B` visual diff, non-3D parity, & release gates (`REQ-013..014`):**
  - Full-range zero-exec VCS replay verified tree-identical to Git with zero silent downsampling (`RFC9-49`, `RFC9-57`), range-scoped historical layout baseline preserving single-snapshot determinism and governed home baseline (`RFC9-14(a)`, `RFC9-16(d)`), visibly superseded framing + retention policy + `VIS-6(b)` superseded drawer access (`RFC9-41`), `A → B` diff parity across 3D/tabular/machine views, non-truth transition frames (`RFC9-38`/`50`), playback speed/cadence + `prefers-reduced-motion`, and `SEC-5`-screened commit provenance with external forge URLs typed as external URLs (unreachable URLs never falsifying internal graph).
  - Full `RFC9-46` 3D/tabular/keyboard/machine equivalence suite, `RFC9-51`/`RFC6-3` personal highlights, Scene-Class declared narrowing catalog without device-improvised degradation (`RFC9-49`), AA contrast, keyboard-only traversal, focus restoration, input preservation, zero ambient motion (`RFC9-48`, `RFC9-50`), portfolio-scale (`10,000+` files) retained latency measurement (`CC-PERF-3`, `U-2`), `RFC9-47` registry-completeness audit, and shared-kernel integration (`@syzygy/cap1-core`, `@syzygy/http-host`, Polaris/Trajectory deep links).

## 3. Comprehension Walkthrough & Release Policy Gate (`RFC9-45`, `U-1`, `U-6`)

- [ ] Execute recorded comprehension walkthroughs (`kernel-recorded` in `records/`) on (a) proving-ground `ontological` and (b) an undeclared/90%-Unknown repository, checking zero false reader beliefs across 3D and tabular surfaces.
- [ ] Record owner walkthrough judgment under `decisions/` (`VIS-4` Owner-Class 4 release policy / lawful pass; `verdict-unlawful` fail-closed if unattributed or unreasoned).
- [ ] Coordinate versioned predecessor cutover retiring/superseding `POC-REQ-050..053` and consolidating `apps/orrery-study/` in the same logical change (`CC-REV-2`).

## 4. V1 & Later Horizons (`REQ-orrery-map-surface-015`, `post-v1`)

- [ ] Promote V1 expanded deterministic analytical lenses (Change/churn, policy-declared risk-weighted coverage heuristics, decomposed deterministic code-quality signals, max-function cognitive/branch complexity, and policy-declared Risk composites) under `RFC9-33`/`RFC9-35` with `VIS-4` adoption and `SEC-3` zero-exec checks.
- [ ] Gate Factory profile (`RFC9-36`/`RFC9-37`) behind `SEC-3` execution profiles and captured-trace evidence classes.
