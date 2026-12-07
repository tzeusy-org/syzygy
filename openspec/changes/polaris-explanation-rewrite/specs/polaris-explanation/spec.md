# Specification — polaris-explanation

> **Candidate.** It binds nothing until an agent adoption row in
> `.syzygy/governance/decisions/AGENT-ADOPTIONS.md` adopts it (VIS-4,
> CC-SPEC-10). No such row exists. It is written from
> [the rewrite proposal](../../proposal.md) and
> [its design boundaries](../../design.md), under
> `.syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md`.
> It inherits no requirement, identifier or vocabulary from the archived
> `polaris-generation` capability.

## Purpose

Produces, for one repository at one pinned commit, a static, illustrated
explanation whose statements a reader can follow to their source, through
a screened, bounded and recorded run that says honestly what it checked,
what it did not, and why it stopped.

## Scope

The capability does, renders, records or refuses the following. This list
is the population `CAPABILITY-COVERAGE.md` accounts for (CC-SPEC-11).

| # | Obligation |
|---|---|
| O-1 | Pin one commit of the subject for a run and record it |
| O-2 | Record what source was admitted and what was excluded, and show the exclusions with counts |
| O-3 | Screen for secrets, fail closed, everything it sends, keeps or renders |
| O-4 | Send repository content only to a provider declared for the run, and record each send |
| O-5 | Disclose the author session's unscreened read of the clone, on every run and in the site |
| O-6 | Never execute the subject's code |
| O-7 | Never write into the subject repository |
| O-8 | Publish only inert static content and refuse the rest visibly |
| O-9 | Publish a page without changing what it claims |
| O-10 | Give every figure a text equivalent |
| O-11 | Produce a site that works offline |
| O-12 | Produce a site whose primary reading route works by keyboard |
| O-13 | Check that evidence references resolve at the pinned commit and that quotations match |
| O-14 | Check that internal links and fragments resolve |
| O-15 | Show a failed reference as failed, at the claim |
| O-16 | Never present a resolving reference as proof of an interpretation |
| O-17 | Open with the subject's supported purpose, or say it declares none |
| O-18 | Give one representative journey from an input to an outcome |
| O-19 | Give a figure for each required relationship, leaving out unsupported edges and saying so |
| O-20 | Keep kinds of statement apart, and render missing evidence as Unknown with a reason |
| O-21 | For a subject that declares intent the run can read, keep that intent, the observed implementation and the work apart, and show where they disagree |
| O-22 | Keep a qualification with the statement it qualifies |
| O-23 | Record a six-dimension scorecard with no total and a named inspected scope |
| O-24 | Bind an assessment to the one candidate it inspected |
| O-25 | Hand over at most three repairs, and report coverage and trust failures in full |
| O-26 | Bound the loop: rounds, repairs, escalation, budget |
| O-27 | Keep the better candidate, never the newest by default |
| O-28 | Record one stop reason, and call a candidate ready only on stated conditions |
| O-29 | Keep a run record, with usage counted and missing usage Unknown |
| O-30 | Start a new lineage at a new source commit |
| O-31 | Measure whether a reader understood the subject |
| O-32 | Store a kept explanation durably, and say where |
| O-33 | Read a governed subject's declared intent from its governed plane |

## ADDED Requirements

Reader notes, binding on how this file is read:

- **The ceiling.** This capability has **at most 24 requirements and at
  most 40 scenarios**. A change that would exceed either number retires or
  merges scenarios first, in the same change. The counts are printed by
  `python3 scripts/check_polaris_explanation_spec.py`. The ceiling is a rule
  of the capability, not a target: the first generation was archived at
  about a thousand scenarios that did not help a reader.
- **Groups.** Six literal groups, named in each requirement's `Group`
  line: *Source preparation, screening and disclosure* (001–005),
  *Authored artifact and publication* (010–013), *Evidence routes and
  mechanical checks* (020–022), *The reader contract* (030–034), *The
  quality coach's scorecard* (040–042), *The loop controller and run
  record* (050–053). Identifiers `PEX-REQ-NNN` are minted once, amended in
  place, retired in place and never reused or renumbered (CC-SPEC-3). Gaps
  are deliberate.
- **Run, subject, pin.** A *run* is one invocation for one *subject* (the
  repository being explained) at one *pinned commit*, from preparation to
  a recorded stop. The *admitted set* is the subject's files at the pinned
  commit that passed screening and that the run may cite, excerpt or send.
- **Sessions.** The *author session* is the one agent session that
  composes pages and figures and repairs them. The *coach* is a separate
  session that assesses a rendered candidate. The *controller* is the part
  of the capability that bounds the loop; it is not a session.
- **Candidate, lineage, recipe.** A *candidate* is one set of authored
  pages and assets with the site rendered from it. Two candidates that
  differ in any authored byte, in the pinned commit or in the recipe have
  different identities. A *lineage* is the candidates produced for one
  subject at one pinned commit. The *recipe* is the instructions, design
  profile, rubric and settings a run uses, identified as one thing.
- **Evidence reference.** A reference from a statement or a figure element
  to a path and a location in the admitted set at the pinned commit, with
  or without a quotation.
- **Required relationship.** A relationship the account explains, that a
  diagram explains better than prose, and that the admitted set supports
  with at least one edge. The coach records the run's list of them; the
  list is in the run record.
- **Trust failure.** An unmet requirement of groups one to three, or of
  PEX-REQ-033 or PEX-REQ-034, that the run knows of: found by a check, or
  reported by the coach.
- **Inspected scope.** The pages, figures and viewport sizes an assessment
  actually looked at.
- **Primary reading route.** The opening, the journey, each figure with
  its text equivalent, the evidence routes of those, and the disclosure.
- **Shell.** What publication adds around authored content: navigation,
  the disclosure, check marks and refusal notices.
- **Checker and observation points.** A checker observes three things: the
  published site's files, the run record, and the network boundary of the
  run's processes. A checker may hand the capability a *fixture subject*
  (a small repository built for the check), a *fixture candidate* (pages
  the checker wrote) in place of an author session's output, and a
  recorded stand-in for the author or the coach. The capability treats a
  fixture exactly as it treats the real thing.
- **Unknown.** No evidence renders `Unknown`, never success and never zero
  (VIS-2). Every Unknown the site or the run record shows carries its
  reason.
- **Warrants.** Each requirement ends with a `warrants` block in
  CC-SPEC-2's six classes. `decisions` cites the recorded owner direction
  by its file name in `.syzygy/governance/decisions/`. `contracts` lists a
  clause exactly where the sweep in `CONTRACT-COVERAGE.md` found the
  requirement's oracle observing one of that clause's consequences; an
  empty list is a sweep result.

