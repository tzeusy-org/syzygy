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

Canonical governance battery: `scripts/battery.json` via `python3 scripts/run_battery.py` (`PROJECT-STATUS.md` §"How to verify this page"; `.github/workflows/governance-docs.yml`). Everyday read-only check: `python3 scripts/check_governance.py`; fixtures: `python3 -m unittest discover -s scripts/tests`. Code: `npm run check` while working, `npm run check:all` before a PR (`CONTRIBUTING.md`, `vitest.tiers.ts`).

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

These describe the acts performed before D10 and the recorders still in the
tree. No new one is written: an owner-class decision is recorded as the
owner's words with its commit, no phrase or digest (VIS-4), and an agent
adoption is a row in `AGENT-ADOPTIONS.md`.

- Each digest-bound owner act has a dedicated recorder script that
  hard-codes the frozen subject and packet head, validates the owner's
  phrase against current bytes, writes a new dedicated record and appends
  one aggregate section to `ACCEPTANCE-ACT-RECORD.md`; `--check` must
  count exactly one copy of its block, never assume it is the file tail.
  A superseding act gets a new record; the superseded record is never
  edited, and its recorder fails `--check` by design. Ongoing verification of
  every performed act, aggregate block, manifest, bound review raw, and
  supersession chain runs through the derived ledger
  `scripts/syzygy_gov/act_ledger.json` via `scripts/check_act_ledger.py`
  (regenerated by `scripts/build_act_ledger.py`).
- Plain owner directions (implementation authorization, continuation)
  bind no digest, add no acceptance-record row and register nothing.
- **CG-26 is one coupled triple: register it once, at merge.** Several
  packages each adding their builder to the PROJECT-STATUS battery, the
  hosted workflow and the count sentence conflict pairwise and each counts
  the battery as of its own branch. Draft packages leave all three alone;
  one integration commit adds every line, step and the new number word.
- A reviewer killed mid-write by a rate limit may already have a complete
  raw on disk: check the worktree before re-dispatching, and if the file is
  whole commit it verbatim (CC-REV-6) — a second reviewer run is a second
  `-RAW.md`, never a replacement. Two lead sessions dispatched the same
  confirmation review within minutes on 2026-09-23 and got different words
  (REVISE and CONFIRM WITH EXCEPTIONS) over the same bytes: before
  dispatching, read the gate bead's comments and `git ls-remote origin
  'review/*'`; if it already happened, retain both raws (the second under a
  distinct name) and let the disposition name both verdicts.
- A recorder binds a review by the manifest digest in the raw's four-line
  head, never by the raw's `Reviewed commit`: every review commit on a
  rebase-merged branch is unreachable from `main` (`git merge-base
  --is-ancestor` fails), so a commit pin would refuse forever. Cite the
  commit as provenance only.
- **Say which digest the raw's head must carry, in the brief and the
  recorder docstring.** "Manifest SHA-256" names two things when the act
  argument is the subject's digest rather than the manifest's: round 1 of
  the registry confirmation put the manifest *file's* sha there, rounds 2
  and 3 the manifest *row* (the proposed-bytes digest, which the reviewer
  re-derives by script), and the recorder, written to round 1, refused a
  CONFIRM over the row. Also a blank line after the title pushes `Verdict:`
  past a literal four-line head. The registry recorder now binds the
  argument over the first four non-blank lines (the sibling behaviour
  recorder's form, 2026-09-23, `syzygy-qxz`); a recorder's head contract
  is a predicate the brief must quote, never a convention reviewers infer.
- CG-22 accepts a status qualifier only as one of its exact listed phrases
  ("governance lifecycle", "state plane", …) within the whitespace-normalized
  window; the hyphenated adjective form ("governance-lifecycle") does not
  qualify. A recorder that renders a bare `status` code span into a record
  must carry the phrase in the same sentence.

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

**MANDATORY — work is NOT complete until `git push` succeeds:**

1. **File issues** for remaining work; close finished issues, update
   in-progress ones
2. **Run quality gates** (if code changed)
3. **Push**: `git pull --rebase && git push`; `git status` must show
   "up to date with origin"
4. **Clean up** (stashes, stale branches) and **hand off** context for the
   next session

NEVER stop before pushing — that strands work locally. If push fails,
resolve and retry until it succeeds.
<!-- END BEADS INTEGRATION -->
