# Vision

Syzygy shows the owner the truth about their projects — what is intended,
what is real, what work is under way — and, when someone triggers it,
harnesses existing tools to close the difference. Showing the truth comes
before everything else.

## What changes for the owner

In the owner's words: "I can work with my projects on any level of the
vision-spec-code hierarchy: open one place, understand what a project's vision
and goals are, tune or guide them if necessary, and know that the rest of the
project will (eventually) mold itself to fit around that goal. I end an
orchestration day knowing what was actually built and why — not with oversized
diffs, scattered completions, and no coherent account. I stop discovering
broken assumptions at deployment, and I stop commissioning ad-hoc deep-dive
audits every time a project's shape changes."

## Thesis

Syzygy (glossary: `governance/doctrine/README.md`) is a specification-driven
control plane for a portfolio of software projects, making each project's
vision → spec → code hierarchy legible, truthful, and navigable, for the
owner and for the agents that do the work.

- **Three kinds of state stay apart.**
  - **Desired state** — doctrine the owner adopts, and the specifications
  agents adopt within it.
  - **Observed state** — code, tests, CI, and runtime evidence.
  - **Execution state** — work-scheduler records.
- **Work is never proof.** Scheduled or completed work never shows that the
  implementation satisfies intent.
- **Syzygy closes the gap through others.** It computes the difference
  between desired and observed state, shows it, and harnesses the existing
  actuator toolchain to close it.
- **Stages.** At V0 it is an observatory with a proof-of-concept harness; at
  V1 the harness is complete.

**Showing the truth is the soul of the product.** In the diagram, execution
state feeds nothing back into the difference: work records are never proof.

```mermaid
flowchart LR
    D["Desired state<br/>doctrine, specs"] --> G["Difference, shown<br/>(absences at V0, gaps at V1)"]
    O["Observed state<br/>code, tests, CI, runtime"] --> G
    G -->|"deliberately triggered work"| A["Actuator toolchain"]
    A -->|"recorded as"| E["Execution state<br/>work-scheduler records"]
    A -->|"changes code, observed again"| O
```

## The human problem, and whose it is

The primary user is an owner running a portfolio of projects built largely by
agent fleets, and who suffers the failures below.

- **The failures Syzygy exists to end:**
  - "I don't know what my agents are doing": a day of orchestration yields
    oversized diffs and scattered completions with no coherent account.
  - Underspecification is discovered at the most expensive moment, after
    deployment.
  - A change in a project's shape can propagate only through a manual
    deep-dive audit.
  - Projects are learned from READMEs and ad-hoc investigation, none of it
    comprehensive.
- **Owner-first, but open-source.** Syzygy assumes the public actuator
  toolchain (glossary: `governance/doctrine/README.md`), never one private
  machine.
- **Two first-class consumers from day one:** the owner, spatially and
  visually; and agents, through machine-queryable endpoints.

## What Syzygy is

A witness, a harness, and a governance plane that lives alongside each
governed project and reaches its code only through scheduled work.

- A **witness** (V0): an observatory over vision, specs, work, and code,
  trustworthy enough to believe when it says "Unknown."
- A **harness** (proof-of-concept at V0, full at V1; see v1.md): where the
  owner steers vision and triggers propagation — "specifications blooming into
  functional changes" (the owner's phrase) — through the existing toolchain.
- An **orthogonal plane**: governance artifacts that live alongside each
  governed project and reach its code only through scheduled work.

## What Syzygy is not

Syzygy is not merely an issue tracker with a code browser, not a documentation
portal, not a replacement for its substrate, not an outward enforcer, and not
autonomous about intent.

- **Not an issue tracker with a code browser.** From V0, its observed truth
  is machine-consumable and actually consumed by the actuator toolchain, and
  V0 carries a working proof-of-concept on all three axes — intent, work, and
  code — including one end-to-end propagation slice (v1.md).
- **Not a documentation portal.** Rendering and drafting governance artifacts
  is a means; what sets Syzygy apart is that intent changes produce dispatched
  work. A Syzygy that never dispatches work has failed, however good its
  documents look.
- **Not a replacement for its substrate.** The spec, work-scheduling, and
  orchestration tools remain the mechanisms; Syzygy integrates them
  (architecture.md, "adapters").