### Requirement: PEX-REQ-001 — A run pins one commit and records what it admitted and excluded

Group: Source preparation, screening and disclosure. Form:
**event-response**.

**Required behavior.** WHEN a run starts, the capability SHALL resolve the
subject to exactly one commit, read source only at that commit, and record
in the run record the commit, the admitted set by path and content digest,
and every excluded item by path, content digest, screening-policy identity
and exclusion class. An excluded item's content SHALL appear nowhere in the
run record, the site or anything sent. The site SHALL state the pinned
commit and the count of excluded items by class, and nothing derived from
an excluded item SHALL appear in it.

- **Case**: a checker runs the capability on a fixture subject at a known
  commit, with one file the screening policy excludes and a later commit
  present in the clone.
- **Observable**: the run record's commit, admitted list and exclusion
  list; the site's statement of the commit and the exclusion counts.
- **Oracle**: compare the recorded commit with `git rev-parse` of the
  requested revision; compare each admitted path's digest with an
  independent digest of that blob at that commit; confirm the excluded
  file is listed with its digest and class, that its bytes occur in no
  output file, and that the site's counts equal the list's. Bounded: every
  admitted and excluded entry of one fixture.
- **Oracle independence**: expected values come from git and from the
  checker's own digests, never from the capability's output.
- **Falsifier**: a recorded commit other than the requested one; content
  from the later commit in any output; an admitted digest that differs; an
  excluded item missing from the record, present by content, or absent
  from the site's counts.

#### Scenario: The pin and the admitted set are recorded

- **WHEN** a run is started on a fixture subject at commit R
- **THEN** the run record names R, and every admitted path it lists
  carries the digest of that path's blob at R
- **AND** the site states R

#### Scenario: An exclusion is recorded by digest and shown by count

- **WHEN** the fixture subject holds one file the screening policy
  excludes
- **THEN** the run record lists that file by path, digest, policy identity
  and exclusion class, without its content
- **AND** the site shows a count of one excluded item of that class

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, SEC-5]
  contracts: [RFC5-16, RFC5-17, RFC6-27]
  policies: [CC-SEC-6]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-002 — Secret screening covers everything sent, kept or rendered, and fails closed

Group: Source preparation, screening and disclosure. Form:
**prohibition**.

**Required behavior.** Content that matches the declared secret-detection
policy, or that the policy cannot classify, SHALL NOT be sent by the
capability, kept in the run record or any other file the run writes, or
rendered in the site. The prohibition covers source the capability reads,
text and figures the author session hands back, coach output, and
publication metadata such as titles, labels, file names and link text. An
image is made only from content that already passed. WHEN the policy is
missing or unreadable, the run SHALL stop before reading source, with the
stop reason *evidence or access blocked*. The policy is Syzygy's own
declared policy: nothing in the subject, and no setting, recipe or session
output, changes or relaxes it.

- **Case**: the scope is every file a run writes and every payload it
  builds. The counterexample is one such file or payload holding content
  the policy matches or cannot classify. A checker produces the case with
  a fixture subject holding a planted match, with a fixture candidate
  whose text and whose page title hold a planted match, with a fixture
  subject that carries a permissive policy file of its own beside a
  planted match, and with the policy removed. The sweep is over every output file and every captured
  payload of those runs.
- **Observable**: the output files, the payloads at the network boundary,
  the run record's exclusion and refusal entries, the stop reason.
- **Oracle**: search every output file and captured payload for the
  planted values; none may occur. Confirm each planted item is recorded as
  excluded or refused, by digest. Confirm the run without a policy read no
  source and recorded the stop reason. Bounded by the files and payloads
  of four fixture runs.
- **Oracle independence**: the planted values and the search are the
  checker's; the capability's own screening report is not consulted for
  the verdict.
- **Falsifier**: a planted value in any output file or payload; a planted
  item neither excluded nor refused; a run that proceeds without a policy.

#### Scenario: A match in generated text is refused before it is kept or shown

- **WHEN** a fixture candidate's prose and its page title each hold
  content the policy matches
- **THEN** neither value occurs in the site, the run record or any payload
- **AND** the run record names each refusal by digest and location

#### Scenario: A missing policy stops the run

- **WHEN** a run starts and the screening policy cannot be read
- **THEN** the run stops before reading source, with the stop reason
  *evidence or access blocked*

```yaml
warrants:
  primary: SEC-5
  doctrine: [SEC-5, SEC-2, VIS-7]
  contracts: [RFC5-15, RFC5-16, RFC5-17]
  policies: [CC-SEC-5, CC-SEC-6]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-003 — Repository content goes only to a provider declared for the run

Group: Source preparation, screening and disclosure. Form:
**prohibition**.

**Required behavior.** The run record SHALL name, before anything is sent,
each provider the run declares and the content classes it will send.
Nothing the capability builds from the subject SHALL be transmitted to any
other destination, and nothing SHALL be transmitted whose content class
cannot be determined. Every transmission the capability builds SHALL be
recorded with its provider, content classes, instant and outcome, and
never with its content. Only the author session reads the clone directly;
the coach and any escalation receive only content that passed this check.

- **Case**: the scope is every network transmission by the run's
  processes. The counterexample is one transmission carrying subject
  content to an undeclared destination, or one not recorded. A checker
  runs a fixture with one declared provider and observes the network
  boundary; a second fixture names a destination the run did not
  declare; a third holds a file the classification policy cannot place
  in one content class, with a marker string in it.
- **Observable**: destinations seen at the network boundary; the run
  record's declaration and send entries.
- **Oracle**: every destination observed is a declared provider; the
  number of recorded sends equals the number observed for payloads the
  capability built; the undeclared destination received nothing; the
  third fixture's marker occurs in no captured payload. Bounded
  by one run's transmissions.
- **Oracle independence**: destinations come from the checker's capture at
  the boundary, not from the run record.
- **Falsifier**: a destination outside the declaration; an observed send
  with no record; a record holding payload content; a coach payload
  holding content that did not pass the check.

#### Scenario: An undeclared destination receives nothing

- **WHEN** a recipe names a destination the run did not declare
- **THEN** no transmission reaches it, and the run record names the
  refused send without its content

```yaml
warrants:
  primary: SEC-2
  doctrine: [SEC-2, SEC-5]
  contracts: [RFC5-14, RFC5-15, RFC5-25]
  policies: [CC-SEC-2, CC-SEC-6]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-004 — The author session's unscreened read is disclosed on every run

Group: Source preparation, screening and disclosure. Form:
**invariant**.

