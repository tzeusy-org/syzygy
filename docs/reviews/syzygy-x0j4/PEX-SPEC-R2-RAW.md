# Review R2 — specification `polaris-explanation` version 0.2.0

Reviewed commit: 763555677
Verdict: REVISE
Reviewer: fresh-context agent, 2026-12-08

Bound to the bytes of commit `763555677` (branch
`agent/polaris-explanation-spec`). Every file was read with
`git show 763555677:<path>`; nothing was checked out or edited. Paths are
under `openspec/changes/polaris-explanation-rewrite/` unless given in full;
"spec" is `specs/polaris-explanation/spec.md`. Line numbers are of the file
at that commit.

Read in full: spec, `design.md`, `tasks.md`, `FUNNEL-SUMMARY.md`,
`CONTRACT-COVERAGE.md`, `CAPABILITY-COVERAGE.md`,
`docs/polaris-explanation/DESIGN-PROFILE.md`, the owner direction, the R1
disposition, CC-SPEC-1 to 11, doctrine VIS-1 to VIS-7 and SEC-2 to SEC-5,
the funnel gate reference, and the clause text of RFC1-3, RFC1-22, RFC3-8,
RFC5-11, RFC5-13, RFC5-15, RFC5-25 and RFC6-27. Read in part:
`proposal.md` (head, baseline section, tail), `GOVERNING-DEPENDENCIES.md`
(head), the R1 raw (not re-read; the disposition was used), the diff
`474a4919a..763555677` of the spec. Not read: `openspec/changes/archive/`,
Part B2 clause texts (R1 sampled them), the check scripts' bodies.

Counts: 5 blocking, 11 should-fix, 4 notes.

## Summary

The requirement text is close. What 0.2.0 added (the output-directory limb,
NG-13, NG-14, the state machine, the profile) is mostly sound. The version
is not yet targetable for four reasons outside the requirement prose and
one inside it: no row adopts these bytes; the definition of "achieved"
contradicts itself; the author half of the strategy (recipe and session
launch) has no design and no task; a public-subject carve-out answers the
owner's Q-1 in part; and the loop has no end when the kept candidate's
assessment is invalid, while the keep rule lets a missing assessment count
as fewer trust failures.

## Blocking

### F1 — blocking — no adoption row adopts version 0.2.0; four pages say A-443 did

Location: spec lines 3–6; `tasks.md` lines 3–5 and task 0.7 `[x]`;
`AGENTS.md` task-routing row "The Polaris rewrite"; `PROJECT-STATUS.md`
"Next"; `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` row A-443.

[Observed] Row A-443 adopts "polaris-explanation 1.0" at `dac930bfd`:
"24 requirements, 38 scenarios", tag `polaris-explanation-v1.0`, and it
lists "where a kept explanation is stored" as "Left open and not decided
here". [Observed] Commit `763555677` amends PEX-REQ-005 in place, adds one
scenario (39), adds two binding reader notes, NG-13 and NG-14, and settles
Q-2 and Q-3. [Observed] `git diff 09ec1444b 763555677` shows one changed
line in `AGENT-ADOPTIONS.md`, the A-443 row itself; no row names
`763555677` or 0.2.0. [Observed] `AGENTS.md` and `PROJECT-STATUS.md` now
read "`polaris-explanation` 0.2.0, adopted (A-443)". [Observed]
`FUNNEL-SUMMARY.md` line 32 says the baseline "is the form agent adoption
A-443 adopted, at `dac930bfd`", and line 213 recommends "adoption by agent
row", so the funnel itself treats 0.2.0 as not yet adopted. [Observed]
`CONTRACT-COVERAGE.md` line 3 still opens "Candidate ... binds nothing
until an agent adoption row adopts that specification".

CC-SPEC-10: "A specification or specification version is adopted ... with
one row ... and the version gets a git tag ... Until the adoption record
exists the spec is a candidate like everything else." The 0.2.0 bytes are
a candidate. The version number also runs backwards from the adopted 1.0
and its tag; the spec header explains only that it "does not continue the
archived capability's tag series", which is a different series.

Smallest repair: one new row (next free number) in the commit that lands
the repair of this review: commit, "0.2.0 supersedes adopted 1.0 (A-443)",
the changed outputs (PEX-REQ-005's new limb and scenario, 38 to 39, NG-13,
NG-14, Q-2 and Q-3 settled, the matrix rows restated), the revert command,
tag `polaris-explanation-v0.2.0`, and one sentence on why the number is
lower than 1.0. Point the spec header, `tasks.md`, `AGENTS.md`,
`PROJECT-STATUS.md` and both coverage banners at that row. [Observed] No
tag matching `*explanation*` exists locally or on `origin`; say in the row
when each tag is created.

