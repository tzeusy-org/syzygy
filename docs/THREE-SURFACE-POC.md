# Three-Surface POC

This is a local, non-release product experiment against one explicit Butlers
checkout. It does not adopt intent, write implementation code, execute Butlers
code, deploy anything, or claim conformance.

## Start from a fresh Syzygy checkout

One command, run from the Syzygy repository root, builds the bounded POC and
serves it on loopback:

```sh
npm ci && npm run poc -- --repo /home/tze/GitHub/butlers
```

- **Binding:** only `127.0.0.1`.
- **Printed:** the human URL, authenticated machine endpoint, observed Butlers
  revision, and the machine credential file's location.
  - It never prints the credential value.
- **Options:** `--port 0` for an ephemeral port; `--state-dir <path>` for an
  explicit local credential directory.

## Check a fresh checkout end to end

```sh
npm run poc:fresh-checkout-demo -- --repo /home/tze/GitHub/butlers
```

It clones Syzygy at the current head, installs, builds and tests, serves the
POC on a private daemon, probes every human and machine route, checks
PWB-REQ-020 parity and a browser pass, and writes a JSON record under
`.syzygy/local/evidence/`. Save any existing same-day record first.
The command overwrites the file for the selected date.

- **Green** means the command exited 0: every invariant in
  `fresh-checkout-verdict.ts` held, and the record lists none as failed.
- It is mechanical readiness only. It is not an owner walkthrough verdict, a
  PWB-REQ-021 run record (`no-run-record` is the expected pre-walk state), or
  a claim about Butlers beyond the one observed revision the record names.

## Restart one local POC listener

`poc:restart` replaces exactly one verified listener with one identical
successor, and refuses anything it cannot verify. It applies to a POC started
from this checkout with an explicit, nonzero `--port` and `--state-dir`; run it
from the same Syzygy checkout:

```sh
npm run poc:restart -- --port <that-poc-port>
```

```mermaid
flowchart TD
  S["poc:restart"] --> A
  A["Find exactly one listener<br/>on 127.0.0.1 at the port"] --> B["Verify: this checkout's built POC,<br/>original repository, state directory,<br/>port and arguments"]
  B --> C["Re-check the same<br/>process generation"]
  C --> D["Send one SIGTERM"]
  D --> E["Wait for the socket to close<br/>(bounded timeout)"]
  E --> F["Start one successor with identical<br/>arguments and state directory"]
  F --> G["Verify successor and<br/>unchanged credential bytes"]
  A -. "absent, multiple, changed<br/>or unidentifiable" .-> R["Refusal:<br/>state directory preserved"]
  B -. "unreadable or incomplete identity" .-> R
  E -. "timeout" .-> R
  F -. "failed successor" .-> R
  S -. "simultaneous restart attempt<br/>or stale restart lock" .-> R
```

**Sequence.**

- Finds exactly one listener on `127.0.0.1` at that port.
- Verifies that its process is this checkout's built POC with the original
  repository, state directory, port and arguments.
- Checks the same process generation again before signaling.
- Sends one SIGTERM and waits for the socket to close.
- Starts one successor with the identical arguments and state directory.
- Verifies the successor and unchanged credential bytes.

**Limits.**

- This local operator command requires Linux `ss` and `/proc` process
  metadata.
- It does not use SIGKILL, a pidfile, an automatic retry, or a Butlers write.
- Use `--timeout-ms <100..30000>` for a bounded wait other than the 10-second
  default.
- The system tests exercise only private fixture listeners and disposable
  state directories.

**Refusals.** An absent, multiple, changed or unidentifiable listener, a
timeout, a failed successor, or a simultaneous restart attempt is a refusal.

- The state directory is preserved; inspect the named failure before a
  further attempt.
- An unreadable or incomplete identity before SIGTERM is refused.
- After SIGTERM, a brief loss or incompleteness of process identity while the
  old socket closes is treated as unknown ownership.
  - The command waits for verified socket absence or the bounded timeout.
  - It never starts the successor merely because the identity could not be
    read.
- A stale restart lock in the OS temporary directory is intentionally
  fail-closed and requires operator inspection before removal.

**Diagnostics.** Each non-2xx daemon response writes one structured JSONL
diagnostic to local stderr.

- The line contains only its status, registered route or unmatched path
  length, closed reason and safe response-limit fields.