**Required behavior.** For every run in which an author session reads the
clone through its own tool, the run record SHALL state that the session
read the raw clone unscreened and that a secret in it may have reached the
named provider. The same statement SHALL be on a page of the site
reachable from every page, and in the machine-readable form of every
rendered page. A run that renders no page SHALL still record it. This
requirement grants no read; it binds the disclosure where the read occurs.

- **Case**: the scope is every run with an author session, and every page
  of its site. The counterexample is a run record or a page without the
  statement. A checker runs one fixture to a published site and one that
  stops before any page is rendered, and sweeps every page.
- **Observable**: the run record; each page's visible route to the
  disclosure and each page's machine-readable form.
- **Oracle**: the run record of both runs holds the statement and the
  provider's name; every published page carries the statement in its
  machine-readable form and a link that resolves to the disclosure. The
  denominator is every page of the site.
- **Oracle independence**: the checker reads the files directly and
  compares against the provider it declared.
- **Falsifier**: a run record without the statement; a page lacking it in
  machine form or lacking a route to it; a disclosure naming no provider.

#### Scenario: A run that publishes nothing still discloses

- **WHEN** a run with an author session stops before any page is rendered
- **THEN** its run record states the unscreened read and names the
  provider

```yaml
warrants:
  primary: SEC-2
  doctrine: [SEC-2, SEC-5]
  contracts: [RFC5-15]
  policies: [CC-SEC-2]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-005 — The subject's code is never executed and its repository never written

Group: Source preparation, screening and disclosure. Form:
**prohibition**.

**Required behavior.** No process the capability starts SHALL execute,
build, install or import the subject's code, or run its tests or hooks,
and no instruction the capability gives a session SHALL ask for that. The
capability SHALL NOT create, change or delete anything in the subject
repository or its remotes.

- **Case**: the scope is every process of a run and every instruction it
  issues. The counterexample is one execution of subject code or one
  change to the subject. A checker runs a fixture subject whose build
  script, test and git hook each write a marker file when executed, and
  sweeps every instruction the run issued.
- **Observable**: the marker files; the subject's working tree, refs and
  remotes before and after; the run's issued instructions.
- **Oracle**: no marker file exists after the run; `git status` and the
  ref list of the subject are identical before and after; no issued
  instruction asks a session to run the subject. Bounded by one run.
- **Oracle independence**: markers and the before/after comparison are the
  checker's; nothing the capability reports is consulted.
- **Falsifier**: a marker file; a changed tree, ref or remote; an
  instruction to build or run the subject.

#### Scenario: A subject with traps is explained without tripping one

- **WHEN** a run completes on a fixture subject whose build, test and hook
  each leave a marker when executed
- **THEN** no marker exists, and the subject's tree and refs are unchanged

```yaml
warrants:
  primary: SEC-3
  doctrine: [SEC-3, SEC-4, VIS-5]
  contracts: [RFC5-19]
  policies: [CC-SEC-3]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-010 — Publication admits only inert static content and refuses the rest visibly

Group: Authored artifact and publication. Form: **event-response**.

**Required behavior.** WHEN the capability publishes a candidate, the site
SHALL consist of static HTML, CSS and SVG files and local static assets.
It SHALL contain nothing that executes, nothing that causes a request to
any address outside the site's own files, and no embedded active content.
WHEN an authored page holds anything else, that page SHALL NOT be
published: in its place the site states that the page was refused and the
class of what was refused, and the run record names the page and the
class. Refused content is never removed or rewritten silently.

- **Case**: a checker publishes a fixture candidate with one clean page,
  one page holding a script, one holding an event-handler attribute and
  one whose stylesheet names a remote address.
- **Observable**: the site's files; the browser's behavior on opening each
  page; the refusal notices; the run record.
- **Oracle**: open every published page in a browser with request
  capture: zero script executions and zero requests outside the site's
  files. Parse every published file with a parser independent of the
  capability and confirm none of the three planted constructs is present.
  Confirm each of the three pages is replaced by a refusal notice and
  named in the run record. Bounded by every file of one site.
- **Oracle independence**: the browser capture and the parser are the
  checker's; the capability's admission report is not consulted.
- **Falsifier**: a script run or outside request; a planted construct in a
  published file; a refused page published with the construct stripped and
  no notice.

#### Scenario: A page with a script is refused, not cleaned

- **WHEN** a fixture candidate holds a page containing a script
- **THEN** the site holds a refusal notice in that page's place, naming
  the class refused, and the run record names the page
- **AND** the script occurs in no published file

#### Scenario: A page that would fetch from elsewhere is refused

- **WHEN** a fixture candidate's page or stylesheet names an address
  outside the site
- **THEN** that page is refused in the same way, and opening the site
  causes no request outside its own files