### F2 — blocking — the "subject that is not public" carve-out answers part of Q-1

Location: `tasks.md` lines 83–85 (task 1.4) and 215–217; `design.md`
lines 251–253; `FUNNEL-SUMMARY.md` line 170; `proposal.md` lines 127–129.

[Observed] `tasks.md` 215–217: "A run on it is not held back by Q-1, which
concerns subjects that are not public". Task 1.4 holds back a real author
session's unscreened read only for "a subject that is not public". Stage C
then runs "a real author session" on `psf/requests`.

[Observed] Q-1 as the spec states it has no such limit: "Whether the D11
exception ... covers this capability's author session". [Observed] SEC-2
covers content "from any repository Syzygy reads, public or private"; the
D11 exception "covers no other session or feature"; its violation list
includes "any other session sent raw repository content unscreened".
RFC5-15 says the same. So if the owner's answer is no, an author session
this capability starts that reads the raw clone of a public repository is
the SEC-2 violation. Treating a public subject as outside the question is
a decision in the secrets class (VIS-4 class 2) made by an agent, and it
is the thing the definition of "achieved" rests on.

[Observed] `proposal.md` 127–129, which the spec header says it is written
from: "The author session's own raw reads remain the disclosed exception,
on every run." That presupposes yes outright. R1 F10 repaired the spec and
left this sentence.

The requirements themselves presuppose nothing: PEX-REQ-003 and
PEX-REQ-004 are conditional and grant no read. [Observed]

Smallest repair: delete "which concerns subjects that are not public" and
the "of a subject that is not public" qualifier in the four places. State
stage C in one of two forms and say which: (a) the author session receives
only content the capability built and passed through the egress check, and
PEX-REQ-004 is met by recording that no session was given the access; or
(b) stage C with a raw-reading author session waits for the owner's answer
to Q-1. Mark the proposal sentence superseded in place, dated. Change
"Blocks a builder: No" to say what it does block: the choice between (a)
and (b) for every real author session.

### F3 — blocking — "0.2.0 achieved" is not decidable

Location: `tasks.md` lines 207–241.

[Observed] The stage C row requires "All 24 on this one run". The
conditions below it say "A requirement that stage C could not exercise is
listed as not exercised ... It is never counted as passed" and "Any of the
five stop reasons is an acceptable outcome". Three contradictions follow.

1. Most oracles need planted cases one real run does not contain: planted
   secrets (002), an undeclared destination and a withdrawal (003), four
   refused pages (010), six references of fixed kinds (020), six stand-in
   coach outputs (040), an overrun (050), eight runs (051). On one authored
   run these are "not exercised", so "all 24 must pass" cannot hold, and
   the text gives no rule for how many may be unexercised.
2. A stage C run that stops *evidence or access blocked* before a page is
   published is "an acceptable outcome" and exercises almost nothing.
3. PEX-REQ-053 "is shown by a second preparation ... It needs no second
   author session". Its oracle reads the second run's "candidate" as
   unobserved and its stop reason; a preparation produces no candidate,
   and no "preparation only" invocation is specified anywhere.

Smallest repair: replace the stage C row's third cell with a rule. For
example: stage C passes when (i) no falsifier of any of the 24 is observed
on the run, by the checker's own reading of the site, the run record and
the boundary capture; (ii) a named minimum set is positively exercised
(at least 001, 003, 005, 010 to 013, 020 to 022, 030 to 034, 041, 051's
single stop reason, 052); (iii) every other requirement is listed as not
exercised with its reason; (iv) the run published at least one candidate
and holds at least one valid assessment, otherwise stage C is repeated and
the failed run is kept in the record. For PEX-REQ-053, say the second run
uses a fixture candidate and a stand-in coach at the other commit.

### F4 — blocking — the author half of the strategy has no design and no task

Location: `tasks.md` milestones 1 to 3; `design.md` "Where it lives" and
"Decided for the specification stage"; spec reader note "Candidate,
lineage, recipe".

[Observed] The recipe is defined as "its instructions, the fixed reader
tasks the coach reads against, the design profile, the rubric, the
settings, the closed list of constructs ..., and the markup conventions".
[Observed] A search of `tasks.md` for `recipe`, `instruction`, `skill` and
`reader task` finds only tasks 4.1, 5.1 and the milestone 5 acceptance.
No task writes the author's instructions, the coach's instructions, the
fixed reader tasks or the markup conventions; no task starts a real author
or coach session; only the profile and the allow-list exist or are tasked.
[Observed] `design.md` says only that the command holds "starting the
author and coach sessions" and that there is "no operator-agent skill as a
component".