- It never includes a credential, request content or handler exception text.
- Human pages expose a compact evaluation and breach line below the header.
  It is an execution disclosure, not a health verdict or a new machine status
  route.
- Below it, one resource entry (`syzygy-u05.3`) gives the resource ledger's
  headroom against all seven declared limits (observed, declared, left) and
  its cost record (bodies read, bytes, parse passes, worst-source passes).
  The machine body carries the same tuples as `resourceHeadroom`, one id per
  tuple; the two channels are compared tuple by tuple. A value the ledger
  did not observe reads Unknown with its reason, never zero: the two response
  ceilings are enforced per response outside the ledger, and an evaluation
  whose project shape was not observed ran no ledger at all. The block holds
  no capture instant, so the response identity's content key covers it.

## Evidence and re-observation

Each evaluation discloses its pinned revision, observation instant and a
currency probe against the current Git head (a disclosure, not a freshness
value); a new evaluation happens only on an explicit re-observe request.

**Evidence block.** Authenticated machine responses carry an additive evidence
block per evaluation.

- Contents:
  - the pinned revision and committer instant;
  - the observation instant;
  - a currency probe comparing the pinned revision with the current Git head.
- Currency bounds remain empty until their separately gated owner act.
- The Polaris opening band presents the same probe identity and changed/added
  counts; the probe is a disclosure, not a project claim or freshness value.

**Re-observation.** The daemon does not poll or advance its observation from
the wall clock.

- To capture a new identified evaluation, POST to `/polaris/reobserve` from
  the same-origin human surface (or its tailnet-mounted path).
- Or start the daemon with `--watch`: each Enter pressed on its console
  re-observes once, and nothing else does. Closing the console's input
  (Ctrl-D) leaves watch mode; the daemon keeps serving.
- Concurrent requests single-flight, whether from the browser or the console.
- A failed re-observation leaves the prior complete model served.
- A successful POC scheduler create-or-reuse action rebuilds the served
  model as a new named evaluation: the same repository revision, a fresh
  observation instant and currency probe, superseding the evaluation before
  it. A failed rebuild swaps nothing. The action is presently foreclosed;
  see the walkthrough's commission route.

**Named re-evaluation result** (`syzygy-u05.2`). Each re-observation returns a
result that names:

- its own evaluation identity: the snapshot plus the observation instant, so
  an unchanged repository re-observed still yields a new identity;
- the identity it supersedes, which is never rewritten;
- three clock readings, each marked moved, unchanged or movement Unknown:
  the observed repository's Git HEAD, its working-tree digest, and the Beads
  Dolt revision the evaluation's own work-item observation already read
  (nothing is queried for it; a run without work items shows Unknown);
- two staleness limbs, kept apart: the observed-project limb (sources changed
  and added between the superseded and the new revision, from revision
  metadata only) and the observatory limb (Syzygy commits since the revision
  this daemon was started from). An unreadable count is Unknown, never zero.

The result page and the `--watch` console print all of them. Every human page
carries one more line below the evaluation and breach line, naming the
observed-project limb, the observatory limb and the Dolt clock separately for
the latest re-evaluation. These are presentation lines and have no machine
counterpart: the re-observe action's parity family declares an empty machine
denominator. Superseded evaluations are named but not retained; retention
waits for `syzygy-dov.28`.

**Post-commit hook: not lawful today.** A Butlers post-commit hook that calls
the loopback re-observe route would re-observe without an owner's request in
the moment. It needs two things that are not in force:

- installing it is a write into the Butlers repository, which needs its own
  owner act;
- a hook as a trigger needs doctrine amendment D7 (a candidate packet, owner
  question P-101, binding nothing) plus a companion amendment to RFC2-19
  ("The loop is human-triggered … never autonomously on merge events"). P-69
  allows human-triggered re-observation only.

No hook script ships with Syzygy, and none is to be installed until those
acts exist.

## First-slice walkthrough

The walkthrough crosses three surfaces over one shared model: Polaris for
desired state, Trajectory for execution state, Orrery for observed state.

**Surface headers.**

- The three surface headers identify those distinct planes.
- The home panels and each page's separate surface-state legend derive those
  names from the shared model.
- They are not Observed/Unknown evidence labels or a claim that work
  completion verifies intent.

**Cross-surface links.** They connect the two Polaris region counts, its nine
reality-band entities, Trajectory's governing-intent preview, and Orrery's
mapped capability to their existing human targets. The Orrery spatial block
keeps its exact-table link as well.

