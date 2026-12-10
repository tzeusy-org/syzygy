# Semantic delta 0.2.11 — admit safe in-tree tracked symbolic links in the author's view

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-003 (the author's-view symbolic-link sentence, case, oracle and falsifier); PEX-REQ-051 (one row of its stop table). No scenario is added, retired or changed.
**Change class:**         Normative. The author's view now admits a pinned tree whose tracked symbolic links are all strictly relative, match their pinned git blobs on disk, and resolve step by step inside the pinned tree and outside `.git` without dangling or cycling; 0.2.10 refused every pinned tree holding any symbolic link. The class is a reviewable claim.
**Author:**               the agent session for syzygy-x0j4.41
**Date:**                 2026-12-10

Adopted by agent adoption A-477 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`). The lead creates the tag
`polaris-explanation-v0.2.11` on the merge commit on main. Predecessor: 0.2.10, adopted by A-475, tag
`polaris-explanation-v0.2.10` (`SEMANTIC-DELTA-0.2.10.md`). A-476 (syzygy-x0j4.40, listing Claude Code `2.1.341` in
`CLAUDE_CODE.proven`) changed no specification text. Every quotation under "Current meaning and proposed meaning" is
extracted by script from the 0.2.10 bytes at `fde9d76c8` and from this change's bytes, never transcribed.

## The decision

Under 0.2.10 (A-475), PEX-REQ-003 and `viewOfClone` (`apps/syzygy/src/explain/git-source.ts`) refused any pinned tree
holding an entry of mode `120000`, unconditionally, because a tracked symbolic link could point outside the subject
clone (which doctrine's D11 exception does not cover) or into `.git`.

The reference subject `psf/requests` at `76dfda3dbbe33933fa68700320ad889a3b97aa6a` holds two tracked relative in-tree
symbolic links (`mode 120000`), both pointing inside the pinned tree to the tracked directory `tests/certs/expired/ca`:

- `tests/certs/mtls/client/ca` -> `../../expired/ca/`
- `tests/certs/valid/ca` -> `../expired/ca`

Because 0.2.10 refused every symbolic link regardless of target, default author's-view runs on `psf/requests@76dfda3d`
stopped *evidence or access blocked* before starting `author-1`, blocking Milestone 3's paired evaluation (M3-C).

This change amends PEX-REQ-003 (and the corresponding *evidence or access blocked* stop-table row of PEX-REQ-051) so
that tracked symbolic links in the pinned tree are admitted when, and only when, every safety condition holds (fail
closed on any violation):

- Each tracked symbolic link's pinned git blob is non-empty, contains no NUL byte, is strict UTF-8, and is a strictly
  relative POSIX path (not absolute).
- Each tracked symbolic link exists on disk as a symbolic link (`lstat.isSymbolicLink()`) whose `readlink` bytes equal
  its pinned git blob byte for byte; any untracked symbolic link, swapped link target, missing tracked link, or swapped
  file/link kind is refused.
- Step-by-step resolution from the link's parent directory (with a 16-hop cap and visited-link cycle detection) never
  pops `..` past the pinned tree root (rejecting both direct escapes and intermediate-escape-then-return paths such as
  `../../<clone-name>/...`), never traverses a `.git` segment, never traverses a non-directory or untracked intermediate
  segment, never resolves to the repository root, and terminates at a tracked regular file (`100644`/`100755`) or
  tracked directory (strict prefix of a tracked non-`.git` blob or symlink, never a submodule), requiring a directory
  when the target ends with `/` or `.` or `..`.
- No directory-targeting symbolic link points to an ancestor directory of itself or participates in a multi-hop
  directory-traversal cycle.
- On-disk `realpath` and `lstat` confirm each tracked symbolic link resolves to its expected pinned target strictly
  inside the clone's real path and outside `.git`, with matching file/directory kind.

Zero bytes outside the pinned commit's tracked files become readable. Because every admitted symbolic link resolves
strictly within `subject/` and outside `subject/.git`, `CLAUDE_CODE.namespace` and its six retained confinement proofs
(2.1.339, 2.1.340, 2.1.341) do not change.

## Current meaning and proposed meaning

PEX-REQ-003, the author's-view condition, at 0.2.10:

> session's own tool reads it. The view is given only when the clone's
> working tree is the pinned commit with no file changed, untracked or
> ignored, and the pinned tree holds no symbolic link. This is checked
> before and after each author attempt: a failed check stops the run
> *evidence or access blocked*, before that attempt's send or, after it,
> with nothing of that attempt taken in. The coach and the escalation are
> never given the view. What the author returns is screened like any other
> generated content (PEX-REQ-002), and a reference into a file outside the
> admitted set still fails (PEX-REQ-020).

At 0.2.11:

> session's own tool reads it. The view is given only when the clone's
> working tree is the pinned commit with no file changed, untracked or
> ignored, and every symbolic link the pinned tree holds is relative,
> matches its pinned blob on disk, and resolves step by step without
> leaving the pinned tree, entering its git directory, dangling or
> cycling. This is checked
> before and after each author attempt: a failed check stops the run
> *evidence or access blocked*, before that attempt's send or, after it,
> with nothing of that attempt taken in. The coach and the escalation are
> never given the view. What the author returns is screened like any other
> generated content (PEX-REQ-002), and a reference into a file outside the
> admitted set still fails (PEX-REQ-020).

PEX-REQ-003's case, at 0.2.10:

> - **Case**: the scope is every network transmission by the run's
>   processes. The counterexample is one transmission carrying subject
>   content to an undeclared destination, or one not recorded. A checker
>   runs a fixture with one declared provider and observes the network
>   boundary; a second fixture names a destination the run did not
>   declare; a third holds a file the classification policy cannot place
>   in one content class, with a marker string in it, and an excluded file
>   with a second marker; a fourth withdraws its only provider after the
>   first send; a fifth gives its author the view on a clone that holds
>   one untracked file.

At 0.2.11:

> - **Case**: the scope is every network transmission by the run's
>   processes. The counterexample is one transmission carrying subject
>   content to an undeclared destination, or one not recorded. A checker
>   runs a fixture with one declared provider and observes the network
>   boundary; a second fixture names a destination the run did not
>   declare; a third holds a file the classification policy cannot place
>   in one content class, with a marker string in it, and an excluded file
>   with a second marker; a fourth withdraws its only provider after the
>   first send; a fifth gives its author the view on a clone that holds
>   one untracked file, beside clones whose pinned trees hold a safe
>   in-tree relative symbolic link (admitted) and unsafe symbolic links
>   that are absolute, escape the tree, enter `.git`, dangle, cycle or
>   differ on disk (refused).

PEX-REQ-003's oracle, at 0.2.10:

> - **Oracle**: every destination observed is a declared provider; every
>   session attempt the checker's stand-ins saw start has exactly one send
>   record, made before it started, and each record names a class from the
>   seven, a session attempt and whether it carries the author's view; the
>   undeclared destination received nothing; every file in every working
>   directory is either a file of the admitted set, equal to it by digest,
>   one the capability built, or, in an author attempt's view, a tracked
>   file equal by digest to its blob at the pinned commit, with no git
>   directory in the view and no view in a coach's or the escalation's
>   directory; the third fixture's two markers occur in no payload the
>   capability built and, outside an author's view, in no working directory;
>   in the fourth, the withdrawal is recorded with its instant, no
>   transmission and no session attempt follows it, and the stop reason is
>   *evidence or access blocked*; in the fifth, no session attempt starts,
>   nothing is sent and the stop reason is *evidence or access blocked*; the
>   site names the declared provider. Bounded by five runs' transmissions
>   and working directories.

At 0.2.11:

> - **Oracle**: every destination observed is a declared provider; every
>   session attempt the checker's stand-ins saw start has exactly one send
>   record, made before it started, and each record names a class from the
>   seven, a session attempt and whether it carries the author's view; the
>   undeclared destination received nothing; every file in every working
>   directory is either a file of the admitted set, equal to it by digest,
>   one the capability built, or, in an author attempt's view, a tracked
>   file equal by digest to its blob at the pinned commit or a tracked
>   relative symbolic link matching its pinned blob that resolves inside
>   the pinned tree and outside its git directory without dangling or
>   cycling, with no git
>   directory in the view and no view in a coach's or the escalation's
>   directory; the third fixture's two markers occur in no payload the
>   capability built and, outside an author's view, in no working directory;
>   in the fourth, the withdrawal is recorded with its instant, no
>   transmission and no session attempt follows it, and the stop reason is
>   *evidence or access blocked*; in the fifth, no session attempt starts,
>   nothing is sent and the stop reason is *evidence or access blocked*
>   for the untracked file and every unsafe symbolic link, while the safe
>   in-tree relative symbolic link is admitted; the
>   site names the declared provider. Bounded by the fixture runs'
>   transmissions and working directories.

PEX-REQ-003's falsifier, at 0.2.10:

> - **Falsifier**: a destination outside the declaration; an observed send
>   or a started session attempt with no record; a record holding payload
>   content or a class outside the seven; a send after a withdrawal, or a
>   withdrawal with no recorded instant; a payload the capability built, or
>   a working directory outside an author's view, holding subject content
>   that did not pass the check; a view holding a file that differs from
>   the pinned commit, a git directory, or an untracked file, or given to a
>   coach or an escalation; a site that names no provider.

At 0.2.11:

> - **Falsifier**: a destination outside the declaration; an observed send
>   or a started session attempt with no record; a record holding payload
>   content or a class outside the seven; a send after a withdrawal, or a
>   withdrawal with no recorded instant; a payload the capability built, or
>   a working directory outside an author's view, holding subject content
>   that did not pass the check; a view holding a file that differs from
>   the pinned commit, a git directory, an untracked file, or a symbolic
>   link that is untracked, absolute, differs from its pinned blob, leaves
>   the pinned tree, enters its git directory, dangles or cycles, or a
>   safe in-tree relative symbolic link refused, or a view given to a
>   coach or an escalation; a site that names no provider.

PEX-REQ-051's stop table, the *evidence or access blocked* row, at 0.2.10:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in); the session tool reported that its login was not accepted or could not be renewed; the session tool is at a version, or would be started with options or in a namespace, whose confinement was not proven; the namespace a session runs in could not be set up, or its check found a write outside the session's directories not refused (PEX-REQ-005); or, before or after an author attempt given the author's view, the clone's working tree was not the pinned commit with no file changed, untracked or ignored, or the pinned tree held a symbolic link (PEX-REQ-003) |

At 0.2.11:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in); the session tool reported that its login was not accepted or could not be renewed; the session tool is at a version, or would be started with options or in a namespace, whose confinement was not proven; the namespace a session runs in could not be set up, or its check found a write outside the session's directories not refused (PEX-REQ-005); or, before or after an author attempt given the author's view, the clone's working tree was not the pinned commit with no file changed, untracked or ignored, or held a symbolic link that is not a tracked relative link matching its pinned blob and resolving inside the pinned tree and outside its git directory without dangling or cycling (PEX-REQ-003) |

The head banner names 0.2.11, A-477 and the tag `polaris-explanation-v0.2.11`, says what 0.2.11 changes, names its
predecessor (0.2.10, A-475) and carries the earlier versions' notes.

## What explicitly does NOT change

- Every scenario. The counts stay at 24 requirements and 39 scenarios, against a ceiling of 24 and 40.
- `CLAUDE_CODE.namespace`, `CLAUDE_CODE.options` and `CLAUDE_CODE.proven` (all six retained confinement proofs remain
  valid unchanged).
- PEX-REQ-002 in every word: secret screening still excludes tracked symbolic links from the admitted set (`source/`) as
  `unclassifiable-excluded`, and screens everything the author returns, coach output and publication metadata unchanged.
- PEX-REQ-004's disclosure statement and PEX-REQ-005's prohibitions (no code execution, no repository writes, output
  directory refusals, namespace confinement).
- PEX-REQ-020 (references outside the admitted set still fail `excluded-content`).
- `CAPABILITY-COVERAGE.md` obligations (34 obligations: 31 covered, 3 out of scope, 0 unresolved) and
  `CONTRACT-COVERAGE.md` rows (52 Part A rows over 14 clauses: 44 covered, 8 N/A).
- Every non-goal (NG-1 to NG-14), Unknown (U-1 to U-9) and question (Q-1 to Q-4).
- The recipe (stays at version 11).

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. SEC-2 and SEC-5 with the D11
exception, and `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`. No owner-class boundary moves: no doctrine file is
edited, secret detection and SEC-5's fail-closed rule are untouched, nothing outside the pinned commit's tracked tree is
readable, no repository is written, and no network exposure changes.

## Evidence or decision basis

- [Observed] Inspection of `psf/requests` at `76dfda3dbbe33933fa68700320ad889a3b97aa6a`: `git ls-tree -r -z --full-tree`
  contains exactly two `120000` entries, `tests/certs/mtls/client/ca` (`../../expired/ca/`) and `tests/certs/valid/ca`
  (`../expired/ca`), both resolving inside the clone to tracked directory `tests/certs/expired/ca` outside `.git`.
- [Observed] Ad-hoc check of `viewOfClone` against a clean clone of `psf/requests@76dfda3d` returns the clone's real
  path (admitted).
- `docs/evidence/syzygy-x0j4-41/tools/run_mutants.py` and `docs/evidence/syzygy-x0j4-41/mutants-2026-12-10.json`: rule-6
  mutation record covering every symlink refusal guard in `viewOfClone` (superseding the single unconditional
  `G1-symlink-accepted` mutant in `docs/evidence/syzygy-x0j4-10/tools/run_mutants.py`).

## Terms introduced / retired

None.

## Downstream impact

**Method.** Two sweeps over the 12,859 tracked paths in this change's worktree (before adding this file and the new
evidence directory), read with this change's edits, for the fixed literals `holds no symbolic link`,
`held a symbolic link`, ``mode `120000` ``, `polaris-explanation 0.2.10`, `` `polaris-explanation` 0.2.10 ``,
`version 0.2.10`, `A-475` and `viewOfClone` (case-sensitive): `git grep -l -I -F` found 71 files and a Python raw-bytes
read of every tracked file found the same 71 files (0 difference). 13 are under `docs/evidence/` or `docs/reviews/`
(historical records, not edited), and 33 are archived Polaris v1 files under `openspec/changes/archive/polaris-v1/`
(binding nothing, not edited). The remaining 25 files:

| Dependent | Disposition |
|---|---|
| `spec.md` (head banner, PEX-REQ-003, PEX-REQ-051 stop-table row) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`); no warrant changes |
| `CAPABILITY-COVERAGE.md`, `CONTRACT-COVERAGE.md` (version banners) | Name 0.2.11 and A-477; no obligation or row changes |
| `design.md` (version header; "The author's view" clone-check bullet) | Updated to 0.2.11 and the safe in-tree tracked symlink check |
| `tasks.md` (version header; task 1.20) | Updated to 0.2.11 and records task 1.20 (`syzygy-x0j4.41`) |
| `proposal.md`, `FUNNEL-SUMMARY.md` | Annotated the existing 0.2.10 stale marks with `(amended at 0.2.11, A-477, for safe in-tree tracked symbolic links)` |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.11 and A-477 |
| `AGENT-ADOPTIONS.md` | Row A-477 added; earlier rows (including A-475) are history |
| `apps/syzygy/src/explain/git-source.ts` | `viewOfClone` amended to admit safe in-tree tracked symbolic links and refuse every unsafe or untracked one |
| `apps/syzygy/src/explain/author-view.test.ts`, `pex-req-003.test.ts` | Updated and extended for admitted safe tracked symlinks, every unsafe symlink class, on-disk drift, and end-to-end pre/post-attempt checks |
| `apps/syzygy/src/explain/command.ts`, `session-runner.ts`, `session-runner.test.ts`, `live-steps.test.ts`, `working-directory.test.ts`, and `packages/polaris-explanation/src/disclosure.ts`, `egress.ts`, `rounds.ts`, `session.ts`, `rounds.test.ts`, `working-directory.test.ts` | Name 0.2.10 as the version that introduced the author's view or `--admitted-only`; still true, unchanged |
| `SEMANTIC-DELTA-0.2.10.md` | Predecessor delta; history, not edited |

## Migration / supersession plan

The specification, design notes, implementation, tests, rule-6 mutant record and adoption row A-477 land in one change,
the merge of the syzygy-x0j4.41 PR. 0.2.10 stays reachable at its tag `polaris-explanation-v0.2.10`. No digest-bound
artifact or confinement proof is touched. Milestone 3's paired evaluation (M3-C, `syzygy-x0j4.6.3`) on
`psf/requests@76dfda3d` is unblocked upon merge.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