The owner's strategy starts from "what one capable agent session with a
visualization skill already produces". Nothing says which skill or
instructions carry that baseline into the recipe, which agent tool runs
the session, or how its usage is read. Three requirements also constrain
the launch and are silent on how:

- PEX-REQ-003's oracle requires every destination observed for "the run's
  processes" to be a declared provider. An agent session with web tools
  breaks it. [Inferred]
- PEX-REQ-005 binds "No process the capability starts". A session with a
  shell can import the subject on its own initiative; SEC-3 allows that
  only in a sandbox profile recorded before the instruction. [Inferred]
- PEX-REQ-004 has two configurations (clone access or none). Which one the
  real session uses is F2.

Stage C cannot be reached without inventing all of this.

Smallest repair: in `design.md`, one section "The sessions": the agent
tool, the tools a session is given (no network tool, no execution tool, or
a named sandbox profile), how source reaches the author in each
configuration, where usage is read from, and the shape of what each
session returns. In `tasks.md`, tasks for: recipe version 1 (author
instructions naming the baseline skill they start from, coach
instructions, the fixed reader tasks, the markup conventions in their one
named place); the session runner with stand-in and real modes; and the
command's inputs (F16).

### F5 — blocking — no loop end for an invalid assessment, and a missing assessment can win the trust step

Location: spec PEX-REQ-051, lines 1387–1409; `design.md` lines 93–96 and
119–120.

(a) [Observed] "The loop SHALL end when a valid assessment of the kept
candidate names no repair, when two repair rounds have been used, or when
a round's candidate is not kept." Take fixture (g): the first candidate is
kept, the coach's output is invalid, PEX-REQ-040 says the coach "is not
asked again for that candidate" and PEX-REQ-042 hands nothing over. None
of the three end conditions holds, and no repair round can start. The
oracle expects *recipe defect*, but the stop table is consulted only at a
stop the text never reaches. `design.md`'s diagram has the same hole:
`Decide --> Repair` needs "repairs named", `Decide --> Stop` needs "loop
ended".

(b) [Observed] Step 1: "if it has fewer trust failures, it is kept,
whatever follows." Trust failure (h) may be "reported by the coach". A
later candidate whose assessment is invalid has no coach-reported
failures on record, so it can have "fewer" than a kept candidate whose
valid assessment reported one, and it is kept before step 3's "no valid
assessment ... it is not kept" is reached. Absence of evidence is read as
zero (VIS-2), and the run then holds a kept candidate nobody assessed.

(c) [Observed] Step 1 compares "a trust failure the kept one lacks".
Identities are "local to the candidate" (`design.md` line 190), so what
makes a failure in one candidate the same failure in another is undefined.

Smallest repair: add a fourth end condition, "or when the kept candidate
has no valid assessment"; add it to the `design.md` diagram. Restrict step
1 to failures the capability's own checks recorded, classes (a) to (g)
and the checked part of (h), and compare coach-reported failures only when
both candidates hold a valid assessment; otherwise the later candidate is
not kept. Define the comparison key, for example class plus the reference
or link target plus the page path, or compare counts per class.

## Should-fix

### F6 — should-fix — PEX-REQ-005's new limb is falsifiable in the tested cases and leaves five things to guess

Location: spec lines 451–454, 456–482, 490–495; reader note "Output
directory"; `design.md` line 110.

Verdict on CC-SPEC-4: the limb names a case, an observable, a bounded
oracle, independence and falsifiers, and the scenario is testable as
written for the two tested placements. [Observed] The gaps:

1. **Detection rule.** "Inside the working tree or the git directory of
   any repository" does not say how that is decided: a `.git` file
   (worktree, submodule), a bare repository, a work tree set by
   configuration and not by a `.git` entry, a directory that does not
   exist yet, a symbolic link that resolves into a repository. State the
   rule (resolve the real path; refuse if the path or any ancestor holds a
   `.git` entry, or if `git rev-parse` in the nearest existing ancestor
   reports a work tree or git directory) and add a symlink and a
   not-yet-existing case to the fixture.
2. **Untested limb.** The behavior names "the git directory"; the case and
   scenario start runs only inside working trees. Add a start with the
   output directory inside `.git`.
3. **"A run's output" against the clone and temporary files.** The oracle
   requires the scratch listing outside the output directory to be
   identical. Whether the capability clones the subject, and where, is not
   stated anywhere (F16). Say that every file the capability's processes
   create is under the output directory, or name the exceptions.