- **Not an enforcement engine — outward.** It shows untruth in governed
  projects but does not make untruth impossible; gating other projects is
  secondary and cuttable.
  - Inward it does enforce: the integrity of its own claims, authority
    boundaries, and write contract (VIS-4–VIS-7) is non-negotiable.
- **Not autonomous about intent.** A person or an agent session starts the
  work, never Syzygy by itself, and the owner holds doctrine and the four
  owner classes (VIS-4). Agents may work unattended and adopt other changes,
  but only within VIS-4's bounds, always recorded and reported, never by
  reinterpretation.

## Non-negotiable rules

Seven rules bind every downstream decision. Rules are numbered `VIS-n` here
and `SEC-n` in security.md; the prefixes are deliberately distinct from the
release stages V0 and V1 (v1.md).

**VIS-1 — Comprehensible truth first; never comprehensible fiction.** When
goals compete, truth wins, and comprehension is bought by simplifying the
presentation, never the content.

- **Priorities, highest first:**
  1. truth and observation determinism;
  2. comprehension of how the truth is presented;
  3. momentum (delivery speed);
  4. breadth of scope and fidelity of presentation;
  5. reproducibility of derived conveniences (caches, incremental refresh,
     zero-token synchronization, byte-identical inference output).
- **Lower ranks are spent before higher ones; rank 1 is never spent.**
- **A view may aggregate, defer, or progressively disclose Unknowns**, but may
  never show a confident state in place of an Unknown one.
  - *Honest simplification:* forty Unknown modules collapsed into one region
    labeled "Unknown ×40."
  - *Violation:* that region rendered green because its neighbours are green.

**VIS-2 — No evidence means Unknown, not success.** Nothing turns green, and
no project is declared aligned, converged, or genome-complete (defined in
architecture.md), without current evidence.

- **Evidence** is a durable, identified, integrity-verifiable artifact
  (trust-and-evidence.md).
  - Reproducibility is a declared property of an evidence class, not a
    prerequisite.
- **Currency is judged at a status evaluation's identified as-of instant**
  (architecture.md), so the wall clock never silently changes a displayed
  status.
  - A claim class with no declared currency bound has no current evidence,
    and its claims render Unknown.
- *Violation:* "spec-aligned ✓" computed from a stale index; a stale view left
  green; a status that flips without a new identified evaluation.

**VIS-3 — Human interpretability is a core tenet.** Every normative
artifact — spec, doctrine, contract — must stay digestible by a human who does
not know the project.

- **The test is a fresh-reader review**, run once when a normative artifact
  is first adopted and before any release; on a later amendment, when the
  adopting agent judges it material. One review, never gating; a later edit
  does not retire it.
  - A reader (human or agent) with no access to the authoring context must
    restate the artifact's intent and constraints correctly.
  - A failure is recorded on the artifact's surface.
- **What a failure does:**
  - In the Syzygy repository, a failing artifact is repaired before anything
    relies on it. An agent adopts the repair like any other change (VIS-4);
    the review is an engineering norm, not an owner gate.
  - In governed projects the failure is shown as status; what to do about it
    is that project's own policy (Syzygy does not enforce outward).
- *Violation:* specs eroding, one LLM edit at a time, into something only LLMs
  can parse.

**VIS-4 — Humans steer the vision; agents shape within it.** The owner adopts
doctrine and decides four classes of change; agents decide everything else,
record it and report it, and the owner may veto any of it afterwards.

- **The owner decides, and only the owner:**
  1. **Doctrine** — any change to `governance/doctrine/` (heart-and-soul).
  2. **Secrets** — anything that would weaken secret detection or SEC-5's
     fail-closed rule, or let a secret be indexed, rendered or sent; and
     running observed code outside a sandbox, where it can reach the owner's
     credentials (SEC-3).
  3. **Writes to other people's repositories** — any write or push into a
     repository the owner does not own, and any change to the owner's list
     of the repositories the owner owns (SEC-4).
  4. **Exposure and release** — any network exposure beyond the owner's
     tailnet (SEC-1), and any release, deployment or multi-user operation.
