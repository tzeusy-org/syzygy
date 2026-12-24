# Agent Instructions — Syzygy

Repository operating procedure for any agent session, in any harness. **Never citable as authority**; restates no digest, verdict, or act history. Project overview: `README.md`, `.syzygy/intent/OVERVIEW.md`. Current state: `PROJECT-STATUS.md`. Where they disagree with this file, they win.

## Orientation

Syzygy is a specification-driven control plane: humans define intent, evidence shows reality, agents close the gap in bounded work, and the gap renders honestly. Two planes: **Governed** (`.syzygy/**`, `openspec/**` — semantic deltas bound by an adoption record) and **Implementation** (`apps/**`, `packages/**`, `scripts/`, root manifests — code goes only here).

Under doctrine amendment D10 (2026-11-18, `VIS-4`), decisions split in two:
- **Four owner classes (owner alone decides):** (1) doctrine (`governance/doctrine/`); (2) secrets — weakening secret detection or `SEC-5` fail-closed, or running observed code unsandboxed (`SEC-3`); (3) writes/pushes to unowned repos or editing `decisions/OWNED-REPOSITORIES.md` (`SEC-4`); (4) exposure beyond the tailnet (`SEC-1`), release, deployment, or multi-user use. When unsure, treat as owner-class and ask.
- **Agents decide everything else** (specs/versions, contracts, craft/spec bars, screening within `SEC-5`, review practice, implementation start, behavior-changing fixes, unattended work within `VIS-4` bounds, repo reads — reading needs no record) via one append-only row in `decisions/AGENT-ADOPTIONS.md` (commit, what, why, revert command; spec versions also get a tag). The PR or summary linking that row reports it; owner veto is a revert plus a new row. Pre-D10 rulings stay in force (digests are history, not locks); later changes are adoptions; `PROJECT-STATUS.md` lists retired gates still running in code.

## Where authority lives

| Question | Authority | Path | Lifecycle |
|---|---|---|---|
| Purpose, rules | Doctrine (`VIS-1…7`, `SEC-1…5`) | `.syzygy/governance/doctrine/` | Adopted, in force |
| Owner rulings | Decisions (`SDR-1…37`, acts, queue) | `.syzygy/governance/decisions/` | In force; changes are adoptions |
| Agent adoptions | Adoption log | `decisions/AGENT-ADOPTIONS.md` | Append-only, one row each |
| Engineering bar | Craft-and-care (`CC-*`) | `.syzygy/governance/policies/craft-and-care/` | Owner-approved |
| Spec bar | `CC-SPEC-1…11`, `CC-IMPACT-1…7` | `contracts/candidates/policy-candidates/` (not `craft-and-care/`) | In force (D10-amended; candidate banners remain) |
| Contracts | `RFC 0001–0011` | `.syzygy/governance/contracts/` | 0001–0009 accepted; 0010–0011 candidate in `contracts/candidates/` |
| Placement | Topology bundle | `.syzygy/map/topology-candidates/` | Candidate |
| Narrative | Overview | `.syzygy/intent/OVERVIEW.md` | Presentation, never authority |

`GOVERNANCE-SUBSTRATE-LOCK.yaml` is a record, never authority. **Cite by identifier** (`VIS-2`, `SDR-9`, `RFC10-9` — amended/retired, never renumbered); locate clauses via `DIRECTIVE-REGISTER.md` (generated). Candidates, drafts, indexes, summaries, and generated views are never authority.

## Task routing — compile minimum context

| Task | Start here |
|---|---|
| State, gates, spec versions | `PROJECT-STATUS.md` |
| Doctrine / craft / contracts | One doctrine file (`heart-and-soul` skill); owning craft policy; `contracts/candidates/TASK-ROUTER.md` |
| Implementation & plans | Adopt outside owner classes (`decisions/AGENT-ADOPTIONS.md`); `docs/CAPABILITY-1-IMPLEMENTATION-PLAN.md`, `docs/PWB-IMPLEMENTATION-PLAN.md` |
| Active specs | `openspec/changes/project-registration-and-honest-shape-visibility/`, `openspec/changes/three-surface-poc-experience/`, `openspec/changes/polaris-explanation-rewrite/` (`≤24` reqs, `≤40` scenarios; `decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md`; never revive archived Polaris v1 reqs). Amend via `CC-REV-2` + adoption row |
| Authoring / adopting specs | `contracts/candidates/HOW-TO-AUTHOR-A-SYZYGY-SPEC.md`; bind by `AGENT-ADOPTIONS.md` row + tag (`VIS-4`, `CC-SPEC-10`; replaces `decisions/OWNER-DIRECTION-VERSIONED-SIGNOFF-SCOPE-A-2026-10-02.md`) |
| Pre-D10 acts & queue | `contracts/candidates/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md`, `decisions/ACCEPTANCE-ACT-RECORD.md`, `decisions/PENDING-OWNER-DECISIONS.md` |
| Launch-gate administration | JSON (`launch-gate-administration.schema.json`); Markdown is generated, never parsed |
| Mission / Context | `contracts/candidates/DEFERRED-WAVE-POSTURE.md` first |
| Terms & clauses | `governance/doctrine/README.md`, `PROCESS-GLOSSARY.md`, `DIRECTIVE-REGISTER.md` |
| Incident lessons | `decisions/PROCESS-LESSONS.md` (non-default; seams below) |