4. **Unbounded falsifier.** "A file created or changed outside the output
   directory" and "no file is created anywhere" are unbounded; the oracle
   is bounded to the checker's scratch area. A real agent tool writes its
   own transcripts outside it. Scope both to the capability's processes
   and the checked area.
5. **Is a refused start a run?** The reader note defines a run as ending
   in "a recorded stop"; PEX-REQ-051 and PEX-REQ-052 require a stop reason
   and a record "for any reason"; the limb says "writing nothing".
   `design.md` puts the refusal inside state *Prepare*, whose only exit to
   *Stop* records a stop reason. Say that a refused start precedes the
   run, has no run record and no stop reason, and move it out of
   *Prepare*. The reader note "Checker and observation points" names
   three points; this limb needs a fourth and fifth (the process exit and
   error stream; the file system outside the output directory), and the
   older limbs already needed the subject's git state.

### F7 — should-fix — RFC5-25 integrity row: a gap, not an inapplicability

Location: `CONTRACT-COVERAGE.md` line 148.

[Observed] RFC5-25: audit records are "durable, identified,
integrity-verifiable" and the trail lives "outside `.syzygy/**` and
outside the untrusted actor class's write reach". [Observed] Rows 143, 144
and 146 map the send record of PEX-REQ-003 as this clause's record, and
row 147 maps its placement. The N/A reason, "not a trail the kernel
keeps", contradicts those four rows: the same record cannot be the
clause's for four limbs and not the clause's for the fifth. Under
CC-SPEC-8's test the capability crosses the boundary the clause governs.

The limb also has a concrete instance here. The author session is the
untrusted actor nearest the record, and nothing says it cannot write into
the output directory, where the run record and the check results sit.
[Inferred]

Smallest repair: split the row. "Outside untrusted write reach": cover it
with one sentence in PEX-REQ-052 or PEX-REQ-005, that no session is given
write access to the output directory and authored content enters only
through the capability, with a fixture whose stand-in author tries to
write there. "Integrity-verifiable": record it as a known gap, as a new
Unknown with what would settle it (for example the run record carrying the
digest of every published file, which the checker already recomputes for
candidate identity), and name it in the adoption row. The author's own
flag was right.

### F8 — should-fix — two N/A rows are applicable clauses with a reason other than inapplicability

Location: `CONTRACT-COVERAGE.md` lines 131 and 151.

CC-SPEC-8: a clause is applicable when "the capability uses the entity,
behavior, authority boundary ... the clause governs"; N/A is for what it
"neither renders, stores, transitions, queries, nor crosses".

- RFC5-15, one choke point (line 131). The capability crosses this
  boundary. "No observation point shows it" is a reason the limb is hard
  to test, not that it does not apply. Its observable consequence is
  already in PEX-REQ-003's oracle: "the number of recorded sends equals
  the number observed", falsifier "an observed send with no record".
  Repair: mark it covered by PEX-REQ-003 with that label, and cite
  `tasks.md` AC-7 and the `design.md` guard for the structural part.
- RFC6-27, nothing derived from excluded content (line 151). The reason
  given is that the capability "cannot observe a paraphrase". That is a
  known residual in one configuration, not an inapplicability. In the
  configuration where no session reads the unscreened clone the limb is
  met by PEX-REQ-001 to 003. Repair: mark it covered for that
  configuration, and state the residual as U-7 under the D11
  configuration, which stands only if Q-1 is answered yes.

Verdicts on all nine rows and the integrity row are in the table at the
end.

### F9 — should-fix — the storage decision is not argued against VIS-6

Location: `design.md` lines 134–149; spec NG-13, Q-2, U-6;
`FUNNEL-SUMMARY.md` Gate 2 table.

[Observed] VIS-6: "Every fact Syzygy holds must be rebuildable from the
artifact that owns it ... Content it authors is committed out to the
governed plane"; for an observed-only project, "content Syzygy authors
about such a project — a promoted annotation, an attributed answer — is
committed out to the `.syzygy/**` of the observing project"; the only
exceptions are personal presentation state and observation records;
violation: "any other fact living only inside Syzygy". [Observed] The 1.0
text of Q-2 cited VIS-6; the 0.2.0 text, `design.md` and Gate 2 do not
mention it. `design.md` cites SEC-4 only.

Verdict: consistent with VIS-5 (no direct write of project content
anywhere) and SEC-4 (no write into a repository at all). [Observed]
Consistency with VIS-6 is not shown. An explanation is not rebuildable (a
second run differs) and the run record holds facts (usage, assessments,
the stop reason) that live nowhere else. [Inferred] A defensible reading
exists: the output is handed to the operator, Syzygy keeps no store of it,
it is presentation and affects no truth, status or work. That reading has
to be written, because "an attributed answer" is the doctrine's own
example of content that is committed out.