- **Agents decide everything else.** That includes behavioral specifications
  and their versions, contracts (RFCs), the craft-and-care and specification
  bars, topology, screening and classification policy within SEC-5, review
  practice, when implementation starts, fixes that change behavior,
  unattended agent work, which repositories Syzygy reads and which provider
  receives their content (SEC-2), and building and running observed code in
  a sandbox (SEC-3).
- **How an agent adopts.** The change lands on the default branch with one
  row in `governance/decisions/AGENT-ADOPTIONS.md` naming the commit, what
  changed, why, and the command that reverts it; a specification version also
  gets a git tag. The pull request or session summary that links the row is
  the report to the owner.
- **How the owner vetoes.** At any time, by saying so. A veto is a revert: an
  agent runs the row's revert command and adds a row recording the veto. A
  vetoed change is not adopted again without the owner.
- **Classification is the agent's call, contested by veto.** The agent making
  a change decides whether it falls in an owner class; when unsure, it treats
  the change as owner-class and asks.
- **Owner decisions need no ceremony.** A decision in the four classes is
  recorded as the owner's words, dated, with the commit that applies it; no
  typed phrase or digest is required.
- **Lower rules follow this one.** Where a contract, policy, specification,
  decision or direction requires an owner act, sign-off, consent or ruling for
  something this rule leaves to agents, this rule governs and an agent
  adoption satisfies it, until the lower rule is amended. A lower rule that
  asks for consent, a statement or a record before a repository is read, or
  before its content goes to a declared provider, needs nothing at all: not
  an adoption row, not a per-repository record.
- **Retired gates are defects.** Code, checks, freezes, deadlines, review
  rounds or records that still enforce a gate this rule leaves to agents are
  defects; any agent may remove them, with one adoption row. No such
  mechanism is ever an owner gate.
- *Violation:* an agent changing doctrine, weakening secret detection,
  pushing into a repository the owner does not own, adding a repository to
  the owner's list, running observed code outside a sandbox, or exposing
  Syzygy beyond the tailnet without the owner's decision; an agent adoption with no log row
  or no revert command; an agent editing a spec to match code it just wrote
  without saying so in the row; a vetoed change adopted again without the
  owner.

**VIS-5 — Syzygy never writes code; direct writes are confined to two
namespaces.** Syzygy writes project content directly only in its two roots,
affects everything else only through typed, explicitly authorized adapters,
and never materializes implementation code.

- **Direct project-content writes** touch only:
  - `openspec/**`, in OpenSpec-compatible form (architecture.md, schema
    ownership); and
  - `.syzygy/**`, its native, schema-versioned namespace.
  - No manifest, configuration, or convention may widen that set.
- **Reading reaches declared sources anywhere in the project; direct writing
  is confined to two roots.** Syzygy may *read*
  declared implementation and evidence sources anywhere, but may never
  directly create, modify, move, or delete project content outside those two
  roots.
- **Every other authority Syzygy affects only through typed, explicitly
  authorized adapters**, under that authority's own contract: version-control metadata
  such as commits and tags, the work scheduler, CI, runtime systems. Those
  stores are never Syzygy-owned namespaces.
- **Proposals, never materialization.** Syzygy never writes the form or
  function of implementation code.
  - It may *generate* code-shaped proposals (target schemas, migration plans,
    adapters) as governance artifacts, and commit the **proposal artifact
    itself** into `.syzygy/**` — VIS-6's commit-out, through the
    version-control adapter.
  - It may never apply, commit, or merge a proposal's *generated contents*
    into the implementation tree or any implementation branch:
    materialization is only ever a worker acting on scheduled work.
- **This rule is about attribution and separation, not human control of
  code.** The human controls on code change are VIS-4's owner decisions and
  veto, and the worker toolchain's own review gates, which live outside
  Syzygy and are not guaranteed here.
- *Violation:* Syzygy committing a source-file edit to a governed repository;
  a direct write outside `openspec/**` and `.syzygy/**`; a manifest claiming
  to widen the write set; an adapter effect without explicit authorization.

**VIS-6 — Syzygy is derived, with two closed exceptions.** Every fact Syzygy
holds must be rebuildable from the artifact that owns it.

