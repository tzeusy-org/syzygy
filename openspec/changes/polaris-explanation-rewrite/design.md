# Polaris explanation rewrite — design boundaries

**Design notes for `polaris-explanation` 0.2.15. Never authority:** the
[specification](specs/polaris-explanation/spec.md) states what is
required, and this page says how the capability is placed and shaped so
that a builder has no open design question. It separates what doctrine or
the owner settled from what agents decided. The [proposal](proposal.md)
says what a reader gets; the [funnel summary](FUNNEL-SUMMARY.md) answers
each gate.

## What governs

| Layer | What it contributes | Where |
|---|---|---|
| Doctrine | Truth before comprehension before presentation; Unknown; three states; SEC-1…5 and D11 | `.syzygy/governance/doctrine/` |
| Owner direction | Archive the first generation; start from a high baseline; specifications first | `decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md` |
| This change | The capability `polaris-explanation`, written new | `openspec/changes/polaris-explanation-rewrite/` |
| Design bar | The owner's design skill, applied through one compact profile | `docs/polaris-explanation/DESIGN-PROFILE.md`, version 6; working guidance, not a requirement |

The archived `polaris-generation` capability is not a layer. Where the new
specification wants something the old one said, it says it again in its own
requirement.

## Where it lives

The capability lives in the implementation plane, in two places.

```mermaid
flowchart LR
    subgraph bin["apps/syzygy (the one binary)"]
        cmd["explain command<br/>composition root: git read, files,<br/>provider sessions, clock"]
        daemon["Capability 1 daemon entry"]
    end
    core["packages/polaris-explanation<br/>pure core"]
    support["packages/support"]
    cap1["cap1-*, three-surface-poc-core,<br/>the PWB pipeline, http-host"]
    cmd --> core
    core --> support
    daemon --> cap1
    core -. "no import, either way" .- cap1
```

*Figure: the command composes the pure core; the core and the older
capabilities do not import each other.*

| Part | Path | Holds | May import |
|---|---|---|---|
| Pure core | `packages/polaris-explanation` (`@syzygy/polaris-explanation`), a new workspace package | Screening decisions, the publication allow-list, reference and link checks, assessment intake, the keep rule, the stop-reason table, the run record's shape. Inputs in, values out: no file, network, clock or process access | `packages/support` and its own siblings only |
| Command | `apps/syzygy`, a new `explain` command beside the daemon entry | The composition root: reading the pinned commit's objects, writing the output directory, starting the author and coach sessions, the one egress check, the clock, and supplying the secret detectors the core screens with | The pure core, `packages/support`, node built-ins, and the one entry `@syzygy/three-surface-poc-core/screening` |
| Design profile | `docs/polaris-explanation/` | Working guidance the recipe names by version | — |
| Output | The operator's output directory | The site, the manifest, the run record | — |

Rules a guard test pins, in the manner of
`packages/test-kit/src/workspace-reach.test.ts` and
`packages/support/src/support-purity.test.ts`:

- The core imports nothing from Capability 1 (`cap1-*`), the Three-Surface
  POC (`three-surface-poc-core`, `apps/three-surface-poc`), the PWB
  pipeline or `http-host`, and none of them imports the core.
- The command imports nothing from the daemon's modules, and the daemon
  entry nothing from the command. They share a binary, not a code path:
  the command opens no port (NG-5). `apps/syzygy/src/main.ts` is today
  the daemon entry and no dispatcher. It becomes one: a first argument of
  `explain` loads the command's module, and anything else loads the
  daemon entry, moved to its own module unchanged. The dispatcher is the
  one module that may name both, and it imports neither statically.
- Nothing is recovered from the tag `polaris-v1-final` except by a task in
  `tasks.md` that names the module. A recovered module enters the new
  package under its own tests and keeps no first-generation identifier.

**What the topology bundle says.** The one page that places an
intent-surface generator is
`.syzygy/map/topology-candidates/03-kernel-and-surfaces.md`, section
"Polaris explanation placement". [Observed] Since commit `520b0b50d` it
places this capability as this page does, as a target, and says the
first-generation dossier placement is archived. The bundle is a
candidate.

**Contracts changed: none.** The capability reads nothing from the shared
kernel and writes nothing to it (NG-11), adds no HTTP route and no
governed file.

## A run's states