Smallest repair: one paragraph in `design.md` "Where an explanation is
kept" stating the VIS-6 reading and why an explanation is neither authored
governance content nor a fact Syzygy holds; add VIS-6 to the Gate 2 table;
keep Q-2 marked as the agents' reading, open to reclassification. If the
adopting agent is unsure the reading holds, it is a doctrine question and
goes to the owner.

### F10 — should-fix — the reference pin differs from the recorded baseline, and the baseline has no place in "achieved"

Location: `tasks.md` lines 213–217 and 230–232.

[Observed] `git ls-remote https://github.com/psf/requests` on 2026-12-08:
`refs/tags/v2.32.5` is `b25c87d7cb8d6a18a37fa12442b5f883f9e41741`;
`refs/tags/v2.32.4` peels to `021dc729f0b71a3030cefdbec7fb57a0e80a6cfd`;
`HEAD` and `refs/heads/main` are
`76dfda3dbbe33933fa68700320ad889a3b97aa6a`. Both hashes in `tasks.md` are
right. [Observed] The pin appears only in `tasks.md`; no other file at the
commit names a hash, so it is consistent everywhere by being stated once.
[Observed] `76dfda3` occurs nowhere in the tree at this commit.

[Inferred, from the review brief] The baseline session was recorded at
`76dfda3`. The strategy is to add to that baseline, and `design.md`'s
budget target is "within 1.5 times a paired plain session". A stage C
output at `b25c87d7` and a baseline at `76dfda3` describe different bytes
and cannot be paired.

Answer to the question asked: yes, `tasks.md` should pin
`76dfda3dbbe33933fa68700320ad889a3b97aa6a` as the reference subject, and
keep `v2.32.5` (`b25c87d7…`) as the second commit for PEX-REQ-053. A tag
is no more stable than a full hash. The alternative is to record the
baseline again at `b25c87d7`; either way the two must agree.

Also add one condition to stage C: its evidence record names the baseline
artifact at the same pin and its counted usage beside the run's, as an
observation and not a pass condition. Without it, 0.2.0 can be "achieved"
with no recorded comparison to the thing the strategy starts from.

### F11 — should-fix — Gate 3: the topology page is stale as claimed, and three things follow

Location: `FUNNEL-SUMMARY.md` lines 103–107; `design.md` lines 67–78;
`.syzygy/map/topology-candidates/03-kernel-and-surfaces.md` lines 66–85.

[Observed] The claim holds. At `763555677` the section "Polaris dossier
placement" links six targets; five are absent from the tree:
`packages/polaris-dossier`, `.claude/skills/polaris-dossier/SKILL.md`,
`.codex/skills/polaris-dossier/SKILL.md`,
`openspec/changes/polaris-lean-rescope` and
`openspec/changes/polaris-lean-dossier-successor` (`git cat-file -e` on
each). Its two paragraphs are labelled `[Observed]` and are false at this
commit.

[Observed] The sixth target, `apps/syzygy/src/main.ts`, exists and is not
a dispatcher: its header reads "the Capability 1 local daemon entry
point", and it contains no `dossier`, `polaris` or `explain` branch.
`design.md` line 74 says this placement "keeps what that section got
right — one binary, a dispatcher entry, a core package". There is no
dispatcher to keep.

What must follow:

1. `design.md` says how `explain` is reached: `main.ts` becomes a
   dispatcher that loads the daemon entry or the command, or the command
   gets its own entry file. The guard rule "the command imports nothing
   from the daemon's modules, and the daemon entry nothing from the
   command" needs the dispatcher named as the one module that may know
   both.
2. A task or bead for the topology section, cited from `tasks.md`. None
   is. It should land no later than task 1.0, which creates the package
   the page should place.
3. Until then, mark the two false `[Observed]` paragraphs stale at the
   sentence, dated. The bundle is a candidate, so this is an ordinary
   adoption.

### F12 — should-fix — a failed offline or keyboard check has no consequence

Location: spec PEX-REQ-013; reader note "Trust failure"; PEX-REQ-051
stop table.

[Observed] The trust-failure list is closed at (a) to (h) "and nothing
else"; none is a PEX-REQ-013 result. [Observed] PEX-REQ-013 is written as
an unconditional property of the site with no "failed check, recorded and
marked" path, while `design.md` lists "offline and keyboard routes" among
the checks of state *Check*. With an authored candidate the keyboard route
and focus style depend on authored markup and CSS. So either a failing
candidate is the capability's own nonconformance, or it is a check result
with no effect: such a candidate can be kept and stop *ready within
inspected scope*.

