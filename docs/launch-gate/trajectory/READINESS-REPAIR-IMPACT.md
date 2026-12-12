# Trajectory readiness repair impact

[Observed] The protected repair base is
`7ad2b3e2ec0461bcdf2bcc256cbcdbccde0047a7`, which includes the
protected assessment archive at `5c79c68e4d797851cd2c020863ff0bda1e77e90b`.
The assessment subject
`022ba094bc557cb99ebbc20a11ec3f41594b703a` retained **NOT READY** after
the separate B4/P4 correction. This record supplies the author’s CC-REV
and CC-IMPACT dispositions for `syzygy-oj20.7`. The fresh normative
review and the independent full launch-gate administration have separate
subjects and outcomes. [Remediation](REMEDIATION-2026-12-06.md).

## Semantic decisions and authority

| Finding | Decision and governing dependency | Preserved case |
|---|---|---|
| E2, E3 R1 | RFC8-20 distinguishes reproducible V0 capture of identified adapter facts from display of running and supported independent measures. RFC4-19 owns the envelope of any admissible Execution Record. RFC4-28 lists derivable work transitions, VCS/hosting joins, retained reports, lead time and approximate run boundaries. V0 display uses captured facts and keeps their fidelity. G4 accepts capture and display with separate evidence. | V1 structured post-hoc telemetry uses captured Execution Records. RFC4-29 enrichment remains optional. Unsupported data has a reason and route. Run boundaries do not establish active compute time. Partial measures disclose coverage under RFC8-19. |
| E2, E3 R2 | RFC8-2(c) requires a past-window account “at the fidelity the preserved records support.” The first V0 specification covers the selected Butlers project and tracker over the 24 hours ending at the answering evaluation. RFC8-23 says the fleet-day account “pins it, always visible and never filtered out.” That rule governs this account in both channels. | Doctrine’s v1.md “The V0/V1 gap boundary” says V0 surfaces “absence” and V1 “computes gaps.” The V1 “Fleet account” stage test still requires the actual linked fleet account an owner can explain without reading raw diffs. Its prerequisite is captured, attributable records across the fleet window. The selected-project V0 increment supplies neither that V1 evidence nor a computed verdict. |
| E3 R3 | An effective bound and a claim with no admissible signal at an identified instant derive `activity-undetermined` with a distinct state-local reason. RFC8-13 and RFC8-16 use the same branch and preserve the scheduler claim. | RFC8-12 still has thirteen values. The no-effective-bound arm preserves its resolution route. An observed expired signal remains `stale-or-dead` with its actual instant. Progress belongs to the answering evaluation. |
| B2, B4 | G3 stops when G2 is rejected or its evidence is absent. Name the unmet V0 work-axis propagation proof and resume on the ordinary Butlers dispatch plus matching Commission record, pinned adopted revision and identified work item after G2 acceptance. RFC1-29 and RFC8-23 govern partial commission evidence and adjudication. | G1 can be accepted as an honest read baseline. G4 keeps separate evidence. A surviving goal supplies no evidence of G3 passage. |
| C1, C3, C4, D3, D4, F4 | RFC4-23(2) owns the effective staleness declaration RFC8-16 consumes. An effective adoption under RFC3-16(a) determines whether the bound can be used, and RFC3-16(c) determines its provenance. RFC8-32 applies the same predicate to a reviewed N/A with its narrower coverage purpose. The charter and default routes use the VIS-4 allocation and distinguish commission from the worker’s materialization. | Missing adoption still leaves the bound ineffective and an N/A unmapped and Unknown. An adoption provides authority over a declaration, while the worker signal provides liveness evidence. Historical owner decisions retain their scopes and provenance. The POC scheduler action remains foreclosed. |
| P4 placement | The charter sequences deferred streaming, intervention and control after structured post-hoc telemetry. This is the entry criterion from RFC-0008 state and cost §7 and SDR-5, carrying out Vision’s live fleet observability roadmap obligation. | Uncaptured output contributes no Observed status. A durable, identified capture can supply evidence within its existing authority and fidelity. The correction’s P4 verdict remains Met for its historical subject. |

[Inferred] These are agent-class contract and charter choices under VIS-4.
They add no doctrine rule, authority to write into an unowned repository,
secret exception, exposure, deployment, release or multi-user support.
RFC8-32 continues to require an adopted OpenSpec or effective reviewed
coverage judgment before scheduling observable Trajectory implementation.
The first Trajectory specification remains gated.

