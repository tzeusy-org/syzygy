# Working documents

Start with [project status](../PROJECT-STATUS.md) for current work. Plans
explain implementation choices. Check the [specifications](../openspec/specs/)
for required behavior and the [decision records](../.syzygy/governance/decisions/)
for authority.

## Choose a starting point

| I want to… | Start here |
|---|---|
| Generate one site with Polaris, Trajectory and Orrery pages for a project | [`syzygy` skill](../.agents/skills/syzygy/SKILL.md) (draft) |
| Generate and read an offline Polaris explanation | [Polaris guide](polaris-explanation/README.md) |
| Compare first drafts or evaluate a repair | [Development experiments](polaris-explanation/FIRST-DRAFT.md) and [benchmark](polaris-explanation/BENCHMARK.md) |
| Run the local demonstration | [Three-surface POC](THREE-SURFACE-POC.md) |
| Review the Orrery map specification & study runner | [orrery-map-surface](../openspec/changes/orrery-map-surface/proposal.md) and [Orrery study README](../apps/orrery-study/README.md) |
| Trace the Butlers observer, evidence or walkthrough | [PWB implementation plan](PWB-IMPLEMENTATION-PLAN.md) |
| Follow the Capability 1 build | [Implementation plan](CAPABILITY-1-IMPLEMENTATION-PLAN.md) |
| Check the greenfield parity backlog | [Audit](plans/2026-10-21-greenfield-parity-audit.md) and `bd show syzygy-bpyt` |
| Locate an active review | [Polaris rewrite](reviews/syzygy-x0j4/), [Trajectory launch gate](reviews/trajectory-launch-gate/), [Agentic CI](reviews/agentic-ci/), or `docs/reviews/` for the change; earlier review raws live at `compact-archive/2026-12-governance` |

## Retrieve historical material

[Observed] The Polaris rewrite supersedes the first generator. Its earlier
design proposals, the original PWB build notes and the completed
`syzygy-vky` validator plans remain available at
`compact-archive/2026-12-governance`. Use the original repository path
when following a citation in archived proposals or pursuit reports.

```sh
git ls-tree -r --name-only compact-archive/2026-12-governance -- docs/design docs/plans docs/superpowers
git show compact-archive/2026-12-governance:docs/PWB-IMPLEMENTATION-PLAN.md
git ls-tree -r --name-only evidence-archive/2026-12 -- docs/evidence
```

For a historical review, use the governance tag with the original
`docs/reviews/` or `docs/review-campaigns/` path. For a historical run,
use `git show evidence-archive/2026-12:docs/evidence/<file>`. Check the
subject, commit and digest inside the record before relying on its result.
New local evidence goes under `.syzygy/local/evidence/`.

The August runtime-hardening documents under `superpowers/` are archived at
`compact-archive/2026-12-governance` (historical inputs to the
[consent baseline](../openspec/changes/archive/2026-12-11-cap1-trusted-bootstrap-consent/BASELINE.json);
`syzygy-u2a` closed on 2026-12-11). For current build commands use
[CONTRIBUTING.md](../CONTRIBUTING.md).