Smallest repair: say which. Either the shell alone carries the primary
reading route and focus style, so authored content cannot break them, or
PEX-REQ-013 gets the record-and-mark sentence its neighbours have and the
list gains "(i) a failed offline or keyboard check (PEX-REQ-013)".

### F13 — should-fix — three smaller holes in the loop's record

Location: spec PEX-REQ-032 lines 977–979; PEX-REQ-051 table; PEX-REQ-042
lines 1266–1268; `tasks.md` line 170.

1. The run's list of required relationships is the union over every valid
   assessment. PEX-REQ-032 requires the record to say the kept candidate
   "draws it ... or that it is missing". A relationship first listed by
   the assessment of a later, unkept candidate was never judged for the
   kept one. Allow a third disposition, Unknown with the reason "not
   assessed for this candidate"; *ready* already fails on it.
2. `tasks.md` milestone 3 requires that "a run killed between steps leaves
   a record that says so". No stop reason among the five fits an
   interrupted run, and PEX-REQ-051 requires exactly one. Say that an
   interrupted run's record is marked incomplete and carries no stop
   reason, or widen a row.
3. PEX-REQ-042: the assessment "SHALL list ... every trust failure known
   in its scope". It is not said whether a coach output that omits a
   failure the capability's checks recorded is invalid, or whether the
   capability attaches its own results to the hand-over. PEX-REQ-040 says
   the capability "does not correct" an assessment. Say that the list in
   an assessment is the coach's, the capability's check results travel
   beside it, and an omission does not invalidate.

### F14 — should-fix — the profile penalises the honest opening, and the capture budget makes *ready* unreachable

Location: `docs/polaris-explanation/DESIGN-PROFILE.md` lines 60–68 and
125–128; `design.md` lines 225 and 229–231; spec PEX-REQ-030 and the
*ready* row.

1. [Observed] Orientation anchor 0: "The opening does not say what the
   subject is for." PEX-REQ-030's second lawful opening is "the fixed form
   that says the subject declares no purpose". Read literally, the honest
   form scores 0 and the profile steers an author toward asserting a
   purpose. Add to dimension 1 that the no-declared-purpose form followed
   by a marked inference of purpose is scored on the same anchors as a
   declared one.
2. [Observed] The profile requires "a capture of each inspected figure",
   two viewports for the opening and two for accessible use; "With no
   capture, the dimension is *unobserved*". The pilot packet is "three
   viewport captures". *Ready* needs a valid assessment "whose inspected
   scope includes every stop of the primary reading route", which includes
   "each figure". [Inferred] With one assessment per candidate, any site
   with more than one figure cannot be *ready* under the pilot values.
   `design.md` says the capture count "is not a limit on how many figures
   an explanation may have"; it is silent on this consequence. Say whether
   a candidate may have several assessment packets, or whether a figure is
   in the inspected scope by its markup and text equivalent without a
   capture.

Otherwise the profile meets criterion 7. [Observed] Six dimensions, named
as in PEX-REQ-040; each has 0, 2 and 4 anchors and an evidence line; the
page says three times that it is not a requirement or oracle, and the spec
says no oracle reads it; no anchor rewards count, length or motion
(dimension 2's anchor 4 ends "nothing is there only to look thorough";
dimension 5 asks for "one figure" per required relationship); no anchor
contradicts a requirement beyond item 1.

### F15 — should-fix — acceptance rows that contradict the spec or each other

Location: `tasks.md` lines 23, 28, 110–119, 86–89.

[Observed]

- AC-3: each test "observes only the requirement's three observation
  points". PEX-REQ-005 observes marker files, two repositories' git state,
  a scratch listing and a process exit. Fix with the reader note (F6
  item 5).
- AC-8: "No ... fixture ... holds a secret-shaped value". Milestone 1
  acceptance: "the secret fixtures use synthetic secret-shaped strings
  only", which PEX-REQ-002's planted matches need. AC-8 should forbid real
  secrets and excluded bodies, not synthetic planted values.
- Milestone 1: "one refused fixture per construct outside the closed
  list". The complement of a closed list is unbounded. Say "per refusal
  class the run record names".
- Milestone 1 cites CC-SEC-1 for the allow-list test. CC-SEC-1 opens
  "Default-deny is the born state of every surface: New endpoints,
  listeners, and UI routes"; it governs network surfaces. [Inferred: from
  the clause's opening only] Cite it as analogy or drop it. The author's
  own caveat, that no review has read the clause matching, stands for the
  rest: I read the openings of the sixteen cited clauses and found no
  other mismatch of subject, and did not read them in full.