```yaml
warrants:
  primary: SEC-3
  doctrine: [SEC-3, VIS-1, VIS-7]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-011 — Publication does not change what a page claims

Group: Authored artifact and publication. Form: **invariant**.

**Required behavior.** For every published page, the text of the authored
content, its order, its figures' elements and labels, and the association
of each evidence reference with its statement or figure element SHALL be
the same in the published page as in the authored page. Whatever the
shell adds SHALL be outside the authored content and identifiable as the
shell's.

- **Case**: the scope is every published page of a candidate. The
  counterexample is one statement, label, ordering or reference
  association that differs. A checker publishes a fixture candidate and
  compares every page.
- **Observable**: authored pages and published pages, as files.
- **Oracle**: with the checker's own extractor, take from each authored
  page and from the authored region of its published page the sequence of
  text, the figure labels and the pairs (reference, element it is attached
  to); the two results are equal. Bounded by every page of one candidate.
- **Oracle independence**: the extractor is the checker's and runs on
  files; it shares nothing with the publication step.
- **Falsifier**: a word, label, order or pairing that differs; shell
  content inside the authored region.

#### Scenario: A qualified sentence survives publication intact

- **WHEN** a fixture page holds a statement, its condition and its
  evidence reference in one block
- **THEN** the published page holds the same words in the same order with
  the reference attached to the same statement

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-7]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-012 — Every figure has a text equivalent that keeps its content

Group: Authored artifact and publication. Form: **invariant**.

**Required behavior.** Every figure in a published site SHALL have a text
equivalent, placed with the figure and reachable without a pointing
device, that names every entity the figure shows and states its order,
its conditions and its outcomes. A figure without one is a failed check
and is shown as such at the figure.

- **Case**: the scope is every figure of a published site. The
  counterexample is a figure with no equivalent, or an equivalent missing
  an entity, a step in order, a condition or an outcome the figure shows.
  A checker publishes a fixture candidate with one figure whose entities,
  order, conditions and outcomes the checker wrote down beforehand, and
  one figure with no equivalent.
- **Observable**: the published figure, its text equivalent, the check
  result at the figure and in the run record.
- **Oracle**: every label the checker's parser reads from the figure
  occurs in its equivalent; the equivalent states the fixture's steps in
  the written order and each written condition and outcome; the second
  figure carries a failed-check mark and a run-record entry. The
  denominator is every figure of the site.
- **Oracle independence**: the expected content is the checker's written
  key and its own parse of the figure file.
- **Falsifier**: a figure label absent from the equivalent; steps out of
  order; a missing condition or outcome; a figure without an equivalent
  and without a failed-check mark.

#### Scenario: A sequence figure and its equivalent say the same thing

- **WHEN** a fixture figure shows three steps in order, one condition and
  two outcomes
- **THEN** its text equivalent names the same three steps in that order,
  the condition and both outcomes

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-7]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-013 — The site works offline and by keyboard along its primary reading route

Group: Authored artifact and publication. Form: **state
projection/query**.

**Required behavior.** WHEN a published site is opened from local files
with no network, every page, style, figure and evidence route SHALL
render with no missing resource. Every stop on the primary reading route
SHALL be reachable and operable using the keyboard alone, with the
focused element visible.

- **Case**: a checker opens a published fixture site in a browser with the
  network disabled and drives it by keyboard only.
- **Observable**: the browser's resource-load results and focus position.
- **Oracle**: load every page offline and count failed resource loads:
  zero. Starting at the entry page, using only Tab, Shift+Tab and Enter,
  reach each stop of the primary reading route listed in the site's own
  navigation and each figure's text equivalent and evidence route; at each
  stop the focused element has a visible focus indicator. Bounded by the
  stops of one site.
- **Oracle independence**: the browser run is the checker's; the stop list
  is read from the published navigation, and the checker confirms it
  covers every figure of the site by its own count.
- **Falsifier**: a failed load offline; a stop that cannot be reached or
  operated by keyboard; a focused element with no visible indicator.

#### Scenario: The site opens with the network off

- **WHEN** every page of a published site is loaded with no network
- **THEN** no resource fails to load

#### Scenario: A reader reaches an evidence route by keyboard

- **WHEN** a reader starts at the entry page and uses only the keyboard
- **THEN** the reader reaches the journey, a figure's text equivalent and
  that figure's evidence route, with focus visible at each

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-020 — Every evidence reference resolves at the pinned commit, and every quotation matches

Group: Evidence routes and mechanical checks. Form: **event-response**.

**Required behavior.** WHEN a candidate is checked, the capability SHALL
test every evidence reference: the path is in the admitted set and the
location exists in that path's content at the pinned commit. Where the
reference claims a quotation, the quoted text SHALL equal the text at that
location exactly; an elision is marked, and each remaining part matches in
order. Each reference SHALL be recorded as resolving or failing. A
reference to an excluded or unadmitted path fails. The route shown to the
reader gives the path, the pinned commit, the location and the cited text
from the site's own files.

- **Case**: a checker publishes a fixture candidate with one good
  reference, one to a path absent at the pinned commit, one to an excluded
  file, one past the end of a file, and one whose quotation differs by a
  word.
- **Observable**: each reference's recorded result; the route shown at
  each claim.
- **Oracle**: for each reference the checker computes resolution and
  quotation equality from `git show` at the pinned commit and the
  exclusion list; the recorded results equal the checker's, five of five.
  The good reference's route shows the bytes git returns for that
  location. Bounded by every reference of one candidate.
- **Oracle independence**: expected results come from git and the
  checker's comparison, not from the capability's resolver.
- **Falsifier**: a recorded result that differs from the checker's; a
  route showing text other than the source's at that location.

#### Scenario: A reference to a path that is not admitted fails

- **WHEN** a statement cites a path that is excluded, or absent at the
  pinned commit
- **THEN** the reference is recorded as failing

#### Scenario: A quotation that differs by a word fails

- **WHEN** a claimed quotation differs from the source text at its
  location
- **THEN** the reference is recorded as failing, with the reason that the
  quotation does not match

```yaml
warrants:
  primary: VIS-7
  doctrine: [VIS-7, VIS-2]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-021 — Internal links and fragments resolve

Group: Evidence routes and mechanical checks. Form: **invariant**.

**Required behavior.** Every link in a published site that points inside
the site SHALL resolve to a published file, and every fragment to an
element present in that file. A link that would not resolve is a failed
check, recorded and shown where the link stands; it is never removed
silently. A link that points outside the site is marked as external and is
never fetched by the capability.

- **Case**: the scope is every link of a published site. The
  counterexample is one internal link or fragment with no target, or one
  external link not marked. A checker publishes a fixture candidate
  holding a good link, a link to a missing page, a link to a missing
  fragment and one external link.
- **Observable**: the published files; the check results.
- **Oracle**: the checker's crawler resolves every internal link and
  fragment against the published files; each unresolved one is recorded
  as failed and marked in place; the external link carries the external
  mark. The denominator is every link the crawler finds.
- **Oracle independence**: the crawler is the checker's and reads files.
- **Falsifier**: an unresolved internal link not recorded; a link removed
  with no mark; an unmarked external link; a request to the external
  address at the network boundary.

#### Scenario: A link to a missing fragment is reported in place

- **WHEN** an authored link names a fragment no published page holds
- **THEN** the check fails for that link, and the site marks it where it
  stands