[Observed] The parameter change is confined to the explanatory
instrument-choice paragraph and the immediately following history note.
The pinned th-projects instrument digest, parameter table, near misses,
E4 candidates and P1–P7 question text carry forward byte-for-byte. The
original parameter bytes, raw assessments, correction and trend remain
the evidence for the first two runs. [Current parameters](PARAMETERS.md).

## CC-IMPACT population and method

[Observed] At the repair base, the tracked OpenSpec population is
109 `spec.md` files with 270 requirement-block occurrences. The nine
`specs/` files contain 138 occurrences and the 100 `proposed/` files
contain 132. Git’s path inventory and heading search agreed with a
separate path-by-path Python line count. The reconciliation census uses
two composition parsers over current adoptions, including overlays.

| Effective family | Requirement identities | Scenarios |
|---|---:|---:|
| Capability 1 | 42 | 57 |
| Three-Surface POC | 32 | 61 |
| Project-wide Butlers Polaris | 17 | 63 |
| Polaris manifesto generator | 41 | 940 |
| Total | 132 | 1,121 |

[Observed] The author swept requirement warrants and inline text for
RFC4-23 and RFC8-2/13/16/20/32, then searched the requirement bodies for
liveness, past-window accounting, retained execution evidence and
coverage-judgment vocabulary. Thirty-nine physical requirement blocks
matched one or more of the broader lexical patterns. The independent
reviewer's narrower exact-clause sweep found six blocks across the POC
and Polaris base specifications. These sweeps use the physical
population above. The adopted POC coverage and the existing A-401–A-406
impact record supply additional indirect routes
for governing intent, parity, POC predecessor scope and the RFC8-23 pin.
Opening the actual requirement text and governing delta classified each
candidate by the behavior it consumes. Evidence documents, historical
duplicates and candidate overlays supplied discovery routes.

Run the following recipe from the repository root. It lists the lexical
matches and marks the exact-clause subset from the protected parent.

```python
import re
import subprocess

base = "7ad2b3e2ec0461bcdf2bcc256cbcdbccde0047a7"
exact = r"\b(?:RFC4-23|RFC8-(?:2|13|16|20|32))\b"
terms = (
    exact,
    r"worker liveness|staleness bound|activity-undetermined|stale-or-dead|qualifying (?:branch-tip|worker signal)|no[- ]signal|progress signal",
    r"fleet[- ]day|fleet account|past window|unknown.provenance|tracker.{0,45}(?:day|window)|retention.{0,20}(?:window|horizon)",
    r"execution records?|post-hoc.{0,25}telemetry|\btelemetry\b|active compute time|\blead time\b|structured post-hoc",
    r"reviewed N/A|unmapped.{0,25}(?:consequence|unknown)|no.{0,15}requirement.{0,20}mapped",
)

def git(*args):
    return subprocess.check_output(["git", *args])

paths = [path.decode() for path in
         git("ls-tree", "-r", "-z", "--name-only", base, "--", "openspec").split(b"\0")
         if path.endswith(b"/spec.md")]
total = broad_count = exact_count = 0
for path in paths:
    source = git("show", f"{base}:{path}").decode()
    blocks = re.split(r"^### Requirement:\s*", source, flags=re.M)[1:]
    total += len(blocks)
    for block in blocks:
        if any(re.search(term, block, re.I) for term in terms):
            broad_count += 1
            narrow_match = bool(re.search(exact, block, re.I))
            exact_count += narrow_match
            print("exact" if narrow_match else "broader only", path, block.splitlines()[0])
print(len(paths), "files,", total, "blocks,", broad_count, "broader matches,", exact_count, "exact matches")
```

### Affected or previously lagging