- Tiers: conformance tests go "in the hermetic unit tier", and
  PEX-REQ-013's test needs a headless browser. Name its tier.
- Task 1.0 (create the package) is listed after 1.4, and 0.8 and 0.9
  before 0.7. Order them, or say the numbers are not an order.

### F16 — should-fix — places a builder still has to guess

Criterion 1 asked for every such place. Those not already in F3 to F6 and
F11 to F13:

| # | What is unstated | Where it bites |
|---|---|---|
| 1 | The command's inputs: subject as a path or a URL, the revision, the output directory, the provider declaration, the budget and its unit, the recipe, the clone-access configuration | Every requirement; `design.md` names the command and gives it no interface |
| 2 | Who clones the subject, and where | PEX-REQ-001 ("a later commit present in the clone"), PEX-REQ-005 |
| 3 | What the output directory may already hold, and one directory per run or per subject | `design.md` says "one directory per run"; the spec does not; PEX-REQ-053 |
| 4 | How an operator withdraws a provider during a run, and whether the withdrawal itself is recorded with its instant | PEX-REQ-003's fourth fixture; RFC3-8 calls it "a recorded ... act" |
| 5 | What an escalation is: who raises it, who answers, what is done with the answer, and where it sits in the state diagram | PEX-REQ-050; the fixture has a coach that "escalates every round" |
| 6 | What a "step" and a "session attempt" are, and the retry rule after a provider error (the stop table ends the run on a refusal; PEX-REQ-052 counts "failed and abandoned attempts") | PEX-REQ-050, 051, 052 |
| 7 | The budget's unit, given that "no single figure combines" usage measures | PEX-REQ-050 against PEX-REQ-052 |
| 8 | Which declared file is the secret-detection policy (U-8 says so honestly) and which is the classification policy whose identity PEX-REQ-003 records; the second is named nowhere | PEX-REQ-002, PEX-REQ-003 |
| 9 | The text of the "fixed forms" (no declared purpose; no branch or limit identified) and the required sentences (the disclosure, the note beside the first mark, the authorship statement): fixed by the recipe, or by the capability | PEX-REQ-004, 022, 030, 031, 033 |
| 10 | What the coach is given (captures, text, check results, earlier relationship lists) and the shape of what it returns | PEX-REQ-040 to 042; stand-ins need the shape |
| 11 | The manifest's content: the reader note names it, `design.md` lists three things, no requirement does | Output directory |
| 12 | What happens to a repair round whose author attempt yields no candidate | PEX-REQ-051's end conditions |

Items 1 to 3, 5, 6 and 10 belong in `design.md`, which claims "a builder
has no open design question". Items 4, 7, 9 and 12 need a clause in the
requirement they touch. Item 8's second half needs an Unknown beside U-8.

## Notes

### F17 — note — three covered rows cite a requirement whose warrant lacks the clause

[Observed, by script over Part A and the `warrants` blocks] Row RFC1-3
"inferred layer is not computed" cites PEX-REQ-003, whose `contracts`
lacks RFC1-3; row RFC5-25 "no secret and no excluded body" cites
PEX-REQ-002, which lacks RFC5-25; row RFC6-27 "a reference to it fails"
cites PEX-REQ-020, which lacks RFC6-27. The reader note says `contracts`
lists a clause "exactly where" the sweep found the oracle observing it.
Add the three and regenerate, or drop the requirement from the row.

### F18 — note — stale sentences outside the requirement text

[Observed] `proposal.md` line 123: a first-generation piece is recovered
"only when a requirement ... names it"; NG-8 now says a task. `design.md`
line 233 is still headed "Decided for the specification stage", and line
222 says "per generation request" where the spec says per run.
`CAPABILITY-COVERAGE.md` and `CONTRACT-COVERAGE.md` each say which rows no
review had read; after this review, date those sentences.

### F19 — note — what held, and what I did not verify

R1's four blocking findings, checked against the 0.2.0 text:

| R1 finding | Holds | Residual |
|---|---|---|
| Trust failure defined | Yes: a closed list (a) to (h), a fact about the candidate even when marked, Unknown excluded | F5(b), F5(c), F12 |
| Stop reasons exhaustive and exclusive | Exclusive: yes, "the first row ... that applies". Exhaustive: not for an interrupted run (F13), and the loop does not reach a stop on an invalid assessment (F5) | F5, F13 |
| Defined terms and shell marks | Yes: authored content, block, kind, framing, statement of fact, figure, shell mark are defined; PEX-REQ-011 leaves shell marks out of its comparison | F16 items 5, 6, 9 |
| Who omits an unsupported edge | Yes: "The capability never removes one"; omission "is the author's act", with a gap statement whose place alone is checked | None |