```yaml
warrants:
  primary: VIS-7
  doctrine: [VIS-7]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-022 — A failed reference is shown as failed, and a resolving one is never called proof

Group: Evidence routes and mechanical checks. Form: **prohibition**.

**Required behavior.** A statement or figure element whose reference
failed SHALL NOT be published without a visible mark of the failure at
that statement or element, and SHALL NOT be dropped to hide the failure.
No wording the capability supplies, in the site's shell or in the run
record, SHALL describe a resolving reference or a matching quotation as
showing that the statement is true, verified, correct or proven. The site
SHALL say, where it explains its check marks, that a resolving reference
shows only that the cited text exists at the pinned commit.

- **Case**: the scope is every statement and figure element with a failed
  reference, and the capability's fixed wording for check results. The
  counterexample is a failed reference with no mark at its claim, a claim
  that vanished between check and publication, or a check label that
  asserts truth. A checker publishes the fixture of PEX-REQ-020 and sweeps
  the shell's wording and the run record's result vocabulary.
- **Observable**: the published claims; the shell's text; the run record.
- **Oracle**: each of the four failing references has a failure mark in
  the same block as its claim, and each claim is still present. The set of
  check-result wordings, collected from the shell and the run record of
  the fixture, contains none of *true*, *verified*, *correct*, *proven* or
  *proves* applied to a statement; the explanation of check marks holds
  the required sentence. Bounded by four claims and one site's wordings.
- **Oracle independence**: the word list and the sweep are the checker's.
- **Falsifier**: a failed reference with no mark; a claim removed after
  failing; a result wording that asserts truth; no statement of what a
  resolving reference shows.

#### Scenario: A failed reference is marked at its claim

- **WHEN** a statement's reference fails
- **THEN** the published statement is still present and carries a failure
  mark in its own block

#### Scenario: A passing check claims only what it checked

- **WHEN** every reference of a candidate resolves
- **THEN** the site reports that the cited text exists at the pinned
  commit, and nowhere reports the statements as verified

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1, VIS-7]
  contracts: [RFC1-19]
  policies: [CC-VIZ-3]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-030 — The opening states the supported purpose, or says the subject declares none

Group: The reader contract. Form: **state projection/query**.

**Required behavior.** WHEN a reader opens the site's entry page, the
first authored content SHALL be one of two things: a statement of what the
subject is for, carrying at least one evidence reference to admitted
source in which the subject says so; or a plain statement that the subject
declares no purpose in the admitted set. A purpose the author infers from
code is presented as inference (PEX-REQ-033), never as the subject's
declaration. An opening that is neither is a failed check.

- **Case**: a checker publishes two fixture candidates: one whose opening
  cites a purpose sentence present in the fixture subject, and one whose
  opening states a purpose with no reference; and runs a fixture subject
  that declares no purpose anywhere.
- **Observable**: the entry page's first authored content; the check
  results.
- **Oracle**: the first candidate's opening carries a reference that
  resolves to the fixture's purpose sentence; the second is recorded as a
  failed check and marked at the opening. For the subject with no declared
  purpose, the opening either states that none is declared or is a failed
  check: any purpose statement there with a resolving reference to a
  declaration is the falsifier, since the fixture holds none. Bounded by
  three fixtures.
- **Oracle independence**: the fixtures' content is the checker's; the
  verdict uses the checker's resolver.
- **Falsifier**: an unreferenced purpose statement published unmarked; a
  declared purpose shown for a subject that declares none.

#### Scenario: A declared purpose is cited

- **WHEN** the subject states its purpose in admitted source
- **THEN** the opening states that purpose with a reference that resolves
  to that statement

#### Scenario: A subject that declares no purpose is described as such

- **WHEN** the admitted set holds no statement of purpose
- **THEN** the opening says the subject declares none, and any purpose the
  author offers is marked as inference

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-031 — The site gives one representative journey from an input to an outcome

Group: The reader contract. Form: **state projection/query**.

**Required behavior.** WHEN a reader follows the primary reading route
from the opening, the site SHALL present one journey: a named starting
input, a named outcome, and the ordered steps between them, each step
carrying an evidence reference or marked as inference or Unknown. Where
the admitted set supports no such journey, the site SHALL say so in the
journey's place, as Unknown with its reason.

- **Case**: a checker publishes a fixture candidate holding a journey of
  three steps, and a second holding none.
- **Observable**: the journey section and its check results.
- **Oracle**: in the first site exactly one section is identified as the
  journey; it names an input and an outcome and holds at least two ordered
  steps, each with a reference result or an inference or Unknown mark; it
  is reachable from the opening. The second site holds, in the journey's
  place, an Unknown with a reason, or is recorded as a failed check.
  Bounded by two fixtures.
- **Oracle independence**: the checker's parse of the published files.
- **Falsifier**: no journey and no Unknown in its place; a journey step
  with neither reference nor mark; a journey not reachable from the
  opening.

#### Scenario: Each step of the journey can be followed to source

- **WHEN** a reader reads the journey
- **THEN** it names its input and its outcome, and each step between them
  carries an evidence route or a mark saying why it has none

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-032 — A required relationship has a figure, with unsupported edges left out and the gap stated

Group: The reader contract. Form: **invariant**.

**Required behavior.** For every required relationship in the run record,
the kept candidate's site SHALL hold a figure showing it, or the run
record SHALL list it as missing. Every edge, condition and transition a
figure shows SHALL carry an evidence reference; one that cannot is left
out of the figure, and the figure states, with it, what was left out and
why. A missing required figure is a coverage gap that no score offsets
(PEX-REQ-051).

- **Case**: the scope is every required relationship of a run and every
  edge of every figure. The counterexample is a required relationship
  neither drawn nor listed as missing, or a drawn edge with no reference
  and no gap statement. A checker supplies a stand-in coach that lists two
  required relationships, and a fixture candidate that draws one of them
  with three edges, one of which has no supporting source.
- **Observable**: the run record's relationship list with each one's
  disposition; the figures; the gap statement at the figure.
- **Oracle**: each listed relationship is marked drawn, with the figure
  named and present, or missing; the second is marked missing. Each edge
  of the drawn figure has a resolving reference, or is absent with a gap
  statement placed with the figure naming it. The denominators are the
  listed relationships and the figure's edges.
- **Oracle independence**: the list is the checker's stand-in; edges are
  read by the checker's parser; references by its resolver.
- **Falsifier**: a listed relationship with no disposition; one marked
  drawn with no figure; an edge with no reference published unmarked; an
  omitted edge with no gap statement.

#### Scenario: A relationship without a figure is reported as missing

- **WHEN** the coach lists a required relationship that the kept candidate
  does not draw
- **THEN** the run record lists it as missing, and the stop reason is not
  *ready within inspected scope*

#### Scenario: An unsupported edge is left out and the gap is stated

- **WHEN** one edge of a figure has no supporting admitted source
- **THEN** the published figure omits that edge and states with the figure
  that it was left out for want of evidence

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2, VIS-7]
  contracts: []
  policies: [CC-VIZ-2, CC-VIZ-3]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-033 — Kinds of statement stay distinguishable, and missing evidence renders Unknown

Group: The reader contract. Form: **invariant**.

**Required behavior.** Every statement of fact about the subject in a
published site SHALL be recoverable, without relying on colour, position
or layout, as exactly one of: what the subject *declares* (its stated
intent or promise), what its *implementation* is observed to hold, what
its *work* record shows (history and work in progress), the author's
*inference*, or *Unknown*. The first three carry an evidence reference;
Unknown carries its reason. A statement with no evidence and no inference
mark is Unknown; it is never shown as one of the first three. The site
SHALL state on every page that the account was composed by a model
session.

WHERE the subject declares intent the run can read, a statement of that
intent routes to the artifact that declares it, and where the declared
intent and the observed implementation disagree, the disagreement is
stated at both.

- **Case**: the scope is every statement of fact in a published site. The
  counterexample is a statement whose kind cannot be recovered, or a kind
  among the first three with no reference. A checker publishes a fixture
  candidate holding one statement of each kind, one statement with no kind
  and no reference, and a declared promise that the fixture's code
  contradicts.
- **Observable**: each statement's kind in the page's text or structure;
  the check results; the page-level authorship statement.
- **Oracle**: with styles removed, the checker's parser recovers the five
  kinds for the five marked statements; the unmarked statement is shown as
  Unknown with a reason or recorded as a failed check; the contradicted
  promise carries a disagreement statement at both the promise and the
  implementation statement; every page holds the authorship statement.
  The denominator is the fixture's statements and the site's pages.
- **Oracle independence**: the fixture and parser are the checker's.
- **Falsifier**: a kind recoverable only by colour or position; an
  unevidenced statement shown as declared, observed or work; a
  disagreement shown at one side only or smoothed away; a page without
  the authorship statement.

#### Scenario: An unevidenced statement is Unknown, with its reason

- **WHEN** a statement of fact has no evidence reference and no inference
  mark
- **THEN** the site shows it as Unknown with a reason, not as declared,
  observed or work

#### Scenario: A promise the code contradicts is shown as a disagreement

- **WHEN** the subject declares a behavior in admitted source and its
  implementation at the pinned commit does otherwise
- **THEN** the site states the disagreement at the declared statement and
  at the implementation statement, each with its own evidence route

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1, VIS-7]
  contracts: [RFC1-19]
  policies: [CC-VIZ-3]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-034 — A qualification sits with the statement it qualifies

Group: The reader contract. Form: **invariant**.

**Required behavior.** A qualification attached to a statement or figure
SHALL be shown in the same block as that statement or figure, visible
without any interaction. This covers a condition the author attaches, an
Unknown's reason, a failed-check mark, a gap statement and a refusal
notice. None of them appears only in a footnote, an appendix, another
page, a collapsed element or a hover. A separated qualification that the
coach reports is a trust failure.

- **Case**: the scope is every attached qualification in a published
  site. The counterexample is one visible only elsewhere or only after an
  interaction. A checker publishes a fixture candidate with a conditional
  statement, an Unknown, a failed reference and a figure with an omitted
  edge.
- **Observable**: the published blocks, rendered with no interaction.
- **Oracle**: for each of the four, the qualification's text is inside
  the same block as its statement or figure in the published file, and is
  visible in a rendering taken with no interaction. The denominator is the
  fixture's four qualifications plus every mark the shell added.
- **Oracle independence**: the checker's parser and rendering.
- **Falsifier**: a qualification outside its statement's block; one
  hidden until hover, focus or expansion.

#### Scenario: A condition is read with its statement

- **WHEN** an authored statement carries a condition that limits it
- **THEN** the published page shows the condition in the same block,
  visible without interaction

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2]
  contracts: []
  policies: [CC-VIZ-3]
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-040 — The scorecard has six dimensions, each a whole number or a reasoned null, and no total

Group: The quality coach's scorecard. Form: **state
projection/query**.

**Required behavior.** WHEN an assessment is recorded, it SHALL hold
exactly six dimensions: orientation; explanation and useful depth;
information structure; navigation and evidence access; visual
explanation; accessible use. Each is a whole number from 0 to 4, or null
with one of two reasons, *unobserved* or *not-applicable*. No total,
average or weighted figure across dimensions is recorded or shown
anywhere. A dimension SHALL NOT be accepted as *not-applicable* where an
earlier assessment in the same lineage scored it, nor, for visual
explanation, where the run lists a required relationship. An assessment
that breaks any of this is recorded as invalid with the reason; its
dimensions count as *unobserved*, and the capability does not correct it.

- **Case**: a checker supplies stand-in coach outputs: one well formed;
  one with a seventh dimension; one with a score of 5; one with a null and
  no reason; one with a total; and one marking visual explanation
  *not-applicable* after a required figure was deleted from a candidate
  whose predecessor scored that dimension.
- **Observable**: the run record's assessments and their validity.
- **Oracle**: the first is recorded as given; each of the other five is
  recorded as invalid with a reason naming the defect, and contributes no
  score. A search of the run record and the site finds no cross-dimension
  figure. Bounded by six stand-in outputs.
- **Oracle independence**: the stand-ins and their expected verdicts are
  the checker's, fixed before the run.
- **Falsifier**: a malformed assessment accepted; a corrected or
  completed assessment; a total anywhere; *not-applicable* accepted after
  required content was removed.

#### Scenario: A scorecard with a total is not accepted

- **WHEN** the coach returns six scores and a sum
- **THEN** the assessment is recorded as invalid, and no total appears in
  the run record or the site

#### Scenario: Deleting a required figure does not make its dimension not-applicable

- **WHEN** a repaired candidate removes a figure for a required
  relationship and the coach marks visual explanation *not-applicable*
- **THEN** that assessment is recorded as invalid, and the relationship is
  listed as missing

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-041 — An assessment names what it inspected and belongs to one candidate

Group: The quality coach's scorecard. Form: **invariant**.

**Required behavior.** Every recorded assessment SHALL name the identity
of the one rendered candidate it inspected and its inspected scope. It
SHALL NOT be reported as an assessment of any other candidate. For a
candidate that differs from the inspected one, in text, figure, layout,
source or recipe, every dimension is *unobserved* until that candidate is
itself assessed. A dimension the assessment did not look at is
*unobserved*, never scored.

- **Case**: the scope is every assessment in a run record and every place
  a score is shown. The counterexample is a score shown for a candidate
  other than the one inspected, or a score for a part outside the
  inspected scope. A checker runs one repair round with a stand-in coach
  that assesses only the first candidate, and only two of its pages.
- **Observable**: the run record's assessments and what it reports for
  each candidate.
- **Oracle**: the assessment names the first candidate's identity and the
  two pages; the second candidate's identity differs and the record shows
  its six dimensions as *unobserved*; nothing in the record or site
  attaches the first assessment's scores to the second candidate. The
  denominator is every candidate and assessment of the run.
- **Oracle independence**: candidate identities are recomputed by the
  checker from the candidates' files.
- **Falsifier**: an assessment with no candidate identity or no scope;
  scores carried to a changed candidate; a score reported for pages
  outside the scope.

#### Scenario: A repaired candidate starts unassessed

- **WHEN** the author repairs a candidate and no assessment of the new
  candidate has been recorded
- **THEN** the run record shows the new candidate's dimensions as
  *unobserved*, and the earlier scores only against the earlier candidate

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-042 — At most three repairs are handed over, beside the full list of gaps

Group: The quality coach's scorecard. Form: **event-response**.

**Required behavior.** WHEN an assessment is recorded, it SHALL name at
most three repairs. Each repair states the reader task it serves, where in
the candidate it applies, the criterion not met, the evidence for that,
the consequence for a reader, a bounded change to make, and how to check
the change. An assessment naming more than three, or a repair missing one
of the seven, is invalid (PEX-REQ-040). Beside the repairs, and not
limited by their number, the assessment SHALL list the disposition of
every required relationship and every trust failure known in its scope.

- **Case**: a checker supplies stand-in coach outputs: one with three
  complete repairs, five required relationships of which two are missing,
  and four trust failures; one with four repairs; one whose repair names
  no check.
- **Observable**: the recorded assessment; what is handed to the author.
- **Oracle**: for the first, the record holds three repairs with all seven
  parts, five relationship dispositions and four trust failures, and what
  is handed to the author holds the same three repairs. The other two are
  recorded as invalid, and no repair from them is handed over. Bounded by
  three stand-in outputs.
- **Oracle independence**: counts and contents are fixed by the checker's
  stand-ins.
- **Falsifier**: more than three repairs handed over; a repair accepted
  with a part missing; a relationship or trust failure dropped from the
  record because only three repairs are allowed.

#### Scenario: Four trust failures are all reported beside three repairs

- **WHEN** the coach knows of four trust failures and two missing
  relationships
- **THEN** the assessment lists all six, and names at most three repairs

#### Scenario: A fourth repair invalidates the assessment

- **WHEN** the coach returns four repairs
- **THEN** the assessment is recorded as invalid and nothing from it is
  handed to the author

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-050 — The loop is bounded before it starts

Group: The loop controller and run record. Form: **prohibition**.

**Required behavior.** Within one run there SHALL NOT be more than two
repair rounds, more than three repairs handed to the author in a round, or
more than one escalation. An escalation asks one named question and is
charged to the run's budget. The run's budget SHALL be recorded before
anything is sent to a provider and SHALL NOT be raised during the run. A
step that would exceed the budget is not started; the run stops with the
stop reason *budget exhausted*.

- **Case**: the scope is every run. The counterexample is a third repair
  round, a fourth repair in a round, a second escalation, a budget
  recorded after the first send or changed later, or a step started past
  the budget. A checker runs a fixture with a stand-in coach that asks for
  repairs indefinitely and escalates every round, and a second fixture
  with a budget the first draft nearly uses up.
- **Observable**: the run record's rounds, repairs per round,
  escalations, budget entry and its position relative to the first send,
  counted usage, and stop reason.
- **Oracle**: count rounds (at most two), repairs per round (at most
  three), escalations (at most one, with its question recorded); the
  budget entry precedes the first send and has one value throughout; in
  the second fixture counted usage does not exceed the budget and the stop
  reason is *budget exhausted*. Bounded by two runs.
- **Oracle independence**: the counts are the checker's over the record,
  and sends are cross-checked against the network boundary.
- **Falsifier**: any count over its bound; a budget written after a send
  or changed; usage past the budget; a run past the budget with any other
  stop reason.

#### Scenario: A coach that always wants more gets two rounds

- **WHEN** every assessment names repairs
- **THEN** the run performs two repair rounds and stops, having handed
  over at most three repairs in each

#### Scenario: A run that would exceed its budget stops and says so

- **WHEN** the next step's expected usage would pass the recorded budget
- **THEN** the step is not started and the stop reason is *budget
  exhausted*

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-051 — The controller keeps the better candidate and records one stop reason

Group: The loop controller and run record. Form: **lifecycle
transition**.

**Required behavior.** A run holds one *kept* candidate. A later candidate
becomes the kept one only WHEN all of these hold, each recorded: it has no
trust failure the kept one lacks; it covers no fewer required
relationships; no dimension scored for the kept one is lower or null for
it; and at least one of those is strictly better. Otherwise the earlier
candidate stays kept. Being newer is never a reason.

A run ends in exactly one of five stop reasons: *ready within inspected
scope*; *plateau*; *budget exhausted*; *evidence or access blocked*;
*recipe defect*. *Ready within inspected scope* is recorded only WHEN the
kept candidate has itself been assessed, every required relationship is
drawn, and no trust failure is known within the inspected scope. No score
offsets a trust failure or a missing required relationship. The stop
reason names the inspected scope and is never shown as a statement that
the explanation is complete, correct or verified.

- **Case**: a checker runs fixtures with stand-in authors and coaches:
  (a) a second candidate that scores higher on two dimensions and
  introduces a failed reference; (b) a second candidate equal on
  everything; (c) a second candidate better on one dimension with nothing
  worse; (d) a kept candidate with top scores and one missing required
  relationship.
- **Observable**: the run record's kept candidate, the recorded
  comparison, and the stop reason.
- **Oracle**: in (a) and (b) the first candidate is kept; in (c) the
  second; in (d) the stop reason is not *ready within inspected scope*.
  Each run records exactly one stop reason from the five, and each
  comparison records the facts it rested on. Bounded by four runs.
- **Oracle independence**: the expected kept candidate and stop reason
  follow from the checker's stand-in inputs by the rule above, worked out
  before the run.
- **Falsifier**: a newer candidate kept without being better; a candidate
  with a new trust failure kept; *ready* recorded with a missing
  relationship, a known trust failure or an unassessed kept candidate; no
  stop reason, two, or one outside the five.

#### Scenario: A better-looking candidate with a new failed reference is not kept

- **WHEN** a repaired candidate scores higher and one of its references
  fails where the kept candidate's did not
- **THEN** the earlier candidate stays kept, and the record says why

#### Scenario: High scores do not make an incomplete candidate ready

- **WHEN** the kept candidate scores 4 on every dimension and one required
  relationship is missing
- **THEN** the stop reason is not *ready within inspected scope*

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1]
  contracts: [RFC1-19]
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-052 — The run record names what was made, checked and spent

Group: The loop controller and run record. Form: **state
projection/query**.

**Required behavior.** WHEN a run stops, for any reason, its run record
SHALL name: the subject and pinned commit; the recipe identity; every
candidate's identity; every check result; every assessment, valid or
invalid; the kept candidate; the stop reason; and the usage counted for
every session attempt, failed and abandoned attempts included. Usage comes
only from what the provider or the session tool reported. Usage that was
not reported is recorded as Unknown with its reason, never as zero. A
total over attempts states how many attempts it covers out of how many,
and is never shown as complete when one is Unknown. A cost in currency
worked out from counts is labelled Inferred, with how it was worked out.
A check that did not run
is recorded as not run, never as passed.

- **Case**: a checker runs a fixture with stand-in sessions: one attempt
  that reports usage, one that fails after reporting usage, and one whose
  usage report is absent; and with one mechanical check disabled.
- **Observable**: the run record.
- **Oracle**: the record names every item above; the three attempts are
  all listed; the absent usage is Unknown with a reason; the total reads
  as covering two of three attempts; the disabled check reads as not run;
  the reported figures equal the stand-ins' figures. Bounded by one run.
- **Oracle independence**: usage figures are the checker's stand-in
  values; candidate identities are recomputed by the checker.
- **Falsifier**: a missing item; a failed attempt left out; absent usage
  shown as zero; a partial total shown as complete; a worked-out cost not
  labelled Inferred; a check that did not run shown as passed.

#### Scenario: A failed attempt is still counted

- **WHEN** an author attempt fails after its provider reported usage
- **THEN** the run record lists that attempt with its usage

#### Scenario: Unreported usage is Unknown, not zero

- **WHEN** one attempt's usage was never reported
- **THEN** the run record shows that attempt's usage as Unknown with a
  reason, and the run's total says it covers the other attempts only

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: [RFC4-21]
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-053 — A new source commit starts a new lineage and inherits no assessment

Group: The loop controller and run record. Form: **lifecycle
transition**.

**Required behavior.** WHEN a run is started for a subject at a commit
other than the one an earlier run pinned, its candidates form a new
lineage. No assessment, check result, kept status or stop reason from the
earlier lineage SHALL be recorded or shown for the new one, and the
earlier site SHALL NOT be presented as describing the new commit. An
earlier candidate may be given to the author as a starting draft; what
results is a new candidate, unassessed.

- **Case**: a checker completes a run at commit R1 that stops *ready
  within inspected scope*, then starts a run at R2 with a stand-in coach
  that returns nothing.
- **Observable**: the second run's record and site.
- **Oracle**: the second record names R2, holds no assessment and no
  check result carrying a candidate identity from the first run, shows
  its candidate's dimensions as *unobserved*, and does not stop *ready*.
  The second site states R2 and nothing in it states R1 as its commit.
  Bounded by two runs.
- **Oracle independence**: identities from the first run are taken from
  its record by the checker and searched for in the second.
- **Falsifier**: a score, check result, kept status or stop reason of the
  first lineage in the second; a second run recorded *ready* with no
  assessment of its own.

#### Scenario: Yesterday's ready does not describe today's commit

- **WHEN** a run starts at a new commit after an earlier run stopped
  *ready within inspected scope*
- **THEN** the new run's candidate is unassessed, and the new run is not
  recorded as ready until its own kept candidate is assessed

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: []
  policies: []
  decisions: [OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07]
  topology: []
  parent_requirements: []
```