- Links use native anchors and the current direct or tailnet mount.
- If the same evaluation lacks a target, the renderer shows an unavailable
  disclosure without an href.
- The served-page test checks the complete 13-link fixture population and
  fetches every target in both forms, including the Orrery link created after
  its local script runs.

**Trajectory selection.** With no parameters, Trajectory opens the first
page of non-closed work items grouped by parent. Each page holds up to 250
positions. One item can occupy several positions and counts once in the
rendered item total. The machine response carries the complete observed
population in `workItems.items` and the same first page in
`trajectory.rendered` and `trajectory.grouping`.

The **Recent work** link opens `?selection=recent`, a status board of up to 200 most recently updated
non-closed items plus up to 50 most recently closed items. It ranks recorded
timestamps as instants, puts missing, invalid or timezone-less times last,
breaks timestamp ties by ascending item id, and orders cards by ascending id
within each status column. Accepted times have a valid Gregorian date,
`T`-separated hours/minutes/seconds, optional one-to-nine fractional digits,
and an explicit `Z` or numeric `±HH:MM` offset. The page states the selection
rule and its rendered, excluded and full observed counts. A demonstrated
item outside the displayed selection gets a callout. The response ceilings
apply to each encoded page. Retrieve the historical recency size comparison with
`git show evidence-archive/2026-12:docs/evidence/syzygy-blbu-trajectory-selection-2026-10-20.json`.

**Trajectory views.** Every served item is reachable (`syzygy-t3jk.18`,
POC-REQ-042). `GET /trajectory` (and its tailnet mount) takes a closed
parameter set with `status` (one of the seven tracker statuses),
`governing-intent=unknown`, `group=parent`, `selection=recent`, `changed`
(day, week or since-last) and `page` (a positive integer). An ungrouped
filter or all-items page renders matching items in ascending id, 250 per
page. Its scope statement names the page, the page count and the matching
count. Rendered plus excluded equals the total. `changed` selects the answer
window and keeps the selection. Recent work accepts `changed` and optional
`page=1`. Another name, a repeated name, a value outside its set, an
incompatible parameter combination, a page that is not a positive integer
or a page past the last is refused with
HTTP 400 and a JSON body naming the parameter, the reason and the allowed
set. Every page carries real links to the default outline, recent work,
every item by id, each status and the governing-intent Unknown with their whole-population
counts, and the previous and next page. The machine answer takes no
parameter. `trajectory.narrowing` declares the selection, parameters,
recency limits, page size and ordering so a checker can recompute any page
from `workItems.items` and `trajectory.outline`. When the
work-item population is Unknown, a well-formed view renders the Unknown
board.

**Grouped by parent.** The default and `group=parent` (POC-REQ-042) group
the non-closed items, or the items of a `status` named, by the parents their
`parent-child` rows give, read by the same dependency read as eligibility.
An item sits under each served parent it has, so the 250-per-page count is of
positions and the page states their total. Items whose parent row names an
external item, a wisp or another prefix sit under "Parent outside this
tracker", which counts and never names that parent; items whose in-prefix
parent is not served sit under "Parent not served"; items with no parent row
sit under "No parent recorded"; and when the dependency read is Unknown every
item sits under one "Parent Unknown" group with its reason. Each parent's
heading shows its tracker status as recorded, links to its card and to the
groups it sits under, states its count and its count on the page, and marks a
group split across pages at both ends. A parent-child cycle is stated once,
with its members, in its first member's group; the other members' groups
link there, and the cycle is not followed. A parent row with no target counts
as outside this tracker. No heading says a parent is complete or how far
along it is. The machine answer carries the parent facts once, as
`trajectory.outline`, so a checker can reproduce the grouping on any page.

**Trajectory eligibility.** On the status board, each work item's tracker
status sets its column. The outline displays the recorded status on each
card.
Eligibility comes from the work-item observation and one dependency metadata
read at that same Dolt commit (POC-REQ-062). The board and machine report
ready, planned, blocked, undetermined and absent values across the served
non-closed population, plus the edge population by recognized type and by
withholding reason. A read without a verified source revision leaves edge
totals Unknown. A blocked card shows its known cause and links to known
blockers' cards in the all-items view, including on other pages. The fixed
eligibility reason remains visible when a separate edge is unresolved.