Funnel gates:

| Gate | Outcome supported by its evidence |
|---|---|
| 0 | Yes. [Observed] 14 + 5 + 306 = 325 matches the matrix; doctrine last changed at `3e1fb04b5`, 2026-11-22 |
| 1 | Yes. Problem, reader, observable success, motif and instance are stated; each success criterion maps to a scenario. "How often" is not answered |
| 2 | In part. "No owner-class decision is taken" does not hold for the public-subject carve-out (F2); VIS-6 is absent from the table (F9) |
| 3 | Yes for the placement statement; the staleness claim is verified, and the follow-ups are missing (F11) |
| 4 | Yes for what is sketched; the sessions and the command interface are not sketched (F4, F16) |
| 5 | Yes. [Observed] 24 and 39; 34 obligations, 31 covered and 3 out of scope; only PEX-REQ-005 changed among requirements (the spec diff `474a4919a..763555677` has one requirement hunk). The `spec-trace-check.py` figures (241, 53) were not re-run |
| 6 | In part. Eleven rows exist; "achieved" is not decidable (F3) and three rows conflict (F15) |

Doctrine, criterion 6: no requirement presupposes an answer to Q-1; the
tasks, the design note, the funnel and the proposal do (F2). Nothing in
the requirements weakens SEC-5; PEX-REQ-002 is stricter than the clause in
covering generated text and metadata. NG-14 and `design.md` state the
RFC 0007 position with the three changes that would reverse it. [Inferred]
I did not re-read RFC 0007; R1 upheld the family reading.

### F20 — note — the budget, counted

Method: Python `re` over the spec at `763555677`. Requirements:
`^### Requirement: (PEX-REQ-\d+) — (.*)$`, multiline, leaving out any whose
title starts `(retired)`. Scenarios: `^#### Scenario: `, multiline. Second
method: `grep -c '^### Requirement'` and `grep -c '^#### Scenario'`.

[Observed] 24 requirement headings, 0 retired, 24 live; 39 scenarios, by
both methods. Scenarios per requirement (nine have one, fifteen have
two): 001:2, 002:2, 003:1, 004:1, 005:2, 010:2, 011:1, 012:1, 013:2,
020:2, 021:1, 022:2, 030:2, 031:1, 032:2, 033:2, 034:1, 040:2, 041:1,
042:2, 050:2, 051:2, 052:2, 053:1; sum 39. Each has one `warrants` block
and a form among the five. The requirement count is at the ceiling; one
scenario remains. Repairs above that touch requirements are all sentences
amended in place; none needs a new requirement, and at most F6 item 2
could be met by widening the existing scenario instead of adding one.

## The nine N/A rows and the integrity row

| Clause, row | Verdict | Reason |
|---|---|---|
| RFC1-3, recorded consent before observation | Uphold | [Observed] VIS-4 "Lower rules follow this one": a rule asking for consent or a record before a repository is read "needs nothing at all". The clause text still asks for a Consent record; VIS-4 governs until it is amended |
| RFC1-22, execution never satisfies a desired claim | Uphold, with one addition | The clause governs plane assignment of graph assertions, which the capability does not hold. Add to U-3 that no check compares a block's kind with what its cited source is, so a work record cited under *implementation* is a coach judgment |
| RFC3-8, dependent claims Unknown; served renders carry the label | Uphold | No claim instance and nothing served. See F16 item 4 for the withdrawal record, which is the covered row's gap, not this one's |
| RFC5-11, later served renders carry the withdrawal label | Uphold | Same reading |
| RFC5-13, overlays not recomputed, no new challenge | Uphold | The capability holds neither |
| RFC5-15, one choke point | Not upheld | Applicable; relabel as covered by PEX-REQ-003's oracle, structure by AC-7 and the guard (F8) |
| RFC5-25, credential or session identity and exposure mode | Uphold | No request admitted, no credential held, nothing exposed; the session attempt is recorded |
| RFC5-25, integrity-verifiable, outside untrusted write reach | Not upheld | A gap. Cover the write-reach half; record the integrity half as an Unknown (F7) |
| RFC6-27, nothing derived from excluded content | Not upheld as worded | Covered where no session reads the unscreened clone; a stated residual (U-7) under the D11 configuration, conditional on Q-1 (F8) |
| RFC5-25, records kept outside the governed tree (covered, new at 0.2.0) | Uphold | PEX-REQ-005 refuses an output directory inside any repository, and its fixture uses a repository with a governed plane |