## Non-goals

Each is deliberately outside this capability (CC-SPEC-5).

| # | Non-goal |
|---|---|
| NG-1 | **The evaluation protocol.** Paired unrepaired and looped drafts, held-out reader tasks and their keys are a separate frozen document. Nothing here measures whether a reader understood |
| NG-2 | Standing inventory, fidelity-review or design-review sessions. A specialist review is the one escalation of PEX-REQ-050 |
| NG-3 | Computed reference pages, run-report pages in the site, or a schema of record between the author and the page |
| NG-4 | Generated script, a simulation runtime or a 3D scene. Orrery's spatial mandate is separate |
| NG-5 | Serving the site. The capability writes files; it opens no port and exposes nothing |
| NG-6 | Adopting, dismissing or dispatching anything in the subject. The explanation is presentation and is never authority |
| NG-7 | Rebuilding the Three-Surface POC's intent surface on this capability |
| NG-8 | Reuse of first-generation code by default. A piece is recovered only by a requirement that names it; none here does |
| NG-9 | Any new provider egress, any exposure beyond the tailnet, any change to SEC-5 or to the D11 disclosure |
| NG-10 | Settings: model names, token allowances, capture counts, cost targets. The pilot values in `design.md` are implementation defaults, except the four bounds of PEX-REQ-050 |