Historical trees (`_bootstrap/`, `contracts/candidates/history/`, `round-*`) are never default paths or authority; superseded offerings carry banners and retired phrases satisfy nothing. Read `contracts/candidates/ROUND-ESTATE.md` before opening any `round-*` directory.

## Hard prohibitions

- No implementation code in `openspec/**` or `.syzygy/**` (disclosed GP-Q0 remainder: `contracts/candidates/scripts/` and `round-2026-08j/`).
- Never decide an owner class (Orientation) without the owner.
- No deferred waves (`C1`/`C2`/`D1`/`D2`) or Mission Control without a new adoption (D10 F-10; `D3` withdrawn).
- The daemon never executes observed code or tests; separate operator commands do, sandboxed.
- Never run/answer a consent prompt or type an owner phrase; report retired pre-D10 prompts instead.
- Syzygy never writes code or starts work; a person or agent session does, within `VIS-4` bounds.
- Never label agent work *owner*-adopted/-accepted/-approved; never re-adopt an owner-vetoed change without the owner.

## Epistemic and change discipline

Label substantive claims `[Observed]`, `[Inferred]`, or `[Unknown]`; no evidence yields Unknown — never green, never zero (`VIS-2`). LLM assertions are Inferred. Preserve owner trade-offs. Normative edits travel as semantic deltas (`policy-candidates/NORMATIVE-CHANGE-WORKFLOW.md`); "editorial" is reviewable. Reviews run in fresh context (artifact, governing refs, acceptance criteria only); store raw output verbatim (`CC-REV-6`) and copy verdict words exactly. Per `decisions/POLARIS-GATE-SITTING-2026-09-26-DECISION.md` §1, a confirmation round clears exact reviewed bytes when no revise-severity finding is raised (`CONFIRM` or notes-only `CONFIRM WITH EXCEPTIONS`), notes are dispositioned beside those bytes, and editing cleared bytes retires clearance; under D10/D13 (`CC-REV-4`/`6`, `VIS-3`), reviews are one non-gating round and never chase a bare `CONFIRM`.

## Verification rules

Each paid for by an incident in `decisions/PROCESS-LESSONS.md`. Numbering is stable; reviews cite rules by number.

1. `grep` here is ugrep; `[^]]`-style classes silently match nothing. Use `grep -F` or Python `re` for anything load-bearing.
2. No "zero / all / 100%" claim without running that exact sweep this session, confirmed by a second method. Enumerate remainders.
3. Digests are scripted, never transcribed; totals are computed.
4. Read a check's output, not its exit code, and check its denominator against the whole population.
5. A citation is not a reliance; a status banner is not a dependency edge.
6. Mutate the input and confirm the check fails, per predicate, before trusting it (`scripts/tests/` holds the fixtures).
7. Run the battery in a clone before calling it green; the report is valid only for that commit.
8. Anchor a contract claim to a defined clause and quote it; nearby prose is not the clause.
9. A claim of absence needs a sweep with a denominator.
10. Name the bytes a review is bound to (commit or digest); a later edit is noted beside the review, never a reason for another round (D13, VIS-3).
11. An evidence record names its subject and the subject's digest; a record that names neither cannot be re-checked against the bytes it describes.

A generator that quotes prose has re-opened the door it closed.

## Validation

Canonical governance battery: `scripts/battery.json` via `python3 scripts/run_battery.py` (`PROJECT-STATUS.md` §"How to verify this page"; the gate runs it too). Everyday read-only check: `python3 scripts/check_governance.py`; fixtures: `python3 -m unittest discover -s scripts/tests`. Code: `npm run check` while working, `npm run test:affected` for what a change reaches (`CONTRIBUTING.md`, `vitest.tiers.ts`).