| Requirement or route | Reliance and disposition |
|---|---|
| POC-REQ-044 | The five-answer behavior consumes RFC8-2 and RFC8-16. The bounded contract includes selected-tracker history, absent-bound claim rendering, separately qualified warrant evidence and an Unknown cost answer for dimensions outside POC-REQ-045. The successor adds the bounded joined account, captured-fact display and additional liveness cases. The existing answers remain valid over their served population. `syzygy-oj20.4` carries the successor requirements and mapping under CC-IMPACT-6. |
| POC-REQ-045 | The elapsed-time region consumes tracker instants and observation capture from POC-REQ-041/044. It reports independent lead time, age, arrivals and closures with source, coverage and parity in `trajectory.timeMeasures` under RFC8-18/19. Other cost dimensions stay Unknown. The supported independent measures carry forward under RFC8-20 and G4. The successor still needs evidence of reproducible capture, wider joins and independent display at the selected account window’s actual coverage. `syzygy-oj20.4` carries this requirement and mapping gap under CC-IMPACT-6. |
| Three-Surface POC contract coverage | The frozen map's line 245 absent-bound result remains applicable. The “effective owner act” wording at line 246 and “effective state-(1) or state-(2) owner act” at line 461 are superseded for this predicate by RFC4-23(2) and RFC8-16, which consume RFC3-16(a)/(c). The map records predecessor coverage and preserves those bytes and their provenance. The [current POC walkthrough](../../THREE-SURFACE-POC.md#first-slice-walkthrough) marks the two authority statements. `syzygy-oj20.4` carries the successor requirement and coverage-map gap under CC-IMPACT-6. [Frozen map, lines 245–246](../../../openspec/changes/three-surface-poc-experience/CONTRACT-COVERAGE.md#L245-L246) [Frozen map, line 461](../../../openspec/changes/three-surface-poc-experience/CONTRACT-COVERAGE.md#L461). |
| POC-REQ-014, POC-REQ-042 | Their ordinary board and served-set governing-intent disclosures consume RFC8-23. The POC count and filter remain valid for that board. The bounded fleet-day account needs a separately pinned provenance population and its own parity proof. This is the previously recorded CC-IMPACT-6 route to `syzygy-oj20.4`. |
| REQ-polaris-generation-028 | The effective requirement expressly depends on RFC4-23 and RFC8-13/16 for its live work projection. Its refusal scenario is conditional on “no accepted predicate.” That condition ceases to apply for an effective bound with no admissible timed signal, for which the installed predicate preserves the tracker claim and derives `activity-undetermined` with its missing-signal reason and route. The general refusal before commission, scheduler or provider effects still applies when the selected profile lacks an effective mapping or implemented support. Phase A stays fixture-backed and carries no live work-state consumer or effect. Implementation support remains Unknown. [Requirement and conditional scenario](../../../openspec/changes/archive/polaris-v1/polaris-manifesto-generation/specs/polaris-generation/spec.md#L1596-L1615). |
| Polaris generator frozen companions | `WORK-STATE-CONTRACT.md` lines 71–78 assert no accepted fallback and refusal on that basis. `CAPABILITY-COVERAGE.md` lines 48–52 assert the case is explicitly unresolved. Both statements are superseded for the newly covered RFC8-13/16 case. `APPLICABILITY-DECISIONS.md` lines 34–40 still record a separate unperformed draft and supply no reviewed N/A. `EXECUTION-PHASES.md` lines 41–56 still govern the conditional failure to admit an unsupported selected live profile. All four exact files remain frozen under the readability successor act. The current route marks these dispositions and `syzygy-oj20.6` carries the companion reconciliation under CC-IMPACT-6. [Current OpenSpec reading route](../../../openspec/README.md) [Readability successor act](../../../.syzygy/governance/decisions/POLARIS-GENERATOR-BASE-READABILITY-SUCCESSOR-ACT.md#L36-L53). |
| REQ-polaris-generation-029 | RFC8-20 continues to govern its V1 telemetry staging. Its prohibition on V0 simulation, optional enrichment rule, reported measures and retention handling remain compatible. The existing older commission term and RFC8-23 fleet-day pin application still follow `syzygy-oj20.6`; the Trajectory charter does not settle a Polaris account’s applicability. |

### Explicitly unaffected after comparison

- [Observed] POC-REQ-043 consumes RFC8-2(b) for closure display. The delta
  only adds staged past-window obligations to limb (c). POC-REQ-062 uses
  RFC8-13 for snapshot eligibility and blockers. Its in-progress cases
  have no eligibility projection, and the liveness change creates none.
  POC-REQ-051 governs Orrery's visible Unknown regions for unmapped
  observed code and the mapped/unmapped denominator. That observed-code
  mapping consumes neither RFC8 fleet accounting nor the reviewed N/A
  rule for Trajectory consequences.
- [Observed] REQ-polaris-generation-013 consumes RFC8-2(a) and (b) for
  scheduler and work truth. The selected tracker history and cost
  coverage are outside its effect and master-copy assertions. Generator
  requirements for recovery (018), author review (019) and walkthrough
  proof (024) use capture terminology for their own artifacts, rather than
  qualifying worker progress or the Trajectory execution envelope.
- [Observed] The dossier cost, storage, CLI usage, source-window and
  trace/capture candidates matched by the sweep describe their own
  run records, source boundaries or owner-interaction evidence. The
  protected newcomer-depth successor changes reading-depth reporting and
  does not consume a changed Trajectory consequence. Their
  use of `telemetry` or `Execution Record` terminology does not introduce
  the G4 or fleet-day acceptance episode. The workspace N/A language in
  generator requirement 004 concerns a distinct portfolio applicability
  question. RFC8-32 applies to consequential Trajectory coverage under
  this contract.
- [Observed] The Capability 1 registration, source trust, observation
  and write-boundary behaviors are outside the changed consequences.
  Project-wide Butlers Polaris requirements 021/022 capture their own
  selection and walkthrough evidence. Its RFC4/RFC8 matrix rows for
  liveness, accounting and phase coverage point to excluded scope,
  with no work-state consumer in its requirement bodies. The historical
  coverage tables remain evidence for the earlier scope.
- [Observed] RFC8-23’s pin and orphan escalation text is unchanged.
  RFC8-12's explanatory mapping example now names an unadopted file.
  Its authorization rule already depended on RFC3-16(a). The
  normalized/chain separation and RFC9-32 consumer handoff continue to
  apply with the existing enum. RFC3-16’s adoption rule is
  a governing dependency for RFC4-23 and RFC8-32. This change follows
  that rule without changing it.

## Independent review disposition

[Observed] The independent review returned **REVISE** on proposed source
`6bc520320d6fd4eb5319147100c714e9e3beec58`, tree
`a53860870c1198aa83d42e17b650e5a8f0dabc89`. The verbatim review has SHA-256
`c3407a5da4311fa280ba47900cd41218ab9122ec096f3175cdd804dd414c59e4`.
[Raw normative review](../../reviews/trajectory-launch-gate/R-OJ20-7-READINESS-DELTA-RAW.md).

| Finding | Disposition in the revised proposal |
|---|---|
| 1, Polaris frozen companion statements | The current OpenSpec entrance marks the two stale statements at their exact locations and preserves the independent draft history, conditional admission guard and Unknown implementation support. The affected rows above name the same clauses and the visible CC-IMPACT-6 gap in `syzygy-oj20.6`. [Current OpenSpec reading route](../../../openspec/README.md). |
| 2, POC cost reliance and authority gap | The POC walkthrough and project status distinguish supported elapsed-time measures from unavailable costs and successor evidence. The walkthrough cites the two superseded authority statements in the frozen map. The affected rows above record POC-REQ-045's carried-forward behavior and route the successor requirement and map to `syzygy-oj20.4` under CC-IMPACT-6. The unaffected census corrects POC-REQ-051's unmapped-code reliance. [Current POC walkthrough](../../THREE-SURFACE-POC.md#first-slice-walkthrough) [Project status](../../../PROJECT-STATUS.md#next-lawful-step). |

### Undecidable or later evidence

- [Unknown] Whether any selected Polaris live profile currently implements
  the approved no-signal predicate. Settle it with an exact-profile
  execution test plus both output forms at the same named evaluation and a
  refusal case with implementation or mapping support removed. REQ-028’s
  existing fail-closed acceptance continues to govern.
- [Unknown] REQ-polaris-generation-027’s fleet-day applicability and the
  pin coverage of the REQ-029 generator work view. Settle them by
  identifying each view’s actual population and claims, then comparing
  with RFC8-23. The existing reconciliation is `syzygy-oj20.6`.
- [Unknown] Existing POC evidence does not establish the successor
  account, no-signal/expired-signal projection or G4 capture/display
  delivery. These criteria reach their acceptance through the eventual
  first specification and implementation. The protected launch gate
  judges authoring readiness separately.
- [Unknown] A6 and F1–F3 remain the open evidence questions from the
  corrected administration. The pinned next run needs an actual resource
  envelope, comparable finding/severity evidence, a corpus inventory with
  ownership and retirement, and firsthand bounded-packet comprehension
  for an applicable owner decision. Preserve the actual result for each.
- [Unknown] Fresh independent confirmation of the revised source and the
  later full launch-gate outcome on its repaired protected subject remain
  separate evidence.

[Observed] The author of this readiness repair owns this sweep. CC-IMPACT-5
calls for an independent confirmer. The coordinator owns the normative
review and adoption handoff, and the existing task owners hold
`syzygy-oj20.4` and `syzygy-oj20.6`. The adoption row names any recorded
specification lag and its revert command. No OpenSpec version changes
in this repair.