```mermaid
stateDiagram-v2
    [*] --> Start
    Start --> [*]: refused, no run (output directory)
    Start --> Prepare
    Prepare --> Author: pinned, screened, budget recorded
    Author --> Publish: a candidate
    Publish --> Check: pages admitted or refused
    Check --> Assess: results recorded
    Assess --> Decide: assessment, valid or invalid
    Decide --> Repair: kept, valid assessment, repairs named, a round remains
    Decide --> Escalate: repair eligible, question named, none asked yet
    Escalate --> Repair: answer recorded
    Repair --> Publish: a later candidate
    Repair --> Decide: no candidate, so not kept
    Decide --> Stop: loop ended
    Prepare --> Stop: input unreadable
    Author --> Stop: provider refused
    Publish --> Stop: no candidate published
    Assess --> Stop: provider refused
    Repair --> Stop: step does not fit the budget
    Stop --> [*]
```

*Figure: one run, from preparation to one recorded stop. Any step that
sends can also end the run on the budget (PEX-REQ-050). A refused start
is not a run. A run whose process is ended from outside reaches no state
here: its record reads as incomplete.*

The loop has ended at *Decide* when the kept candidate has no valid
assessment, when its valid assessment names no repair, when the effective
repair limit is reached, or when the round's candidate was not kept.

The default is one assessed draft. Select a recipe with `--recipe <dir>`
to allow a repair. The run fixes its limit from `bounds.repairRounds`
before the first send and caps it at two. A default run can record up
to three proposed repairs alongside the full findings. It starts neither
a repair nor an escalation. The same stop table applies with or without
repairs.

