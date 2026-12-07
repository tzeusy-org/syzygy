# Polaris explanation — evaluation protocol 1

**A procedure, not a specification, and never authority.** It says how we
find out whether the rewrite helps a reader and what it costs. It is frozen
before the first measured run: its git blob hash is written into that run's
record, and a later edit makes a new protocol number, not a new reading of
old results. The capability's behavior is specified in
`openspec/changes/polaris-explanation-rewrite/`; this page tests it.

No run has been made under this protocol. [Unknown] Every threshold below
that is not yet a number is set, and written here as protocol 2, after the
first pilot and before any confirmation run.

## The four questions, kept apart

| Question | Answered by |
|---|---|
| Does the thin generator produce a useful visual explanation at all? | The baseline comparison |
| Does the repair loop improve a given draft? | The paired comparison |
| Does a given visual form help a given mechanism? | The form ablation, only when a decision needs it |
| Does the recipe carry to a repository it was not built on? | The transfer run |

A higher score from the coach that guided the edits shows the edits
satisfied the coach. It is never reported as reader benefit.

## Arms

| Arm | Procedure |
|---|---|
| Baseline | One agent session, one prompt, a general visualization skill, the same one-commit clone. No Syzygy code. |
| Unrepaired | The capability's author, publication and checks, plus the common assessment. The author sees no findings. |
| Looped | A byte-identical copy of the Unrepaired arm's starting draft, then the bounded loop with the cheap coach and no escalation. |
| Escalated | Optional. Branches from a Looped checkpoint when a trigger written down beforehand fires; uses the same remaining repair opportunity. |

- Unrepaired and Looped share one starting draft, so a better result cannot
  be a better first draw.
- Both get the same required assessment. The assessment is charged to both
  procedure costs even when the experiment physically runs it once.
- Giving only one arm a new renderer, source packet or capability is a
  different experiment.
- Every arm reads the same admitted set. Equality is checked on the final
  admitted paths and blobs, never assumed from a shared directory, and never
  bought by weakening screening.

## Case pools

| Pool | Open to author and coach | Used for | May become |
|---|---|---|---|
| Development | Yes | Building and tuning the recipe | — |
| Coach calibration | Yes | Choosing and checking the coach | Development, never confirmation |
| Confirmation | No | Evidence of reader benefit | Development, once any of its detail reaches the loop |

- A confirmation case whose failure informed a repair is development
  evidence from then on. Re-running against an exposed key is not a fresh
  confirmation.
- A repository the recipe was redesigned around is a development subject
  even if one question about it stayed hidden. `psf/requests` and
  `redis/redis` are development subjects.
- Coach calibration includes adequate pages whose expected finding is "no
  repair", seeded defects labelled synthetic, and cases the packet cannot
  decide, whose expected finding is "unobserved".

## Reader tasks

A fresh reader gets the rendered site and one task, under a stated access
mode. The answer is graded against a key prepared from the source by a
session that never saw the generated site.

| Task | What it shows | What it does not |
|---|---|---|
| Predict the next state and say why | Mechanism understanding | Reading a label back is not reasoning |
| Say when the normal path fails or stops | Boundary reasoning | An omitted failure path makes the normal case look simple |
| Apply the mechanism to a nearby unseen input | Transfer | A renamed example is too easy |
| Follow one claim to its source and return | Evidence access | A working link can still lack context |
| Name where a given change would be made | Task routing | Listing many plausible paths earns nothing |
| Governed subjects: tell promise, observed behavior and work apart | Steering | A closed work item proves nothing |

- **Access modes are reported separately:** site only; site with its source
  links followed.
- **Prior knowledge:** for a subset fixed beforehand, a separate fresh
  reader answers with no site. A task that reader already passes is weak
  evidence.
- **Correct uncertainty scores:** where the key says the admitted evidence
  does not establish an answer, "not established, and here is what follows"
  is the right answer. It is distinguished from content the author left out
  and from an inspection that did not run.
- A model reader's grade is [Inferred]. The owner's own experience is tested
  with the owner or another person.

## What is counted

- **The unit is one generation request at a scope fixed beforehand**, with
  at most one usable artifact. Narrowing or renaming a request does not
  start a new one or refill its budget.
- **Usage:** input, output, cache-write and cache-read tokens separately;
  wall-clock; operator interventions. Currency only where it was measured,
  otherwise Unknown.
- **Everything is charged:** preparation, authoring, rendering, checks,
  assessments, repairs, retries, timed-out and abandoned calls.
- **Reported:** cost per usable artifact; the loop's extra cost over its own
  first draft; per repair round, the reader-relevant defect it closed and
  what it cost; counts of ready, plateau, budget-exhausted and blocked
  outcomes.
- **Zero usable artifacts** is reported as zero usable, the number of
  requests and the total spent. The unit cost is then undefined; it is never
  written as zero and the attempts are never left out.
- Figure count, SVG size and screenshots taken describe an inspection. They
  are not evidence of understanding.

## Replication, at pilot size

Two independent first drafts and two baseline runs per development
repository; each first draft branched into Unrepaired and Looped. Two author
runs test variation between drafts; several grades of one answer set test
variation between graders; neither is reported as the other. This is a
screening design and claims no statistical power.

## What disqualifies a candidate

Unsafe output, a fabricated source identity, a material falsehood left
unqualified, or a broken required evidence route. No score offsets one. A
property nobody inspected is Unknown: not a failure and not a pass.

## Decisions, written before the results

| Result | Action |
|---|---|
| Looped beats its own Unrepaired draft on reader tasks at acceptable extra cost | Keep the loop, provisionally |
| Coach scores rise and reader results do not | The coach is an unvalidated target: revise or simplify it |
| Unrepaired and Looped are equivalent | Prefer Unrepaired; make coaching conditional |
| Gains appear only on a recognizable subset | Trigger the loop on that subset only |
| The procedure repeatedly cannot finish in scope within its budget | It stays experimental; narrowing the scope is a new decision with the loss recorded |
| The capability matches the baseline's usefulness and adds its guarantees at defensible cost | Sufficient; strict superiority is not required |
| The baseline is more useful and the gap is not explained by noise | Stop adding; find which addition costs the reader |
| A required dimension regresses | Keep the better checkpoint; investigate that regression |
| Results split across repositories, or one grader's noise covers the gap | Report it as open |

A rubric or protocol change after an inconvenient result does not change
that result. The old result stays, with the reason for the change beside it.