**Landing (`CC-LAND-1…8`, `policies/craft-and-care/landing-and-gate.md`):** `npm run land` is the only route to `main`; there is no pull request, merge queue or hosted check to wait for. Commit on a work branch, give the tip a `Review:` trailer, and run it: it squashes onto the latest `main`, runs `npm run gate` on that commit and pushes. Never push to `main` directly: this replaces the push step that `bd` writes into "Session Completion" below. An open `red-main` issue comes before other work.

## Beads scope

`bd` tracks housekeeping, Capability 1 backlog, and POC improvement cycles (review → repair beads → confirmation, reported afterwards); POC shared-model changes keep WIP one. Commits land at stable gates; normative changes bind via commit + `AGENT-ADOPTIONS.md` row.

## Lesson pointers (non-default context)

Migrated notes live in `decisions/PROCESS-LESSONS.md` (Capability 1 status, FROZEN-files history, tailscale `--set-path` live in `bd memories`); load only your seam:
- **Architecture & seams:** Polaris v1 archive, CAP1/support/encoder/fence boundaries, POC/PWB pipeline → `decisions/PROCESS-LESSONS.md` §"Architecture and workspace seams".
- **Runtime & test guardrails:** worktree `npm ci`, `git ls-tree -z`, spread limits, CDP, `source` condition, response-ceiling diagnostics, `/polaris` measurement → `decisions/PROCESS-LESSONS.md` §"Implementation, testing and runtime guardrails".
- **Governance & sweeps:** CG-27/1b/26, `issues.jsonl`, continuation/wrapped citations, `-RAW.md`, authority-sweep keys, campaigns, D10 digests → `decisions/PROCESS-LESSONS.md` §"Governance prose, sweeps and review operations".
- **Known gaps:** `syzygy-ydr`, Butlers quirks → `decisions/PROCESS-LESSONS.md` §"Known gaps migrated from AGENTS.md".

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:7510c1e2 -->
### Governance recorders (digest-bound acts)

Pre-D10 performed acts stay immutable; no new phrase/digest recorder is written (post-D10 owner-class decisions record the owner's words and commit under VIS-4, and agent adoptions append a row to `AGENT-ADOPTIONS.md`).

- **Descriptor contract (`scripts/syzygy_gov/recorder.py`, `scripts/syzygy_gov/act_descriptors/`):** One descriptor-driven engine (`versioned-signoffs.json` and `phrase-acts.json`, with `scripts/record_versioned_signoff.py` as its compatibility entry point) renders each dedicated record, its single `ACCEPTANCE-ACT-RECORD.md` block, and its derived ledger row from one descriptor. `--check` reads every variable slot from the committed record itself (no owner-question literals on CLI or battery lines) and requires exactly one copy of its aggregate block. Ongoing verification of all performed acts, manifests, review raws, and supersession chains runs through `scripts/syzygy_gov/act_ledger.json` via `scripts/check_act_ledger.py` (regenerated by `scripts/build_act_ledger.py`); plain owner directions bind no digest or aggregate row.
- **Head-binding rule:** A recorder binds a review raw by the digest in the raw's first four non-blank lines (six non-blank lines for a two-package head), never by `Reviewed commit` (provenance only — rebase-merged commits are unreachable from `main`). Always state explicitly in the brief and descriptor whether the head carries the manifest file's SHA-256, a manifest row digest, or `Package digest:`.
- **Review raw & battery hygiene:** Retain any complete `-RAW.md` verbatim on disk before re-dispatching (a second run gets a distinct name, never overwrites); register CG-26's coupled triple once at merge; when rendering a bare `status` code span into a record, include an exact CG-22 qualifier phrase (e.g. "governance lifecycle", not hyphenated) in the same sentence.

## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/SYNC_CONCEPTS.md for details and anti-patterns.

## Session Completion

**MANDATORY — work is NOT complete until `npm run land` prints `LANDED`:**

1. **File issues** for remaining work; close finished issues, update
   in-progress ones
2. **Run quality gates** (if code changed)
3. **Land**: `npm run land` from your work branch; never push to `main`
4. **Clean up** (stashes, stale branches) and **hand off** context for the
   next session

NEVER stop before landing — that strands work locally. If `land` fails, fix
what it names and run it again.
<!-- END BEADS INTEGRATION -->