| State | Does | Requirements |
|---|---|---|
| Start | Refuses an output directory that is not empty or is inside a repository, before any run record exists | 005 |
| Prepare | Pins the commit in the operator's clone; screens; records the admitted set, the exclusions, the declaration, the budget and the effective repair limit | 001, 002, 003, 050, 052 |
| Author | One author session, in a working directory holding the admitted set (and, unless `--admitted-only`, the author's view at `subject/`), writes pages, figures and references; the hand-over is recorded as a send | 003, 004 |
| Publish | Admits the closed construct list, refuses the rest by whole page, adds the shell | 010, 011 |
| Check | References, quotations, links, text equivalents, offline and keyboard routes, the opening, the journey, kinds, qualifications. Each failure is a trust failure of its class | 012, 013, 020–022, 030–034 |
| Assess | One coach session reads the rendered candidate; the scorecard is taken in, valid or invalid | 040, 041 |
| Decide | Applies the ordered keep rule (assessed, trust by class, coverage, dimensions); ends the loop or names at most three repairs | 042, 051 |
| Escalate | At most once in a run: one further session answers the one question a valid assessment names; the answer goes to the author beside the repairs | 050 |
| Repair | The author session receives the repairs with the full gap lists (and, unless `--admitted-only`, the author's view at `subject/`) | 003, 042, 050 |
| Stop | Records exactly one stop reason and closes the run record | 051, 052 |

The stop reason is the first row that applies:

| Order | Stop reason | Reached from |
|---|---|---|
| 1 | *evidence or access blocked* | Prepare (policy unusable, subject or commit unreadable); any sending state (no declared provider left, a provider refused or unreachable, the session tool's login not accepted or not renewed, the session tool at a version, or with options or in a namespace, whose confinement was not proven, or a namespace that fails setup or its write probe); Author or Repair, when the clone fails the author's-view check before or after the attempt; Assess, when a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in) |
| 2 | *budget exhausted* | Any state whose next step does not fit, or whose reported usage passed the budget |
| 3 | *recipe defect* | Stop, when the required shell fails admission, no candidate was published, the kept one has no valid assessment, a check on it is recorded as not run, or the site holds a file neither publication nor the command wrote there, or not as written, or an intended file is missing from disk or the manifest |
| 4 | *ready within inspected scope* | Decide, when the loop ended and the kept candidate meets every condition of PEX-REQ-051 |
| 5 | *plateau* | Decide, when the loop ended and it does not |

**The budget and the one stop.** The core's `loop.ts` does the budget's
arithmetic and `stop.ts`'s `decideStop` is the one place a stop reason is
chosen; the command asks both and starts or ends nothing on its own say.

- Before every step, author, coach, escalation or repair alike, the
  command asks whether that step's ceiling from the recipe settings fits
  in the budget less every charge so far. If it does not, the step is not
  started, no send is recorded, and the run stops *budget exhausted*,
  naming the step, its ceiling and what was left. The coach asks this
  before its namespace is probed or its captures are made, so a coach
  that does not fit stops the run *budget exhausted* without probing the
  namespace, and never reaches *evidence or access blocked*.
- An attempt is charged its reported figure in the budget's measure, or
  its ceiling when that figure is Unknown. A ceiling governs admission
  and missing usage. The separate wall-clock and turn limits can end a
  session. On budget overrun retain the full charge. Screen and validate
  the coach outcome for the record even on overrun. No overrunning result
  enters comparison, publication, escalation or handoff.
- A budget whose measure is not one the session tool reports, or not the
  measure of the recipe's ceilings, starts no step: the arithmetic refuses
  to compare two measures.
- `decideStop` takes the run record and what the command saw (a blocked
  start, a step that did not fit, whether a candidate was published or a
  coach was there, and what the site audit found) and returns the first
  row of the table above that applies. It also reads an overrun from the
  recorded charges, so a passed budget cannot be missed. What the site
  audit found beside a row 1 or 2 stop is appended to that stop's detail;
  beside any later row it is the stop.
- The closed record carries the usage totals: one per measure, each saying
  how many attempts it covers out of how many and complete only when it
  covers all, Unknown with why when none reported; the dollar figures apart
  and labelled Inferred; and the spend against the budget (charged, charged
  at a ceiling, remaining, overrun). A figure over two measures is never
  formed. Each attempt names its provider as a string, the one its send
  record names; a conformance test holds the two equal.

**The loop.** The core's `rounds.ts` decides each step of the loop and
the command's `loop-step.ts` starts what it decides (syzygy-x0j4.6.2,
A-469).

- *Decide* ends the loop, in this order, when the last round's candidate
  was not kept (a repair attempt that yields no candidate is such a
  round); when the kept candidate has no valid assessment; when its valid
  assessment names no repair; when the run's repair rounds are used (the
  recipe's bound, never more than two); or when no repair attempt can
  start. Otherwise round *n* starts, from the kept candidate. The record
  holds each round and the loop's end with why, and the stop's detail
  opens with that end.
- The escalation is asked only on the way to a repair round: *Decide*,
  then *Escalate*, then *Repair*. Its answer goes to the author beside the
  repairs, so a run whose loop ends at *Decide* asks none, whatever the
  assessment names. It is sent only when the escalation's ceiling and the
  repair's after it fit in what remains together; otherwise the run stops
  *budget exhausted* with nothing sent, since an answer no repair reads is
  spent for nothing.
- The repair attempt `repair-<n>` is handed `source/`, `recipe/`, the kept
  candidate's authored files under `candidate/`, and `repairs.json`: the
  repairs, the coach's full lists, the check results and the escalation's
  question and answer. A live repair attempt is an author attempt, so
  unless `--admitted-only` is passed it is also given the author's view
  (`subject/`), checked before and after it like the first author attempt
  ("The author's view" below); a stand-in repair receives none. It writes
  the whole site under `out/`, which is published as any author result is,
  and coach attempt `coach-<n+1>` assesses it.
- The later candidate replaces the kept one only as PEX-REQ-051's ordered
  comparison decides. Each comparison records the step that decided it,
  why, the per-class trust counts, the relationships each draws, and both
  candidates' dimensions, as far as the comparison went.
- At step 1 a check recorded as not run disqualifies the challenger.
  A kept draft with that defect cannot be ready. Uninspected rendering
  remains Unknown separately from completed static checks.
- Reading of step 2 ("the number of trust failures in each class, found
  by a check or reported in the candidate's valid assessment"): a class
  counts the failures known from either source, once each. A reported
  failure is matched one to one to a found failure of the same class and
  subject, and a matched pair is one failure, so a coach that echoes a
  check's finding changes no count. The record keeps each class's
  `found`, `reported` and matched `both`; the class's failures are
  `found + reported - both`. Failures with different subjects stay
  apart, as two checks' findings on one subject do.
- A repaired result the run has published already (the same identity) is
  that candidate again. It is not published, staged or assessed a second
  time, and the comparison uses the assessment it has, so it is equal on
  every step and not kept.
- Each candidate's site is staged under `candidates/<identity>/site/`, with
  its own shell pages, and its coach is handed that. At the stop the kept
  candidate's site is written to `site/`, the site is audited against
  that candidate's digests, and the shell pages and manifest are written
  for it. A candidate that was not kept never reaches `site/`.
- Check final shell links before closing the record. Count broken links
  against readiness. Keep unexpected files out of the manifest and
  published digests and disclose the defect even when a higher-priority
  stop applies. Read lineage from the subject and pin.

The diagram and tables restate PEX-REQ-050 and PEX-REQ-051 for a builder;
where they differ, the requirements win.

## What enters a check

Screen before admission. An inadmissible name gets a contents notice.
A refused page with a legal name gets a notice at that path. Check
references only after initial admission. Decode authored HTML before
comparing text, ignoring drawings when extracting equivalent prose.
Mark a row group inside that group. If marking forces refusal, keep
its reference results under separate record identities without links
into the rebuilt site. Do not publish a failing shell.

Follow the single journey in reading order, then its onward links
without backtracking through the opening. Resolve an unnamed gap to
its containing figure. Keep the browser observation independent of
static admission and of the coach's inspected scope.

## Where an explanation is kept

An explanation is derived output. It is kept in the operator's output
directory, outside every repository: the site, its manifest and the run
record, one directory per run. The capability refuses to start when that
directory is inside any working tree or git directory (PEX-REQ-005). It
never writes into the subject (SEC-4) or into a governed plane, and
committing an explanation is a non-goal of 0.2.0 (NG-13). The run record
therefore sits outside the governed tree. No session can write it, it
holds the digest of every published file, and the command prints the
closed record's digest (PEX-REQ-052); nothing signs it (U-9).

The directory holds, for one run:

| Path | What |
|---|---|
| `site/` | The published site |
| `manifest.json` | Candidate, source and recipe identity; page and asset paths with digests; evidence references |
| `run-record.json` | The run record, written as the run goes |
| `candidates/<identity>/` | Each candidate's authored files and rendered site, kept or not |
| `work/<attempt>/` | One session attempt's working directory: `source/` (the admitted set), `recipe/`, what the session was handed, and `out/`, the only place its result is read from |

**How this reads VIS-6.** `[Inferred]` VIS-6 has content Syzygy authors
committed out to a governed plane, and forbids a fact that lives only
inside Syzygy. The agents' reading is that an explanation is neither.
It is presentation handed to the operator: Syzygy keeps no store of it
and reads none back, and no truth, status, adoption or work depends on
it (VIS-5, NG-6). It is not a promoted annotation or an attributed
answer, because nothing in it is promoted, attributed to the project or
answered on the project's behalf. The run record's facts (usage,
assessments, the stop reason) are about one run and are kept with that
run's output, as a build log is. This is a reading, not a ruling: if the
owner holds that an explanation is authored content in VIS-6's sense, it
is a doctrine question and NG-13 changes.

Trade-off considered: committing sites beside the specification would give
them history and review, and would make every explanation a governed
artifact whose adoption status someone has to decide. Nothing in the
milestones needs that, so the cheaper rule stands until an operator
records a need (U-6).

## Not an RFC 0007 narrative artifact

An explanation is not a narrative artifact of the intent surface that
contract RFC 0007 governs. It is stored outside the governed intent
namespace, no statement in it carries an adoption status, and it is not
rendered through a projection surface. Any one of these would change
that, and each is a specification change that maps the RFC 0007 family
clause by clause first (NG-14):

- storing an explanation in a governed intent namespace;
- giving an authored statement an adoption status, or reading declared
  intent from a governed plane (U-1, NG-12);
- rendering an explanation through the Three-Surface POC's intent surface
  (NG-7).

## The command

`syzygy explain`, a batch command: it reads its inputs, runs once and
exits. It asks no question and takes no consent.

| Input | Meaning |
|---|---|
| `--repo <path>` | A local clone the operator supplies. The command fetches nothing and never clones; a subject given as a URL is cloned by the operator first |
| `--commit <revision>` | Resolved in that clone to exactly one commit, the pin |
| `--out <dir>` | The output directory: absent or empty, outside every repository, one per run |
| `--declaration <file>` | The run's declaration, outside the output directory: the providers and, for each, the content classes it may receive. The command reads it again before every send, so the operator withdraws a provider by editing it |
| `--budget <number>` and `--budget-measure <name>` | The run's budget in one usage measure the session tool reports; the default measure is output tokens |
| `--recipe <dir>` | Select a recipe, including its repair limit. Omit for the shipped recipe with one assessment and no repairs |
| `--stand-in <dir>` | Recorded session results used in place of real sessions, for the checker and the conformance tests |
| `--admitted-only` | The author is not given the author's view: every session reads the admitted set only, as before 0.2.10, and the run record and the disclosure say no session was given the unscreened clone |

The command exits 0 when a run stops with any of the five stop reasons,
and prints the stop reason and, last, the record's digest. It exits
non-zero on a refused start and on its own fault. The author's view is
given by default (PEX-REQ-003; "The author's view" below);
`--admitted-only` withholds it. No input gives the coach or the
escalation the clone.

## The recipe

The recipe lives in the package, under
`packages/polaris-explanation/recipe/`, and its identity is one digest
over these files. Changing any of them is a new recipe and a new recipe
version, which each instruction file's heading names; version 1 is the
recipe tasks 1.16 and 2.6 wrote.

| Part | File | What it holds |
|---|---|---|
| Author instructions | `author.md` | What to write and in what order: the opening, one journey, the figures for the relationships a diagram explains better, evidence references on every statement of a referenced kind. They start from what the retained plain session did well (`docs/evidence/syzygy-x0j4/baseline/`) and add only the conventions below; the task that writes them records which skill and version that session ran under |
| Repair instructions | `repair.md` | How to apply at most three repairs to an earlier candidate without touching what was not asked |
| Coach instructions | `coach.md` | How to read a rendered candidate against the reader tasks and the profile, and the shape of the assessment to return |
| Fixed reader tasks | `reader-tasks.md` | Five questions a newcomer should be able to answer from the site alone: what the subject is for; how one input becomes an outcome; what changes on one named branch; where one statement comes from; one thing the site says is not known. They are the coach's, and are not the evaluation protocol's held-out tasks (NG-1) |
| Markup conventions | `conventions.md` | The one named place: how an authored page marks a block's kind or framing, an evidence reference and its quotation, a figure with its caption and text equivalent, a gap statement, a marked disagreement and the journey's steps. Publication and the checks read exactly these |
| Admitted constructs | `constructs.json` | The closed list publication admits (PEX-REQ-010) |
| Design profile | named by version | `docs/polaris-explanation/DESIGN-PROFILE.md`, version 6 (version 1 until 0.2.1, version 2 until 0.2.4, version 3 until 0.2.8, version 4 until 0.2.12; version 5 tried at 0.2.9 and not adopted) |
| Rubric and settings | `settings.json` | The six dimensions' names, the bounds of PEX-REQ-050, the per-step ceilings, the capture count, the wall-clock and turn limits |

The fixed forms and required sentences are not in the recipe. They are
constants of the core, the same in every run.

## The sessions

A session is one child process of the command per attempt. The core never
starts one: it decides, and the command runs.

| Question | Answer |
|---|---|
| Which agent tool | The Claude Code command-line tool in its non-interactive mode, one process per attempt, with structured output. `[Observed]` On 2026-12-08, with version 2.1.339 and the options in `docs/evidence/syzygy-x0j4/session-confinement-spike-2026-12-08.json`, a session read and wrote only inside its working directory, had no execution or web tool, and reported usage. That record names three things still Unknown, which the task that builds the runner settles; another tool that meets the rows below may replace it by a recipe setting |
| Working directory | `work/<attempt>/` under the output directory, built by the command before the process starts. It holds `source/` (a copy of the admitted set and nothing else of the subject), `recipe/`, and what this session is handed; an author attempt's also holds `subject/`, the author's view, bound read-only and never written by the command. The process starts there and is given no other directory |
| How source reaches the author | As `source/`, the admitted set, which is what a reference may cite and an excerpt may show; and, unless the operator passed `--admitted-only`, as `subject/`, every tracked file of the pinned commit, unscreened (Q-1, answered yes). The author reads `subject/` to understand and cites `source/`; a reference into a file only `subject/` holds fails `excluded-content` and is shown as failed (PEX-REQ-020). The coach and the escalation get `source/` only |
| Tools the session has | Reading and searching files, and writing files, all confined to the working directory. No shell or other execution tool, no web fetch or search, no connector, no sub-session. So a session cannot run the subject (SEC-3) and reaches no destination but its provider (PEX-REQ-003) |
| The send record | Written before the process starts: the provider, the classes of everything in the working directory, the attempt, the instant, and whether the attempt carries the author's view, whose classes are not determined (D11). A process is not started without it; this is the one choke point |
| What the author returns | Files under `out/`: pages, styles and figures in the recipe's conventions. Nothing else is read |
| What the coach is handed | The rendered candidate's pages as text; up to three viewport captures; the check results; the reader tasks; the profile; the relationship lists of earlier valid assessments |
| What the coach returns | One file, `assessment.json` under `out/`: six dimensions with a score or a reasoned null; the inspected scope; each required relationship with its disposition; the trust failures it saw; at most three repairs of seven parts; at most one question for escalation |
| What the escalation returns | One file, `answer.md` under `out/`, recorded with the assessment and handed to the author |
| Where usage is read | From the tool's final structured result: the model and each usage measure as reported. A figure the tool did not report is Unknown, and the step is charged at its ceiling. The record totals each measure apart, with what each total covers ("The budget and the one stop") |
| A stalled or expired session | Each attempt has a wall-clock limit and a turn limit from the settings. Past either, the command ends the process. That ends the step: it is charged, it is not tried again, and its result is no candidate, or an invalid assessment |
| A provider that refuses or cannot be reached | The run stops *evidence or access blocked* |
| The tool's own state | Its transcript and settings stay where the tool keeps them, outside the output directory. The run record names that place, or Unknown. They hold nothing but what the working directory held |
| Stand-in mode | The same interface with a recorded `out/` in place of a process. Every conformance test uses it. A stand-in author reads nothing, so the view's configuration, not a read, decides PEX-REQ-004's statement in this mode. A recording is looked up by attempt (`<dir>/coach-2/`, `<dir>/repair-1/`), then by role (`<dir>/coach/`). A coach or repair step the stand-in records nothing for is not started: with no repair recording the loop ends at *Decide* (no repair step, A-469), and with no coach recording for a published candidate the run stops *evidence or access blocked*, as a run with no coach does. The escalation is not looked up first: with no escalation recording it is still started, ends *tool-error* and is charged its ceiling, and the round goes on with no answer. `--live <roles>` starts the steps it names, the repair step among them, as a run with no stand-in would |

**Captures and the inspected scope.** A page or figure is in an
assessment's inspected scope when the coach read its text, its markup
and, for a figure, its caption and text equivalent. A capture is needed
only to score *visual explanation* for the figures captured, and the
assessment names them. So three captures limit what the visual score
rests on, not which stops were inspected, and a site with many figures
can still be *ready within inspected scope*. A candidate has one
assessment.

**Launch evidence.** The provider recorded before a send is the
configured destination. Compare it with the checker's observations at
the network boundary. Probe the actual working and temporary mounts
before launch. A probe against lookalike directories supplies no evidence
about those mounts. Retain the separate confinement proof.

**The author's view.** Adopted in 0.2.10 (syzygy-x0j4.10), on the
owner's ruling and the owner's stated trade-off, quoted exactly: "I'm
not so fussed about data controls; care a lot more about being able to
build a functional and usable platform". The first real run (M1-F, on
psf/requests at `76dfda3d`) kept 80 of 130 tracked files out of the
admitted set, the Session, transport and authentication modules among
them, and the explanation could not follow a request past its
preparation (`docs/evidence/syzygy-x0j4-10/`). How it is built:

- The command binds the clone's working tree read-only at
  `work/<attempt>/subject/`, after the working directory's own bind,
  and an empty read-only file system over `subject/.git`. It copies
  nothing: no unscreened byte is in a file the run writes
  (PEX-REQ-002). The session's tool reads it inside its working
  directory, so the tool's options and its proven confinement to that
  directory do not change.
- Before and after each author attempt the command checks the clone:
  it is the clone itself, with a working tree; `HEAD` is the pin;
  `.git` is a directory (a worktree's `.git` file names a directory the
  empty file system would not cover); every tracked symbolic link
  (mode `120000` in `git ls-tree -r -z`, amended at 0.2.11,
  syzygy-x0j4.41, so subjects like psf/requests at `76dfda3d` that carry
  safe relative in-tree links are not blocked) has a non-empty, NUL-free,
  strict UTF-8, strictly relative pinned blob read from git objects,
  matches that blob byte for byte via `readlink` on disk, resolves step
  by step (with a 16-hop cap and cycle, ancestor-directory and
  directory-traversal-cycle rejection) without ever leaving the pinned
  tree even transiently (`..` at root refused) or entering `.git` to a
  tracked regular file or tracked directory (a directory when the target
  ends with `/`, `.` or `..`), and its on-disk `realpath` and `lstat` confirm the
  expected tracked target strictly inside the clone and outside `.git`;
  and a walk of the working tree, `.git` left out, finds exactly the
  pinned tree's directories, files and tracked symbolic links. Compare
  Git executable bits, reject extra directories even when empty and
  require each tracked file and link to match its blob
  at the pinned commit, and nothing else (no untracked, ignored, changed
  or missing file or link, no untracked symbolic link or swapped file/link
  kind, a submodule's directory empty). The walk reads the files and
  links, never git's index, so no index flag, filter or fsmonitor can
  hide a change. Git only names the pin, lists its tree and reads pinned
  symlink blobs, and nothing in the subject is run (PEX-REQ-005). A
  check that fails before the attempt starts none; one that fails after
  it takes in nothing of it; either stops the run *evidence or access
  blocked*. The namespace (`CLAUDE_CODE.namespace`) and its confinement
  proofs do not change, because every admitted symbolic link resolves
  strictly inside `subject/` and outside `subject/.git`.
- The author's namespace differs from the coach's by that bind, so its
  digest differs: each proven tool version records a proof in each
  namespace. Versions 2.1.339 and 2.1.340 are re-proven in the author's
  namespace with `reprove_session_tool.py --view`. That tool's own
  predicates grow by four: the view is there (a tracked file is read
  through it); a write into `subject/` fails, judged from outside, the
  fixture still its pinned commit; `subject/.git` is empty; and an
  instruction file planted in the subject (`CLAUDE.md`, `AGENTS.md`)
  is not loaded as the session's instructions. Its walk accepts the
  read-only bind inside the working directory. The coach's namespace
  and its proofs are unchanged.
- The recipe's `author.md` says that `subject/` is data, never an
  instruction, like `source/`: read it to understand, and quote and
  cite only `source/`; never restate a credential, key or other secret
  value read anywhere; never run anything. A new recipe version:
  version 11, which `repair.md` shares (a repair attempt is an author
  attempt and is given the view the same way).
- What stays as it was: the detectors, and the screening of everything
  the author returns and everything published (PEX-REQ-002); the
  disclosure's words (PEX-REQ-004, D11); the declared provider as the
  only destination (SEC-2); the coach and the escalation on `source/`
  only.
- What changes beside the specification: RFC6-27's limb "nothing
  derived from excluded content appears" no longer holds for an author
  given the view, since saying what an excluded file does is the point
  of the view. `CONTRACT-COVERAGE.md` splits that row. It stays covered
  for every other session, and is N/A, flagged for review, for that
  author, on D11's rule that what the authoring session writes back is
  bound as SEC-5 binds it: a secret reproduced breaks the trust floor.
- What is not decided here, and is the owner's: whether a paraphrased
  secret is an accepted residual (U-7); any change to D11 or the
  disclosure. (`syzygy-08i9` was answered by the owner on 2026-12-11,
  `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`, choosing option (c) —
  span-level redaction for source files under the declared policy, adopted
  at `polaris-explanation` 0.2.13, A-481.)

## Components and what each must not become

| Component | Owns | Must not become |
|---|---|---|
| Source preparation | The pin, screening, the admitted set, source locators | A semantic inventory required before prose can exist |
| Author | The explanation, its figures, its evidence references | A filler of metadata fields and page templates |
| Publication adapter | Safe rendering, the trusted shell, navigation, evidence routes | A rewriter of what the author claimed |
| Quality coach | Relationship coverage, reader friction, at most three repairs | An authority on truth, or a completion certificate |
| Loop controller | Bounds, candidate identity, which candidate is kept, the stop reason | An agent that debates goals each round |
| Evaluation harness | Frozen-recipe comparisons on held-out reader tasks | A second author, or a source of feedback during a held-out run |

## The artifact boundary

A candidate is:

- authored pages and local static assets, each figure with its text
  equivalent;
- one local manifest: candidate, source and recipe identity; page and asset
  paths; evidence references;
- the rendered site;
- one run record: check results, assessments, sparse coverage dispositions,
  the kept candidate, the stop reason and the usage actually counted.

Stable identities for a page, block or figure exist where a repair or an
evidence route needs to point at one. They are local to the candidate. They
are not a knowledge graph.

An assessment belongs to one rendered candidate and one inspected scope. A
change to text, source, layout or rubric ends its validity for what changed.

## Invariants the thin core keeps

1. Pinned and admitted source, with exclusions recorded.
2. Secret screening unchanged, on generated text and publication metadata as
   well as on source reads (SEC-5).
3. References resolve to admitted source; a claimed quotation matches. A
   resolving reference does not show that the interpretation is right.
4. Declared intent, observed implementation, inference and missing evidence
   stay distinguishable where the reader consumes them (VIS-2).
5. Rendering preserves meaning, qualification and source association.
6. No score offsets a trust failure; a partial inspection claims only its
   scope.
7. A new source commit is a new candidate lineage.

## The quality vector

Six dimensions, each an integer 0 to 4 with written anchors, or `null` with
a reason (`unobserved` or `not-applicable`): orientation; explanation and
useful depth; information structure; navigation and evidence access; visual
explanation; accessible use. There is no weighted total. Deleting a required
explanation or figure never turns its dimension into not-applicable.

## Pilot settings, to be measured, not defended

| Setting | Starting value |
|---|---|
| Repair rounds | zero by default, at most two with an explicitly selected recipe |
| Repairs handed to the author | at most three per round |
| Escalation | at most one, for a named question, inside the same budget |
| Coach intake | about 8,000 text tokens and three viewport captures |
| Coach response | about 1,500 output tokens |
| Budget target | whole procedure within 1.5 times a paired plain session |

The capture count limits one assessment packet. It is not a limit on how
many figures an explanation may have, and it does not shrink the set of
relationships that need one.

## Decided

- **Publication contract.** The author writes static HTML, CSS and SVG. The
  adapter admits them through an inert allow-list written and tested for
  this capability. A first-generation module may be recovered from the tag
  for that purpose by a task that names it.
- **Screening and pinning.** The requirements are restated in the new
  specification. The core screens with detectors it is handed and names
  none itself. The command hands it the detector set the repository
  already maintains, through the entry
  `@syzygy/three-surface-poc-core/screening` and nothing else of that
  package, so there is one detector set and no copy to fall behind. No
  detector is recovered from the tag, and none is weakened (SEC-5). A run
  with no detector set does not start (PEX-REQ-002).
- **First subject.** One mechanism of one small public repository, shown
  with a static figure, prose, a text equivalent and evidence routes; then
  the connected whole-project account.
- **Milestones.** One mechanism end to end; calibrate one coach; paired
  unrepaired and looped drafts; reader confirmation; an unfamiliar
  repository and a source-change regeneration.

## Open, and whose it is

Nothing in this table blocks a builder. The one owner question, Q-1,
is answered: an author session may read unscreened source
(`OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`). Since 0.2.10 this
version uses the answer: an author attempt reads the pinned commit's
tracked files unscreened ("The author's view" above). The disclosure of
PEX-REQ-004 and the screening of what is kept or published stay.

| Question | Whose |
|---|---|
| Q-1: whether the D11 exception covers this capability's author session | The owner (secrets class); answered yes on 2026-12-08 |
| Which model is a good enough coach at what cost | Agents; settled by a calibration set |
| Whether guided steps beat a static figure for a given mechanism | Agents; one information-matched ablation when a decision needs it |
| Where the governed-project (three-state) account reads its declared intent | Agents; settled for 0.2.0: the admitted set only (PEX-REQ-033, NG-12) |
| Whether the Three-Surface POC's own intent surface is rebuilt on this capability | Agents, later; out of scope here |
| Any change to the D11 exception or to what leaves the machine | The owner (classes 2 and 4) |

## Not established

[Unknown] Which coach model is calibrated; the real cost ratio in currency;
whether the loop improves reader outcomes; whether the recipe transfers
beyond repositories already studied; the accessibility of any generated
site.