- **Syzygy's databases and views are projections.** Content it authors is
  committed out to the governed plane, which then becomes the authoritative
  source.
  - **Observed-only projects** (architecture.md): content Syzygy authors about
    such a project — a promoted annotation, an attributed answer — is
    committed out to the `.syzygy/**` of the observing project, the governed
    project that observes it. There it is Syzygy's
    attributed record about the project: it never anchors the project's
    capability map, is never presented as the project's own declaration, is
    never cited as the project's text, and never suppresses a gap of the
    project. A dismissal of such a project's gap is not committed there: it
    takes effect only in the project's own governed plane, so it waits until
    Syzygy may write there (VIS-4; SEC-4).
- **The only exceptions:**
  - **(a) The owner's personal presentation state** — layouts, filters,
    bookmarks, unpromoted notes.
    - It may never affect truth, work, status, or certificates.
    - Promoting a note into governance (as an annotation or a dismissal)
      commits it to the governed plane, attributed and with a reason.
    - A dismissal carries an expiry; once its reason is no longer current at
      an evaluation's as-of instant, the gap renders again (expiry acts only
      through a new identified evaluation, architecture.md).
  - **(b) Observation records** — historical evidence: immutable,
    evaluation-identified, marked stale, and exempt from rebuildability.
- *Violation:* any other fact living only inside Syzygy; a view preference
  influencing a status claim; a dismissal taking effect without living in the
  governed plane.

**VIS-7 — The observatory itself must be trustworthy.** Syzygy's own releases
are blocked by the trust floor, stated normatively in trust-and-evidence.md.

- **The floor, in short:**
  - the deterministic layer of an observation record is identical across
    runs of one identified evaluation (source snapshot + as-of instant,
    architecture.md);
  - every rendered internal project-entity link resolves to its identified
    target (the link rule exactly as stated in trust-and-evidence.md, floor
    bullet 2);
  - every encoding means what its legend says;
  - no secret material appears in any surface or store.
- **Scope:** the floor blocks Syzygy's own releases; Syzygy never gates a
  governed project's releases.
- *Violation:* a dangling internal link; an unfaithful heatmap; two runs of
  one identified evaluation disagreeing in the deterministic layer.

## Performance

No performance target is constitutional, and performance is never bought
with truth, determinism, or completeness.

- **Responsiveness belongs to RFCs and specs.**
- **The only currency performance may spend** is VIS-1's rank 4 — breadth of
  scope and fidelity of presentation — and never below the comprehension
  constraint.
- **Performance may *narrow an explicitly declared scope***; it may never
  present incomplete coverage as complete within that scope.

## The north star (honestly labeled)

Full regeneration of a codebase from its normative corpus is the **north star,
not present doctrine**: it sets direction, and no artifact may claim it as a
current capability.

- **The ideal:** a project's complete normative corpus (its **Project
  Genome**, architecture.md) could regenerate the whole codebase, with code a
  replaceable realization — apart from the declared handcrafted regions
  (architecture.md).
- **How it binds:** decisions should nudge projects toward it. A decision
  that materially forecloses it must record the foreclosure; the unrecorded
  foreclosure is the violation.
- **The reverse flow is legitimate today:** deriving *candidate* vision and
  shape drafts, work, and map surfaces from an existing codebase. Inferred
  intent becomes desired state only once adopted under VIS-4: by the owner
  for doctrine, and by an agent, recorded and reported, for the rest.
- **[Unknown] whether full regeneration is achievable.** The biggest named
  risk is spec completeness, especially adapting existing durable state
  without freezing schemas into specs.

## Eventual mandate: live fleet observability

Syzygy is not complete until the owner can watch agent fleets work live, and
every roadmap must carry that as a named, sequenced item.

- **Why it waits:** it waits only because live monitoring means nothing without the observed truth
  it would annotate.
- **How it binds:** each roadmap carries it with stated entry criteria;
  dropping it, or leaving it unsequenced, violates doctrine.
- **The usual evidence rules apply:** streamed process output is Observed only
  once captured as a durable, identified artifact, and live views never
  contribute to status claims.
- **What sets it apart from a terminal cockpit:** every stream is anchored to
  the spec and work item that motivated it.

