# Project status

> **As-of: 2026-11-24 (governance regime under doctrine amendment D10 stated; the tables below keep their own cited dates, and their owner acts are history since D10).** To check whether that is still true, run
> `git log -1 --date=short --format='%h %ad' PROJECT-STATUS.md`: it names the
> commit that last touched this page. **If its date is later than the As-of
> above, someone edited this page without restating this line**, and the rows
> below may be older than they look. *(Until 2026-09-06 this line read
> "As-of: 2026-09-02 (the commit introducing this revision)" and named a
> command that returns the last commit, not the first — so the line falsified
> itself four days later and said nothing about it.)* A hand-authored pointer page:
> it **must not be the sole source** for any fact it states. Each row cites
> the record that owns it, and where they disagree the record wins and this
> page is stale.
>
> This page holds **current state only**. The launch-gate review chronology
> is at `.syzygy/governance/decisions/launch-gate/HISTORY.md`; process
> lessons are at `.syzygy/governance/decisions/PROCESS-LESSONS.md`; each
> pass's reports live in the `round-*` trees. None is default reading.

Syzygy is in **bounded Three-Surface POC mode (non-release)**. Capability 1
and its local runtime are implemented; the generalized Polaris generator
specification is adopted and its implementation in progress; the Polaris
project-wide Butlers (PWB) runtime reads one content class. Since doctrine
amendment D10 (2026-11-18), agents adopt every change outside four owner
classes (next section). Each section cites the record that owns its rows.

## Governance regime (D10)

[Observed] Doctrine amendment D10 was adopted by the owner on 2026-11-18
(`decisions/GOVERNANCE-SIMPLIFICATION-D10-ACT.md`; tag
`governance-simplification-d10-adopted-2026-11-18`). VIS-4 as amended is
the rule; this section only routes to it. Doctrine amendment D11 (adopted
2026-11-21, "Adopt D11") accepts one disclosed secrets exception: a Polaris
dossier session's own raw reads may reach the run's declared provider
unscreened (`doctrine/security.md` SEC-2, SEC-5; row D11 of
`decisions/DOCTRINE-AMENDMENT-LOG.md`).

- **The owner decides four classes, and only the owner:**
  1. doctrine (`governance/doctrine/`);
  2. secrets: weakening secret detection or SEC-5's fail-closed rule, and
     running observed code outside a sandbox;
  3. writes or pushes into a repository the owner does not own, and the
     owner's list of owned repositories (`decisions/OWNED-REPOSITORIES.md`);
  4. network exposure beyond the tailnet, and any release, deployment or
     multi-user use.
- **Agents decide everything else** — specifications and versions,
  contracts, craft and specification bars, screening policy within SEC-5,
  review practice, when implementation starts — and record each adoption as
  one row in [`AGENT-ADOPTIONS.md`](.syzygy/governance/decisions/AGENT-ADOPTIONS.md).
  That log, not this page, says what agents have adopted.
- **The owner vetoes by saying so**; a veto is a revert recorded as a row.
- **Acts performed before D10 are history.** The owner acts, sign-offs and
  directions in the tables below stay in force as decided; a later change to
  what they decided is an adoption. Their digests no longer lock the files
  they bound (RFC3-16 as amended). Unperformed offerings are withdrawn
  (`contracts/candidates/governance-simplification-d10/RETIREMENTS.md` §C).
- **What still runs the old way.** [Observed] Some code still enforces gates
  D10 retired — the dossier launch consent and act readers, the PWB
  body-read authority gate. Their removal is tracked as the D10 follow-ons
  (bead `syzygy-k54o`); until each lands, the code's behaviour is what this
  page's rows describe.

## Generalized Polaris generation

The generator specification and its two amendments are adopted, and
its implementation is authorized and in progress, with no provider or effect
authority and no model yet called on the current path.

- [Observed] On 2026-09-12 the owner adopted the generator specification and
  scoped applicability judgments, and authorized its full implementation.
  - The owning records are [specification adoption](.syzygy/governance/decisions/POLARIS-GENERATOR-SPECIFICATION-ADOPTION-ACT.md),
    [applicability](.syzygy/governance/decisions/POLARIS-GENERATOR-APPLICABILITY-ACT.md)
    and [implementation authorization](.syzygy/governance/decisions/POLARIS-GENERATOR-IMPLEMENTATION-AUTHORIZATION-ACT.md).
  - These are bootstrap owner acts with A1 explicitly absent.
  - The specification file keeps its original candidate banner, while the
    proposal and design carry present-tense status since the 2026-09-29
    [readability successor](.syzygy/governance/decisions/POLARIS-GENERATOR-BASE-READABILITY-SUCCESSOR-ACT.md);
    the acts determine status.
