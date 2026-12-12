# Polaris project-wide Butlers model (PWB)

Use this guide for the Butlers observer in the three-surface demonstration.
For a new offline repository explanation, use the
[Polaris generation guide](polaris-explanation/README.md).

[Observed] The [PWB specification](../openspec/specs/polaris-project-wide-butlers-model/spec.md)
defines the behavior. The [implementation authorization](../.syzygy/governance/decisions/PWB-IMPLEMENTATION-AUTHORIZATION-ACT.md)
and its [continuation](../.syzygy/governance/decisions/PWB-IMPLEMENTATION-AUTHORIZATION-CONTINUATION-ACT.md)
record the scope. Consult the [owner rulings](../.syzygy/governance/decisions/PWB-CYCLE-OWNER-RULINGS-DECISION.md)
and `bd show syzygy-1z3` before picking up a slice. This plan grants no
permission to read a repository, run observed code or deploy the application.

## Follow a reading from authority to evidence

[Observed] Start in [the POC app](../apps/three-surface-poc/src/) for
input loading and rendering. Follow the evaluation in
[the core package](../packages/three-surface-poc-core/src/).
The slice identifiers below locate work in the original plan. They do
not imply that a task passed verification.

| Slice | Where to look | Work under `syzygy-1z3` |
|---|---|---|
| P1 · Admission | `governance-inputs.ts` loads the records. `body-read-authority.ts` evaluates them. Trace refusal through `project-shape-observer.ts` before any reader call (PWB-REQ-005). | .26 |
| P2 · Pinned inputs | Compare the manifest in `project-shape-manifest.ts` with the revision and object checks in `git-object-reader.ts` (PWB-REQ-001, 006). | .2–.4 |
| P3 · Exclusions | Trace the reason in `content-classification.ts` before interpreting missing content (PWB-REQ-003). | .5 |
| P4 · Claims | Compare extracted items in `project-shape-extraction.ts` with partitions and precedence in `project-shape-coverage.ts` (PWB-REQ-002, 004). | .6–.7 |
| P5 · Shared model | Check `project-shape-model.ts` and the POC model behind `/api/poc`. Keep shared-model changes serial (PWB-REQ-001–007, 020). | .8 |
| P6 · Reading path | Follow `polaris.ts` from the project account to the capability detail and cited source (PWB-REQ-010–016). | .9–.16 |
| P7 · Verification | Compare the browser and machine views in `polaris-parity-sweep.test.ts`. Inspect the mutation records below (PWB-REQ-020, 022). | .17–.21 |
| P8 · Owner walkthrough | Follow `walkthrough-inputs.ts`, `walkthrough-readiness.ts` and `walkthrough-judgment.ts` (PWB-REQ-021, 022). | .22–.25 |

[Inferred] When coverage looks incomplete, check admission and excluded
paths before changing extraction. An unknown population cannot establish
an empty result. For a disputed claim, compare the pinned source with the
model and both presentations before deciding where to repair it.

## Verify a change

Use the [repository checks](../CONTRIBUTING.md) and the affected
requirement’s oracle in the PWB specification. For mutation work, use
a separate clean checkout at the commit under test. The runners modify
source files during the run. Inspect the failing cases and the restoration
digests as well as the summary.

[Observed] The runner output uses the following original task names.

- **Task 2.5** exercises body-read admission. `npm run poc:pwb-mutation-run`
  uses [the predicate and literal mutations](../apps/three-surface-poc/src/pwb-mutation.ts).
- **Task 4.2** extends the checks to the source population, classification,
  coverage, precedence, presentation, judgment and parity.
  `npm run poc:pwb-mutation-sweep` uses [the grouped plan](../apps/three-surface-poc/src/pwb-mutation-sweep.ts).

New records go to `.syzygy/local/evidence/`. For example, retrieve the
original runs with these commands.

```sh
git show evidence-archive/2026-12:docs/evidence/pwb-mutation-run-2026-09-03.json
git show evidence-archive/2026-12:docs/evidence/pwb-p4-2-mutation-sweep-2026-09-04.json
git show evidence-archive/2026-12:docs/evidence/pwb-p4-4-accessibility-browser-run-2026-09-04.json
```

[Unknown] Browser and mutation results alone leave the owner’s cold-open
judgment unresolved. Check `bd show syzygy-1z3.22` for the walkthrough
and `bd show syzygy-1z3.25` for the report before another cycle.

For the original module tree, dated build notes, case counts and review
history, read the implementation plan at its archived revision.

```sh
git show compact-archive/2026-12-governance:docs/PWB-IMPLEMENTATION-PLAN.md
```