## Orrery — the 3D city vision

Orrery projects a codebase — plus optional non-code resources such as
specifications and documentation — into a navigable, grid-like 3D city (in
the spirit of *Cities: Skylines*) across space, commit history, and
speculative futures, legended with plain literal engineering labels and
directly drivable by LLMs.

- **Three quantitative visual channels, plain-labeled and legended (VIS-1,
  VIS-2, VIS-3, VIS-7):** Height (block height), Color (heatmaps and state or
  measure fills), and Proximity (purpose-based clusters). Every encoding and
  relationship cue is legended using plain literal engineering labels, and
  missing evidence renders Unknown rather than zero or green.
- **View-dependent building topology:** quantitative measures and spatial
  clustering may differ per view, so one codebase can take distinct building
  topologies across views (for example, *Code Maturity* versus *Lines of
  code*). Each view is deterministic for its identified evaluation (source
  snapshot and as-of instant) and view definition (VIS-7), with co-equal
  2D/tabular equivalents (architecture.md).
- **Deterministic capability-mapping rules:** authoritative mapping of code
  (and optional resources) onto a project's declared capabilities belongs to
  the deterministic observation layer — expressed as reusable declared rules,
  never ad-hoc LLM inference (inferred suggestions may draft candidate rules
  or annotate visibly Inferred, never anchor placement) — while unmapped code
  renders visibly Unknown (VIS-2, VIS-7, v1.md). Any completeness bar for
  declared mapping rules is a contract or policy concern (VIS-4), never a
  reason to hide unmapped code or block observation of partially declared
  projects.
- **LLM-friendly `file:line_number` stories grounded in source:** the home
  surface stays mapped by declared capability (architecture.md), while human
  and agent interfaces accept `file:line_number` coordinates directly and
  resolve them onto the city. Guided stories highlight call or data
  propagation, ground resolved steps in SEC-5-screened source context, surface
  out-of-snapshot or missing references visibly unresolved, and keep LLM
  commentary and unbacked LLM-supplied (inferred) hops visibly marked Inferred
  with provenance as presentation overlays, never status claims (VIS-1, VIS-2,
  VIS-6, VIS-7).
- **Speculative work overlays:** Orrery exposes a machine-addressable
  estimation interface so LLMs and tools can project proposed or estimated
  in-progress work as visibly distinct, non-solid **Inferred** overlays with
  explicit provenance alongside or atop observed structures. Estimates never
  render solid or green, never establish status claims, never alter observed
  counts, never anchor home geography, never substitute for authoritative
  work-scheduler execution state, and obey VIS-6 (either ephemeral session
  presentation state under VIS-6(a) or committed governed proposals in
  `.syzygy/**` under VIS-5 and SEC-4).
- **Deterministic commit history and timepoint comparison:** historical
  projections run deterministically (VIS-7), never silently downsample commit
  history (any scope narrowing is an explicitly declared scope per
  Performance), maintain spatial continuity across an explicitly declared
  historical range or layout baseline as an explicit projection input without
  altering any single-snapshot observation record or violating single-snapshot
  determinism (architecture.md), mark historical states visibly non-current
  and superseded (VIS-2; trust-and-evidence.md), surface commit provenance,
  and visually distinguish changes between timepoints.

## Success — and what failure would look like

Success is the owner reaching for Syzygy first, and ending orchestration days
with an evidence-linked account of what changed and why.

- **Success means:**
  - the observatory replaces the README-and-ad-hoc-investigation ritual as
    the owner's instinctive first stop; and
  - orchestration days end with a coherent, evidence-linked account of what
    changed and why.
- **No single quantitative metric is constitutional**, by explicit owner ruling:
  usefulness differs between people and, for one person, between projects.
  - The stage-labeled tests, each with a declared evidence artifact, live in
    v1.md.
  - Success tests are human judgments, recorded as such and never rendered
    Observed; the owner re-judges them at each stage gate.
- **The thesis is falsifiable.** If, after sustained real use across the
  proving ground, the owner still learns projects through the old ritual and
  still cannot account for fleet days from Syzygy alone, the thesis — not the
  scope — is judged wrong and reformulated.

## Maturity tier

Maturity tier: personal-homelab