- [Observed] The owner adopted the [project-understanding amendment](.syzygy/governance/decisions/POLARIS-UNDERSTANDING-SPECIFICATION-ADOPTION-ACT.md)
  on 2026-09-13.
  - It extends seven generator requirements and adds discovery and owner
    clarification as 030/031.
  - Read the predecessor together with
    [the adopted amendment](openspec/changes/polaris-manifesto-understanding-amendment/specs/polaris-generation/spec.md)
    and the adopted
    [non-governed narrative profile](openspec/changes/polaris-non-governed-narrative-profile/specs/polaris-generation/spec.md)
    ([adoption record](.syzygy/governance/decisions/POLARIS-NON-GOVERNED-NARRATIVE-PROFILE-ADOPTION.md)):
    the historical predecessor counterfactual (before declared-source2.0) has
    34 requirements and 249 scenarios without the signed-off
    [dossier local-agent addition](openspec/changes/polaris-dossier-local-agent-mode/specs/polaris-generation/spec.md)
    ([v1.0 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.0.md);
    [v1.1 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.1.md);
    [v1.2 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.2.md);
    [v1.3 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.3.md);
    [v1.4 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.4.md);
    [v1.5 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.5.md);
    [v1.6 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-SIGNOFF-v1.6.md)), and
    its signed-off
    [launch-consent addition](openspec/changes/polaris-dossier-launch-consent/specs/polaris-generation/spec.md)
    ([v1.0 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-SIGNOFF-v1.0.md);
    [v1.1 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-SIGNOFF-v1.1.md);
    [v1.2 sign-off](.syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-SIGNOFF-v1.2.md)),
    then the five-requirement declared-source2.0 replacement in
    [AGENT-ADOPTIONS.md](.syzygy/governance/decisions/AGENT-ADOPTIONS.md), A-4.
    [URL dossier 2.1 amendment](openspec/changes/dossier-url-declared-source-run) is agent-adopted in A-14.
    [Unknown] Live acceptance of the four-role URL workflow (D10 F3).
    [Figure homes and fit amendment 2.2](openspec/changes/dossier-figure-homes-and-fit) is agent-adopted in A-18.
    It replaces REQ-polaris-generation-034 (28 to 38 scenarios: draft schema v5 diagram homes and stored
    figure-fit advice); its implementation (syzygy-3efd.18, syzygy-3efd.20) is not yet landed.
    *(2026-11-21: the predecessor figure "333 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Derived observed facts amendment 2.3](openspec/changes/dossier-derived-observed-facts) is agent-adopted in A-19.
    It replaces REQ-polaris-generation-034 again (38 to 49 scenarios: Syzygy-computed tree facts rendered
    Observed under the currency policy it installs); its implementation (syzygy-3efd.27) is not yet landed.
    *(2026-11-21: the predecessor figure "343 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Ledger, packs and thesis amendment 2.4](openspec/changes/dossier-ledger-packs-thesis) is agent-adopted in A-20.
    It replaces REQ-polaris-generation-034 again (49 to 60 scenarios: a stored reading ledger, shape packs and
    the thesis basis); its implementation (syzygy-3efd.21, syzygy-3efd.43, syzygy-3efd.56) is not yet landed.
    *(2026-11-21: the predecessor figure "354 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Figure kinds amendment 2.5](openspec/changes/dossier-figure-kinds) is agent-adopted in A-21.
    It replaces REQ-polaris-generation-034 again (60 to 70 scenarios: sequence and swimlane figure kinds, schema v7
    and brief v12); its implementation (syzygy-3efd.30) is not yet landed.
    *(2026-11-22: the predecessor figure "365 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Declared-source reach amendment 2.6](openspec/changes/dossier-declared-source-reach) is agent-adopted in A-27.
    It replaces REQ-polaris-generation-046 (3 to 11 scenarios) and binds the screening-policy successor
    `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json`; its classifier and screen change (syzygy-3efd.24) is not
    yet landed, and until it lands the screen refuses the successor and runs stay on v1.
    *(2026-11-22: the predecessor figure "375 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Manifest recognizers amendment 2.7](openspec/changes/dossier-manifest-recognizers) is agent-adopted in A-28.
    It replaces REQ-polaris-generation-034 again (70 to 82 scenarios: declared manifest facts from five
    recognizers, stored in the draft check record as `manifestFacts`); its implementation (syzygy-3efd.25) is not yet landed.
    *(2026-11-22: the predecessor figure "383 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Spec repairs amendment 2.8](openspec/changes/dossier-spec-repairs) is agent-adopted in A-29.
    It replaces REQ-polaris-generation-034 again (82 to 87 scenarios: one check-record read bound, derived records
    naming only what the render derives, per-code-point page names, the v7 graph sentence qualified); its
    implementation (syzygy-3efd.72, .67, .68) is not yet landed.
    *(2026-11-22: the predecessor figure "395 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Computed maps amendment 2.9](openspec/changes/dossier-computed-maps) is agent-adopted in A-30.
    It replaces REQ-polaris-generation-034 again (87 to 100 scenarios: directory, unit and CI pipeline map
    pages computed at render, and figure-fit advice no draft change can clear moved to `run-advice.json`); its
    implementation (syzygy-3efd.36, .64) is not yet landed.
    *(2026-11-22: the predecessor figure "400 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Record bounds amendment 2.10](openspec/changes/dossier-record-bounds) is agent-adopted in A-31.
    It replaces REQ-polaris-generation-034 again (100 to 106 scenarios: every check record within the read bound by a
    bounded form, every check record read as a regular file within the bound, and a derived record kept but unusable told
    apart from none kept); its implementation (syzygy-3efd.73, .74) is not yet landed.
    *(2026-11-22: the predecessor figure "413 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Spec corrections amendment 2.11](openspec/changes/dossier-spec-corrections) is agent-adopted in A-36.
    It replaces REQ-polaris-generation-034 again (106 to 110 scenarios: the text corrected to the code of versions 2.9
    and 2.10 and the layouts that stack every graph of two or more layers); its two code changes (the manifest maps'
    unlisted Unknown files, a bounded record's reading difference) and the layouts (syzygy-3efd.70) are not yet landed.
    *(Stale 2026-11-22: the sentence above, "its two code changes (the manifest maps' unlisted Unknown files, a
    bounded record's reading difference) and the layouts (syzygy-3efd.70) are not yet landed", is superseded: the two
    code changes landed in PR #886, merge commit `06529d12`, and the layouts in PR #883, merge commit `f0da8139`.)*
    *(2026-11-22: the predecessor figure "419 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Coverage pre-check amendment 2.12](openspec/changes/dossier-coverage-precheck) is agent-adopted in A-40.
    It replaces REQ-polaris-generation-034 again (110 to 117 scenarios: inventory-coverage advice on check's
    report and the author's justified-omission record); its implementation (syzygy-5dhm.28) lands with it.
    *(2026-11-22: the predecessor figure "423 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Declared-source re-admission amendment 2.13](openspec/changes/dossier-declared-source-readmission) is agent-adopted in A-42.
    It replaces REQ-polaris-generation-046 again (11 to 13 scenarios) and binds the screening-policy successor
    `POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json` (44 Stage-2 entries re-admitted on a thirty-repository census);
    its code change (bind 3.0.0 for new runs) is not yet landed, and until it lands runs stay on the policy they bound.
    *(2026-12-07: stale. New runs bound 3.0.0 before 2.112; from 2.112 (A-429) they bind 5.0.0.)*
    *(2026-11-22: the predecessor figure "430 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Infrastructure recognizers amendment 2.14](openspec/changes/dossier-infrastructure-recognizers) is agent-adopted in A-46.
    It replaces REQ-polaris-generation-034 again (117 to 130 scenarios: five infrastructure recognizers, a coverage
    remainder, an infrastructure map page, the 2.10 reader rule for the draft, frozen revisions, the brief record and
    `run-advice.json`, and the bounded form's words for a draft that does not parse); its code is not yet landed.
    *(2026-11-22: the predecessor figure "432 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Index and task routes amendment 2.15](openspec/changes/dossier-index-and-task-routes) is agent-adopted in A-48.
    It replaces REQ-polaris-generation-034 again (130 to 148 scenarios: a generated index and a find-by-task
    page on every operator-agent dossier, and task routes in the draft); its implementation (syzygy-5dhm.70,
    syzygy-5dhm.71) lands with it.
    *(2026-11-22: the predecessor figure "445 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Page subsections amendment 2.16](openspec/changes/dossier-page-subsections) is agent-adopted in A-50.
    It replaces REQ-polaris-generation-034 again (148 to 158 scenarios: draft schema v8 with answer-led subsections,
    rule `one-sentence-answer`, third-level headings and an on-page contents list, brief v14, and the 2.14 makefile
    recipe-context correction of syzygy-3efd.81); its code is not yet landed.
    *(2026-11-22: the predecessor figure "463 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Raw-read disclosure amendment 2.17](openspec/changes/dossier-raw-read-disclosure) is agent-adopted in A-51.
    It updates REQ-polaris-generation-033, -036 and -046 and binds the version 4.0.0 declared-source policy.
    The disclosure and policy binding require runtime delivery in F-3.
    *(2026-12-07: stale. The disclosure is delivered by the raw-read disclosure delivery amendment 2.114 (A-431),
    and new runs bind declared-source policy 6.0.0, not 4.0.0, which no run init ever bound.)*
    *(2026-11-23: the predecessor figure "473 scenarios" is superseded by that
    amendment. All 39 identities remain.)*
    [Relation types amendment 2.19](openspec/changes/dossier-relation-types) is agent-adopted in A-52.
    It replaces REQ-polaris-generation-034 again (158 to 168 scenarios: draft schema v9 with a relation type on every
    graph arrow and a unit on a node, rule `relation-witness` with the `relation-challenged` and `unit-reference`
    findings, brief v15); only `top-level-unit` may witness at this version, and its code is not yet landed.
    *(2026-11-23: the predecessor figure "478 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Run-tree read bounds amendment 2.18](openspec/changes/dossier-run-tree-read-bounds) is agent-adopted in A-53.
    It replaces REQ-polaris-generation-033, -035 and -048 (9 to 12, 37 to 40 and 27 to 28 scenarios): every run-tree
    file they state is read under a stated bound by the version 2.10 reader rule. The implementation uses
    the [shared bounded reader](packages/polaris-dossier/src/check-record-read.ts). Its
    [delivery checklist](openspec/changes/dossier-run-tree-read-bounds/tasks.md) records the verification.
    *(2026-11-23: the predecessor figure "488 scenarios" is superseded by that
    amendment. All 39 identities remain.)*
    [Hero figure amendment 2.20](openspec/changes/dossier-hero-figure) is agent-adopted in A-54.
    It replaces REQ-polaris-generation-034 again (168 to 178 scenarios: draft schema v10 with a required `hero`, an
    overview figure of a graph kind or a declared omission with its reason, the `hero` finding, brief v16); it departs
    from v1.7's owner-signed "a missing hero is no repair finding" (its row says why), and its code is not yet landed.
    *(2026-11-23: the predecessor figure "495 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Verify-text amendment 2.21](openspec/changes/dossier-verify-text) is agent-adopted in A-55.
    It replaces REQ-polaris-generation-033 again (12 to 16 scenarios: the `syzygy dossier verify` command, which checks a
    free-form text's references and quotations against a run's pinned revision); its implementation (syzygy-5dhm.23) lands with it.
    *(2026-11-23: the predecessor figure "505 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Reader's edition amendment 2.22](openspec/changes/dossier-readers-edition) is agent-adopted in A-56.
    It replaces REQ-polaris-generation-034 again (178 to 183 scenarios: in the operator-agent mode the run's own pages fold
    under one last navigation entry, "About this run", the index is read third after find-by-task, the landing page holds
    header, overview figures, Pole map, then sections, and every disclosure stays on its claim's page); its renderer change
    (syzygy-5dhm.136) lands with it.
    *(2026-11-24: the predecessor figure "509 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Containment figure amendment 2.23](openspec/changes/dossier-containment-figure) is agent-adopted in A-59.
    It replaces REQ-polaris-generation-034 again (183 to 193 scenarios: draft schema v11 with the `containment` figure
    kind, groups nested at most three levels deep and drawn as boxes within boxes, the `containment-depth`,
    `containment-size` and `containment-flat` findings, nestings witnessed as `contains` edges, brief v17); its code is
    not yet landed.
    *(2026-11-24: the predecessor figure "514 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [System model amendment 2.24](openspec/changes/dossier-system-model) is agent-adopted in A-64.
    It replaces REQ-polaris-generation-034 again (193 to 207 scenarios: draft schema v12 with one `model` of typed
    elements with parents and cited or derived relationships, graph and containment figures as one-level views over
    it, the model and view findings, a pure migration from schema v10 and v11, brief v18); its code is not yet landed.
    *(2026-11-24: the predecessor figure "524 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Edit and repair accounting amendment 2.25](openspec/changes/polaris-edit-repair-deletion-accounting) is agent-adopted in A-208.
    REQ-polaris-generation-006 carries six scenarios. The new scenario requires edits and repairs to account
    for each input block, and repairs to give each finding a disposition. Generator implementation is tracked
    by syzygy-dov.6.3.
    *(2026-11-24: edit and repair accounting supersedes the predecessor figure of 538 scenarios.)*
    [Worth-knowing amendment 2.26](openspec/changes/dossier-worth-knowing) is agent-adopted in A-217.
    It replaces REQ-polaris-generation-034 again (207 to 214 scenarios: draft schema v13 lets a cited section paragraph
    carry the worth-knowing mark and a Pole say why it marks none, the `worth-knowing` finding and count advice, one
    "Worth knowing" callout per page for blocks that render Inferred, brief v19, inventory brief v4 with the `worth-knowing` entry kind); its code
    (syzygy-5dhm.41) lands with it; v13 is schema v10 plus the mark and brief v19 is brief v16 plus one paragraph.
    [Question-file amendment 2.27](openspec/changes/dossier-question-file) is agent-adopted in A-304.
    It replaces REQ-polaris-generation-033 again (16 to 18 scenarios): the run record names the question file, the one
    source of reader questions, by format, version and digest; its held-out part records opaque evaluator key identifiers, digests and counts
    and leaves the Redis comparison pending genuinely blind lists; its code (syzygy-5dhm.21) lands with it.
    *(2026-11-25: the predecessor figure "546 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Coverage-hold amendment 2.28](openspec/changes/dossier-coverage-hold) is agent-adopted in A-305.
    [Terminology-brief amendment](openspec/changes/dossier-brief-terminology) is agent-adopted in A-306.
    It replaces REQ-polaris-generation-035 over its run-tree read-bounds version 2.18
    (40 to 46 scenarios). Packet issuance waits while a listed inventory entry lacks an
    outcome. The refusal carries the selected pair. The supervisor keeps the repair
    instruction in the bounded author notice and records a send after both pane operations succeed.
    *(2026-11-25: this supersedes the predecessor figure of 548 scenarios and retains all 39 requirement identities.)*
    *(2026-11-24: the predecessor figure "539 scenarios" is superseded by that
    amendment; all 39 identities remain.)*
    [Scripted benchmark grading amendment 2.30](openspec/changes/dossier-scripted-benchmark-grading) is agent-adopted in A-307.
    It replaces REQ-polaris-generation-033 (18 to 21 scenarios) with a private
    synthetic evaluator companion and literal blind grading. Scripted runtime acceptance
    remains in syzygy-5dhm.22.
    *(2026-11-25: the predecessor figure of 555 scenarios is superseded.)*
    [Dossier close measures amendment 2.31](openspec/changes/dossier-step-measures) is agent-adopted in A-310.
    It replaces REQ-polaris-generation-033 from version 2.30, adding four timing, round-count and bounded-record scenarios.
    The close implementation remains in syzygy-5dhm.25.
    *(2026-11-25: the predecessor figure of 558 scenarios is superseded.)*
    [Question-kind floor amendment 2.32](openspec/changes/dossier-question-kind-floor) is agent-adopted in A-315.
    It replaces REQ-polaris-generation-034 from version 2.29 (215 to 220 scenarios): check advises, per major unit,
    the kinds of newcomer question no block declared in a v13 draft's `questionKinds` answers; brief v21 asks for them.
    *(2026-11-26: the predecessor figure of 562 scenarios is superseded.)*
    [Figure plan amendment 2.33](openspec/changes/dossier-figure-plan) is agent-adopted in A-65.
    It replaces REQ-polaris-generation-034 from version 2.32 (220 to 232 scenarios): schema v14 joins the system model to the
    worth-knowing mark and requires a figure plan; check advises, gating nothing, on figures that carry too little, repeat another
    or mix levels; brief v22 asks for the plan. No review has read the 2.33 rebuild.
    *(2026-11-26: the predecessor figure of 567 scenarios is superseded.)*
    [Derived-base views amendment 2.34](openspec/changes/dossier-derived-base-views) records the untagged A-267 proposal, retired by A-332.
    Figure plan 2.33 supplies the fallback REQ-polaris-generation-034 until a corrected version takes effect. The A-267 source retains its 250-scenario proposed
    replacement and the independent screening findings explain why the version was withheld.
    [Derived-base screening 2.35](openspec/changes/dossier-derived-base-screening) records A-333. The correction applies when its protected adoption and exact version tag are verified.
    Before the derived-base screening version is effective, Polaris has 39 requirements and 582 scenarios.
    *(2026-11-28: the predecessor figure of 579 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*
    With the derived-base screening version effective, Polaris has 39 requirements and 606 scenarios.
    *(2026-11-28: the predecessor figure of 603 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Source-example advice](openspec/changes/polaris-source-example-advice) records A-334. The advisory applies when its protected adoption and exact version tag are verified.

With the source-example advice version effective, Polaris has 39 requirements and 613 scenarios.
*(2026-11-28: the predecessor figure of 610 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Choice floor amendment 2.37](openspec/changes/dossier-choice-floor) is agent-adopted in A-336.
It replaces REQ-polaris-generation-034 from version 2.36, the source-example advice (263 to 265 scenarios): check advises each Pole
of a v13, v14 or v15 draft with fewer than three choices or trade-offs on record in the understanding record.

With the choice floor version effective, Polaris has 39 requirements and 615 scenarios.
*(2026-11-28: the predecessor figure of 612 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Migration parity amendment 2.38](openspec/changes/dossier-migration-parity) is agent-adopted in A-269.
It replaces REQ-polaris-generation-034 from version 2.37, the choice floor (265 to 266 scenarios): the byte parity
of the v10 and v11 migration excludes a figure that draws a witnessed edge to a withheld node; the 2.24 rule is kept.

With the migration parity version effective, Polaris has 39 requirements and 616 scenarios.
*(2026-11-28: the predecessor figure of 613 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Import facts amendment 2.39](openspec/changes/dossier-import-facts) is agent-adopted in A-270.
It replaces REQ-polaris-generation-034 from version 2.38, the migration parity (266 to 278 scenarios): check stores the
lexical import facts of every TypeScript file the bound screen admits whole as the check record's `importFacts`, read by nothing else.

With the import facts version effective, Polaris has 39 requirements and 628 scenarios.
*(2026-11-28: the predecessor figure of 625 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Figure walks amendment 2.40](openspec/changes/dossier-figure-walks) is agent-adopted in A-271.
It replaces REQ-polaris-generation-034 from version 2.39, the import facts (278 to 291 scenarios): a schema-v16 section
or deep dive may walk one graph figure in numbered steps, linking each step to its element and paragraph with no script.

With the figure walks version effective, Polaris has 39 requirements and 641 scenarios.
*(2026-11-28: the predecessor figure of 638 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Test-name recognizers amendment 2.42](openspec/changes/dossier-test-names) is agent-adopted in A-337.
It replaces REQ-polaris-generation-034 from version 2.40, the figure walks (291 to 297 scenarios): each operator-agent
render reads declared test names lexically and publishes them per unit on `reference/test-names.html`.

With the test-name recognizers version effective, Polaris has 39 requirements and 647 scenarios.
*(2026-11-28: the predecessor figure of 644 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Migration bounds amendment 2.43](openspec/changes/dossier-migration-bounds) is agent-adopted in A-272.
It replaces REQ-polaris-generation-034 from version 2.42, the test-name recognizers (297 to 298 scenarios): the v10
and v11 migration keeps its parity only where the migrated model fits the v12 bounds of 200 elements and 400 relationships.

With the migration bounds version effective, Polaris has 39 requirements and 648 scenarios.
*(2026-11-28: the predecessor figure of 645 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Rough-edge markers amendment 2.44](openspec/changes/dossier-rough-edges) is agent-adopted in A-338.
It replaces REQ-polaris-generation-034 from version 2.43, the migration bounds (298 to 305 scenarios): each operator-agent
render reads TODO, FIXME, HACK, deprecation markers and issue references lexically and publishes them per unit on `reference/rough-edges.html`.

With the rough-edge markers version effective, Polaris has 39 requirements and 655 scenarios.
*(2026-11-28: the predecessor figure of 652 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[URL lean run amendment 2.46](openspec/changes/dossier-url-lean-run) is agent-adopted in A-340.
It replaces REQ-polaris-generation-025 and 047 from URL dossier 2.1 (14 to 6 and 24 to 6 scenarios): a URL run pins
one commit by anonymous `git ls-remote`, fetches it with no credential and reads no record.

With the URL lean run version effective, Polaris has 39 requirements and 629 scenarios.
*(2026-11-28: the predecessor figure of 626 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Docs and code amendment 2.48](openspec/changes/dossier-docs-and-code) is agent-adopted in A-342.
It replaces REQ-polaris-generation-034 from version 2.44, the rough-edge markers (305 to 313 scenarios): each operator-agent
render resolves the paths and identifiers its Markdown documents name against the pinned tree and publishes them on `reference/docs-and-code.html`.

With the docs and code version effective, Polaris has 39 requirements and 637 scenarios.
*(2026-11-28: the predecessor figure of 634 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Imports corroboration amendment 2.49](openspec/changes/dossier-imports-corroboration) is agent-adopted in A-273.
It replaces REQ-polaris-generation-034 from version 2.48, the docs and code (313 to 317 scenarios): an `imports`
arrow that a stored lexical import fact joins is corroborated, never Observed, and every other one stays Unknown.

With the imports corroboration version effective, Polaris has 39 requirements and 641 scenarios.
*(2026-11-28: the predecessor figure of 638 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[View levels amendment 2.50](openspec/changes/dossier-view-levels) is agent-adopted in A-274.
It replaces REQ-polaris-generation-034 from version 2.49, the imports corroboration (317 to 329 scenarios): a view
may carry a level and a scope, checked by element type and by parent, and a box whose element has its own view
links to it with no script (draft schema v17, brief v25).

With the view levels version effective, Polaris has 39 requirements and 653 scenarios.
*(2026-11-28: the predecessor figure of 650 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Walk advice amendment 2.51](openspec/changes/dossier-walk-advice) is agent-adopted in A-275.
It replaces REQ-polaris-generation-034 from version 2.50, the view levels (329 to 336 scenarios): check's report
advises on a walk step whose paragraph adds no word to its element's label, and the advice gates nothing.

With the walk advice version effective, Polaris has 39 requirements and 660 scenarios.
*(2026-11-28: the predecessor figure of 657 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Walk errata amendment 2.53](openspec/changes/dossier-walk-errata) is agent-adopted in A-344.
It replaces REQ-polaris-generation-034 from version 2.51, the walk advice (336 scenarios, none added): the brief v24
paragraph is quoted as the brief issues it, and a walked figure's loss of the drawing's tooltips is stated as a trade-off.

With the walk errata version effective, Polaris has 39 requirements and 660 scenarios.
*(2026-11-28: the predecessor figure of 657 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Code excerpts amendment 2.54](openspec/changes/dossier-code-excerpts) is agent-adopted in A-345.
It replaces REQ-polaris-generation-034 from version 2.53, the walk errata (336 to 348 scenarios): a code excerpt's
lines are numbered, its highlights marked and named, and its notes linked to cited paragraphs, with no script
(draft schema v18, brief v26).

With the code excerpts version effective, Polaris has 39 requirements and 672 scenarios.
*(2026-11-28: the predecessor figure of 669 scenarios is superseded by session usage 2.45's three REQ-033 scenarios.)*

[Session usage amendment 2.45](openspec/changes/dossier-session-usage) is agent-adopted in A-339.
It replaces REQ-polaris-generation-033 from version 2.31, the close measures (25 to 28 scenarios): close records a launched run's
per-session token counts, read by Syzygy from each session's own transcripts, with a run total; close, status and the review
page give one cost line, money Unknown. Every composition state above contains REQ-033, so each figure above counts its three
added scenarios.

[View levels errata amendment 2.55](openspec/changes/dossier-view-levels-errata) is agent-adopted in A-346.
It replaces REQ-polaris-generation-034 from version 2.54, the code excerpts (348 to 349 scenarios): the view levels
text agrees with itself and the code on a deep-dive address, walks on a section, an omitted view, a dropped 1048 px
clause and a refused render for a zoom target that fails the inertness check, and a denied-path directory stays named.

With the levels errata version effective, Polaris has 39 requirements and 673 scenarios.

[Code excerpts errata amendment 2.56](openspec/changes/dossier-code-excerpts-errata) is agent-adopted in A-348.
It replaces REQ-polaris-generation-034 from version 2.55, the view levels errata (349 to 350 scenarios): the code
excerpts text agrees with itself and the code on the skip rule, the order of schema findings, range-beyond-blob, the
10,000,000 line bound and the line boxes of bands and gutter numbers; and a finding detail names a draft identity only
where it is a handle and is screened before it is reported (the code of A-347).

With the excerpts errata version effective, Polaris has 39 requirements and 674 scenarios.

[Identity screening amendment 2.57](openspec/changes/dossier-identity-screening) is agent-adopted in A-350.
It replaces REQ-polaris-generation-034 from version 2.56, the code excerpts errata (350 to 351 scenarios): check screens
every string at an identity member of a submitted draft with the secret detectors, a match fails check with a finding that
names no value, and no check record, advice file or report carries it; a finding's location, blockId and citationId are
screened too (the code of A-349).

With the identity screening version effective, Polaris has 39 requirements and 675 scenarios.

[Walk coverage amendment 2.58](openspec/changes/dossier-walk-coverage) is agent-adopted in A-351.
It replaces REQ-polaris-generation-034 from version 2.57, the identity screening (351 to 353 scenarios): a walk's steps
and its figure's boxes outline each other under the pointer and the focus with no script, a walked figure's cited edge
labels link to their cited lines, and check reports walk coverage as advice that gates nothing.

With the walk coverage version effective, Polaris has 39 requirements and 677 scenarios.

[Changelog timeline amendment 2.61](openspec/changes/dossier-changelog-timeline) is agent-adopted in A-341.
It replaces REQ-polaris-generation-034 from version 2.58, the walk coverage (353 to 361 scenarios): each operator-agent
render reads the version headings of changelog and release-notes files and publishes one timeline per file on `reference/timeline.html`.

With the changelog timeline version effective, Polaris has 39 requirements and 685 scenarios.

[Cliffs amendment 2.62](openspec/changes/dossier-cliffs) is agent-adopted in A-343.
It replaces REQ-polaris-generation-034 from version 2.61, the changelog timeline (361 to 369 scenarios): each operator-agent
render reads the limits and defaults its code and configuration declare and publishes them on `reference/cliffs.html`.

With the cliffs version effective, Polaris has 39 requirements and 693 scenarios.

[Hero Poles amendment 2.59](openspec/changes/dossier-hero-poles) is agent-adopted in A-353.
It replaces REQ-polaris-generation-034 from version 2.62, the cliffs (369 to 378 scenarios): draft schema v19
lets the hero's regions name the Poles that explain them, check refuses a region naming a missing Pole, and the hero's
boxes link to their Poles' pages with each Pole's colour and name, with no script.

With the hero Poles version effective, Polaris has 39 requirements and 702 scenarios.

[HTML figure kinds amendment 2.64](openspec/changes/dossier-html-figure-kinds) is agent-adopted in A-357.
It replaces REQ-polaris-generation-034 from version 2.59, the hero Poles (378 to 386 scenarios): draft schema v20
lets a figure be a record layout, a stack, a timeline or a comparison matrix, rendered as page text with no script,
three ordered lists and a table with scoped header cells that reflow so no figure scrolls sideways.

With the HTML figure kinds version effective, Polaris has 39 requirements and 710 scenarios.

[Reading depth amendment 2.65](openspec/changes/dossier-reading-depth) is agent-adopted in A-358.
It replaces REQ-polaris-generation-034 from version 2.64, the HTML figure kinds (386 to 392 scenarios): draft schema
v21 gives each block of a section a reading depth by its place, 30 seconds, 5 minutes or everything, promotes an
Unknown to 30 seconds, and switches the depth by CSS alone, with no script.

With the reading depth version effective, Polaris has 39 requirements and 716 scenarios.

[Salience ranking amendment 2.80](openspec/changes/dossier-salience) is agent-adopted in A-360.
It replaces REQ-polaris-generation-034 from version 2.65, the reading depth (392 to 399 scenarios): each
operator-agent render ranks the top-level units by rule `salience-rank` (4 × units importing it + bits(files) +
2 × bits(test names), an Unknown term adding nothing) and publishes `reference/salience.html` with the formula printed.

With the salience ranking version effective, Polaris has 39 requirements and 723 scenarios.

[Verdict screening amendment 2.63](openspec/changes/dossier-verdict-screening) is agent-adopted in A-355.
It replaces REQ-polaris-generation-035 over its coverage-hold version 2.28 (46 to 52 scenarios), in force only while
2.28 is: review-check screens every string and member name of a fidelity or design verdict, or its whole text where it
is not one bounded JSON object, with the run's secret detectors; a match, or a case screening cannot decide, refuses
the verdict, which is frozen as a fixed document carrying none of its bytes. Await screens a verdict it writes from
standard input the same way.

With the verdict screening version effective, Polaris has 39 requirements and 729 scenarios.

[Running example amendment 2.66](openspec/changes/dossier-running-example) is agent-adopted in A-359.
It replaces REQ-polaris-generation-034 from version 2.80, the salience ranking (399 to 409 scenarios): draft schema
v22 names one running example told in cited steps across the pages, linked by a slim ribbon with no script, and an
analogy element pairing a non-normative comparison with a cited limit saying where it stops holding.

With the running example version effective, Polaris has 39 requirements and 739 scenarios.

[State figures amendment 2.67](openspec/changes/dossier-state-figures) is agent-adopted in A-362.
It replaces REQ-polaris-generation-034 from version 2.66, the running example (409 to 420 scenarios): draft schema
v23 adds a state figure, its self-loops, back edges and skips each on a lane of its own with no script, and keeps
`lifecycle` and `state-machine` as graph kinds, the old names for a figure of states, so every stored draft renders as before.

With the state figures version effective, Polaris has 39 requirements and 750 scenarios.

[Claim-ledger equality amendment 2.83](openspec/changes/dossier-claim-ledger-equality) is agent-adopted in A-361.
It replaces REQ-polaris-generation-034 from version 2.67, the state figures (420 to 425 scenarios): check can
compare the claim ledgers of two revisions of a draft, equal across a rewording, a reordering, a merge and a split,
and reporting every change to a citation, marking, quotation, figure, excerpt, running example or Unknown, an
analogy's likeness and limit read as claims; no command runs it yet.

With the claim-ledger equality version effective, Polaris has 39 requirements and 755 scenarios.

[Top-unit coverage amendment 2.84](openspec/changes/dossier-top-unit-coverage) is agent-adopted in A-363.
It replaces REQ-polaris-generation-034 from version 2.83, the claim-ledger equality (425 to 432 scenarios): check
advises, by rule `top-unit-coverage`, each of the ten top-ranked units no reading content cites and the author has not
declined, and each operator-agent render states the top-ten coverage as a count on `review.html`.

With the top-unit coverage version effective, Polaris has 39 requirements and 762 scenarios.

[State figure errata amendment 2.68](openspec/changes/dossier-state-figures-errata) is agent-adopted in A-364.
It replaces REQ-polaris-generation-034 from version 2.84, the top-unit coverage (432 scenarios, unchanged):
errata over state figures 2.67 and running example 2.66, naming the graph record as a `view` where a draft takes the 2.24 model, the three files in
which a v23 copy of a v20 draft differs by reading depth, and the analogy's halves in a v22 draft's packet.

With the state figure errata version effective, Polaris has 39 requirements and 762 scenarios.

[CLI and library packs amendment 2.69](openspec/changes/dossier-cli-library-packs) is agent-adopted in A-365.
It replaces REQ-polaris-generation-034 from version 2.68, the state figure errata (432 to 438 scenarios):
two more shape packs, `cli@1` and `library@1`, of a second pack format with a page plan, selected by the exact path traits `cli-entry` and
`library-entry`; a composed plan reaches the brief at the end of the reader standards' Structure section, and the brief stays v29.

With the CLI and library packs version effective, Polaris has 39 requirements and 768 scenarios.

[Size and coverage amendment 2.70](openspec/changes/dossier-size-coverage) is agent-adopted in A-366.
It replaces REQ-polaris-generation-034 from version 2.69, CLI and library packs (438 to 448 scenarios): each
operator-agent render measures the pinned tree in first-party bytes, vendored and generated code set apart, picks a
size tier, partitions the files and maps their coverage as deep-read, derived-only and withheld, Unknown never 0;
a private repository reads no size, so its bands count files and its tier is Unknown.

With the size and coverage version effective, Polaris has 39 requirements and 778 scenarios.

[Example premise amendment 2.71](openspec/changes/dossier-example-premise) is agent-adopted in A-369.
It replaces REQ-polaris-generation-034 from version 2.70, the size and coverage (448 to 451 scenarios):
check reports a finding where the running example's first step cites no test, example or documentation file that the structure record holds
and classes by its rules, so a path the record leaves out never counts; the render's re-check does not, so a stored draft that passed check
still renders.

With the example premise version effective, Polaris has 39 requirements and 781 scenarios.

[Declarative recognizers amendment 2.72](openspec/changes/dossier-declarative-recognizers) is agent-adopted in A-370.
It replaces REQ-polaris-generation-034 from version 2.71, the example premise (451 to 457 scenarios):
a third shape-pack format may declare, as data, the files and field whose entries are a reference table's rows, and check's report
carries those tables, a file that fails to parse Unknown and its table incomplete; no shipped pack declares one, so no page byte moves.

With the declarative recognizers version effective, Polaris has 39 requirements and 787 scenarios.

[Atlas pages amendment 2.73](openspec/changes/dossier-atlas-pages) is agent-adopted in A-371.
It replaces REQ-polaris-generation-034 from version 2.72, the declarative recognizers (457 to 469 scenarios): an
operator-agent render of a tree past the ranked tier (size tier `atlas`, more than 300 top-level units or more than
300 manifest units) publishes atlas pages, one derived card per manifest unit no session read in depth, holding its
path, rule, declared name or Unknown and a dependents floor or Unknown, and no size.

With the atlas pages version effective, Polaris has 39 requirements and 799 scenarios.

[Page views amendment 2.74](openspec/changes/dossier-page-views) is agent-adopted in A-372.
It replaces REQ-polaris-generation-034 from version 2.73, the atlas pages (469 to 480 scenarios): draft schema v24
gives every diagram a `question`, printed in its figure's caption under its title, and every figure Syzygy draws itself
a fixed one; every section and deep dive takes a `pageType` from page-view table `polaris-dossier-page-views-v1`, and
a page that owes a view and draws none fails check unless `viewOmitted` says why; neither member is ever published.

With the page views version effective, Polaris has 39 requirements and 810 scenarios.

[Decision-record harvest amendment 2.75](openspec/changes/dossier-decision-harvest) is agent-adopted in A-373.
It replaces REQ-polaris-generation-034 from version 2.74, the page views (480 to 486 scenarios): a fourth shape-pack
format declares harvesters as data, and check carries one harvest per harvester on its report as `harvests`, cited
decision-record cards (title and status, governance-text) and docs-navigation Pole name seeds, all quoted data.

With the decision-record harvest version effective, Polaris has 39 requirements and 816 scenarios.

[Glossary terms amendment 2.76](openspec/changes/dossier-glossary-terms) is agent-adopted in A-374.
It replaces REQ-polaris-generation-034 from version 2.75, the decision-record harvest (486 to 499 scenarios): draft
schema v25 gives each terminology item `term`, the term as a reader writes it, and optional `aliases`; a v25 render
titles and links each glossary entry by them, never by its id; check refuses a second declared term or a repeated
one, and its report carries `glossaryAdvice`. Brief v33 issues schema v25. Earlier drafts render as before.

With the glossary terms version effective, Polaris has 39 requirements and 829 scenarios.

[Deployment view amendment 2.77](openspec/changes/dossier-deployment-view) is agent-adopted in A-375.
It replaces REQ-polaris-generation-034 from version 2.76, the glossary terms (499 to 510 scenarios): for a draft of
schema v26, rule `deployment-view` version 1 draws one figure from what the repository's Compose files, Kubernetes
manifests and Terraform configurations declare, on the infrastructure map and on each deployment page that draws no
placement of its own, which page-view table v2 counts as that page's view; where nothing is declared the map says
so, and where what is declared cannot be established the view is Unknown with its reason. Brief v34 issues schema
v26. Earlier drafts render as before.

With the deployment view version effective, Polaris has 39 requirements and 840 scenarios.

[Term order amendment 2.78](openspec/changes/dossier-term-order) is agent-adopted in A-376.
It replaces REQ-polaris-generation-034 from version 2.77, the deployment view (510 to 522 scenarios): in draft
schema v27 each terminology item may name, in `introducedIn`, the block that introduces its term; the member is
read by check alone and never published. Check's report carries `termOrderAdvice`, which lists each block that uses
a term before that block in the reading order or at a shallower depth; it is advice, never a finding. Brief v35
issues schema v27. Earlier drafts check and render as before.

With the term order version effective, Polaris has 39 requirements and 852 scenarios.

[Figure accessibility amendment 2.86](openspec/changes/dossier-figure-accessibility) is agent-adopted in A-379.
It replaces REQ-polaris-generation-034 after term order 2.78. Provider drawings name their captions and describe their lists.
Draft-preview drawings describe their lists with the summary and Mermaid source outside the description target.
The provider golden covers the changed HTML and recomputed size counts.

With figure accessibility effective, Polaris has 39 requirements and 818 scenarios.
    *(2026-11-18: the predecessor figure "329 scenarios" is superseded by that
    overlay; all38 identities remain, and046 is now Declared local-source admission.)*
  - Its `spec.md` keeps its reviewed candidate-era banner; its proposal and
    design carry present-tense status since the 2026-09-29
    [readability successor](.syzygy/governance/decisions/POLARIS-UNDERSTANDING-READABILITY-SUCCESSOR-ACT.md).
    The acts determine status.
  - This is specification adoption, with no new implementation or effect
    permission inferred.
  - On 2026-09-28 the owner adopted the [tree-form and diagram amendment](.syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT-ADOPTION.md)
    to REQ-004, which adds five scenarios, authorized its generator
    implementation, and ruled that sanitized static SVG is inert under
    PWB-REQ-006.
  - [Observed] The later [technical digest reconciliation](docs/evidence/polaris-understanding-reconciliation-2026-09-28/technical-record.json)
    links that existing owner adoption to its exact REQ-004 bytes. The record
    adds no adoption or permission; run the checker in the battery below.
    The checker reads CC-SPEC and its own bytes as history, bound by a
    retained history review ([how](docs/evidence/polaris-understanding-reconciliation-2026-09-28/HISTORY-READING.md)).

[Attended URL supervisor amendment 2.85](openspec/changes/dossier-url-supervisor-alignment) is agent-adopted in A-378.
It replaces REQ-polaris-generation-033, 035 and 048 with the attended local CLI,
ordinary review packets, author-only D11 raw-read disclosure and screened
inventory inputs. The [review disposition](docs/reviews/syzygy-k54o-3-4/R-K54O34-URL-SUPERVISOR-1-DISPOSITION.md)
records the unmet inventory handoff (`syzygy-fclj`) and missing model-selection
and termination evidence (`syzygy-54m3`).

With the attended URL supervisor version effective, Polaris has 39 requirements and 815 scenarios.

[Attended operator view amendment 2.87](openspec/changes/polaris-dossier-p111-supervisor-composition) is agent-adopted in A-380.
Its same-attempt terminal cues retain separate implementation and integration gates.

With the attended operator view version effective, Polaris has 39 requirements and 824 scenarios.

[Pillar accounting amendment 2.88](openspec/changes/dossier-pillar-accounting) is agent-adopted in A-381.
It extends effective REQ-polaris-generation-034 with the operator-agent pillar
registry and checked overview, the run's exact question-file binding, and the
new implicit Pole limit. Real dossier source depth remains Unknown pending
`syzygy-3efd.1`. [Review disposition](docs/reviews/syzygy-ea4w-1/R-EA4W-1-SPEC-1-DISPOSITION.md)

With the pillar accounting version effective, Polaris has 39 requirements and 833 scenarios.

[Overview architecture amendment 2.89](openspec/changes/dossier-overview-architecture) is agent-adopted in A-382.
The operator-agent overview maps checked architecture claims and accounts for
the current admitted deployment declarations. The implementation and product
verification are tracked by `syzygy-ea4w.3`.

With the overview architecture version effective, Polaris has 39 requirements and 848 scenarios.

[System map candidate inventory amendment 2.90](openspec/changes/dossier-system-map-inventory) is agent-adopted in A-383.
The check advice names scoped screened candidates and records the state of its
input population. Implementation and product verification are tracked by
`syzygy-ea4w.3`.

With the system map candidate inventory version effective, Polaris has 39 requirements and 857 scenarios.

[Test-name layouts amendment 2.91](openspec/changes/dossier-test-name-layouts) is agent-adopted in A-385.
The operator-agent dossier finds conventional JavaScript and TypeScript
test layouts and leads with the names per unit. Its keyboard appendix
holds primary Unknown reasons, including counts beyond the displayed
file list. [Review disposition](docs/reviews/syzygy-jcgd-2/R-JCGD-2-SPEC-1-DISPOSITION.md)

With the test-name layouts version effective, Polaris has 39 requirements and 862 scenarios.

[Quantitative figures amendment 2.92](openspec/changes/dossier-quantitative-figures) is agent-adopted in A-386.
The complete requirement specifies evidence-bound bar, stacked bar and line figures
for the operator-agent dossier. It defines the existing source evidence paths,
scoped Unknown and the matching responsive text and machine views.
[Review disposition](docs/reviews/syzygy-ea4w-5/R-EA4W-5-CHARTS-DISPOSITION.md)
Chart implementation and product verification are tracked by `syzygy-ea4w.5`.

With the quantitative figures version effective, Polaris has 39 requirements and 879 scenarios.

[Lean dossier amendment 2.93](openspec/changes/polaris-lean-dossier-successor) is agent-adopted in A-387.
[Observed] A-387 specifies a separately selected local operator-agent form.
It follows declared reading questions, links screened evidence and binds design
and fidelity verdicts to distinct subjects. Archived and in-flight runs retain
their versioned artifacts and renderer. See the
[review disposition](docs/reviews/syzygy-jcgd-7/R-JCGD-7-LEAN-DISPOSITION.md)
and [page scope](openspec/README.md#lean-local-dossier-scope).

Lean activation is pending. The [dossier core and skill placement](.syzygy/map/topology-candidates/03-kernel-and-surfaces.md#polaris-dossier-placement)
follows A-384. The installed skill handoff, core implementation and real reader
verification are tracked by `syzygy-jcgd.6`, `syzygy-jcgd.8` and `syzygy-jcgd.9`.

With the Lean dossier form version effective, Polaris has 39 requirements and 888 scenarios.

[Tech Standards Critique amendment 2.94](openspec/changes/polaris-tech-standards-critique) is agent-adopted in A-389.
With the Tech Standards Critique version effective, Polaris has 40 requirements and 903 scenarios.

[Ordinary-close cost ledger amendment 2.95](openspec/changes/dossier-close-cost-ledger) is agent-adopted in A-390.
Ordinary close stores the bounded cost row in the Execution Record. The offline ledger
verifies that row and accepts earlier records. Stage budgets, attributed live spend,
and stop-and-ask remain open in `syzygy-5dhm.27`.

With the ordinary-close cost ledger version effective, Polaris has 40 requirements and 906 scenarios.

[Checked dossier ask amendment 2.96](openspec/changes/dossier-checked-ask) is agent-adopted in A-391.
The requirement specifies a checked local answer and preserves the ordinary dossier workflows.
Runtime and independent acceptance remain open in `syzygy-5dhm.72`.
See the [review disposition](docs/reviews/syzygy-5dhm-72/DISPOSITION.md).
With checked dossier ask effective, Polaris has 41 requirements and 925 scenarios.

[Dossier review report amendment 2.97](openspec/changes/dossier-review-reports) is agent-adopted in A-392.
Expanded local briefs issued under this version select a combined report. An earlier saved run
keeps its report layout. See the [review disposition](docs/reviews/syzygy-ea4w-6/DISPOSITION.md).
With the dossier review report version effective, Polaris has 41 requirements and 931 scenarios.

[Dossier newcomer probe amendment 2.82](openspec/changes/dossier-newcomer-probe) is agent-adopted in A-399.
A newcomer reader session reads the reading pages alone and answers the seven questions with page
locations; the answers are advice, never graded and never a readiness condition. See the
[review disposition](docs/reviews/syzygy-fnry-7/DISPOSITION.md).
With the dossier newcomer probe version effective, Polaris has 41 requirements and 937 scenarios.

[Dossier newcomer depth amendment 2.98](openspec/changes/dossier-newcomer-depth) is agent-adopted in A-409.
Each newcomer question carries its read (30 seconds, 5 minutes or everything); a citation its read
does not show is refused, and counted answers are reported by read, still ungraded. See the
[review disposition](docs/reviews/syzygy-3efd-53/DISPOSITION.md).
With the dossier newcomer depth version effective, Polaris has 41 requirements and 940 scenarios.

[Dossier page chrome amendment 2.99](openspec/changes/dossier-page-chrome) is agent-adopted in A-413.
Operator-agent mode omits `contents.html`, links computed maps on the overview below the system map,
removes status-like `data-hue` dots from navigation items, sets `.review-status` top margin to the
section-break token (`1.5rem`, `h2` `margin-top: 0`), and updates design review criteria to flag
status-like colour on navigation; provider mode is unchanged.
With the dossier page chrome version effective, Polaris has 41 requirements and 945 scenarios.

[Dossier profile flamegraphs amendment 2.100](openspec/changes/dossier-profile-flamegraphs) is agent-adopted in A-414.
Committed repository profile data (collapsed stacks, pprof text, or speedscope JSON) renders on the
performance-and-cost pillar as a static inert SVG icicle flamegraph under bounded parsing and
unchanged SEC-5 screening, captioned `profile as committed in <path>` and labelled Inferred for
current behaviour, or is omitted with an explicit reason; earlier schemas before v28 and provider
mode keep their bytes.
With the dossier profile flamegraphs version effective, Polaris has 41 requirements and 950 scenarios.

[Dossier computed-count basis amendment 2.101](openspec/changes/dossier-computed-count-basis) is agent-adopted in A-415.
Every computed count table or list on Syzygy-generated reference pages and the overview carries one
basis note naming its rules and versions, the full pinned revision, and a fixed population sentence
that states plainly whether files the run's screen withholds are counted, and every row or item ends
with a compact marker linking to it; earlier schemas keep their bytes once notes and markers are
removed, and provider mode is unchanged.
With the dossier computed-count basis version effective, Polaris has 41 requirements and 953 scenarios.

[Dossier subsystem exploration amendment 2.102](openspec/changes/dossier-subsystem-exploration) is agent-adopted in A-417.
Check divides the pinned tree into screened subsystems and ranks them by importing subsystems. A v31
draft gives each subsystem a cited card or a deferral, check prints a coverage receipt, and a v31
render publishes the subsystems page. See the
[composition review disposition](docs/reviews/syzygy-fnry-10/R-SUBSYS-COMPOSE-2-DISPOSITION.md).
With the dossier subsystem exploration version effective, Polaris has 41 requirements and 962 scenarios.

[Dossier session-usage model label amendment 2.103](openspec/changes/dossier-session-usage-model-label) is agent-adopted in A-420.
Each `Inferred` role row of launched-run `sessionUsage` and `sessionUsage.total` carry a closed
`model` agreement label (`all-on-declared-model`, `some-differ`, or `unknown` with a fixed reason)
comparing every counted non-synthetic assistant response against `run.json`'s declared model read
under the version 2.18 reader rule, without copying any free-text model string (SEC-5) or claiming
agreement without positive evidence (VIS-2); pre-version-2.103 stored records stay readable, and the
cost line, rendered pages and provider mode are unchanged.
With the dossier session-usage model label version effective, Polaris has 41 requirements and 965 scenarios.

[Dossier house style amendment 2.104](openspec/changes/dossier-house-style) is agent-adopted in A-421.
Brief v40 (`polaris-dossier-brief-v40`, issuing schema v31) teaches how a dossier reads by twelve
weak-and-strong pairs over a made-up project (`polaris-dossier-house-style-v1`, pinned by digest)
in place of the voice section and overlapping readability rules (`polaris-dossier-readability-v7`,
with the list remedy folded into rule 3 and the audience sentence updated), shortening the brief
from 10,156 to 10,125 words (31 words shorter); historical brief v35, retained brief v39 and v38,
check, rendered pages, `machine.json` and provider mode are unchanged.
With the dossier house style version effective, Polaris has 41 requirements and 968 scenarios.

[Dossier prose measures amendment 2.105](openspec/changes/dossier-prose-measures) is agent-adopted in A-422.
Model-free prose measures (`prose-measures` v1) are stored per narrative page and on `draft` in the
check record's `readingLedger`, omitted from author-facing `check` output, never set readiness, and
shown on `review.html` (`id="review-prose-measures"`, carried into the design review packet and
exported for the editor) with run-over-run differences against the previous run of the same
repository (or `Unknown` when no earlier run carries them); pre-version-2.105 ledgers stay readable
and provider mode is unchanged.
With the dossier prose measures version effective, Polaris has 41 requirements and 971 scenarios.

[Dossier benchmark scorecard amendment 2.106](openspec/changes/dossier-benchmark-scorecard) is agent-adopted in A-423.
At render time, `review.html` carries a `Benchmark scorecard` group (`id="review-benchmark-scorecard"`,
immediately after `review-prose-measures` and immediately before `review-design`) reading stored
benchmark scorecard records (`benchmark-scorecard.json`, `polaris-benchmark-scorecard-record/1`) via
atomic no-follow bounded regular-file reads and strict UTF-8 decoding with closed key sets, keyed per
mechanism version and compared run over run against the latest compatible earlier run matching
`(repositoryId, opponent, protocolSha256)` in the state root; free-text fields pass secret screening
fail-closed (SEC-5), absent, unreadable, or malformed records render explicitly as `Unknown` and
never zero (VIS-2), all dynamic strings are HTML-escaped, no `<script>` is added, and provider mode
is unchanged.
With the dossier benchmark scorecard version effective, Polaris has 41 requirements and 974 scenarios.

[Shape vocabulary amendment 2.108](openspec/changes/dossier-shape-vocabulary) is agent-adopted in A-425.
Each figure that draws a model element draws its type in one shape and legends the shapes it draws.
With the shape vocabulary version effective, Polaris has 41 requirements and 979 scenarios.

[Dossier panel calibration amendment 2.109](openspec/changes/dossier-panel-calibration) is agent-adopted in A-426.
Stored benchmark scorecard records (`benchmark-scorecard.json`) may carry an optional `panelCalibration`
summary (`polaris-benchmark-panel-calibration/1`) validated against closed key sets and recomputed via
exact `BigInt` rational arithmetic (`minSample = 20`, `agreementBound = 4/5`) across the four
model-graded measures (`comprehension`, `depth`, `tasks`, `truth`). `review.html` renders per-measure
agreement both with and without familiar samples (`Observed` human answers, `Inferred` model answers),
displays `calibrating` with no numeric agreement figure below 20 pooled items, marks measures below 4/5
as `uncalibrated`, blocks any tentative `win` verdict from resting on absent, `calibrating`, or
`uncalibrated` calibration by demoting it fail-closed to `unresolved`, and places pooled panel minutes
on the scorecard cost line (`Unknown` when absent, never zero, VIS-2); pre-version-2.109 scorecards stay
readable, `passIds` pass secret screening fail-closed (SEC-5), no `<script>` is added, and provider mode
is unchanged.
With the dossier panel calibration version effective, Polaris has 41 requirements and 982 scenarios.

[Dossier question-kind coverage amendment 2.110](openspec/changes/dossier-question-kind-coverage) is agent-adopted in A-427.
Check reports, per major unit, which of the six newcomer question kinds some place of the reading
content answers, decided from the schema's kinds of place alone, and names each kind no place
answers as a gap; the review page states it after the top-unit coverage. Report only; Unknown,
never zero, before schema v24 or with no listed tree; earlier schemas and provider mode keep their bytes.
With the dossier question-kind coverage version effective, Polaris has 41 requirements and 986 scenarios.

[Dossier R9 Pole strips and rationale cards amendment 2.111](openspec/changes/dossier-r9-pole-strips-rationale-cards) is agent-adopted in A-428.
Each Pole page in operator-agent mode renders a `"What the tests pin down"` strip (`pole-test-strip` v1)
selecting listed declared test names by exact token-subset overlap with the Pole's linked glossary terms
(ranked by overlap count, path, line, name, and id, capped at 8 with remainder disclosed, each linked to
a rendered source leaf holding that line or to its test-names row); `reference/timeline.html` renders
dated `"How it got here"` rationale cards (`changelog-rationale` v1) extracted from admitted listed dated
changelog entries stating a reason (`Observed`, SEC-5 fail-closed, refused rationale lines tracked
separately in `rationaleValuesLeftOut`); and brief v41 (`polaris-dossier-brief-v41`, issuing schema
`polaris-dossier-local-draft-v32` with optional `derivedRow` on citations while keeping v2–v31 and
local-inventory schemas unchanged) lets the author cite a derived row (`_test-name-<n>`, `_marker-<n>`,
`_release-<n>`, or `_rationale-<n>`) verified by `check` to its exact verified file and line
(`derived-row-citation`, never echoing untrusted paths). No `<script>` is added, all dynamic strings are
HTML-escaped, and provider mode is unchanged.
With the dossier R9 Pole strips and rationale cards version effective, Polaris has 41 requirements and 989 scenarios.

[Dossier decision records amendment 2.112](openspec/changes/dossier-decision-records) is agent-adopted in A-429.
New runs bind the declared-source policy 5.0.0, under which paths whose names carry decision or decisions
(MADR and Nygard ADR records) are governance text the decision-record harvester reads, per the owner's
ruling of 2026-12-07 ("Stop withholding them"); no detector or fail-closed rule changes, and runs keep the policy they bound.
With the dossier decision records version effective, Polaris has 41 requirements and 991 scenarios.

[Dossier unchanged-packet stop amendment 2.113](openspec/changes/dossier-unchanged-packet-stop) is agent-adopted in A-430.
Before dispatching a review session or waiting-session round for any review kind (`fidelity`, `design` or `newcomer`),
Syzygy compares the rebuilt packet's 64-hex SHA-256 digest with the same review kind's latest validated checked verdict
and stops fail-closed with `outcome: "unchanged"`, `dispatched: false`, `recordLine: "unchanged, previous verdict stands"`
and exact standing-verdict provenance (never fabricating a new session or inflating `stepMeasures` round counts) when the
exact packet bytes, intact verdict, prompt/launch-form/session-statement bindings, latest session and waiting delivery all hold;
any 1-byte packet change, different review kind, or invalid/uncounted prior round dispatches normally, and `review-packet`,
rendered pages and provider mode are unchanged.
With the dossier unchanged-packet stop version effective, Polaris has 41 requirements and 995 scenarios.

[Dossier raw-read disclosure delivery amendment 2.114](openspec/changes/dossier-raw-read-disclosure-delivery) is agent-adopted in A-431.
Every dossier run now records the D11 raw-read disclosure of REQ-polaris-generation-033 in a companion beside its run record from init,
so a run that renders no page still carries it; brief and render refuse a run without a valid companion, and every rendered page's
machine form and the appendix carry it. New runs bind declared-source policy 6.0.0 (version 5.0.0's lists with version 4.0.0's D11 texts);
no detector or fail-closed rule changes, runs keep the policy they bound, and a record naming 4.0.0 is refused.
With the dossier raw-read disclosure delivery version effective, Polaris has 41 requirements and 997 scenarios.

[Dossier invariants and failure strings amendment 2.115](openspec/changes/dossier-invariants-and-failures) is agent-adopted in A-433.
Syzygy derives two additional pure lexical operating-envelope harvests per unit (`assertion-call` v1 and `failure-string` v1 across nine supported
languages plus the explicit C/C++ `*assert*` project-macro rule and error-code enums), independently reachable via
`@syzygy/polaris-dossier/invariants-and-failures`, with SEC-5 fail-closed screening (secret paths left out unnamed before branching on language,
whole-body and per-row value/secret checks), explicit `unsupportedLanguages` Unknowns (`no-language-call-list`), and three-state VIS-2 `harvestStatus`.
On v31+ operator-agent renders (`v31`, `v32`), `renderRun` renders `#invariants-and-failures` inside `reference/cliffs.html` (with `#basis-envelope-units`
outside `<details>`, zero `<script>`, no new standalone page) and publishes `invariantsAndFailures` in `machine.json`; pre-v31 renders and provider mode are unchanged.
With the dossier invariants and failure strings version effective, Polaris has 41 requirements and 1001 scenarios.

[Dossier configuration keys and defaults amendment 2.116](openspec/changes/dossier-doc-config-defaults) is agent-adopted in A-434.
Syzygy extends `docsAndCode` (v2.48) with bidirectional configuration-key and stated-default reconciliation (`doc-default` v1,
`packages/polaris-dossier/src/doc-config-recognize.ts` and `doc-config.ts`, independently reachable per A-384) against the
`limit-default` v1 harvest using already-read Markdown bodies with zero extra blob reads, classifying rows into `disagrees`
(Observed, ordered first with both verified document and code lines), `agrees` (Observed), `document-only` (Observed when
`codeComplete`), `code-only` (Observed when `docsComplete` and absent from `mentionedKeys`), and `unknown` (VIS-2) under
unchanged SEC-5 fail-closed screening. `renderRun` renders all five classes and Unknown on `reference/docs-and-code.html`
with dual basis notes outside `<details>`, `<h2>Disagrees</h2>` first with both HTML-escaped lines, zero `<script>`, and
`configurationDefaults` in `machine.json` unhideable by the author; provider mode is unchanged.
With the dossier configuration keys and defaults version effective, Polaris has 41 requirements and 1005 scenarios.

[Dossier changed-block fidelity packets amendment 2.117](openspec/changes/dossier-changed-block-fidelity) is agent-adopted in A-437.
After round 1 (which remains a byte-identical `polaris-dossier-fidelity-packet/1` full packet), Syzygy builds changed-blocks fidelity packets (`polaris-dossier-fidelity-packet/2`, `packages/polaris-dossier/src/fidelity-delta.ts`, `review-packet.ts`, `review-verdict.ts`, `review.ts`, `session-handover.ts`, `cli.ts`, `render.ts`) carrying only new, changed, or previously open-finding claim blocks, open or covering-block-changed inventory entries, re-screened previous open findings, and slimmed cited spans, while unchanged previously supported rows carry forward by canonical content digest (`polaris-dossier-local-fidelity-verdict-v3`) verified fail-closed (`invalid-carried-row`) against frozen prior disk artifacts. Every third fidelity round (`round % 3 === 0`) and explicit `--full-packet` force a full re-review, third-round full reviews record and disclose a drift figure on `review.html` alongside carried-row disclosures, tampered base inputs fail closed (`prior-verdict-unavailable`), and R5 S1 unchanged-packet stop, SEC-5 verdict screening, round 1 packet bytes, and provider mode are unchanged.
With the dossier changed-block fidelity packets version effective, Polaris has 41 requirements and 1010 scenarios.

[Dossier CLI commands and planted drift amendment 2.118](openspec/changes/dossier-doc-commands-and-drift) is agent-adopted in A-438.
Syzygy completes R24 (`syzygy-5dhm.107`, slice 3 `syzygy-5dhm.121`) with bidirectional CLI command and flag reconciliation (`doc-command-flag` v1, `DOC_COMMAND_FLAG` outside `DERIVE_RULES`, `packages/polaris-dossier/src/doc-commands-recognize.ts` and `doc-commands.ts`, independently reachable per A-384) over admitted Markdown docs (`recognizeCodeContexts`) and JS/TS, Python, Go and Rust source files under SEC-5 fail-closed screening and VIS-2 completeness (`codeComplete` requires zero unread, secret, filtered or unsupported-language code files), rendering all six classes with basis `#basis-docs-and-code-commands` on `reference/docs-and-code.html` and `machine.json`; non-suppressible disagreement callouts (`pole-disagreements` v1, `dossier-pole-disagreements.ts`, `dossier-site.ts`) on covering Pole pages (zero markup/CSS when 0 match); and additive synthetic fixture `PLANTED_DRIFT_FIXTURE` (10 planted drift rows + 6 controls) + pure R1 scorer (`benchmark-planted-drift.ts`, `polaris-benchmark-planted-drift/1`) finding 10/10 planted rows with 0 false positives and per-class precision standing without touching any of the 5 frozen protocol manifests or `synthetic-shapes.testkit.ts`; provider mode is unchanged.
With the dossier CLI commands and planted drift version effective, Polaris has 41 requirements and 1014 scenarios.

[Dossier fast mode amendment 2.119](openspec/changes/dossier-fast-mode) is agent-adopted in A-439.
Syzygy completes R5 slice 4 (`syzygy-5dhm.34`) with an explicit `--fast` mode (`syzygy dossier init --fast`, `syzygy polaris --fast`, refused with `--attach`/`--stop`/`--resume`) under unchanged admission, consent, revision-pin, declared-source policy, D11 raw-read disclosure and SEC-5 screening gates, recording immutable `fast: true` in `run.json` and `brief.json` (`reverifyPinnedRevision` refusing mismatch as `declared-changed`), running only authoring, deterministic layers, `check` and `render` in `fastLoopTick`, refusing all inventory, review, waiting-session, resume and `close` promotion paths fail-closed (`stage: "fast-mode"`, including `hasFastRenderedSite` over `site/<n>/machine.json`), emitting the exact accessible banner `Draft, not reviewed: no independent inventory, no fidelity or design review` with token-only CSS on 100% of rendered `.html` pages (verified post-render by `renderRun`) with zero `<script>`, and reporting nothing reviewed in every tally and `machine.json`; standard non-fast runs and provider mode are unchanged.
With the dossier fast mode version effective, Polaris has 41 requirements and 1019 scenarios.

[Dossier rationale scout amendment 2.120](openspec/changes/dossier-rationale-scout) is agent-adopted in A-440.
Syzygy completes move R9 (`syzygy-5dhm.9`, slice 5 `syzygy-5dhm.49`) with an independent rationale scout session role (`role: "scout"` on `session-prompt` and `launch-form`, plus `scout-brief` and `scout-check`, `packages/polaris-dossier/src/rationale-scout.ts`) emitting a literal, deterministic, author-bounded packet (`scout-packet.json`, `polaris-dossier-rationale-scout-packet/1`) over Syzygy's five screened derived tables with counts-only `withheldCounts`, zero denied/secret/unconsented/draft leakage, defense-in-depth SEC-5 screening and SEC-3 non-execution rule only; validating closed candidates (`polaris-dossier-rationale-scout-v1`) fail-closed under `RUN_TREE_BOUNDS.scout` (`followLink: false`), unchanged SEC-5 screening over every string and key at any depth (`WITHHELD_SCOUT_BYTES` on match) and full citation/derived-row/quotation verification refusing every uncited, excluded, secret-flagged or out-of-range candidate; gating `scoutOfRecord` on recorded `launch-form`, intact frozen bytes and non-fast run checks (`run.json` and `brief.json`); surfacing `rationaleScoutInput` (`polaris-dossier-rationale-scout-author-input/1`, quoted-data notice) on the author's `check` report only; and refusing fast-mode runs (`stage: "fast-mode"`); standard non-scout runs and provider mode are unchanged.
With the dossier rationale scout version effective, Polaris has 41 requirements and 1024 scenarios.

[Dossier bundle amendment 2.121](openspec/changes/dossier-bundle) is agent-adopted in A-441.
Syzygy completes R13 slice 3 (`syzygy-5dhm.65`, preserved under A-384 `keep`) with a local, read-only single-directory bundle export (`syzygy dossier bundle <run> --out <dir> [--site <n>]`, `packages/polaris-dossier/src/bundle.ts`) and standalone verifier (`verifyDossierBundle`) packaging admitted `site/<n>/` `.html` and `.json` files byte-for-byte under `dossier/` alongside a self-contained static provenance first page `index.html` (strict CSP first in `<head>`, zero `<script>`, dark/light/print/reduced-motion CSS) naming the full pinned commit, deterministic UTC ISO-8601 date from the run/render record, honest review state, operator-declared provider (`[Inferred]`, never secrets), source policy version and SHA-256 digest (`[Inferred]`), and non-circular `contentDigest`, plus `bundle-manifest.json` (`polaris-dossier-bundle-manifest/1`) with sorted file digests and non-circular `manifestDigest`; fast-draft bundles carry the exact `FAST_MODE_BANNER` into `index.html` and 100% of bundled HTML pages with fail-closed consistency checks, 100% of relative links and `#fragment` targets are audited from any directory with explicit denominators, symlinks/traversal/SEC-5 matches/tampering fail closed, nothing is written into `<run>`, no flag or command offers exposure beyond the tailnet, and existing render outputs, all five frozen protocol manifests, and provider-mode golden bytes are unchanged.
With the dossier bundle version effective, Polaris has 41 requirements and 1029 scenarios.


**Implementation is in progress.**

- **Completion requires** the full owner workflow and reviewed output from
  the unchanged generator on two separately admitted real projects,
  including source-change regeneration.
  - Existing Butlers presentation and synthetic checks do not prove this
    outcome.
- **Still separately admitted:** project reads, provider egress and output
  writes.
- **Scope of the POC boundary below:** the older single-project POC boundary
  below still describes the existing PWB runtime, not this new generator's
  full authorized implementation target.
- **No model yet:** The current operator path calls no real model or provider.
  No model has been called on that path; the honesty layer and independent
  review remain the current critical path, without provider/effect
  authority.

## Lifecycle stage

**Bounded Three-Surface POC mode (non-release).** Capability 1 and its local
runtime are implemented trusted groundwork.

- **The direction:** on 2026-08-29 the owner directly authorized a
  deliberately bounded proof of concept across Polaris, Trajectory, and
  Orrery, using Butlers as the initial external proving project.
  - For this experiment only, the direction supersedes the
    Capability-1-only and no-external-project-onboarding restrictions.
  - It authorizes implementation outside Capability 1 only where required by
    the experiment; it does not amend doctrine, accepted contracts, or the
    adopted Capability 1 specification.
  - The owning record is `decisions/THREE-SURFACE-POC-MODE-DIRECTION.md`.
- **Its bounds:** the POC remains local, single-project, file-backed,
  human-triggered, and experimental.
  - It does not authorize production release or deployment, autonomous
    adoption of intent, Syzygy-authored implementation code, broad remote
    access, or multi-user support. *(Marked 2026-11-21: release,
    deployment, remote exposure and multi-user use are owner classes under
    D10, and Syzygy itself still writes no code; "autonomous adoption of
    intent" now means adoption outside VIS-4's bounds, since agents adopt
    specifications as recorded agent decisions.)*
- **Its invariants:**
  - desired, execution, and observed state remain distinct;
  - no evidence means Unknown;
  - activity or merge state is never intent satisfaction;
  - human and machine views consume one shared fact model;
  - every positive claim has resolvable provenance.
- **What runs today:** the runnable POC includes
  - a read-only preview of the bounded Bead the scheduler action would
    create or reuse. The write is foreclosed under P-71-Q5;
  - Git-based worker-change observation for the work item;
  - a separately invoked file-backed JUnit capture, ingestion and
    verification path.
- **What that does not prove:** these mechanisms being implemented is not
  evidence that the scheduler created a work item, a worker changed code, or a
  matching test artifact is current in any particular run.
  - The shared model renders the records it actually has and fails closed on
    absent or mismatched evidence.
  - The daemon never runs the observed test suite automatically and Syzygy
    never dispatches a worker or writes implementation code.

Dated groups of acts, 2026-09-01 to 2026-09-05, define human-act
provenance and the PWB authority for the one Butlers content class; each
names its own record.

**2026-09-01 — general trusted-bootstrap transaction.** The owner separately
performed the indivisible five-row general trusted-bootstrap authorization
transaction recorded in
`decisions/GENERAL-TRUSTED-BOOTSTRAP-AUTHORIZATION-ACT.md` and the append-only
`decisions/ACCEPTANCE-ACT-RECORD.md`.

- **It amended** the accepted RFC 0001–0009 bytes at the exact 30-module
  amendment manifest, seven signed contract-coverage artifacts, and
  CC-SPEC-8.
- **State (1) and state (2):** a valid exact-scope human act may now be
  effective in state (1), `owner-adopted (bootstrap, uncorrelated)`, or
  state (2), `Syzygy-verified`; only state (2) is independently verified.
- **It granted no** effect-specific consent, policy approval, registry
  adoption, observation, write, egress, execution, deployment, release,
  recovery, mission, or implementation authority.

**2026-09-02 — PWB state-(1) amendment.** The owner separately performed the
exact PWB state-(1) amendment sign-off recorded in
`decisions/PWB-STATE1-AMENDMENT-ACT.md` and the append-only act record.

- The eleven-artifact package at manifest `14a84aba…b1e` is now the signed
  behavioral authority: PWB-REQ-005 and PWB-REQ-022 accept valid exact-scope
  human acts in state (1) or state (2), preserve the exact state, fail
  invalid acts closed and never call state (1) independently verified.
- This sign-off created no consent, policy approval, registry adoption,
  body-read or implementation authority.

**2026-09-05 — PWB truth-and-readiness packet.** All three acts of the packet
are performed; consent is unchanged.

- **Decision 1:** the owner signed Decision 1 of the PWB truth-and-readiness
  packet, recorded in `decisions/PWB-TRUTH-READINESS-AMENDMENT-ACT.md` and the
  append-only act record: the eleven-artifact package at
  `contracts/candidates/pwb-truth-policy-amendment/PWB-BEHAVIOR-AMENDMENT-MANIFEST.txt`
  supersedes the 2026-09-02 digests as the signed behavioral authority
  (closed fact/precedence grammar, inert-code admission, deterministic
  resource envelope, one transient verbatim baseline requirement, PWB-REQ-021
  readiness).
- **Decision 2:** the same day the owner approved Decision 2, the amended
  secret-classification policy, as a separate state-(1) act bound to the
  policy's own SHA-256 and recorded in
  `decisions/PWB-SECRET-CLASSIFICATION-POLICY-AMENDMENT-ACT.md`; it
  supersedes the 2026-09-02 policy approval for that role only, and that
  earlier record stays immutable history.
- **Decision 3:** the owner then adopted Decision 3, the amended observer
  registry entry, the same way
  (`decisions/PWB-OBSERVER-REGISTRY-ENTRY-AMENDMENT-ACT.md`), superseding the
  2026-09-02 adoption for the registry role only.
- **Implementation continuation:** the owner then continued PWB
  implementation authorization for the 2026-09-05 amendment by direct
  direction the same day
  (`decisions/PWB-IMPLEMENTATION-AUTHORIZATION-CONTINUATION-ACT.md`, closing
  bead syzygy-8i7): the amended semantics, policy and registry entry are now
  the implementation target, with every 2026-09-02 exclusion retained and no
  new authority added.

**Later on 2026-09-02 — the three effect-specific acts, then implementation
authorization.** The owner performed the three separate effect-specific acts
PWB-REQ-005 requires, each a state-(1) act bound to its artifact's own
SHA-256 at frozen subject `48e0f5d`:

- observation consent for the configured Butlers repository
  (`decisions/PWB-BUTLERS-OBSERVATION-CONSENT-ACT.md`);
- approval of the concrete secret-classification policy
  (`decisions/PWB-SECRET-CLASSIFICATION-POLICY-ACT.md`);
- adoption of the project-shape observer registry entry
  (`decisions/PWB-OBSERVER-REGISTRY-ENTRY-ACT.md`).

What those acts do, and what followed:

- Each is recorded in the append-only act record with A1 explicitly absent;
  none is independently verified.
- Together they close the effect gate for the one Butlers project-shape
  content class. They grant no implementation authority by themselves.
- The owner then granted **PWB implementation authorization** the same day
  (`decisions/PWB-IMPLEMENTATION-AUTHORIZATION-ACT.md`, closing task 1.8):
  the owner's one-word reply is recorded verbatim with the recorder's
  explicit scope reading.
  - Implementation of tasks §2–§5 is now dispatchable in the ordinary
    implementation plane.
  - The first Butlers body read is lawful only after the implementation
    itself evaluates the three acts under PWB-REQ-005, and only for the
    consented content class.

## The launch path, in one table

The launch target is **Capability 1 — Project registration and honest shape
visibility**. Its contract prerequisite is **Waves A + B only**.
*(Marked 2026-12-06: Capability 1 was the project's first launch target and
is implemented groundwork. A surface's first specification of record now runs
its own launch gate; Trajectory's records live under
`docs/launch-gate/trajectory/`.)*

| Step | State | Owning record |
|---|---|---|
| Wave A (RFC 0001–0006, 19 modules) | **ACCEPTED — original act performed 2026-08-17.** The owner wrote the exact phrase over the RD-31b-confirmed argument `8972d963…`; the 19 modules were installed at `contracts/rfcs/` under shape (M). That act-time manifest remains immutable history. The installed modules remain accepted. The 2026-09-01 30-module contract-amendment manifest records that historical amendment and the adoption log records later agent successors. | `decisions/ACCEPTANCE-ACT-RECORD.md`; historical tag `wave-a-accepted-2026-08-17`; `contracts/candidates/general-trusted-bootstrap-authorization/CONTRACT-AMENDMENT-MANIFEST.txt` |
| Wave B (RFC 0007–0009 + the three surfaces, 11 modules) | **ACCEPTED — original act performed 2026-08-17, after Wave A.** The owner wrote the exact phrase over the RD-32c-confirmed argument `193e3c1e…`; the 11 modules were installed under shape (M). That act-time manifest remains immutable history. The installed modules remain accepted. The same 2026-09-01 manifest records that historical amendment and the adoption log records later agent successors. | `decisions/ACCEPTANCE-ACT-RECORD.md`; historical tag `wave-b-accepted-2026-08-17`; `contracts/candidates/general-trusted-bootstrap-authorization/CONTRACT-AMENDMENT-MANIFEST.txt` |
| Waves C1/C2/D1/D2 | **Deferred** — candidate, not accepted, not used by the launch target, not offered. Not retired. | `contracts/candidates/DEFERRED-WAVE-POSTURE.md` |
| Owner rulings, 2026-08-16 | **P-31, P-33, P-35, P-36, P-37, P-38, P-39, P-40 ruled** in one adversarially-reviewed sitting, plus P-34 below. Zero contract bytes moved; both wave confirmations survive. | `decisions/DECISION-HISTORY.md` §"Resolved on 2026-08-16 (owner ruling via adversarially-reviewed questionnaire packet)"; each row names its owning record |
| Capability 1 launch-gate policy | [Observed] **Owner-approved v2.5 / schema 2.1**, 2026-09-15: RD-56 f11 and P-53 corrected. RD-67 f1 and RD-68 f1 remain disclosed; F5 remains unpromoted. Historical review verdicts and P-34 approval remain unchanged. | `decisions/LAUNCH-GATE-V2.5-AUTHORITY-DECISION.md`; predecessor `decisions/LAUNCH-GATE-AUTHORITY-DECISION.md` |
| P-41 + P-42, offered jointly | **PERFORMED — original acts 6 and 7, 2026-08-17, one sitting** (the joint-sitting requirement satisfied). CC-SPEC-1…11 and CC-IMPACT-1…7 remain **in force as owner-confirmed craft**. The original act-time statements and digests remain immutable history. The 2026-09-01 transaction separately amended CC-SPEC-8 at the current policy digest; CC-IMPACT was not amended. | `decisions/ACCEPTANCE-ACT-RECORD.md`; `.syzygy/governance/policies/craft-and-care/INSTALL-RECORD.md`; historical tag `craft-acts-6-7-confirmed-2026-08-17` |
| General trusted-bootstrap authorization transaction | **PERFORMED 2026-09-01 — one indivisible five-row transaction.** RFC 0001–0009 remain accepted at the amended 30-module manifest; the Capability 1 and Three-Surface coverage files plus five PWB coverage artifacts are amended; CC-SPEC-8 is amended. State (1) and state (2) may each carry an effective valid human act, but only state (2) is independently verified. At this act PWB-REQ-005/022 remained state-(2)-only; the separate 2026-09-02 act below superseded that behavior. RFC 0010/0011 remain candidate. | `decisions/GENERAL-TRUSTED-BOOTSTRAP-AUTHORIZATION-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/general-trusted-bootstrap-authorization/TRANSACTION-MANIFEST.txt` |
| Contract readability restyle (RFC 0001–0009) | **PERFORMED 2026-09-28 — link 2 of the contract successor chain.** 29 of the 30 accepted modules take their CC-REV-8 restyled bytes on both mirrors; clause leads, front matter and headings are unchanged, and `RFC-0007/rendering-and-surface.md` stays bound where it was. Grants no implementation or other permission. | `decisions/CONTRACT-READABILITY-RESTYLE-ADOPTION-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/contract-readability-restyle/CONTRACT-AMENDMENT-MANIFEST.txt` |
| Specification-policy readability restyle (CC-SPEC, CC-IMPACT) | **PERFORMED 2026-09-28.** Both in-force specification policies take their CC-REV-8 restyled bytes; every clause identifier, lead and heading is unchanged, and the three disclosed banner fixes are in. The act-6, act-7 and bootstrap-transaction digests for them are now history. Grants no implementation or other permission. | `decisions/SPEC-POLICY-READABILITY-RESTYLE-ADOPTION-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/spec-policy-readability-restyle/SPEC-POLICY-AMENDMENT-MANIFEST.txt` |
| Specification readability successors (Three-Surface POC, Capability 1, Polaris generator base, Polaris understanding) | **PERFORMED 2026-09-29 — four separate owner acts in one sitting.** Each adopted specification's proposal and design take their CC-REV-8 restyled bytes, with present-tense status banners naming the acts that adopted them; the POC also takes its restyled requirement layout and regenerated dependencies. Every requirement identity, scenario and warrant is unchanged. Grants no implementation or other permission. | `decisions/THREE-SURFACE-POC-READABILITY-SUCCESSOR-ACT.md`; `decisions/CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md`; `decisions/POLARIS-GENERATOR-BASE-READABILITY-SUCCESSOR-ACT.md`; `decisions/POLARIS-UNDERSTANDING-READABILITY-SUCCESSOR-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| PWB observer-registry currency and briefing amendment | **PERFORMED 2026-09-30 — one superseding `adopt-registry-entry` act, state (1), bound to the entry's own SHA-256.** The registry entry moves to version `1.2.0-candidate.1`: 13 declared per-class currency bounds under one closed semantics block (an undeclared class stays Unknown; an out-of-bound assessment is a typed result), and one further response ceiling, `maxBriefingResponseBytes`, for single-claim briefing views. Supersedes the 2026-09-05 registry adoption for the registry role only. No code consumes the new fields until a separate continuation direction *(marked 2026-10-21: given for the currency bounds and semantics block only, as `decisions/PWB-M2-SLICE-5-IMPLEMENTATION-CONTINUATION-DIRECTION.md` states; `maxBriefingResponseBytes` stays unread)*; no briefing route is served before its machine-view specification is signed off. Itself superseded for the registry role on 2026-10-02 by the behaviour-contract re-pin. | `decisions/PWB-OBSERVER-REGISTRY-CURRENCY-BRIEFING-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-registry-currency-briefing-amendment/` |
| PWB behaviour-contract re-pin, secret policy and registry entry (`syzygy-jloi`) | **PERFORMED 2026-10-02 — two separate superseding state-(1) acts, each bound to its artifact's own SHA-256, plus plain continuation direction C.** The secret-classification policy (`approve-policy`, superseding the 2026-09-05 approval) and the observer registry entry (`adopt-registry-entry`, superseding the 2026-09-30 adoption) now pin `governingBehaviorContract` to the PWB `spec.md` signed as `pwb-readability-successor-v1.0`, and name that sign-off; nothing else in either file moves, and no version label changes. Given by one option selection ("A + B + C now"), not typed phrases; the question's garbled parenthetical is disclosed and the binding is to the manifest rows. By direction C the body-read gate evaluates the two new acts; no new field is read. Bound to the round-1 notes-only `CONFIRM WITH EXCEPTIONS`. | `decisions/PWB-SECRET-CLASSIFICATION-POLICY-BEHAVIOR-CONTRACT-REPIN-ACT.md`; `decisions/PWB-OBSERVER-REGISTRY-BEHAVIOR-CONTRACT-REPIN-ACT.md`; `decisions/OWNER-INSTRUCTIONS-2026-10-02-PWB-BEHAVIOR-CONTRACT-REPIN.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-behavior-contract-repin/` |
| Public-source screening scope v4, span (P-110) | [Observed] **PERFORMED 2026-10-20 — a superseding state-(1) `approve-policy` act.** The selected span policy and bounded installation travel together; the five round-4 notes remain in their preserved dispositions. The separate owner direction owns the installation scope. Existing consent and source gates continue to decide reads; act recording alone is not verification of runtime effect. | `decisions/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V4-ACT.md`; `decisions/OWNER-DIRECTION-SCREENING-V4-SPAN-INSTALL-2026-10-20.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `docs/evidence/p110-span-install-corrections-2026-10-21.md` |
| Public-source screening scope v7, script (`syzygy-pdja.5`) | [Observed] **PERFORMED 2026-11-06 — a superseding state-(1) `approve-policy` act**, recorded at `.syzygy/governance/decisions/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V7-ACT.md`, with its install. *(Marked 2026-11-09: superseded that day, for the `approve-policy` role only, by the version-8 act in the next row; the sentence stands as history.)* A page's policy is a closed directive set and pages may carry renderer-written hash-allowed scripts. [Observed] The pinned hash set is empty, so no page carries a script yet: that takes a signed dossier spec version and its implementation. | Recorded with its install; the carried exceptions' storage and `window.open` tests wait for a script (`syzygy-pdja.3`). |
| Public-source screening scope v8, source visibility (`syzygy-pdja.21`) | [Observed] **PERFORMED 2026-11-09 — a superseding state-(1) `approve-policy` act**, recorded at `.syzygy/governance/decisions/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V8-ACT.md` from the owner's held selection of 2026-11-08, with its install. A pair is public only when every effective record states public. Otherwise it is private: no fetch and no partial redaction, and, in the act's words, "no object id or size of an excluded or withheld blob outside the run directory's check records and review packets". A third outcome refuses every read: "A consent record whose kind or pair cannot be read refuses every read", public pairs included. "No rule for a public repository is relaxed." Supersedes the 2026-11-06 version-7 act, for the `approve-policy` role only. Recording the act alone does not verify its runtime effect. | `decisions/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V8-ACT.md`; `decisions/OWNER-SELECTION-SCREENING-SCOPE-V8-2026-11-08.md`; `decisions/OWNER-DIRECTION-LAUNCH-CONSENT-IMPLEMENTATION-2026-11-09.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| Observer registry machine ceiling (P-114) | [Observed] **PERFORMED 2026-10-20 — a superseding state-(1) `adopt-registry-entry` act.** The owner selected `pwb-registry-machine-ceiling-amendment-v1.0` together with exact Ask 2 items 1–5. The one registry ceiling and matching implementation constant are 16 MiB; all other registry bytes, the reviewed proposal and predecessor acts are preserved. This supersedes the registry role of the 2026-10-02 re-pin only. Recorded approval and source implementation establish no runtime-admission result; the separate owner direction owns installation scope. | `decisions/PWB-OBSERVER-REGISTRY-MACHINE-CEILING-ACT.md`; `decisions/OWNER-DIRECTION-MACHINE-CEILING-INSTALL-2026-10-20.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `docs/evidence/p114-machine-ceiling-install-2026-10-21.md` |
| Polaris understanding dependency-union successor (`syzygy-c51h`) | **PERFORMED 2026-10-02 — one digest-bound successor act over one file.** The amendment's generated `GOVERNING-DEPENDENCIES.md` is regenerated from its specification's warrants blocks: the policies class gains `CC-REV-8`, which REQ-polaris-generation-004 already declared. No other byte of the amendment moves; it supersedes the 2026-09-29 understanding readability act for that one file only. Given by one option selection ("Sign off"), late on 2026-10-02 local time, recorded 2026-10-03; act instant 2026-10-02 UTC. Bound to the round-1 notes-only `CONFIRM WITH EXCEPTIONS`. Grants no implementation or other permission. | `decisions/POLARIS-UNDERSTANDING-DEPENDENCY-UNION-SUCCESSOR-ACT.md`; `decisions/OWNER-INSTRUCTIONS-2026-10-02-POLARIS-UNDERSTANDING-DEPENDENCY-UNION.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/polaris-understanding-dependency-union-successor/` |
| Response-ceiling reading under compression (P-77 Q2) | **Issued 2026-09-30 — plain owner direction.** Each "final encoded HTTP body" response ceiling measures the body before any HTTP content coding, including ceilings adopted later; gzip may ship only when it shrinks the body, so bytes sent never exceed bytes checked. No ceiling value, route or specification byte changes. Unblocks M10 slice 4b. | `decisions/POLARIS-RESPONSE-CEILING-READING-DIRECTION.md`; `decisions/POLARIS-RESPONSE-CEILING-READING-DECISION-PACKET.md` |
| Version-tagged sign-off for implementation-phase artifacts (Scope A) | **Issued 2026-10-02 — plain owner direction.** For the PWB specification deltas, the observer registry entry and the queued contract successors, the owner's selection of an option naming a package and a `major.minor` version is the sign-off, bound by the git tag `<package>-v<major>.<minor>`; no typed phrase and no digest argument. Doctrine, accepted contracts and every act already performed keep their digests. Recorder: `scripts/record_versioned_signoff.py` (covers the RFC-0007 scoped-values successor and lane B so far). | `decisions/OWNER-DIRECTION-VERSIONED-SIGNOFF-SCOPE-A-2026-10-02.md` |
| PWB opening-band aggregate scenario (P-71 Q7) | **PERFORMED 2026-10-01 — one amendment act over the eleven PWB behavioral artifacts, bound to its manifest digest.** PWB-REQ-010 gains one conditional scenario: if Polaris's first reading level renders an aggregate over the Unknown project-shape claims of one evaluation before the first capability catalog, there is exactly one, it displaces no category, it carries the PWB-REQ-007 tuple with separate primary and secondary counts and no headline status, and every counted claim stays disclosed in place. Nothing requires the band to be built. Authorizes no implementation; slice 3 needs a separate authorization and slices 4–5 stay gated on `syzygy-dov.26`. *(Marked 2026-10-21: `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` gives slice 3's authorization, in force from that record's owner-confirmation line. It covers exactly this signed text for M4 slice 3 only, bead `syzygy-dov.4.2`, in the shared-model WIP-one chain. It excludes any count of members under the no-bound condition, which waits for `syzygy-dov.19`'s act [superseded 2026-10-21: that act was given at 2026-10-21T12:00:00Z, and `decisions/PWB-M2-SLICE-5-IMPLEMENTATION-CONTINUATION-DIRECTION.md` covers the band's count only as its B11 states, with slice 5 landing first]. Slices 4–5 stay gated.)* Bound to round 11's notes-only `CONFIRM WITH EXCEPTIONS`. | `decisions/PWB-OPENING-BAND-SCENARIO-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-opening-band-scenario/` |
| PWB exact-source render-mode amendment (P-81 Q1) | **PERFORMED 2026-10-02 — one amendment act over the eleven PWB behavioral artifacts, bound to its manifest digest.** PWB-REQ-011 serves every admitted source in one of two render modes (requirement-section or whole-body) behind the same complete-body authority, secret and inert-content gates; the nine withheld sources stay unserved and no content class widens. Authorizes no implementation; the M14 slices need a separate authorization. Bound to a fresh round's notes-only `CONFIRM WITH EXCEPTIONS`. | `decisions/PWB-EXACT-SOURCE-RENDER-MODE-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-exact-source-render-mode-scenario/` |
| Lane B scoped epistemic attributes (P-68) | **DECLINED 2026-10-02 — plain owner direction.** Narrowed to the page-level evaluation stamp it saves about 50 KB [Inferred], short of the 1.4 MB target; the owner closed it and revised the working page target to 1,650,000 bytes. The specification and RFC7-33 stand unamended; nothing was applied. | `decisions/POLARIS-LANE-B-DECLINED-AND-TARGET-REVISED-DIRECTION.md`; `contracts/candidates/pwb-scoped-attributes-amendment/` |
| PWB machine-view amendment (P-72 Q1, P-76 Q3) | **PERFORMED 2026-10-02 — one amendment act over the eleven PWB behavioral artifacts, bound to its manifest digest.** PWB-REQ-020 names two closed categories of machine response beside the machine answer: the derived read-only machine view (`/api/poc/polaris` and the prospective `/api/poc/briefing`) and the generated editorial draft view (`/polaris/draft/<runId>`). Membership changes only by a later signed amendment; a member needing its own ceiling is not served before the registry entry declares it. Authorizes no implementation. *(Marked 2026-10-21: `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` authorizes implementing exactly this signed text, in force from that record's owner-confirmation line; beads `syzygy-dov.10.3` and `syzygy-dov.7.2`. For the draft view, the record-level fields and anchor relation are fenced. The status machine route `syzygy-dov.11.2` sits in neither category and stays under P-78 and the continuation act. The briefing route, `syzygy-dov.5.2`, stays behind `syzygy-dov.19` [superseded 2026-10-21: the `syzygy-dov.19` act was given at 2026-10-21T12:00:00Z; the continuation row below holds the briefing route at `syzygy-bivj`, not at `syzygy-dov.19`].)* Bound to a fresh round's notes-only `CONFIRM WITH EXCEPTIONS`; the draft view's relation to the render-mode anchors is left to the later route amendment. | `decisions/PWB-MACHINE-VIEW-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-machine-view-amendment/` |
| PWB missing-currency disclosure scenario (P-69 Q7a) | **SIGNED v1.0 2026-10-02 — version-tagged sign-off.** PWB-REQ-007 gains one scenario: a class with no effective currency bound renders its claims Unknown with reason `no-currency-bound-declared`, and the unbounded members are never shown as fresh, zero or omitted; an aggregate carries no freshness value of its own and discloses their count through the named disclosure. Authorizes no implementation. *(Marked 2026-10-21: the sign-off itself still authorizes nothing, but implementation of M2 slice 5 over it is continued by `decisions/PWB-M2-SLICE-5-IMPLEMENTATION-CONTINUATION-DIRECTION.md`, within the bounds that record states.)* Bound to a notes-only `CONFIRM WITH EXCEPTIONS` (round 4). | `decisions/PWB-MISSING-CURRENCY-DISCLOSURE-SCENARIO-SIGNOFF-v1.0.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-missing-currency-disclosure-scenario/` |
| PWB dismissal-with-expiry amendment (P-79 Q5) | **SIGNED v1.0 2026-10-02 — version-tagged sign-off.** PWB-REQ-007 admits a recorded, reasoned, expiring human dismissal of an Unknown claim, kept visible and counted apart. Regenerated over the applied missing-currency text; the owner selected "Sign off v1.0 (Recommended)". Authorizes no implementation. *(Marked 2026-10-21: `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` authorizes implementing exactly this signed text, in force from that record's owner-confirmation line, for the no-home arm only, with other behaviour on synthetic fixtures. There is no record home in code and no write path. The retained re-read limb stays unbuilt, and nothing changes what is retained. Bead `syzygy-dov.12.3` still waits on `syzygy-dov.12.1`.)* Bound to a notes-only `CONFIRM WITH EXCEPTIONS` (round 6); tag `pwb-dismissal-expiry-amendment-v1.0` on the merged sign-off commit. | `decisions/PWB-DISMISSAL-EXPIRY-AMENDMENT-SIGNOFF-v1.0.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-dismissal-expiry-amendment/` |
| PWB container-shape profile amendment (N8, `syzygy-u05.8`) | **SIGNED v1.0 2026-10-02 — version-tagged sign-off.** Each project's profile declares its container shapes from closed nine-shape and eight-key-form lists, with no built-in fallback once a profile is loaded. *(Marked 2026-10-21: `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` authorizes implementing exactly this signed text, in force from that record's owner-confirmation line, for M8 slices 1, 3 and 4, slice 6 as design only, and slice 5 limbs 1–4 (`syzygy-dov.8.2`, `syzygy-dov.8.3`). Limb 5 stays behind the registry-entry act (`syzygy-dov.24`).)* Bound to the round-7 notes-only CONFIRM WITH EXCEPTIONS; tag `pwb-container-shape-profile-amendment-v1.0`. | `contracts/candidates/pwb-container-shape-profile-amendment/`; `decisions/PWB-CONTAINER-SHAPE-PROFILE-AMENDMENT-SIGNOFF-v1.0.md` |
| PWB item-depth amendment (P-81 Q5, `syzygy-dov.14.2`) | **SIGNED v1.0 2026-10-02 — version-tagged sign-off.** PWB-REQ-015 extends the deep dive from capabilities to every declared catalog item, with a separate governing-intent relation claim per item; the relation claim stays Unknown (`no-currency-bound-declared`) until a later change admits a relation source and a currency bound, and a capability keeps its contract band only when exactly one item matches it by declared key. Authorizes no implementation. *(Marked 2026-10-21: `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` authorizes implementing exactly this signed text, in force from that record's owner-confirmation line, but sequenced after `syzygy-dov.19`'s act. Every relation claim needs the missing-currency disclosure, which no plain direction covers [superseded 2026-10-21: the `syzygy-dov.19` act was given at 2026-10-21T12:00:00Z, and its B11 in `decisions/PWB-M2-SLICE-5-IMPLEMENTATION-CONTINUATION-DIRECTION.md` covers item depth's relation claims, with slice 5 landing first, so the wait on that act is over and the wait on slice 5 remains]. Bead `syzygy-dov.14.4`.)* Bound to the round-3 notes-only CONFIRM WITH EXCEPTIONS; tag `pwb-item-depth-amendment-v1.0`. | `contracts/candidates/pwb-item-depth-amendment/`; `decisions/PWB-ITEM-DEPTH-AMENDMENT-SIGNOFF-v1.0.md` |
| PWB readability successor (`syzygy-73e.5.5`) | **SIGNED v1.0 2026-10-02 — version-tagged sign-off.** Restyles the signed PWB `spec.md`, `proposal.md` and `design.md` (with `GOVERNING-DEPENDENCIES.md` regenerated): a non-normative reading guide, requirements in labelled blocks keeping their exact words, every scenario byte-equal, proposal and design in plain present tense. Changes no requirement. Bound to the round-1 notes-only CONFIRM WITH EXCEPTIONS; tag `pwb-readability-successor-v1.0`. | `contracts/candidates/pwb-readability-successor/`; `decisions/PWB-READABILITY-SUCCESSOR-SIGNOFF-v1.0.md` |
| PWB tree-framing amendment (`syzygy-73e.9`) | **SIGNED v1.0 2026-10-03 — version-tagged sign-off.** PWB-REQ-014 gives `/polaris` model-derived one-sentence openings (weakest child label, scope if partial, no counts) for every group, keeps Butlers text verbatim, and admits static SVG diagrams only for relationships the independent rendered-design review lists, each drawn element a labelled claim with a text equivalent. Authorizes no implementation (`syzygy-73e.20`). *(Marked 2026-10-15: no longer true of the amendment as a whole. The sign-off itself still authorizes nothing, but the owner direction `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md` item 3 authorizes implementing exactly this signed text, last in the shared-model WIP-one chain.)* *(Marked 2026-10-21: "last in the chain" no longer holds. `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` appends five links after tree framing: opening band, container shape, M12 slices 1–2 (position only), dismissal, and item depth (after `syzygy-dov.19`'s act [superseded 2026-10-21: that act was given; item depth now follows slice 5, per the continuation row below]). Tree framing is still last of the 2026-10-15 links.)* Bound to the round-2 notes-only CONFIRM WITH EXCEPTIONS; tag `pwb-tree-framing-amendment-v1.0`. | `contracts/candidates/pwb-tree-framing-amendment/`; `decisions/PWB-TREE-FRAMING-AMENDMENT-SIGNOFF-v1.0.md` |
| PWB anchor-resolution amendment (`syzygy-u05.9`, N9 PWB half, P-96) | **SIGNED v1.0 2026-10-14 — version-tagged sign-off.** PWB-REQ-014 gives every machine-narrative anchor one shape naming its block, and each anchored block and the narrative a counted `anchorsResolved` pair against the machine answer; every narrative unit stays `non-citable` (Q2 "Keep RFC7-3", Q3 "Leave it", Q4 "Machine only"). Authorizes no implementation. *(Marked 2026-10-15: implementation of exactly this signed text is now authorized by `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md`; bead `syzygy-u05.21`.)* Bound to the N9 round-2 notes-only CONFIRM WITH EXCEPTIONS (notes open in the sibling `ROUND-2-DISPOSITIONS.md`); tag `pwb-anchor-resolution-amendment-v1.0`. Moves `spec.md` again, so the P-95 re-pin package is stale (`syzygy-fxro`, `syzygy-2g0d`). | `contracts/candidates/pwb-anchor-resolution-amendment/`; `decisions/PWB-ANCHOR-RESOLUTION-AMENDMENT-SIGNOFF-v1.0.md` |
| Three-Surface POC block-provenance amendment (`syzygy-u05.9`, N9 POC half, P-97) | **SIGNED v1.0 2026-10-14 — version-tagged sign-off, under the Scope A extension to POC amendments.** POC-REQ-001 and POC-REQ-010 state each observation's provenance once, in the shared shape, and no row restates its revision or capture instant (Q3 "Two identity values"). Authorizes no implementation. *(Marked 2026-10-15: implementation of exactly this signed text is now authorized by `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md`; bead `syzygy-u05.19`.)* Bound to the same N9 round-2 raw; tag `three-surface-poc-block-provenance-amendment-v1.0`. | `contracts/candidates/three-surface-poc-block-provenance-amendment/`; `decisions/THREE-SURFACE-POC-BLOCK-PROVENANCE-AMENDMENT-SIGNOFF-v1.0.md`; `decisions/OWNER-DIRECTION-SCOPE-A-POC-AMENDMENTS-2026-10-14.md` |
| PWB class-granular extraction amendment (M15, P-86) | **SIGNED v1.0 2026-10-14 — version-tagged sign-off.** PWB-REQ-002: one failing class no longer makes its whole source Unknown, an unenumerated heading is surfaced as a counted Unknown with the headings listed, and counts made without a read root index say so (Q2 "Unknown, list headings", Q3 "Independent + note", Q4 "Multi-heading rows", Q5 "First ready lands first", Q6 "Separate REQ-004 delta", Q7 "Its body was read", Q8 "Drafted order"). Authorizes no implementation. *(Marked 2026-10-15: implementation of exactly this signed text, its Q8 code change included, is now authorized by `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md`; bead `syzygy-dov.15.2`.)* Bound to the round-4 notes-only CONFIRM WITH EXCEPTIONS (notes open in the sibling `ROUND-4-DISPOSITIONS.md`); tag `pwb-class-granular-extraction-amendment-v1.0`. Moves `spec.md` again, so the P-95 re-pin package stays stale (`syzygy-fxro`, `syzygy-2g0d`). | `contracts/candidates/pwb-class-granular-extraction-amendment/`; `decisions/PWB-CLASS-GRANULAR-EXTRACTION-AMENDMENT-SIGNOFF-v1.0.md` |
| PWB accessible-name amendment (`syzygy-u05.12`, N12 slice C, P-99) | **SIGNED v1.0 2026-10-15 — version-tagged sign-off.** PWB-REQ-016: on every Polaris page served at one whole-project evaluation, focusable elements with different targets get different browser-computed accessible names (a shared visible label starts the name, and an exact-source link adds the source's path), and headings run from one `h1` with no skipped level, each check reporting its denominator (Q2 "All focusable", Q3 "One h1, no skips", Q4 "File a POC-REQ-061 bead" (`syzygy-k0np`), Q5 "First ready lands first", Q6 "Every Polaris page", Q7 "Label + source path", Q8 "No exemption"). Q1 "Sign v1.0" carried to the version regenerated over P-86 under the owner's cycle-3 answer "Carry if review clears" (`decisions/OWNER-DIRECTION-CONFIRMATION-CYCLE-3-2026-10-14.md`). Authorizes no implementation. *(Marked 2026-10-15: implementation of exactly this signed text is now authorized by `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md`; bead `syzygy-u05.22`.)* Bound to the round-4 notes-only CONFIRM WITH EXCEPTIONS (notes open in the sibling `ROUND-4-DISPOSITIONS.md`); tag `pwb-accessible-name-amendment-v1.0`. Moves `spec.md` again, so the P-95 re-pin package stays stale (`syzygy-fxro`, `syzygy-2g0d`), and P-98 and P-85 are regenerated over it before they are offered. | `contracts/candidates/pwb-accessible-name-amendment/`; `decisions/PWB-ACCESSIBLE-NAME-AMENDMENT-SIGNOFF-v1.0.md` |
| PWB opening-index amendment (`syzygy-u05.12`, N12 slice A, P-98) | **SIGNED v1.0 2026-10-15 — version-tagged sign-off.** PWB-REQ-010: the first reading level begins with an index of nine rows, one per PWB-REQ-021 walkthrough identity, each routed to a target the specification declares and showing the word offset where that target begins, then one stopping line giving the largest offset and the page's word total; presentation measurements only, never a verdict, claim or walkthrough fact (RFC7-31) (Q2 "Walkthrough identities", Q3 "Words visible on arrival", Q4 "Human surface only", Q5 "Existing roles", Q6 "Leave for now", Q7 "Covered by syzygy-k0np", Q8 "Names from the table", Q9 "Keep name and place", Q10 "The opening window", Q11 "Step outward", Q12 "Disclose it, as now"). Q1 "Sign v1.0" carried to the version regenerated over P-99 under the owner's cycle-3 answer "Carry if review clears" (`decisions/OWNER-DIRECTION-CONFIRMATION-CYCLE-3-2026-10-14.md`). Implementation of exactly this signed text is covered on landing by `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md` (bead `syzygy-u05.23`, gate `syzygy-00ls`). Bound to the round-5 notes-only CONFIRM WITH EXCEPTIONS (notes in the sibling `ROUND-5-DISPOSITIONS.md`); tag `pwb-opening-index-amendment-v1.0`. Moves `spec.md` again, so the P-95 re-pin package stays stale (`syzygy-fxro`, `syzygy-2g0d`), and P-85 is regenerated over it before it is offered. | `contracts/candidates/pwb-opening-index-amendment/`; `decisions/PWB-OPENING-INDEX-AMENDMENT-SIGNOFF-v1.0.md` |
| Three-Surface POC governing-intent amendment (`syzygy-u05.10`, N10, P-100) | **SIGNED v1.0 2026-10-14 — version-tagged sign-off, under the Scope A extension to POC amendments.** POC-REQ-014: every work item's governing intent renders as a counted Unknown with a reason and route; nothing is guessed from a title and no new field is read. Q1 "Syzygy's records only" is recorded as the direction for the later link amendment and authorizes nothing now; Q3 "Keep deferred". Authorizes no implementation. *(Marked 2026-10-15: implementation of exactly this signed text is now authorized by `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md`; bead `syzygy-u05.20`. The Q1 link amendment stays unauthorized.)* Bound to the round-3 notes-only CONFIRM WITH EXCEPTIONS (package digest; notes open in the sibling `ROUND-3-DISPOSITIONS.md`); tag `three-surface-poc-governing-intent-amendment-v1.0`. The package has no manifest; its record carries the applied rows. | `contracts/candidates/three-surface-poc-governing-intent-amendment/`; `decisions/THREE-SURFACE-POC-GOVERNING-INTENT-AMENDMENT-SIGNOFF-v1.0.md` |
| Three-Surface POC vocabulary and epistemic-record amendment (P-108, the narrower redraft of parked P-84) | **SIGNED v1.0 2026-10-15 — version-tagged sign-off, under the Scope A extension to POC amendments.** POC-REQ-055 (new): every relationship carries an RFC1-25 name in a role pair the table assigns it, or an outside-closed-vocabulary flag with a reason; POC-REQ-060 (amended): Observed, Inferred and Unknown in one record shape on every entity and relationship, Inferred only from an agent's assertion with no production constructor. Q2 answered by signing with its recommended arm, "Marked renderings only". The POC specification now reads 26 requirements and 28 scenarios. Authorizes no implementation; none is authorized yet. *(Marked 2026-10-21: "none is authorized yet" no longer holds. `decisions/OWNER-DIRECTION-P108-IMPLEMENTATION-2026-10-21.md` authorizes implementing exactly this signed text through M9 slices 4a, 4b and 8 only, with one added acceptance condition on the marker populations. Slices 5, 6b and 7 stay excluded.)* Review-2 note 13 (a zero marker population passes the rendering limbs) is the follow-up amendment bead `syzygy-nw3o`; deferred-scope questions D1–D4 stay open (`syzygy-vk3f`). Bound to the round-2 notes-only CONFIRM WITH EXCEPTIONS (notes in the sibling `ROUND-2-DISPOSITIONS.md`); tag `three-surface-poc-vocabulary-epistemic-amendment-v1.0`. | `contracts/candidates/three-surface-poc-vocabulary-epistemic-amendment/`; `decisions/THREE-SURFACE-POC-VOCABULARY-EPISTEMIC-AMENDMENT-SIGNOFF-v1.0.md` |
| CAP1 trusted-bootstrap consent amendment (P-109, `syzygy-u2a.1`) | **ADOPTED v1.0 2026-10-15 — version tag, under the Scope A extension to this one package.** Fully replaces CAP1-REQ-011 and CAP1-REQ-046: an owner consent act that explicitly selects RFC3-16(a) state (1) admits observation of exactly that repository without an audit service; every invalid act state fails closed; both channels disclose "owner-adopted (bootstrap, uncorrelated)". The bound Capability 1 bytes are not edited: the effective specification is the composition the change declares (42 requirements, 57 scenarios), and its generated `ADOPTION.md` supersedes the predecessor coverage surfaces round-4 note 1 names. Round-4 note 2 (refusal disclosure need not name the refused artifact) stays a known gap (`syzygy-0v4l`, a v1.1). Bounded implementation authorized the same day (row below). Tag `cap1-trusted-bootstrap-consent-v1.0`. | `openspec/changes/cap1-trusted-bootstrap-consent/ADOPTION.md`; `decisions/CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md`; `decisions/OWNER-DIRECTION-SCOPE-A-CAP1-TRUSTED-BOOTSTRAP-CONSENT-2026-10-15.md` |
| CAP1 consent implementation (P-109 Q3) | **AUTHORIZED 2026-10-15 — plain owner direction.** Exactly the adopted v1.0 text, through `syzygy-u2a.2` then `.6`–`.9`; record encoding and interface reviewed before code; no provider, credentials, retention store, real-project read, egress or release; the daemon never executes observed code; reviewed and verified per craft-and-care. | `decisions/OWNER-DIRECTION-CAP1-CONSENT-IMPLEMENTATION-2026-10-15.md` |
| Specification readability reconciliation (`syzygy-73e.5.6`) | **Recorded 2026-10-02 — technical record, no act.** All five readability successors have terminal owner outcomes (four digest acts 2026-09-29, PWB by version tag 2026-10-02), each still binding the bytes on disk; the CAP1-REQ, POC-REQ, PWB-REQ and effective REQ-polaris-generation populations are re-derived by two methods, with default routes and generated dependency rows checked against them. Found stale inside bound bytes, each needing its own owner act and none performed: the observer registry entry and the secret-classification policy pin a superseded PWB `spec.md` digest (`syzygy-jloi`) [superseded 2026-10-02: both re-pinned by the behaviour-contract re-pin acts; R6 now reports 0] [superseded 2026-10-03: the PWB tree-framing sign-off moved `spec.md` past the re-pinned row, so R6 reports both pins again (Unknown) until a further re-pin act; the reconciliation is re-derived to name that sign-off as the PWB child's later successor and the PWB census is 17 requirements / 51 scenarios (record §10)] [superseded 2026-10-14: the PWB anchor-resolution and POC block-provenance sign-offs moved both specs again; the reconciliation names each as its child's latest successor, and the PWB census is 17 requirements / 52 scenarios] [superseded 2026-10-14, later: the PWB class-granular and POC governing-intent sign-offs moved both specs again and are now each child's latest successor; the PWB census is 17 requirements / 56 scenarios and the POC census 25 / 26] [superseded 2026-10-15: the PWB accessible-name sign-off moved PWB `spec.md` again and is now the PWB child's latest successor; the PWB census is 17 requirements / 58 scenarios] [superseded 2026-10-15, later: the PWB opening-index sign-off moved PWB `spec.md` again and is now the PWB child's latest successor; the PWB census is 17 requirements / 63 scenarios] [superseded 2026-10-15, P-108: the POC vocabulary and epistemic-record sign-off moved POC `spec.md` again and is now the POC child's latest successor; the POC census is 26 requirements / 28 scenarios. The CAP1 census still reads the bound file alone (42 / 47); the adopted consent overlay's effective 42 / 57 is not yet composed there (`syzygy-5oqc`)] [superseded 2026-11-04: R3 composes the overlay by two methods and the CAP1 census is 42 requirements / 57 scenarios (`syzygy-5oqc`, record §13)], and the understanding amendment's generated dependency union lacks `CC-REV-8` (`syzygy-c51h`) [superseded 2026-10-02: regenerated by the dependency-union successor act; the reconciliation is re-derived to name that act as the understanding child's successor, and R7 now reports 0]. Grants nothing. | `docs/evidence/spec-readability-reconciliation-2026-10-02/README.md`; `scripts/check_spec_reconciliation.py` |
| PWB state-(1) behavioral amendment | **SIGNED 2026-09-02 — exact eleven-artifact package.** Valid state-(1) or state-(2) human acts may satisfy PWB-REQ-005 and PWB-REQ-022 with exact state visible; only state (2) is independently verified, invalid acts fail closed and acts remain warrants. This is behavioral authority only: no effect-specific act, body read or implementation authority was granted. | `decisions/PWB-STATE1-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-state1-amendment/PWB-AMENDMENT-MANIFEST.txt` |
| PWB implementation authorization (task 1.8) | **GRANTED 2026-09-02 — owner direction, state (1), recorded verbatim with the recorder's scope reading.** Authorizes tasks §2–§5 of the signed change as one bounded POC improvement cycle and the first body read of the one Butlers repository for content class `declared-project-shape-text`, after the implementation evaluates the three effect acts under PWB-REQ-005. No write, egress, execution, deployment, release, recovery, mission, second repository, or act-bound-artifact edit. | `decisions/PWB-IMPLEMENTATION-AUTHORIZATION-ACT.md` |
| PWB effect-specific acts (consent, policy, registry) | **PERFORMED 2026-09-02 — three separate state-(1) acts, each bound to its artifact's SHA-256.** Observation consent for the configured Butlers repository and content class `declared-project-shape-text`; the concrete secret-classification policy approved; the read-only, empty-write-surface observer registry entry adopted. A1 explicitly absent; not independently verified; acts are warrants, not evidence of effect. No implementation authority and no body read until task 1.8's separate authorization. | `decisions/PWB-BUTLERS-OBSERVATION-CONSENT-ACT.md`; `decisions/PWB-SECRET-CLASSIFICATION-POLICY-ACT.md`; `decisions/PWB-OBSERVER-REGISTRY-ENTRY-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-effect-acts/PWB-EFFECT-ACTS-MANIFEST.txt` |
| Formal launch administration | **Administration 1 performed 2026-08-18 — verdict `NOT READY`** (10 plain Not-met, 2 scoped, 5 Unknown, 0 reopened). Out-of-family (OpenAI GPT-5.6 Pro), fresh context with disclosed limitations, against commit `71e5986` at approved v2.4; the record validated and its verdict computed by the committed scripts. The strongest findings are stale current-state claims on the default path (since repaired), the contract-index drift (since regenerated), Wave A rejection collapsing the launch path (B4), clone-unreachable D1 rationale (C7), and unbounded governance effort (F6). The 2026-08-09 v1.3 **pilot** (`NOT READY`) remains steering evidence only. | `decisions/launch-gate/ADMINISTRATION-2026-08-18-CAPABILITY-1.json` (the record); `decisions/launch-gate/TREND-LOG.md` |
| Owner rulings, 2026-08-19 (the Administration-1 inputs) | **P-45…P-48 all ruled** in one adversarially-reviewed sitting, applied same day: the **A6 resource envelope stated** (2h/week; Claude-family + occasional GPT 5.6-family review; $200/mo ceiling; 2–3 workstreams) with **syzygy itself named the first proving project** (butlers second); **no governance ceiling** — case-by-case recorded knowingly (F6 stays `Not met`, disclosed, non-conjunct); the **governance-reduction plan adopted as directed work** (§1/§2/§4 retirements executed; §3 awaits the first accepted spec; no deferral created); the **repair cycle bounded at two further administrations** (if Administration 3 is not `READY`, the owner decides directly on the record in hand). Zero contract bytes moved. | `decisions/DECISION-HISTORY.md` §"Resolved on 2026-08-19, second sitting"; records `A6-RESOURCE-ENVELOPE-`, `F6-GOVERNANCE-CEILING-`, `F2-GOVERNANCE-REDUCTION-`, `LAUNCH-REPAIR-STOP-CONDITION-DECISION.md` |
| Owner launch decision | **Made 2026-08-20** — Capability 1 specification authoring authorized, with the `NOT READY` verdict in hand and accepted as diagnostic evidence; the P-48 stop-condition cycle ends early by the owner deciding directly. Specification definition only — no implementation, no implementation planning. | `decisions/CAPABILITY-1-SPECIFICATION-AUTHORING-DECISION.md` |
| OpenSpec (`openspec/`) | **Capability 1 remains ADOPTED: `project-registration-and-honest-shape-visibility`** (schema `spec-driven`, OpenSpec pinned 1.9.0). The owner adopted seven artifacts on 2026-08-20; the 2026-09-01 transaction superseded `CONTRACT-COVERAGE.md`'s digest and the 2026-09-29 readability successor superseded `proposal.md`'s and `design.md`'s, leaving `spec.md`, the other three artifacts and all required behavior unchanged. *(Marked 2026-10-15: "all required behavior unchanged" no longer holds for CAP1-REQ-011 and CAP1-REQ-046, which the adopted overlay `cap1-trusted-bootstrap-consent` v1.0 fully replaces; the bound bytes stay unedited and the effective specification is the composition in that change's `ADOPTION.md`, row above.)* The accepted specification supersedes the Capability 1 charter for required behaviour. Four further changes are in force (POC, PWB, Polaris generator base and understanding amendment); `openspec/README.md` names each one's acts. *(Marked 2026-10-15: a fifth, the CAP1 consent overlay `cap1-trusted-bootstrap-consent`, is in force since its v1.0 adoption.)* | `decisions/CAPABILITY-1-SPECIFICATION-ADOPTION-ACT.md` (original act); `decisions/CAPABILITY-1-READABILITY-SUCCESSOR-ACT.md` (current bytes); `decisions/ACCEPTANCE-ACT-RECORD.md`; `openspec/README.md` |
| Implementation | **AUTHORIZED for Capability 1 — act dated 2026-08-21.** Plan first (stack, layout, slices→CAP1-REQ mapping, testing/evidence, review classes), then a bounded Beads backlog and code in ordinary root paths (`apps/**`, `packages/**`, tooling) — never in the governed plane. Capability 1 only; production deployment, onboarding, and release stay separate future decisions. *(Marked 2026-10-15: that act escalates specification amendments, so it does not cover the amended CAP1-REQ-011/046; their bounded implementation is authorized separately by `decisions/OWNER-DIRECTION-CAP1-CONSENT-IMPLEMENTATION-2026-10-15.md`.)* | `decisions/CAPABILITY-1-IMPLEMENTATION-AUTHORIZATION-ACT.md` |
| Three-Surface POC | **AUTHORIZED 2026-08-29, non-release and bounded.** One live Butlers proving project; WIP one for shared-model changes. The runnable implementation exposes the bounded scheduler-action preview (write foreclosed under P-71-Q5), worker-change observation and separate file-backed test-artifact capture, ingestion and verification. The current run reports the evidence it actually holds. The original eight items completed 2026-08-30: all three product assumptions NOT FALSIFIED (`docs/reviews/R-POC-PRODUCT-REVIEW.md`), PRF-1 repair CONFIRMED. The owner's 2026-08-30 direction extends the experiment with **improvement cycles** (review → finding-derived repairs → confirmation, owner-reported per cycle), lifting the eight-item cap and one-review budget; every other bound stands. | `decisions/THREE-SURFACE-POC-MODE-DIRECTION.md`; `decisions/THREE-SURFACE-POC-IMPROVEMENT-CYCLES-DIRECTION.md`; `docs/THREE-SURFACE-POC.md` |

[CAP1 root adjudication 1.0](openspec/changes/cap1-root-adjudication) has conditional activation under the [agent adoption ledger](.syzygy/governance/decisions/AGENT-ADOPTIONS.md). `cap1-root-adjudication-v1.0` must annotate the exact protected source before the checker selects its CAP1-REQ-006 text and coverage. The signed P-109 consent overlay remains part of both compositions. Served multiple-root conformance remains Unknown.

**Four original foundational owner acts were performed on 2026-08-17:** Wave
A, Wave B, and craft acts 6 + 7.

- A separate indivisible five-row amendment transaction was performed on
  2026-09-01, followed by the separate PWB behavioral amendment on
  2026-09-02; neither is a foundational offering.
- `.syzygy/governance/decisions/ACCEPTANCE-ACT-RECORD.md` exists since the
  first act and owns every performed act.
- The nine still-open foundational offerings remain open: deferred Waves
  C1/C2/D1/D2, CC-TEST-2, topology, overview, D3, and **P-12 knowledge
  hygiene** as the ninth. *(Marked 2026-11-21: since D10 none of them is
  offered as an act. D3 amends doctrine and stays with the owner; the
  deferred waves stay deferred by doctrine; CC-TEST-2, topology, the
  overview and P-12 are agent adoptions when taken up.)* *(Marked
  2026-11-21, later: the owner withdrew D3 as superseded by D10
  (`decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-21.md`). "By doctrine" was wrong:
  doctrine does not defer the waves; acts did, and they now stay
  deferred by agent decision.)*

## Gates already closed

Every gate below is closed; each row names what closed it.

| Gate | State | Owning record |
|---|---|---|
| Doctrine adoption | ✅ Adopted 2026-07-30; amendments D1, D5 (2026-09-27, readability rewrite), D6 (2026-09-27, tree-style restyle), D9 (2026-10-06, SEC-3's attended-agent-session case) and D8 (2026-10-15: the attributed owner answer, the observed-only project and self-observation; its `vision.md` insertion (d2) applied 2026-10-20 after the fresh reconciliation review the owner chose, `docs/reviews/R-POLARIS-UNDERSTANDING-RECONCILIATION-1-RAW.md`) in force | tag `doctrine-adopted-2026-07-30`; `.syzygy/governance/decisions/DOCTRINE-AMENDMENT-LOG.md` |
| Craft-and-care approval | ✅ Approved (owner decision D2); CC-REV-8 added 2026-09-27 | `.syzygy/governance/policies/craft-and-care/INSTALL-RECORD.md` |
| Surface decisions | ✅ Recorded SDR-1…37 | `.syzygy/governance/decisions/SURFACE-DECISION-RECORD.md` |
| The 2026-08-16 rulings | ✅ See the launch-path table above | `decisions/DECISION-HISTORY.md` §"Resolved on 2026-08-16" |
| The 2026-08-18 questionnaire rulings | ✅ P-14 (MIT), P-16 (term registry as drafting vocabulary), P-24 (D4: inside VIS-4's bounds), P-44 (CC-REV-2 exception declined) — applied 2026-08-19 | `decisions/DECISION-HISTORY.md` §"Resolved on 2026-08-19"; each row's own decision record |
| The Administration-1 owner inputs | ✅ P-45…P-48 ruled and applied 2026-08-19 — see the launch-path table above | `decisions/DECISION-HISTORY.md` §"Resolved on 2026-08-19, second sitting" |
| License | ✅ **MIT** — root `LICENSE`; contributor-agreement posture remains a separate open question | `decisions/LICENSE-CHOICE-DECISION.md` |
| General trusted-bootstrap transaction | ✅ Five rows performed indivisibly 2026-09-01; provenance semantics, seven coverage artifacts and CC-SPEC-8 reconciled; no effect-specific or implementation authority granted | `decisions/GENERAL-TRUSTED-BOOTSTRAP-AUTHORIZATION-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| PWB state-(1) amendment | ✅ Eleven artifacts signed 2026-09-02; PWB-REQ-005/022 now accept valid state (1) or state (2), with exact state visible and invalid acts fail closed; no effect-specific or implementation authority granted | `decisions/PWB-STATE1-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| PWB truth-and-readiness amendment (Decision 1) | ✅ Eleven artifacts signed 2026-09-05, superseding the 2026-09-02 digests; implementation-authorization continuation granted the same day | `decisions/PWB-TRUTH-READINESS-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md`; `contracts/candidates/pwb-truth-policy-amendment/OWNER-DECISION-PACKET.md` |
| PWB secret-policy amendment (Decision 2) | ✅ Amended policy approved 2026-09-05 in state (1) at its own SHA-256, superseding the 2026-09-02 approval for the policy role only; the earlier record stays immutable history. Itself superseded for the policy role on 2026-10-02 by the behaviour-contract re-pin | `decisions/PWB-SECRET-CLASSIFICATION-POLICY-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| PWB observer-registry amendment (Decision 3) | ✅ Amended registry entry adopted 2026-09-05 in state (1) at its own SHA-256, superseding the 2026-09-02 adoption for the registry role only; the earlier record stays immutable history. Itself superseded for the registry role on 2026-09-30 by the currency-and-briefing amendment | `decisions/PWB-OBSERVER-REGISTRY-ENTRY-AMENDMENT-ACT.md`; `decisions/PWB-OBSERVER-REGISTRY-CURRENCY-BRIEFING-AMENDMENT-ACT.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| PWB implementation authorization | ✅ Granted 2026-09-02 by owner direction; PWB tasks §2–§5 dispatchable, body read gated on PWB-REQ-005 evaluation inside the implementation | `decisions/PWB-IMPLEMENTATION-AUTHORIZATION-ACT.md` |
| PWB implementation-authorization continuation | ✅ Continued 2026-09-05 by owner direction for the 2026-09-05 amendment only; amended spec, policy and registry entry are the implementation target, every original exclusion retained | `decisions/PWB-IMPLEMENTATION-AUTHORIZATION-CONTINUATION-ACT.md` |
| Signed-amendment implementation (P-96, P-97, P-86, P-100, P-99; P-98 on landing; tree framing v1.0) | ✅ Granted 2026-10-15 by owner direction: exactly the signed text; no new Butlers content class, read or egress; shared-model lanes WIP one (P-97 → P-100 → P-86 → P-96 → tree framing); P-98 unsigned today, covered when its sign-off record lands | `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-15.md` |
| PWB implementation continuation for M2 slice 5 (P-69, `syzygy-dov.19`) | ✅ Continued 2026-10-21 by owner direction for M2 slice 5 (`syzygy-dov.2.2`) only, as that record's copied behavior states; its B11 uses wait for the PR #489 direction's confirmation *(Marked 2026-10-21: the owner confirmed that direction the same day, before this continuation, through the confirmation line in `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md`; that record's own rule still holds that no lane starts until it is on `main`)*, and the briefing route (`syzygy-dov.5.2`) stays gated (`syzygy-bivj`) [superseded 2026-11-24: A-213 satisfied the separate implementation gate. The loopback POC registers authenticated `GET /api/poc/briefing?for=<full-claim-id>` and requires the verified briefing ceiling] | `decisions/PWB-M2-SLICE-5-IMPLEMENTATION-CONTINUATION-DIRECTION.md` |
| Signed-amendment implementation, second batch (machine view, opening band slice 3, container shape, item depth, dismissal) | ✅ Granted by owner direction 2026-10-20 and confirmed by the owner 2026-10-21 through the confirmation line in the record, which names the commit and the record's SHA-256. The record owns the scope, the carve-outs, the shared-model chain and the sequencing against `syzygy-dov.19`; missing currency was selected and is not authorized by that record. M2 slice 5 is continued by the separate direction in the row above | `decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20.md` |
| POC vocabulary and epistemic-record amendment implementation (P-108) | ✅ Granted 2026-10-21 by owner direction: exactly the signed text through M9 slices 4a, 4b and 8, one acceptance condition added, queued in the shared-model chain after the second batch; slices 5, 6b and 7, any production Inferred constructor and `syzygy-nw3o` excluded | `decisions/OWNER-DIRECTION-P108-IMPLEMENTATION-2026-10-21.md` |
| Retained evaluation record layout (P-79, `syzygy-dov.12.1`) | ✅ Ruled 2026-10-21: one added top-level key, `claimStates`, holding only the three per-claim fields the 2026-09-23 retention direction already lists; the six keys and four `evaluation` members unchanged, no retention content changed. Slice 1 takes link 3 of the second-batch chain | `decisions/POLARIS-RETAINED-EVALUATIONS-CLAIM-STATES-RULING-2026-10-21.md` |
| Dismissal records and retention (P-79 Q2 and Q7) | ✅ Ruled 2026-10-21: no home for dismissal records for now, and keeping a dismissal readable from a retained evaluation is a retention change, and none is made now. The no-home arm is built on fixtures; the retained re-read limb stays unbuilt | `decisions/PWB-DISMISSAL-RECORDS-AND-RETENTION-RULING-2026-10-21.md` |
| CAP1 trusted-bootstrap consent (P-109) | ✅ v1.0 adopted 2026-10-15 by version tag (Scope A extended to this one package), replacing CAP1-REQ-011/046 as an overlay; bounded implementation authorized the same day (`syzygy-u2a.2` then `.6`–`.9`; no provider, credentials, retention store, real-project read, egress or release) | `decisions/CAP1-TRUSTED-BOOTSTRAP-CONSENT-SIGNOFF-v1.0.md`; `decisions/OWNER-DIRECTION-CAP1-CONSENT-IMPLEMENTATION-2026-10-15.md` |
| PWB effect-specific acts | ✅ Consent, secret policy and observer registry entry each signed separately 2026-09-02 in state (1); effect gate closed for the one Butlers project-shape content class; no implementation authority granted | `decisions/PWB-BUTLERS-OBSERVATION-CONSENT-ACT.md`; `decisions/PWB-SECRET-CLASSIFICATION-POLICY-ACT.md`; `decisions/PWB-OBSERVER-REGISTRY-ENTRY-ACT.md` |

## Gates still open, beyond the launch path

These gates remain open; none of them is on the launch path. *(Marked
2026-11-21: since D10 only the D3 row is an owner decision, being a doctrine
amendment. Later that day the owner withdrew D3; its row reads so. Every other row is an agent decision, recorded in
`AGENT-ADOPTIONS.md` when taken; their triage is D10 FOLLOW-ON F-10,
`syzygy-k54o.10`. The State cells keep the wording of the owner-gate era.)*

| Gate | State | Owning record |
|---|---|---|
| Shared mutation test runner (`syzygy-bpyt.4.6`) | [Observed 2026-10-29] Owner selected A for the reviewed R2 direction plus corrected consumer addendum, including recording and handoff. The bounded evidence, replay, baseline and failure/exit changes are authorized; current ownership, complete migration mapping and required review/verification remain gates. Historical tools and evidence stay preserved. Implementation, migration parity and run results remain Unknown. This is distinct from P111. | `decisions/OWNER-DIRECTION-SHARED-MUTATION-RUNNER-2026-10-29.md` |
| Craft amendment CC-TEST-2 | Awaiting confirmation at the current digest | `INSTALL-RECORD.md` **2026-08-06** correction block |
| Topology bundle | Candidate — no act performed | `.syzygy/map/topology-candidates/BUNDLE-MANIFEST.md` |
| Governing-intent value once per observation (P-115, `syzygy-318o`) | [Observed 2026-10-27] Owner selected A for `three-surface-poc-governedby-reference-amendment-v1.0`. The canonical recorder wrote the dedicated and aggregate sign-off records and verified the exact six-file applied result. Semantic round 4 remains `CONFIRM WITH EXCEPTIONS`; its coordinator-preparation note was closed before the owner offer. The signed specification serves one complete governing-intent Unknown per observation with local item references; it preserves distinct claims and complete served/rendered counts. This is a machine compatibility change. [Observed 2026-10-28] The owner separately selected A to authorize the reviewed implementation and owned-consumer migration packet, including recording and handoff, under `decisions/OWNER-DIRECTION-P115-IMPLEMENTATION-AND-CONSUMER-MIGRATION-2026-10-28.md`. Implementation may start only after that direction is on main and fresh ownership/dependency/overlap checks pass. Runtime conformance and actual payload savings remain Unknown. The sign-off record owns the version binding and scope. | `decisions/THREE-SURFACE-POC-GOVERNEDBY-REFERENCE-AMENDMENT-SIGNOFF-v1.0.md`; `decisions/ACCEPTANCE-ACT-RECORD.md` |
| Doctrine amendment D3 (bounded missions) | **Withdrawn 2026-11-21** by the owner, as superseded by D10 (`decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-21.md`; P-5 in `decisions/DECISION-HISTORY.md`). Before: proposed — adopt, amend, or decline. **D4 was ruled 2026-08-18** (inside VIS-4's bounds; reviewer's §1.2 wording designated) — a D3 rev2 and its VIS-3 fresh-reader review precede act 5 | `contracts/candidates/DOCTRINE-AMENDMENT-BOUNDED-MISSION-D3.md` (rev1); `decisions/D4-RULING-DECISION.md` |
| Knowledge-hygiene craft policy | Candidate — own craft act (P-12) | `policy-candidates/CRAFT-KNOWLEDGE-HYGIENE-POLICY.md` |
| Decision-record convention (P-43) | Open — not launch-gating; earliest gate is a deferral-bearing administration | `decisions/PENDING-OWNER-DECISIONS.md` row P-43 |
| PWB behaviour-contract re-pin to the tree-framing sign-off, registry entry and secret policy (`syzygy-2g0d`, P-95) | Candidate, drafted 2026-10-03; binds nothing. Review round 1 was `REVISE`; repaired once, no round 2 dispatched, so unconfirmed. It offers two separate superseding acts (`approve-policy`, `adopt-registry-entry`) re-pinning `governingBehaviorContract` to the `spec.md` signed as `pwb-tree-framing-amendment-v1.0`, superseding the 2026-10-02 re-pin acts, plus one plain continuation direction. [stale 2026-10-14: the PWB anchor-resolution sign-off moved `spec.md` past that row, so this package must be redrafted over it before its acts can be offered (`syzygy-fxro`)] Either act makes the body-read gate refuse every Butlers read until that direction re-points it | `contracts/candidates/pwb-behavior-contract-repin-tree-framing/OWNER-DECISION-PACKET.md` |

[Observed] The prepared act for the project overview was withdrawn under D10.
The [Overview](.syzygy/intent/OVERVIEW.md) is a presentation route and
has no pending adoption.

## Next lawful step

Since D10 there is no single next lawful step: agents choose the next work
within VIS-4 and record each adoption. Two lines of work are open on the
surfaces:

- **Trajectory's first specification of record.** RFC8-32 forbids scheduling
  Trajectory behaviour from RFC-0008 alone. [Observed] The independent
  administration on protected `95c09387` returned **NOT READY**. RFC8-13
  allows both the `active` and `merged` predicates to hold for a single
  item without selecting its normalized state. Authority and reading-path
  findings also remain. `syzygy-oj20.4` awaits a passing administration.
  [Assessment trend](docs/launch-gate/trajectory/TREND.md)
  [Remediation](docs/launch-gate/trajectory/REMEDIATION-2026-12-06-95c09387.md).
  [Observed] The adopted Three-Surface POC covers the selected tracker's
  day window, an ordinary filterable board, absent-bound activity and
  tracker-measured lead time, age, arrivals and closures with machine parity.
  Other cost dimensions remain Unknown. The successor requirements and
  mapping in `syzygy-oj20.4` carry the bounded RFC8-23-pinned account,
  joined V0 capture and display, normalized liveness, the status-mapping
  handoff and the older POC scheduler wording. The [POC walkthrough](docs/THREE-SURFACE-POC.md#first-slice-walkthrough)
  identifies the predecessor coverage map's superseded liveness authority.
  [Unknown] The successor still needs its own evidence.
  [Observed] REQ-polaris-generation-028 consumes the installed no-signal
  predicate. A selected live profile still requires effective mapping
  and implemented support. [Unknown] Selected-profile support and fleet-day
  applicability require evidence. `syzygy-oj20.6` carries the frozen
  work-state and coverage companion reconciliation, fleet-day applicability
  and the older generator commission wording. The POC and Polaris gaps
  remain visible under CC-IMPACT-6.
  [Polaris generator reading route](openspec/README.md)
  [Readiness repair impact](docs/launch-gate/trajectory/READINESS-REPAIR-IMPACT.md).
  [Requirement-level impact record](.syzygy/governance/contracts/candidates/trajectory-prerequisites-amendment/SPEC-IMPACT-CORRECTION.md).
- **The Polaris lean re-scope** (epic `syzygy-jcgd`): a thin trusted core
  with skill-authored pages.

*(Marked 2026-12-06: the PWB order below is how project-wide Polaris work
started; it is kept as written.)*

Project-wide Polaris implementation is now the lawful next work, because the
PWB behavioral amendment, the three effect-specific acts and the
implementation authorization are all signed for the one Butlers project-shape
content class. The order:

1. Implementation follows `docs/PWB-IMPLEMENTATION-PLAN.md` (plan bead
   closed 2026-09-03): slices P1–P8 mapped to the bounded Beads backlog under
   `syzygy-1z3`, shared-model WIP one; the body-read authority evaluator (P1)
   lands before any observer code.
2. Before the first body read, the implementation evaluates the three effect
   acts under PWB-REQ-005 and fails closed on any invalid act; the acts are
   warrants, not evidence. Reads stay inside `declared-project-shape-text`
   and the approved secret-classification policy.
3. Review → repair → confirmation on frozen heads, then an owner report
   before any next cycle (tasks §5). *(Marked 2026-11-21: since D10 the
   report follows the cycle and the next cycle does not wait for it.)*
4. Add write, egress, execution, deployment, release, recovery, or mission
   authorization only if that effect is actually requested; none is today.
   *(Marked 2026-11-21: since D10 these are agent adoptions, except writes
   into a repository the owner does not own, execution outside a sandbox,
   deployment and release, which stay the owner's; missions stay deferred
   by doctrine.)*

*(Marked 2026-11-21: steps 1–2 describe the code as it runs. Under D10 a
read needs no consent or act (VIS-4, SEC-2 as amended); the body-read gate
that evaluates the three effect acts is removed by D10 FOLLOW-ON F-2, and
until then it is what decides a Butlers read.)*

How step 2 gates the first Butlers body read:

```mermaid
flowchart LR
    A["Three effect acts<br/>consent · secret policy · registry entry<br/>(warrants, not evidence)"] --> E{"Implementation evaluates<br/>them under PWB-REQ-005"}
    E -->|any act invalid| F["Fail closed — no read"]
    E -->|all valid| R["Body read, only inside<br/>declared-project-shape-text<br/>and the approved secret policy"]
```

RFC 0010/0011 and the nine still-open foundational
offerings — including P-12 knowledge hygiene — remain candidate/open.

## How to verify this page

Run the block below from the repository root and read each check's own
output; it is the canonical battery.

```sh
python3 scripts/check_governance.py
python3 scripts/check_governance.py --selftest
python3 scripts/check_merge_conflict_markers.py  # unresolved delimiters in the checked-out Git commit
python3 scripts/check_merge_conflict_markers.py --selftest
python3 scripts/record_polaris_understanding_adoption.py --selftest
python3 scripts/count_polaris_effective_scenarios.py --selftest
python3 scripts/launch_gate_results.py --selftest            # historical Markdown records
python3 scripts/validate_launch_administration.py --selftest # the structured record path
python3 scripts/render_launch_administration.py --selftest
CS=.syzygy/governance/contracts/candidates/scripts
python3 $CS/verify_final_prespec.py
python3 $CS/build_contract_index.py --check
python3 $CS/build_contract_index.py --selftest   # needs PyYAML (test-only); without it the YAML cases fail, never skip
python3 $CS/build_dependency_index.py --check
python3 $CS/build_budget_report.py --check
python3 $CS/build_active_manifest.py --check
python3 $CS/build_task_router.py --check
python3 $CS/build_task_router.py --selftest
python3 $CS/build_capability_1_views.py --check      # capability 1: charter -> views
python3 $CS/build_capability_1_views.py --selftest
python3 scripts/build_capability_1_spec_dependencies.py --check  # capability 1 spec: warrants -> generated union
python3 scripts/build_capability_1_spec_dependencies.py --selftest
python3 scripts/build_cap1_trusted_bootstrap_consent_adoption.py --selftest
python3 scripts/build_polaris_project_wide_contract_coverage.py --check
python3 scripts/build_polaris_project_wide_spec_dependencies.py --check
python3 scripts/build_pwb_truth_policy_amendment.py --check
python3 scripts/record_versioned_signoff.py --check pwb-missing-currency-disclosure-scenario --version 1.0   # missing-currency sign-off, v1.0 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-dismissal-expiry-amendment --version 1.0   # dismissal-expiry sign-off, v1.0 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-container-shape-profile-amendment --version 1.0   # container-shape sign-off, v1.0 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-item-depth-amendment --version 1.0   # item-depth sign-off, v1.0 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-readability-successor --version 1.0   # PWB readability sign-off, v1.0 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-tree-framing-amendment --version 1.0   # tree-framing sign-off, v1.0 2026-10-03: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-anchor-resolution-amendment --version 1.0   # anchor-resolution sign-off, v1.0 2026-10-14: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check three-surface-poc-block-provenance-amendment --version 1.0   # POC block-provenance sign-off, v1.0 2026-10-14: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-class-granular-extraction-amendment --version 1.0   # class-granular sign-off, v1.0 2026-10-14: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-accessible-name-amendment --version 1.0   # accessible-name sign-off, v1.0 2026-10-15: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check pwb-opening-index-amendment --version 1.0   # opening-index sign-off, v1.0 2026-10-15: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check three-surface-poc-governing-intent-amendment --version 1.0   # POC governing-intent sign-off, v1.0 2026-10-14: record, applied rows, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check three-surface-poc-vocabulary-epistemic-amendment --version 1.0   # POC vocabulary/epistemic sign-off, v1.0 2026-10-15: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check three-surface-poc-governedby-reference-amendment --version 1.0   # P-115 v1.0 sign-off, 2026-10-27: exact records, successor chain and six applied subjects
python3 scripts/record_versioned_signoff.py --check cap1-trusted-bootstrap-consent --version 1.0   # CAP1 consent adoption, v1.0 2026-10-15: record, aggregate block and applied overlay
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.0   # dossier local-agent sign-off, v1.0 2026-10-06: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.1   # dossier local-agent sign-off, v1.1 2026-10-07: record, options, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.2   # dossier local-agent sign-off, v1.2 2026-10-14 (waiting sessions): record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.3   # dossier local-agent sign-off, v1.3 2026-11-04 (presentation elements): record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.4   # dossier local-agent sign-off, v1.4 2026-11-06: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.5   # dossier local-agent sign-off, v1.5 2026-11-07 (owner's review of the Redis dossier): record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-local-agent-mode --version 1.6   # dossier local-agent sign-off, v1.6 2026-11-09 (changed-block list for later fidelity rounds): record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-launch-consent --version 1.0   # dossier launch-consent sign-off, v1.0 2026-11-08: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-launch-consent --version 1.1   # dossier launch-consent sign-off, v1.1 2026-11-08: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --check polaris-dossier-launch-consent --version 1.2   # dossier launch-consent sign-off, v1.2 2026-11-11: record, aggregate block and applied tree
# Lane B and its RFC-0007 successor are declined (decisions/POLARIS-LANE-B-DECLINED-AND-TARGET-REVISED-DIRECTION.md); their checks left the battery.
python3 scripts/record_pwb_behavior_amendment_acts.py --check render-mode 527be5ac3732619608355ae9658c92cee45341e831521bc526398481dd915785 --date 2026-10-02   # render-mode act, performed 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_pwb_behavior_amendment_acts.py --check machine-view acabc7915e4461186b5878ce40cc0c62ed7cf91eadd7eead1cb179c80f672e72 --date 2026-10-02   # machine-view act, performed 2026-10-02: record, aggregate block and applied tree
python3 scripts/record_versioned_signoff.py --selftest   # version-tagged sign-off recorder (Scope A); per-package --check lines join the battery with each sign-off
python3 scripts/prepare_three_surface_poc_governedby_reference_recording.py --check   # P-115 unsigned candidate or exact signed successor; grants no authority
python3 scripts/prepare_three_surface_poc_governedby_reference_recording.py --selftest   # P-115 recording, successor and unresolved-impact refusal fixtures
python3 scripts/build_three_surface_poc_vocabulary_epistemic_amendment.py --selftest   # P-108 historical fixtures retain the adopted POC-REQ-014 guard
python3 scripts/pwb_signed_selftest.py --selftest   # reruns a signed builder's fixtures against its pre-adoption tree (git archive; needs full history)
python3 scripts/build_pwb_missing_currency_disclosure_scenario.py --selftest   # missing-currency builder fixtures, at its pre-adoption tree
python3 scripts/build_pwb_dismissal_expiry_amendment.py --selftest   # dismissal-expiry builder fixtures, at its pre-adoption tree
python3 scripts/build_pwb_container_shape_profile_amendment.py --selftest   # container-shape builder fixtures, at its pre-adoption tree
python3 scripts/build_pwb_item_depth_amendment.py --selftest   # item-depth builder fixtures, at its pre-adoption tree
python3 scripts/build_pwb_readability_successor.py --selftest   # PWB readability successor builder fixtures, at its pre-adoption tree
python3 scripts/build_pwb_tree_framing_amendment.py --selftest   # tree-framing builder fixtures, at its pre-adoption tree
python3 scripts/build_polaris_dossier_local_agent_mode.py --check   # dossier local-agent package: absent, unapplied or applied, and its status figure
python3 scripts/build_polaris_dossier_local_agent_mode.py --selftest   # dossier local-agent builder fixtures, before and after its sign-off
python3 scripts/build_polaris_dossier_local_agent_mode_v1_1.py --check   # dossier v1.1 package: absent, unapplied or applied over the signed v1.0 bytes, and signed or not
python3 scripts/build_polaris_dossier_local_agent_mode_v1_1.py --selftest   # dossier v1.1 builder fixtures, including the signed-bytes check
python3 scripts/build_polaris_dossier_local_agent_mode_v1_2.py --check   # dossier v1.2 package: absent, unapplied or applied over the signed v1.1 bytes, and signed or not
python3 scripts/build_polaris_dossier_local_agent_mode_v1_2.py --selftest   # dossier v1.2 builder fixtures, including the signed-bytes check
python3 scripts/build_polaris_dossier_local_agent_mode_v1_3.py --check   # dossier v1.3 package: absent, unapplied or applied over the signed v1.2 bytes, and signed or not
python3 scripts/build_polaris_dossier_local_agent_mode_v1_3.py --selftest   # dossier v1.3 builder fixtures, including the signed-bytes check
python3 scripts/build_polaris_dossier_local_agent_mode_v1_4.py --check   # dossier v1.4: signed layer over v1.3, applied subject and predecessor checks
python3 scripts/build_polaris_dossier_local_agent_mode_v1_4.py --selftest   # dossier v1.4 successor-layer and signed-bytes fixtures
python3 scripts/build_polaris_dossier_local_agent_mode_v1_5.py --check   # dossier v1.5: signed layer over v1.4, applied subject and predecessor checks
python3 scripts/build_polaris_dossier_local_agent_mode_v1_5.py --selftest   # dossier v1.5 successor-layer and signed-bytes fixtures
python3 scripts/build_polaris_dossier_local_agent_mode_v1_6.py --check   # dossier v1.6: signed layer over v1.5, applied subject and predecessor checks
python3 scripts/build_polaris_dossier_local_agent_mode_v1_6.py --selftest   # dossier v1.6 successor-layer and signed-bytes fixtures
python3 scripts/build_polaris_dossier_launch_consent.py --check   # dossier launch-consent package: absent, unapplied or applied, and its status figure
python3 scripts/build_polaris_dossier_launch_consent.py --selftest   # dossier launch-consent builder fixtures
python3 scripts/build_polaris_dossier_launch_consent_v1_1.py --check   # dossier launch-consent v1.1 package: unapplied or applied
python3 scripts/build_polaris_dossier_launch_consent_v1_1.py --selftest   # dossier launch-consent v1.1 builder fixtures
python3 scripts/build_polaris_dossier_launch_consent_v1_2.py --check   # dossier launch-consent v1.2 package: unapplied or applied
python3 scripts/build_polaris_dossier_launch_consent_v1_2.py --selftest   # dossier launch-consent v1.2 builder fixtures
python3 scripts/record_pwb_behavior_amendment_acts.py --check opening-band 7f80cb05f644dd1e4f49e7b212d6972ee4754e40682450e59a6c3245546d5c46 --date 2026-10-01   # opening-band act, performed 2026-10-01: record, aggregate block and applied subjects regenerate exactly
python3 scripts/build_pwb_registry_currency_briefing_amendment.py --check   # registry amendment, performed 2026-09-30, superseded 2026-10-02: the re-pinned subject reverses to its proposed bytes
python3 scripts/build_pwb_registry_currency_briefing_amendment.py --selftest
python3 scripts/record_pwb_registry_currency_amendment.py --check 2356b9ed3235b3dff79caeb352803a30c446b7365a2a7ea74df302b9fa51386a --date 2026-09-30  # registry act record and aggregate block regenerate exactly
python3 scripts/record_pwb_registry_currency_amendment.py --selftest
python3 scripts/build_pwb_behavior_contract_repin.py --selftest
python3 scripts/record_pwb_behavior_contract_repin_acts.py --check registry ad9cd6769bffbb1a3ef94625c73226dec133fb7c9f1e0bc40186b09b15e165fa --date 2026-10-02   # registry re-pin act: record, aggregate block and applied subject
python3 scripts/record_pwb_behavior_contract_repin_acts.py --selftest
python3 scripts/build_pwb_registry_machine_ceiling_amendment.py --check   # P-114 approved registry row and current applied constant/gate guard
python3 scripts/record_pwb_registry_machine_ceiling_act.py --builder-selftest   # P-114 frozen builder: actual 22 predicates in pre-install tree with v4 installed
python3 scripts/record_pwb_registry_machine_ceiling_act.py --check   # P-114 paired version/Ask-2 act, exact registry row and aggregate block
python3 scripts/record_pwb_registry_machine_ceiling_act.py --selftest   # P-114 recorder predicates and filesystem rollback fixtures
python3 scripts/record_public_source_screening_scope_v8_act.py --check 44153bbe210c7a724f224f2bc1c9255db43cf0887b6ad22dd24884514f21bbe8 --date 2026-11-09 --owner-words 'Sign screening scope version 8, variant pv'   # screening-scope v8 policy act: record, aggregate block and applied bytes
python3 scripts/record_public_source_screening_scope_v8_act.py --selftest
python3 scripts/check_polaris_response_ceiling_reading.py --check   # P-77 Q2 reading: quotes intact, compression only under the 2026-09-30 direction
python3 scripts/check_polaris_response_ceiling_reading.py --selftest
python3 scripts/build_contract_readability_restyle.py --selftest
python3 scripts/record_contract_readability_restyle.py --selftest
python3 scripts/build_spec_policy_readability_restyle.py --selftest
python3 scripts/record_spec_policy_readability_restyle.py --selftest
python3 scripts/build_three_surface_poc_readability_successor.py --check   # POC readability successor: candidate = exact regeneration, or installed rows
python3 scripts/build_three_surface_poc_readability_successor.py --selftest
python3 scripts/readability_successor.py --all --check   # readability successors (Capability 1, Polaris base and understanding) performed 2026-09-29, the understanding dependency-union successor 2026-10-02: installed bytes = rows, or a later act's row over them
python3 scripts/readability_successor.py --selftest
python3 scripts/build_polaris_dependency_unions.py --check   # both Polaris dependency unions, and each signed addition's, = their regeneration from the warrants blocks
python3 scripts/build_polaris_dependency_unions.py --selftest
python3 scripts/check_spec_reconciliation.py --check   # five readability outcomes terminal and binding; populations by two methods; routes and generated rows
python3 scripts/check_spec_reconciliation.py --selftest
python3 scripts/test_reconciliation_pool.py   # the selftest's family pool and per-run scope: order, failures, exits, dead workers, fresh forks
python3 scripts/build_three_surface_poc_spec_dependencies.py --check
python3 scripts/build_directive_register.py --check     # every identifier -> its definition site
python3 scripts/build_directive_register.py --selftest
python3 scripts/check_quotations.py     # a quotation beside a path:line locator was said by that file (RD-6, syzygy-0wf)
python3 scripts/check_quotations.py --selftest
python3 scripts/check_docs_review_campaign_partition.py --check   # every docs/reviews/ file in exactly one docs/review-campaigns/ fragment
python3 scripts/check_docs_review_campaign_partition.py --selftest
python3 scripts/build_evidence_index.py --selftest   # the on-demand docs/evidence/ index's fixtures (syzygy-bpyt.9.1)
DR=.syzygy/governance/contracts/candidates/round-2026-08f/fixtures/DRY-RUN-ADMINISTRATION.json
python3 scripts/validate_launch_administration.py $DR
python3 scripts/render_launch_administration.py $DR --check
git tag --list 'doctrine-*'
python3 scripts/record_versioned_signoff.py --check public-git-source-acquisition-local-agent --version 1.0   # public-git-source-acquisition-local-agent v1.0 --check
python3 scripts/record_versioned_signoff.py --check public-git-source-acquisition-local-agent --version 1.1   # public-git-source-acquisition-local-agent v1.1 sign-off 2026-11-11: record, aggregate block and applied entry
python3 scripts/record_dossier_agent_provider_v2_act.py --check b7a8d099ce108bfd70133b729327534f29806cb0118ee0b3e0f9ca077a946df3 --date 2026-10-08 --question-opening 'Decision 2 (P-106):'' your Redis Anthropic provider statement predates the README/docs class, so Syzygy withholds docs text from the packets it gives your own Claude Code sessions, and README-based claims render Unknown. Version 2 adds `project-documentation` and changes nothing else. Sign it?' --selection-label 'Sign version 2 (Recommended)' --selection-description 'Docs text goes to your own Claude Code sessions, which can already read the whole clone. Phrase:'' "Sign the Redis Anthropic provider statement, version 2".' --packet-words 'Sign the Redis Anthropic provider statement, version 2'   # agent-provider statement version 2 --check
python3 scripts/record_dossier_agent_provider_v2_act.py --selftest   # agent-provider statement version 2 --selftest
python3 scripts/build_launch_consent_write_consent.py --check   # launch-record write consent builder --check
python3 scripts/build_launch_consent_write_consent.py --selftest   # launch-record write consent builder --selftest
python3 scripts/record_launch_consent_write_consent_act.py --check 53efd343b0ed5302628374fbb503758d2bfe56bf1b27715f0ec616f33b5aa092 --date 2026-11-08 --selection-quote 'Sign the write consent for launch consent records? (structured question, Claude Code session) — selected option "Sign the launch-record write consent"'   # launch-record write consent act --check
python3 scripts/record_launch_consent_write_consent_act.py --selftest   # launch-record write-consent recorder fixtures
python3 scripts/record_narrative_profile_adoption.py --check --date 2026-10-07 --question-opening 'Do you adopt the non-governed narrative profile, requirement 032, at its row of the profile manifest?' --selection-label 'Adopt as recommended' --selection-description 'O1 to O7 as the packet recommends; Scope A is not read to cover it; the two known limitations stand.'   # narrative profile --check
python3 scripts/record_rfc5_project_documentation_act.py --selftest   # rfc5 --selftest
python3 scripts/dossier_pilot_totals.py --check   # comprehension-regression pilot (R29): recorded shares per arm and question kind recomputed from the stored grades
python3 scripts/dossier_pilot_totals.py --selftest   # one in-memory mutation per predicate must fail that check
python3 scripts/dossier_pilot_grading_input.py --selftest   # blind grader input: only id and answer carried, label draws
python3 scripts/dossier_site_to_text.py --selftest   # dossier site to reader text, fixture page
python3 scripts/dossier_pilot_runs.py --check   # stored runs: page-class split re-derived from the recorded words per page
python3 scripts/dossier_pilot_runs.py --selftest   # page classes and one mutation per compared member
python3 scripts/test_dossier_pilot.py   # the pilot harness tests, literal expectations; needs node and git for the screened-tree cases
```

The one hundred and thirty-nine checks above are the same one hundred and thirty-nine the hosted workflow runs
(`.github/workflows/governance-docs.yml`), so "hosted CI is green" and "the
battery is clean" are one claim rather than two a reader conflates. The
`git tag` line is orientation, not a check — it prints and cannot fail.
**CG-26** compares the two command lists and fails on command-list divergence.
*(Marked 2026-11-04: superseded. The 2026-10-21 text said "Its
count-sentence reader does not match the word form above 99, so it does not
validate the two numbers in the sentence above". PR #630 (`syzygy-8tsz`)
merged; CG-26 now reads three-digit word counts such as "one hundred and
thirteen".)* The independent
physical-command, YAML/shell-command and sentence-number comparison for
this revision is retained in `docs/evidence/p114-machine-ceiling-install-2026-10-21.md`
and `docs/evidence/p114-machine-ceiling-battery-counts-2026-10-21.json`;
changing either sentence value to 110 is refused.
*(Marked 2026-10-21: "this revision" means the `PROJECT-STATUS.md` bytes that
the JSON record hashes, at its `source_commit`. Later prose edits to this
file, such as the `syzygy-sin5` direction marks, change its digest and leave
both command lists unchanged, so that comparison is not re-run for them. The
evidence file is not edited.)*

Two builders that need node and the compiled packages are in neither list:
`scripts/build_public_repo_admission.py --check` and
`scripts/build_public_egress_v2.py --check` regenerate the egress records'
carried-content tables from the generator's code, so they run in the
`node-ci` workflow (`.github/workflows/node-ci.yml`), which is the hosted
denominator for node-dependent checks. Run both from the repository root
after `npm ci` when a change touches the generator.

**Read the output, not the exit code** — a PASS over zero examined items
verified nothing. Every check prints its own denominator; the WARNs are
declared-by-design. `--selftest` covers **the checks that have a fixture**,
not every check — CG-24 prints which, and that figure is the one to quote.

**Run it in a clone, not only here** — one working tree and its clone have
disagreed before, invisibly from the machine holding the git-excluded
directory. A clone report is valid only for the commit it names; the most
recent is
[`round-2026-08g/FINAL-PUBLIC-CLONE-REPORT.md`](.syzygy/governance/contracts/candidates/round-2026-08g/FINAL-PUBLIC-CLONE-REPORT.md).

**No result figures are quoted on this page.** Run the commands.
