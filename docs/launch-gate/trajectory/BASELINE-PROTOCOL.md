# Trajectory baseline run: protocol

This protocol carries out the charter's "Baseline and win rule"
(`CHARTER.md`). It is fixed before any arm runs and is not changed to
suit a result. It was written from the charter's G1 alone, without
reading the POC's Trajectory page for Butlers.

## Subject and evaluation

- **Subject:** Butlers, the proving ground.
- **Evaluation T:** one instant, recorded in UTC. At T the run captures
  the Butlers default-branch commit, a full export of the Butlers tracker,
  and the Trajectory page as served. **Window W** is the 24 hours ending
  at T.
- A work item the tracker changes after T is excluded from scoring in
  every arm; the record lists each excluded item.

## Questions

Each has one checkable answer: a count, a set of identifiers, a figure or
Unknown with its reason.

| Id | G1 answer | Question |
|---|---|---|
| R1 | What remains | How many work items are not closed at T? |
| R2 | What remains | How many of them can start now: not claimed, and blocked by no open item? Name the three of highest priority. |
| U1 | What is running | Which work items are claimed or in progress at T? Give the count. |
| U2 | What is running | How many of those show a tracker change or a commit naming them inside W? |
| C1 | What changed | Which work items closed inside W? |
| C2 | What changed | How many of those have a change merged to the default branch that names them? |
| K1 | What it cost | What is the median time from creation to close for the items closed inside W? |
| K2 | What it cost | What did the work inside W cost in tokens or compute? |
| V1 | Verified against intent | How many of the items closed inside W name the specification requirement that warrants them? |
| V2 | Verified against intent | For how many of them does retained verification evidence exist, and is a verdict against intent computed for any? |
| A1 | Agent consumption | Which item should the coordinator take next, is it eligible, and does it carry a warrant? |

## Arms

Each arm is one fresh session that sees only what its row names.

| Arm | Sees | Does not see |
|---|---|---|
| Key | The tracker export and repository captured at T, read by script; the hosting record | The Trajectory page; either other arm |
| Baseline | `bd`, `gh pr list` and `git log` on Butlers, used as the owner would | The key; the Trajectory page |
| Trajectory | The Trajectory page captured at T, and the machine endpoint when its credential is available | The key; `bd`, `gh` and `git` on Butlers |

The key is written first. The key session states, per question, the
script or query that produced the answer, so that the key can be re-run.

## Measures and scoring

- **Correctness:** one point per question whose answer equals the key.
  A set answer must equal the key's set. Unknown is correct when the key
  says the evidence is absent and wrong when the key holds the answer
  (charter win rule).
- **Time:** the wall-clock time of each arm's session from its first tool
  call to its last answer, with its tool-call count.
- **Result:** per the charter, Trajectory wins a measure when it is no
  slower and no less correct than the baseline and better on at least one
  of the two. A1 is reported apart from the other ten.

## Limits, stated in advance

- One subject, one evaluation and one run per arm: the result is a first
  figure, not a general claim.
- One model writes the key and answers both arms, so every score is
  [Inferred].
- The baseline arm reads the live tracker minutes after T; the exclusion
  rule above bounds that drift.
- An agent session stands in for the owner. The owner's own time to
  answer is not measured here.

## Record

Under A-484, keep the JSON record in `.syzygy/local/evidence/` and retain
shared evidence in an annotated Git tag on the observer commit. It names T, the
Butlers commit, the digest of the tracker export, the digest of the
captured page, each arm's answers, time and tool calls, the key with its
queries, the excluded items and the result under the win rule.


## Independent capture on the Orca host

From a clean Syzygy checkout with dependencies installed, run
`python3 scripts/capture_trajectory_baseline.py`. The command prints a private
directory under the agent account. It uses the dedicated Butlers clone on
hosted main and the existing local Butlers tracker through a Beads redirect.
It checks the origin, revision, tracker location, stable export across the
observation, item identities and channel stamps. Both tracker checks require
a clean data working set and the same committed Dolt revision the POC read.
Local Beads configuration is excluded from the data check. A refusal leaves the run
unscored. Check the named input before recapturing.

The daemon uses an ephemeral loopback port and a temporary machine credential.
The dedicated clone has no materialization route. It uses the same Trajectory
projection without the unrelated WhatsApp demonstration graph. The proposed
work and governing evidence for that demonstration remain Unknown. The full
POC still requires its own artifacts.

Use the instant and commits in `capture.json`. Give only `export` and the
pinned repository and hosting sources to the key session. After it records
the key, start fresh timed sessions under the Arms table. Give the Trajectory
session only `page` and `machine`. Check for later tracker changes and apply
the exclusion rule. Keep the raw inputs private and delete the capture after
the sanitized score record and its digests have been checked.