Follow **Recorded prerequisites** from deferred work and **Deferred
dependents** back from each known target. Cards show up to three links per
direction and count any remainder. You can follow a link back from the
target card only when the reverse link is also among its first three.
The machine answer lists every pair at
`trajectory.eligibility.deferredLinks` when present. An unresolved edge
can leave eligibility undetermined while a known link remains visible.
Clearing a dependency alone cannot lift a deferral.

**Steps.**

1. Open the printed human URL. Polaris shows the purpose and governing intent
   for WhatsApp transport identity normalization.
2. Confirm the live-runtime relationship is visibly Unknown. Repository state
   is not deployment evidence.
3. In Trajectory, review the preview of the exact Bead the POC's
   human-triggered scheduler action would create or reuse. The installed
   contract calls Syzygy's effect on approved intent and the scheduler
   **commission** (RFC1-29). **Materialization** is the worker's subsequent
   work (VIS-5). The panel, button and route keep the bounded POC
   predecessor's materialization label until `syzygy-oj20.4`. The current
   POC action does not establish the adopted Commission-record path.
   [Commission contract](../.syzygy/governance/contracts/rfcs/RFC-0001-project-graph-identity-state-planes.md#38-proposals-exclusivity-groups-and-the-approved-plan-item)
   [VIS-5](../.syzygy/governance/doctrine/vision.md#non-negotiable-rules)
   - The packet preview always renders, read-only.
   - The write is foreclosed: the panel shows "Foreclosed by owner ruling
     P-71-Q5" with its citation
     (`.syzygy/governance/decisions/POLARIS-PURSUIT-OWNER-RULINGS-P68-P83-DECISION.md`),
     and the "Materialize this work item" button is disabled.
   - A direct POST to the action is refused with HTTP 403; Beads is not run
     and nothing is written to the configured Butlers repository.
   - The P-71-Q5 record preserves the owner’s foreclosure of this bounded
     path. Any later change to the path follows VIS-4 and the applicable
     authority and registry rules.
4. Trajectory opens with five answers, before the scope statement and the
   board, each counted over every served work item rather than the board's
   selection (`trajectory.answers` on the machine answer):
   - what remains: the served count for each tracker status (the tracker's
     items only, with no check against Commission records);
   - what is running: how many items the tracker marks `in_progress`, as
     the tracker's claim, with liveness `activity-undetermined` because no
     staleness bound is declared;
   - what changed (`syzygy-t3jk.21`): the tracker's net change between two
     named Dolt revisions, read from its own history (`dolt_log` for the
     window start, `dolt_diff` over `issues` for the change, by id, status
     and diff type only). The day and week windows start at the newest
     commit at or before the observation instant less 24 hours or 7 days
     and end at the observed revision; each changed item is listed once as
     added, closed, reopened, re-stated or removed, with status-only
     updates and out-of-prefix rows counted, not listed. `?changed=week`
     (or `since-last`) picks the window; alone it keeps the default board.
     The since-last window is Unknown until a previous evaluation's
     revision is recorded, and a window the history cannot answer (no
     commit that old, a failed read, or a merge or out-of-order dates
     between the start and the observed revision) is Unknown with its
     reason, never zero;
   - what it cost covers tracker-recorded lead time for closed items, age
     at capture for open items, and weekly arrivals and closures
     (POC-REQ-045). Each measure shows its covered share and uses the same
     values in `trajectory.timeMeasures`. An unavailable measure and
     other cost dimensions, including active compute time and billed cost,
     show Unknown with a reason and route.
     [Elapsed-time requirement](../openspec/specs/three-surface-poc-experience/spec.md#requirement-poc-req-045--trajectory-measures-elapsed-time-over-every-served-item).
   - verified against intent: three separate counts, never added together.
     They are the items with no traceable warrant; work observed on
     the default branch, each with reconciliation evidence absent; and
     orphaned work, which is not checked, so its count is Unknown.

   When work items are not observed, all five still render, each Unknown.

   [Observed] This POC preserves the absent-bound rendering documented in
   the frozen contract coverage map. The map's “effective owner act”
   wording at line 246 and “effective state-(1) or state-(2) owner act”
   wording at line 461 are superseded by the effective-adoption rule in
   RFC4-23(2) and RFC8-16, which use RFC3-16(a) for applicability and
   RFC3-16(c) for provenance. Line 245 still describes the absent-bound
   case. `syzygy-oj20.4` carries the successor requirements and mappings
   under CC-IMPACT-6, including normalized liveness, the pinned fleet-day
   account, and V0 capture and display from joined execution facts.
   The POC measures cover the served tracker population. [Unknown] The
   successor joins, retained-input coverage and displayed answers require
   their own evidence.
   [Frozen coverage map, lines 245–246](../openspec/specs/three-surface-poc-experience/CONTRACT-COVERAGE.md#L245-L246)
   [Frozen coverage map, line 461](../openspec/specs/three-surface-poc-experience/CONTRACT-COVERAGE.md#L461)
   [Effective liveness rule](../.syzygy/governance/contracts/rfcs/RFC-0008/state-vocabulary-and-cost.md#36-activity-and-liveness)
   [Readiness repair impact](launch-gate/trajectory/READINESS-REPAIR-IMPACT.md#affected-or-previously-lagging).

   The machine answer also joins each served work item to the observed
   repository's commits that name it (`commitJoins`, POC-REQ-064,
   `syzygy-t3jk.25`): one bounded `git log` (5,000 commits) from the
   observed revision, keeping a commit when a subject token equals an item
   identifier exactly. Only each commit's hash and instant are kept, never
   its subject; the join is labelled `naming-convention`,
   `reduced-fidelity`, and is Unknown with its reason when the history
   cannot be read. The page renders it as closed landings
   (POC-REQ-065, `syzygy-t3jk.26`): the remains answer counts the closed
   items merged by naming convention apart from those no commit names, and
   each card shows a closed item's landing ("Merged (by naming convention,
   reduced fidelity)", or, in the Unknown encoding, "Landing: Unknown, no
   commit names it", past the bound "... no commit among the newest N read
   names it") and up to three naming commits by short hash and instant. While the join is Unknown, every closed card reads
   "Landing: Unknown", linked to its reason and route.

   The board then shows two separately honest fields for a work item, not
   one:
   - the worker-change observer's state, saying only what git showed on the
     bounded seam: "External worker: No commit observed", "Commit observed,
     not on the default branch" or "Commit on the default branch";
   - its independent Bead status, in a column whose heading never uses a
     word for done: closed items sit under "Closed" and claimed items under
     "Claimed". One notice above the board says how many rendered
     items are closed and that closed is not verified: verification is
     Unknown for each of them (`trajectory-closure-notice`).
   - Each card shows the item's own facts as text (identifier, title,
     tracker status, priority, and its created, updated and closed
     instants) and one short mark per Unknown: governing intent,
     verification, and the title when it is withheld. A title is shown only
     when the work-item-title policy admits it (POC-REQ-063: the secret
     detectors and the active-content scan, unchanged); a withheld title is
     never served, and the board's titles notice states the policy, the
     admitted count and, when any are withheld, how many and why. Every
     list that names a served item (the outline's parent headings, what a
     parent sits under, a parent-child cycle's notes, a card's blockers,
     the what-changed list) shows its identifier with the same screened
     title, clipped to 60 UTF-16 code units (59 before a surrogate pair)
     with an ellipsis; the card keeps the whole title. Each mark
     keeps the Unknown encoding and its reason and
     links to the board notice that states that Unknown once, with its
     count, reason and route; the verification notice gives served, inside
     and outside counts (`trajectory.verificationUnknown` on the machine
     answer). The seven columns stay one row; narrower than that, the board
     scrolls inside itself.
   - An ingested, operator-reported test-run artifact (see below) for the
     governing seam renders as "Verification: Not verified by Syzygy —
     operator-reported (report-fact): …", never as Verified (RFC5-19); absent
     one, it stays "Verification: Not verified".
5. Test-run evidence is not captured automatically.
   - Run
     `npm run poc:capture-test-artifact -- print --repo <butlers> --scope <path> --junit <file> --state-dir <dir>`,
     run the pytest command it prints yourself, then hand the JUnit file
     back with its `ingest` step (see "Capturing test-run evidence" below).
   - Trajectory and the machine endpoint then reflect it.
6. In Orrery, follow the selected capability to its intent, manually mapped
   code region, and test definition.
   - The rest of Butlers code remains visible as an Unknown region.
   - Orrery's spatial city view is the one surface with real client-side
     rendering (an inline, self-served script, no build step or CDN).
   - Without JavaScript it falls back to the same facts in exact tables.
7. Query authenticated `GET /api/poc` using the credential at the printed path.
   The JSON entity and relationship facts are the same objects rendered by the
   human page.

## Capturing test-run evidence

Test-run capture is a separate, manually invoked step, and Syzygy never runs
the observed test suite itself — neither the daemon nor this tool (SEC-3,
RFC5-18; owner direction `REDIS-LOCAL-AGENT-SITTING-2026-10-07` item 4,
`syzygy-4mbu`). The tool prints the command; you run it; the tool ingests
the result:

```sh
npm run poc:capture-test-artifact -- print \
  --repo /home/tze/GitHub/butlers \
  --scope <path-under-test> \
  --junit <file> --state-dir <dir> [--python <bin>]
```

- **Who runs it:** the owner or a human operator. An agent session must not
  run the printed test command unless the owner has recorded a SEC-3 choice
  for that run; the printed text says so.
- **What it prints:** the `git rev-parse HEAD` to note the commit, the exact
  focused pytest command to run in your own shell (Butlers needs its own
  `.venv/bin/python`), and the `ingest` command to run afterwards with that
  commit and the exit status. `print` starts no process.
- **What it ingests:** only the JUnit file you hand back, which must be a
  regular file (no symlink, FIFO or device) of at most 4 MiB. It stores the
  command, the exit status you report, the ingest time, the commit, the
  scope, the SHA-256 of the file's bytes (what `sha256sum` prints) and a
  safe summary, marked `operator-reported`, never raw test output. Its one
  process is `git rev-parse HEAD`. It refuses if the checkout has moved from
  the commit you report, if the exit status is not 0–255, if any count in
  the file is not a non-negative integer or any attribute on the root tag is
  repeated, or if you report 0 beside failing tests or beside zero tests.
- **What it does not check:** that the tests ran at all, or at that commit,
  or with that exit status — those are your report. It sees only that HEAD
  is the reported commit when it ingests the file, so a checkout switched
  away and back in between, or uncommitted changes in the working tree, go
  undetected.
- **How an ingested run renders:** never as `Verified`. RFC5-19 caps an
  artifact of unverifiable origin at `report-fact` ("however retained,
  well-formed, and revision-bound it is. Reading is free; being believed is
  not."), so Trajectory shows "Verification: Not verified by Syzygy —
  operator-reported (report-fact): <summary>" in the declared Unknown
  encoding, with what Syzygy observed and what it did not. It shows that
  only when all three hold:
  - the reported commit exactly matches the git-observed worker-change commit
    for the same seam;
  - the reported exit status is 0;
  - the ingest time is neither after the evaluation nor earlier than the
    commit itself. Passing this says nothing about when the tests ran.
  Otherwise it stays "Verification: Not verified" with the reason.
- **Machine reason for a reported run:** `execution-blocked` (RFC2-24 #12),
  not `missing-evidence`. The evidence is present but not believed, and
  what would make it count is a run Syzygy launches under an approved
  execution profile (RFC5-18).
- **When verification renders `Verified`:** never. No record Syzygy reads
  comes from a run it launched or observed. A record with no `provenance`
  (the shape the retired spawning capture wrote, or a hand-written file)
  renders "Verification: Not verified", naming the missing provenance, even
  when it passes and binds. Ingesting a run again replaces it. So the
  2026-08-29 POC direction's demonstration item "verification against the
  named intent revision" (`THREE-SURFACE-POC-MODE-DIRECTION.md`) now renders
  Unknown: `execution-blocked` for a matching operator-reported run, and
  "Not verified" with its own reason for an absent, unmarked or mismatched
  record. It cannot render Verified until an
  execution profile lets Syzygy launch the run itself: RFC5-18 keeps an
  unlaunched run's claims Unknown, and RFC5-19 caps an operator-reported
  result at `report-fact`. No spec requirement obliges a Verified state
  (POC-REQ-043 is a prohibition), so this is a fail-closed narrowing.
- **Scope:** the worker-change seam (`whatsapp_user_client.py`) — a different
  code path than the identity normalization capability Polaris and Orrery
  describe.

## Deliberately absent in this slice

These absences are product facts, not setup failures. They remain Unknown
until a later bounded POC item produces the corresponding authoritative
record.

- No worker is dispatched and no implementation code is changed by Syzygy.
- No deployment or live-runtime observation is supplied.
- No broad code inventory or generalized spatial layout is computed — Orrery's
  city view is deterministic over observed structure and declared mappings
  only, and unmapped code stays visibly Unknown.
- Test-run capture is a separate, manually invoked step, never automatic.