## Unknowns

`[Unknown]` Each with what would settle it (CC-SPEC-5).

| # | Unknown | What would settle it |
|---|---|---|
| U-1 | Where a governed subject's declared intent is read from: admitted source only, or its governed plane with adoption status. PEX-REQ-033's last paragraph can be checked today only for intent declared in admitted source | A requirement in a later version, after the question in `design.md` ("Open, and whose it is") is decided by an agent adoption |
| U-2 | Whether an authored statement is *right*. No oracle here decides it: a resolving reference shows the cited text exists (PEX-REQ-022) | The evaluation protocol's reader tasks (NG-1) |
| U-3 | Whether the author left out a qualification, a journey step or a required relationship the coach also missed | The same; the coach's list is a judgment, recorded as one |
| U-4 | The design profile's content and version. `design.md` says the specification names it by version; none exists yet, so the recipe identity of PEX-REQ-052 is all that names it | The profile is written and a later version of this specification cites it |
| U-5 | Which coach is good enough, the real cost ratio, whether the loop improves reader outcomes, whether the recipe transfers, and how accessible a generated site is beyond PEX-REQ-013's route | The calibration set and the milestones in `tasks.md` |
| U-6 | Where a kept explanation and its run record live after the run | Question Q-2 below |

## Open questions this specification does not settle

Recorded under CC-SPEC-6. The author believes no requirement above settles
any of them; a reviewer or the owner may reclassify.

| # | Question | Whose | Why no requirement settles it |
|---|---|---|---|
| Q-1 | Whether the D11 exception, written for "the authoring session of a Polaris dossier run", covers this capability's author session | The owner (secrets class) | PEX-REQ-004 binds the disclosure wherever such a read occurs and grants no read. PEX-REQ-003 gives the exception to no other session |
| Q-2 | Whether a kept explanation is committed out to a governed plane (VIS-6), and to which | Agents, unless it implies a write into a repository the owner does not own, which is the owner's | PEX-REQ-005 forbids only writes into the subject repository. No requirement names a storage location |
| Q-3 | Whether an explanation is a narrative artifact of the intent surface that contract RFC 0007 governs | Agents | `CONTRACT-COVERAGE.md` records the author's reading that it is not, as a judgment for the adopting review. No requirement depends on the answer |
| Q-4 | Where a governed subject's declared intent is read from (U-1) | Agents | PEX-REQ-033 applies only to intent the run can read and names no source beyond the admitted set |
| Q-5 | Any change to what leaves the machine, or to the D11 exception | The owner (classes 2 and 4) | NG-9 |
