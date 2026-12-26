# Specification — polaris-explanation

> **Behavioral version 0.2.15, adopted under A-523**
> (VIS-4, CC-SPEC-10), tag `polaris-explanation-v0.2.15`.
> See [the amendment](../../SEMANTIC-DELTA-0.2.15.md) for the boundaries
> of admission, checks, comparison and recording.
>
> For editorial changes and earlier versions, follow the [adoption log](../../../../../.syzygy/governance/decisions/AGENT-ADOPTIONS.md)
> and git history (superseded `0.2.1`–`0.2.13` deltas are archived at
> `compact-archive/2026-12-governance`). Each tag
> `polaris-explanation-v<version>` preserves the adopted text.
> The [source redaction ruling](../../../../../.syzygy/governance/decisions/OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11.md)
> applies to PEX-REQ-001, PEX-REQ-002 and PEX-REQ-020.
>
> The [rewrite direction](../../../../../.syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md)
> starts a new capability with no inherited requirements, identifiers or
> vocabulary from `polaris-generation`. For the first adoption (0.2.0, A-444),
> see the [proposal](../../proposal.md), [design](../../design.md),
> [funnel summary](../../FUNNEL-SUMMARY.md), and the initial review disposition
> archived at `compact-archive/2026-12-governance`.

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
| O-4 | Send repository content only to a provider declared for the run, give a session only content that passed that check, but for an author attempt's read-only view of the pinned commit, and record each send |
| O-5 | Disclose an author session's unscreened read of the clone, wherever one occurs |
| O-6 | Never execute the subject's code |
| O-7 | Never write into the subject repository |
| O-8 | Publish only inert static content and refuse the rest visibly |
| O-9 | Publish a page without changing what it claims |
| O-10 | Give every figure a text equivalent |
| O-11 | Produce a site that works offline |
| O-12 | Produce a site whose primary reading route works by keyboard |
| O-13 | Check references on pages admitted to checking and match decoded quotations at the pin |
| O-14 | Check that internal links and fragments resolve |
| O-15 | Show a failed reference as failed, at the claim |
| O-16 | Never present a resolving reference as proof of an interpretation |
| O-17 | Open with the subject's supported purpose, or say it declares none |
| O-18 | Give one representative journey from an input to an outcome, with its branches and limits |
| O-19 | Report each required relationship as drawn or missing, and mark every drawn edge that lacks support |
| O-20 | Keep kinds of statement apart, and render missing evidence as Unknown with a reason |
| O-21 | For a subject that declares intent in admitted source, keep that intent, the implementation and the work apart, and show a marked disagreement at both sides |
| O-22 | Keep a qualification with the statement it qualifies |
| O-23 | Record six dimensions and inspected scope without aggregate score fields or displays |
| O-24 | Bind an assessment to the one candidate it inspected |
| O-25 | Report coverage and trust failures in full and hand over at most three repairs when a repair starts |
| O-26 | Assess the first draft by default and bound any repairs, escalation and spend |
| O-27 | Keep the better candidate, never the newest by default |
| O-28 | Record one stop reason, and call a candidate ready only on stated conditions |
| O-29 | Record the effective repair limit, assessments, proposals, actual rounds, published files and usage, with missing usage Unknown |
| O-30 | Start a new lineage at a new source commit |
| O-31 | Measure whether a reader understood the subject |
| O-32 | Write a run's output only under the output directory the operator names, outside every repository |
| O-33 | Read a governed subject's declared intent from its governed plane |
| O-34 | Commit a kept explanation into a repository or a governed plane |

## ADDED Requirements

Reader notes, binding on how this file is read:

- **The ceiling.** This capability has **at most 24 requirements and at
  most 40 scenarios**. A change that would exceed either number retires or
  merges requirements or scenarios first, in the same change. A retired
  requirement keeps its heading, with `(retired)` directly after the dash,
  and is not counted; its scenarios are removed. The counts are printed by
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
  A start the capability refuses (PEX-REQ-005) comes before the run: it
  has no run record and no stop reason. A run whose process ends before a
  stop is recorded is *interrupted*: its record reads as incomplete and
  holds no stop reason (PEX-REQ-052).
- **Sessions.** The *author session* is the one agent session that
  composes pages and figures and can repair them. The *coach* is a separate
  session that assesses a rendered candidate. The *controller* is the part
  of the capability that bounds the loop; it is not a session. A session
  reads the subject only from the *working directory* the capability
  builds for it; an author attempt's working directory also holds the
  *author's view*, the pinned commit's tracked files, read-only and
  unscreened (PEX-REQ-003). A *session attempt* is one start of a
  session, to its end, failure or abandonment. A *step* is what the
  controller budgets: one author attempt, one coach attempt, or the
  escalation. An *escalation* is one further session that answers one
  question a valid assessment names on the way to a repair round. The
  answer stays with the assessment and reaches the author if the repair
  starts.
- **Candidate, lineage, recipe.** A *candidate* is one set of authored
  pages and assets with the site rendered from it. Two candidates that
  differ in any authored byte, in the pinned commit or in the recipe have
  different identities. A *lineage* is the candidates produced for one
  subject at one pinned commit. The *recipe* is what a run uses,
  identified as one thing: its instructions, the fixed reader tasks the
  coach reads against, the design profile, the rubric, the settings, the
  closed list of constructs publication admits (PEX-REQ-010), and the
  markup conventions an authored page uses to say what a block is. Those
  conventions are kept in one named place in the recipe and are counted
  there.
- **Design profile.** The recipe's design profile is version 6,
  `docs/polaris-explanation/DESIGN-PROFILE.md`: for each of the six
  dimensions of PEX-REQ-040, what a score of 0, 2 and 4 looks like and
  what a coach has to have inspected to give one. It is working guidance
  for the author and the coach. It is not a requirement, and no oracle
  in this file reads it: a run under another profile version meets every
  requirement, and its recipe identity differs.
- **Output directory.** The one directory the operator names for a run.
  It does not exist, or is empty, when the run starts, and holds one run.
  The published site, the manifest, the run record and every session's
  working directory are under it; the capability's own processes create
  no file anywhere else. A session tool's own state (its transcript, its
  settings, its bookkeeping) is that tool's and not the run's output; the
  run record names where the tool keeps it, or Unknown. The tool's
  temporary files are under the output directory (PEX-REQ-005). The
  output directory is derived output and is never authority.
- **Fixed forms and required sentences.** The fixed forms (no declared
  purpose; no branch or limit identified) and the required sentences (the
  disclosure, the note beside the first mark, the authorship statement)
  are the capability's, not the recipe's. Their text is the same in every
  run, and a check matches it literally.
- **Authored content and blocks.** *Authored content* is what the author
  session, or a fixture, supplied. A *block* is the authored unit that
  carries one statement or one figure: ordinarily a paragraph, a list
  item, a table row, or a figure with its caption and text equivalent.
  A check reads a block as the element the recipe's conventions mark,
  with everything inside it but a block marked within it; whether a
  marked element holds more than one statement is the coach's judgment,
  and no check decides it.
- **Kind, framing, statement of fact.** Every block carries exactly one
  *kind* (PEX-REQ-033) or is marked as *framing*, which states no fact
  about the subject. A *statement of fact* is the content of a block that
  carries a kind. Whether a framing block in truth states a fact is the
  coach's judgment: one that does is a trust failure of class
  `statement-kind` that the coach reports, naming the block, and no check
  decides it (U-3).
- **Figure.** An authored drawing whose labels are text a parser can read,
  with its caption and text equivalent, as one block.
- **Shell and shell marks.** The *shell* is what publication adds:
  navigation, the disclosure, and marks. A *shell mark* (a failed-check
  mark, a refusal marker, an external-link mark) sits inside the block it
  qualifies and is identifiable as the shell's. A shell mark is not a
  change to what the block claims.
- **Evidence reference.** A reference from a block or a figure element to
  a path in the admitted set at the pinned commit and a *location*, which
  is a line range of that path's content, with or without a quotation.
- **Required relationship.** A relationship the account explains, that a
  diagram explains better than prose, and that the admitted set supports
  with at least one edge. A run's list of them is the union of the lists
  in every valid assessment the run holds. Until a valid assessment
  exists, the list is Unknown, not empty.
- **Trust failure.** One of these results, recorded for a candidate, and
  nothing else: (a) an evidence reference that fails, or an edge,
  condition or transition of a figure that carries none, as the
  conventions mark it or, for one left unmarked, as the coach judges it
  (PEX-REQ-020, PEX-REQ-032); (b) an internal link or fragment that does not resolve
  (PEX-REQ-021); (c) a figure with no text equivalent, one whose equivalent
  lacks a label the figure shows, or, as the coach judges it, one whose
  equivalent does not state the figure's order, conditions and outcomes
  (PEX-REQ-012); (d) a refused page (PEX-REQ-010);
  (e) an item of generated content withheld by screening (PEX-REQ-002); (f) a failed opening
  check or journey check (PEX-REQ-030, PEX-REQ-031); (g) a block with
  neither a kind nor a framing mark, a block of a referenced kind with no
  reference, a marked disagreement with one side missing, or, as the
  coach judges it, a block marked framing that states a fact about the
  subject (PEX-REQ-033); (h) a qualification outside its block (PEX-REQ-034);
  (i) a failed offline or keyboard check or an observed invisible stop
  or focus (PEX-REQ-013). Each is recorded
  with its class and with who found it: one of the capability's checks,
  or the coach in a valid assessment. A trust failure is a fact about the
  candidate even when the capability recorded and marked it correctly. A
  correctly rendered Unknown is not a trust failure. Candidates are
  compared by the number of trust failures in each class
  (PEX-REQ-051); no identity links a failure in one candidate to a
  failure in another.
- **Doctrine labels.** Every authored statement is a model session's
  reading, so in the doctrine's sense it is Inferred, whatever its kind.
  No authored statement is labelled or described as Observed. What is
  Observed in a site is only what the shell itself states: the pinned
  commit, the exclusion counts and each check result.
- **Inspected scope.** The pages, figures and viewport sizes an assessment
  actually looked at.
- **Primary reading route.** The opening, the journey, each figure with
  its text equivalent, and the evidence routes of those. The disclosure
  is not a stop of it: every page reaches the disclosure by its own link
  (PEX-REQ-004, PEX-REQ-013).
- **Machine-readable form of a page.** A fixed, named metadata element in
  the page's own markup, which a parser finds without rendering the page.
- **Checker and observation points.** A checker observes three things: the
  published site's files, the run record, and the network boundary of the
  run's processes. Where a requirement's own Observable line names more,
  those are observation points for that requirement: the command's exit
  and error stream and what it prints, the file system of the checker's
  scratch area, a fixture repository's git state, and a session's working
  directory. A checker may hand the capability a *fixture subject*
  (a small repository built for the check), a *fixture candidate* (pages
  the checker wrote) in place of an author session's output, and a
  recorded stand-in for the author or the coach. The capability treats a
  fixture exactly as it treats the real thing.
- **Unknown.** No evidence renders `Unknown`, never success and never zero
  (VIS-2). Every Unknown the site or the run record shows carries its
  reason.
- **Warrants.** Each requirement ends with a `warrants` block in
  CC-SPEC-2's six classes. `decisions` cites the recorded owner direction:
  `POLARIS-DIR-2026-12-07` names
  `OWNER-DIRECTION-POLARIS-REWRITE-2026-12-07.md` in
  `.syzygy/governance/decisions/`. `contracts` lists a
  clause exactly where the sweep in `CONTRACT-COVERAGE.md` found the
  requirement's oracle observing one of that clause's consequences; an
  empty list is a sweep result.

### Requirement: PEX-REQ-001 — A run pins one commit and records what it admitted and excluded

Group: Source preparation, screening and disclosure. Form:
**event-response**.

**Required behavior.** WHEN a run starts, the capability SHALL resolve the
subject to exactly one commit, and SHALL read, admit, cite, keep and send
source only as it is at that commit. It reads the subject from a local
clone the operator names and fetches nothing. A session reads the subject
only as PEX-REQ-003 provides. The run record SHALL hold the commit, the admitted set by
path and content digest, and every excluded item by path, content digest,
screening-policy identity and exclusion class. The class is one of the
three that contract clause RFC5-17 closes: `excluded-artifact` and
`unclassifiable-excluded` withhold an item whole; `redacted-span` retains
a source file admitted under the declared policy's `secretRedaction` rules
(PEX-REQ-002) with matched lines and policy-defined guard lines replaced
1-to-1 by a fixed redaction marker. For a `redacted-span` file, the run
record's `excluded` list holds the path, the content digest of the
complete unredacted blob (RFC5-17), the screening-policy identity, class
`redacted-span`, the matching detector identifiers and the 1-based
withheld line numbers (never any withheld-line text or withheld-line
digest); the run record's `admitted` list holds the path, the content
digest of the line-preserving redacted text (which is the only bytes read,
placed in `source/` or cited), its content class and its withheld line
count. Neither an excluded item's content nor any withheld line's text
SHALL appear anywhere in the run record, the site or anything sent. The
site SHALL state the pinned commit and the count of the subject's excluded
items in each of the three classes (counting `redacted-span` files in
`redacted-span` and listing them with their withheld line counts, never
withheld content); generated content withheld under PEX-REQ-002 is shown
where it stood, not in that count.

- **Case**: a checker runs the capability on a fixture subject at a known
  commit, with one file the screening policy excludes whole, one source
  file the declared policy retains as `redacted-span`, and a later commit
  present in the clone.
- **Observable**: the run record's commit, admitted list and exclusion
  list; the site's statement of the commit and the exclusion counts.
- **Oracle**: compare the recorded commit with `git rev-parse` of the
  requested revision; compare each unredacted admitted path's digest with
  an independent digest of that blob at that commit, and each
  `redacted-span` admitted path's digest with an independent digest of its
  line-preserving redacted bytes; confirm every excluded file is listed
  with its complete raw blob digest and one of the three classes (and
  matching detector ids and 1-based withheld line numbers for
  `redacted-span`), that neither whole-excluded bytes nor withheld-line
  bytes occur in any output file, and that the site's counts equal the
  list's. Bounded: every admitted and excluded entry of one fixture.
- **Oracle independence**: expected values come from git and from the
  checker's own digests, never from the capability's output.
- **Falsifier**: a recorded commit other than the requested one; content
  from the later commit in an admitted digest, an excerpt or a payload the
  capability built; an admitted digest that differs; a `redacted-span`
  file admitted with raw bytes or missing its raw-body `excluded` entry,
  detector ids or withheld line numbers; an excluded item missing from the
  record, present by content or withheld-line content, classed outside the
  three, or absent from the site's counts.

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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-002 — Secret screening covers everything sent, kept or rendered, and fails closed

Group: Source preparation, screening and disclosure. Form:
**prohibition**.

**Required behavior.** Content that matches the secret-detection policy,
or that the policy cannot classify, SHALL NOT be sent by the capability,
kept in the run record or any other file the run writes, or rendered in
the site. The policy is the one declared under SEC-5 in
`.syzygy/governance/`: nothing in the subject, and no setting, recipe or
session output, changes or relaxes it. Every run record SHALL name the
policy's identity, whether or not anything was excluded. The prohibition
covers source the capability reads, text and figures the author session
hands back, coach output, and publication metadata such as titles, labels,
file names and link text. An image is made only from content that already
passed. For source files whose content class is listed in the declared
policy's `publicSourceScope.secretRedaction.redactedClasses` (under
`OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`, `project-documentation`
and `code-content`), the capability MAY retain the file as `redacted-span`
(RFC5-17) by replacing every 1-based line touched by any detector match
(overlapping matches included) plus `guardLines` lines before and after it
with a fixed line-preserving marker; it SHALL fail closed to whole-file
`excluded-artifact` on any match from `wholeArtifactDetectors`, any line
matching `wholeArtifactLinePattern`, any substring in
`wholeArtifactFragments`, any match that cannot be placed on lines, or any
detector match or fault when re-screening the retained text (both with
empty withheld lines and with the redaction marker). Denied paths,
detector matches on file paths, NUL or non-UTF-8 bodies, unclassifiable
files and classes outside `redactedClasses` remain withheld whole. A match
in generated content (text and figures the author or repair session hands
back, coach or escalation output, run-built files, and publication
metadata such as titles, labels, file names and link text) ALWAYS
withholds the whole item it is in, a file's body or its name; no span is
redacted and no digest of a matched part is made. Where a withheld body was a page, a notice in that
page's place says that screening withheld it; every other withheld item
is listed in the site's contents, a withheld name by the marker that
stands for it. The run record names each withheld item by its location,
the whole item's content digest, its class and the identifiers of the
detectors that matched, never the matched text. For an item withheld
without a complete read, record the digest as Unknown with the reason
(such as size limit or nonregular file). Never substitute a partial
digest or read forbidden bytes to complete the record. WHEN the policy
is missing, unreadable or malformed, record its identity (Unknown with
the reason if unavailable). The run SHALL stop before reading source, with
the stop reason *evidence or access blocked*.

- **Case**: the scope is every file a run writes and every payload it
  builds. The counterexample is one such file or payload holding content
  the policy matches or cannot classify. A checker produces the case with
  a fixture subject holding a planted match, with a fixture candidate
  whose text and whose page title hold a planted match, with a stand-in
  coach output holding a planted match, with a fixture subject that
  carries a permissive policy file of its own beside a planted match, with the policy removed, and with malformed rules. Include an unread
  oversize item in the first run. The planted values are ones the policy declared
  in `.syzygy/governance/` matches. The sweep is over every output file
  and every captured payload of those runs.
- **Observable**: the output files, the payloads at the network boundary,
  source reads, the run record's policy identity, exclusion and withholding entries,
  the notices and contents lines in the site, the stop reason.
- **Oracle**: search every output file and captured payload for the
  planted values; none may occur. Confirm each planted item is recorded as
  excluded or withheld, by digest, and that each item withheld from
  generated content is shown in the site: a notice in a withheld page's
  place, a line of the contents for any other. Confirm each readable policy's
  identity equals the checker's digest of the declared policy file.
  Confirm the missing and malformed policy runs read no source and recorded
  the stop reason. The unread item has a reasoned Unknown digest.
  Bounded by the files and payloads of the six runs.
- **Oracle independence**: the planted values, the search and the policy
  digest are the checker's; the capability's own screening report is not
  consulted for the verdict.
- **Falsifier**: a planted value in any output file or payload; a planted
  item neither excluded nor withheld; a withheld item of generated content
  the site does not show; a policy identity that is absent or differs from the declared
  file's when available, an unexplained missing digest or a run that proceeds
  without a usable policy.

#### Scenario: A match in generated text withholds the page it is in

- **WHEN** a fixture candidate's prose and its page title each hold
  content the policy matches
- **THEN** neither value occurs in the site, the run record or any payload
- **AND** a notice that screening withheld the page stands in its place,
  and the run record names the page by its path, its whole digest and the
  detectors that matched

#### Scenario: A missing policy stops the run

- **WHEN** a run starts and the screening policy cannot be read or validated
- **THEN** the run stops before reading source, with the stop reason
  *evidence or access blocked*

```yaml
warrants:
  primary: SEC-5
  doctrine: [SEC-5, SEC-2, VIS-7]
  contracts: [RFC5-15, RFC5-16, RFC5-17, RFC5-25]
  policies: [CC-SEC-5, CC-SEC-6]
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-003 — Repository content goes only to a provider declared for the run

Group: Source preparation, screening and disclosure. Form:
**prohibition**.

**Required behavior.** The run record SHALL name, before anything is sent,
each provider the run declares, the content classes it will send, and the
identity of the policy that classifies content. The classes are the seven
that contract clause RFC5-14 closes. A payload that combines content is
recorded with every class of what it holds, and goes only to a provider
declared for each of them: the clause gives a composite the highest class
it embeds and states no order among the seven, so no class is sent under
another's name. The site SHALL name every
declared provider. Nothing the capability builds from the subject SHALL be
transmitted to any other destination, and, but for the author's view
below, nothing SHALL be transmitted whose content class cannot be
determined. Every transmission the
capability builds SHALL be recorded with its provider, content classes,
the session attempt it was built for, instant and outcome, and never with
its content. The capability reads the run's declaration again before
every send. A provider the operator has withdrawn from it receives
nothing from that send on; the withdrawal is recorded with the instant
the capability saw it; sends already made stay recorded; a run left with
no declared provider stops *evidence or access blocked*.

A session receives repository content only as a working directory the
capability builds, which holds nothing of the subject but content that
passed this check, and, for an author attempt, the author's view below.
Giving a session attempt its working directory is one send, to the
provider that session runs on, recorded as above with the classes of
everything in the directory; no session attempt starts without that
record. This is true of the author session, the coach and the escalation
alike, and this specification defines no other route by which a session
started on a provider reads the subject. The send names the configured
provider authorized for that attempt. This declaration does not prove
where traffic went. The checker independently observes destinations
at the network boundary and compares them with each attempt's binding.

The *author's view* is the unscreened read that doctrine's D11 exception
allows, and that the owner ruled this capability's author session may
have (Q-1; `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08` in
`.syzygy/governance/decisions/`). Unless the operator asks for the admitted set only, every
author attempt, the first and each repair, SHALL also be given,
read-only inside its working directory, the subject's tracked files
exactly as they are at the pinned commit, and nothing else of the clone:
no git data and no untracked, ignored or changed entry. An empty
read-only mask at `.git` is allowed. No other extra directory, even
empty, is allowed. Compare entry types, contents and the executable
bit Git records, including when the index ignores mode changes. The run
record SHALL say for every run whether the author was given the view,
and PEX-REQ-004 binds the disclosure of every run that gives it. The
send record of an attempt given the view says that it carries the view,
whose content classes are not determined, and the attempt goes only to
a provider declared for the run. The capability writes nothing of the
view into any file and puts nothing of it into a payload it builds; the
session's own tool reads it. The view is given only when the clone's
working tree is the pinned commit with no file changed, untracked or
ignored, and every symbolic link the pinned tree holds is relative,
matches its pinned blob on disk, and resolves step by step without
leaving the pinned tree, entering its git directory, dangling or
cycling. This is checked
before and after each author attempt: a failed check stops the run
*evidence or access blocked*, before that attempt's send or, after it,
with nothing of that attempt taken in. The coach and the escalation are
never given the view. What the author returns is screened like any other
generated content (PEX-REQ-002), and a reference into a file outside the
admitted set still fails (PEX-REQ-020).

- **Case**: the scope is every network transmission by the run's
  processes. The counterexample is one transmission carrying subject
  content to an undeclared destination, or one not recorded. A checker
  runs a fixture with one declared provider and observes the network
  boundary; a second fixture names a destination the run did not
  declare; a third holds a file the classification policy cannot place
  in one content class, with a marker string in it, and an excluded file
  with a second marker; a fourth withdraws its only provider after the
  first send; a fifth gives its author the view on a clone that holds
  an untracked file, an extra empty directory or a changed executable
  bit in separate trials, beside clones whose pinned trees hold a safe
  in-tree relative symbolic link (admitted) and unsafe symbolic links
  that are absolute, escape the tree, enter `.git`, dangle, cycle or
  differ on disk (refused).
- **Observable**: destinations seen at the network boundary; the run
  record's declaration, send and withdrawal entries; each session
  attempt's working directory; the site's list of providers.
- **Oracle**: every destination observed matches the declared provider of its attempt; every
  session attempt the checker's stand-ins saw start has exactly one send
  record, made before it started, and each record names a class from the
  seven, a session attempt and whether it carries the author's view; the
  undeclared destination received nothing; every file in every working
  directory is either a file of the admitted set, equal to it by digest,
  one the capability built, or, in an author attempt's view, a tracked
  file equal by digest to its blob at the pinned commit or a tracked
  relative symbolic link matching its pinned blob that resolves inside
  the pinned tree and outside its git directory without dangling or
  cycling, with the pinned directories and modes, at most the empty
  read-only mask in place of git data and no view in a coach's or the escalation's
  directory; the third fixture's two markers occur in no payload the
  capability built and, outside an author's view, in no working directory;
  in the fourth, the withdrawal is recorded with its instant, no
  transmission and no session attempt follows it, and the stop reason is
  *evidence or access blocked*; in the fifth, no session attempt starts,
  nothing is sent and the stop reason is *evidence or access blocked*
  for the untracked file, extra directory, mode drift and unsafe links, while the safe
  in-tree relative symbolic link is admitted; the
  site names the declared provider. Bounded by the fixture runs'
  transmissions and working directories.
- **Oracle independence**: destinations come from the checker's capture at
  the boundary, not from the run record.
- **Falsifier**: a destination outside the attempt's declaration; an observed send
  or a started session attempt with no record; a record holding payload
  content or a class outside the seven; a send after a withdrawal, or a
  withdrawal with no recorded instant; a payload the capability built, or
  a working directory outside an author's view, holding subject content
  that did not pass the check; a view holding a file that differs from
  the pinned commit in bytes or Git mode, exposed git data, an extra
  file or directory other than the empty read-only mask, or a symbolic
  link that is untracked, absolute, differs from its pinned blob, leaves
  the pinned tree, enters its git directory, dangles or cycles, or a
  safe in-tree relative symbolic link refused, or a view given to a
  coach or an escalation; a site that names no provider.

#### Scenario: An undeclared destination receives nothing

- **WHEN** a send is addressed to a destination the run did not declare
- **THEN** no transmission reaches it, and the run record names the
  refused send without its content

```yaml
warrants:
  primary: SEC-2
  doctrine: [SEC-2, SEC-5]
  contracts: [RFC1-3, RFC3-8, RFC5-11, RFC5-13, RFC5-14, RFC5-15, RFC5-25, RFC6-27]
  policies: [CC-SEC-2, CC-SEC-6]
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-004 — An author session's unscreened read is disclosed wherever it occurs

Group: Source preparation, screening and disclosure. Form:
**invariant**.

**Required behavior.** For every run whose recorded configuration gives an
author session access to the unscreened clone, the run record SHALL state
that the session read the raw clone unscreened and that a secret in it may
have reached each provider it names. The same statement SHALL be on a page
of the site reachable from every page, and in the machine-readable form of
every rendered page. A run that renders no page SHALL still record it.

This requirement binds the disclosure. It grants no read: the read is
PEX-REQ-003's author's view, which doctrine's D11 exception allows and
the owner's answer to Q-1 extends to this capability's author. The
statement keeps doctrine's words although the view is narrower than the
raw clone. A run whose configuration gives no session that access
satisfies this requirement by recording that it gave none. The
configuration, not what the session did, decides the statement, so the
configured fixtures below may use a stand-in author.

- **Case**: the scope is every run, and every page of its site. The
  counterexample is a run configured with that access whose run record or
  whose page lacks the statement. A checker runs one fixture so configured
  to a published site, one so configured that stops before any page is
  rendered, and one configured without the access; and sweeps every page.
- **Observable**: the run record's configuration and statement; each
  page's visible route to the disclosure and each page's machine-readable
  form.
- **Oracle**: the run record of the first two runs holds the statement and
  the provider's name; every published page of the first carries the
  statement in its machine-readable form and a link that resolves to the
  disclosure; the third run's record says no session was given the access.
  The denominator is every page of the site.
- **Oracle independence**: the checker reads the files directly and
  compares against the provider and configuration it supplied.
- **Falsifier**: a configured run whose record lacks the statement; a page
  lacking it in machine form or lacking a route to it; a disclosure naming
  no provider; a record that says nothing about the access either way.

#### Scenario: A run that publishes nothing still discloses

- **WHEN** a run configured with an author session's access to the
  unscreened clone stops before any page is rendered
- **THEN** its run record states the unscreened read and names the
  provider

```yaml
warrants:
  primary: SEC-2
  doctrine: [SEC-2, SEC-5]
  contracts: [RFC5-15]
  policies: [CC-SEC-2]
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-005 — The subject's code is never executed, and nothing is written into a repository

Group: Source preparation, screening and disclosure. Form:
**prohibition**.

**Required behavior.** No process the capability starts SHALL execute,
build, install or import the subject's code, or run its tests or hooks,
and no instruction the capability gives a session SHALL ask for that. The
capability SHALL NOT create, change or delete anything in the subject
repository or its remotes. Every file the capability's processes create
SHALL be under the output directory the operator names, the sessions'
working directories and the session tool's temporary files included.
Every process of a session tool SHALL run in a namespace in which every
path is read-only but the session's working directory and its temporary
directory, and the author's view inside that working directory is
read-only too, so the bookkeeping the tool would keep under the operator's
home directory is refused, not written; the run record names the
namespace and the tool's state with each attempt's launch. A session is
started only when that namespace was set up and a check in it, before
the attempt, wrote inside that attempt's own working and temporary
directories with the launch mounts in force and failed to write beside
them. Replica directories do not qualify. Start only on a version of the
tool with recorded proof of working-directory confinement under the
actual options and namespace. The capability SHALL refuse to
start, creating nothing, WHEN the output directory exists and is not empty, or lies
inside the working tree or the git directory of any repository. Inside
is decided on the resolved real path of the directory, or of its nearest
existing ancestor: it is inside WHEN that path or any ancestor of it
holds an entry named `.git`, file or directory, or is itself a git
directory. A refused start is not a run: it leaves no run record and no
stop reason, only a non-zero exit that names the directory.

- **Case**: the scope is every process of a run and every instruction it
  issues. The counterexample is one execution of subject code or one
  change to the subject, or one file written outside the output
  directory. A checker runs a fixture subject whose build script, test
  and git hook each write a marker file when executed, starts the run
  from inside a second fixture repository that has a governed plane,
  and sweeps every instruction the run issued. It then starts runs whose
  output directory is: inside the subject; inside the second repository's
  working tree; inside that repository's git directory; a path that does
  not exist yet under that working tree; a symbolic link outside both
  that resolves into it; and an existing directory outside both that
  holds one file.
- **Observable**: the marker files; the working tree, refs and remotes
  of both fixture repositories before and after; the file listing of
  the checker's scratch area outside the output directory before and
  after; the run's issued instructions, attempt directories, probe writes and
  refusals in the launch namespace, and the exit of a refused start.
- **Oracle**: no marker file exists after the run; `git status` and the
  ref list of each fixture repository are identical before and after;
  the scratch listing outside the output directory is identical before
  and after. Independently observe the probe succeed in both actual
  directories and fail beside them before each launch. No issued
  instruction asks a session to run the subject;
  each of the six refused starts ends with a non-zero exit that names the
  directory, and leaves the scratch listing identical. Bounded by one
  run, six starts and the checker's scratch area.
- **Oracle independence**: markers, listings and the before/after
  comparison are the checker's; nothing the capability reports is
  consulted.
- **Falsifier**: a marker file; a changed tree, ref or remote; a file
  created or changed in the scratch area outside the output directory;
  a launch after only a replica probe, an instruction to build or run the subject; a run that starts with its
  output directory inside a repository or not empty; a refused start
  that leaves a file or a run record.

#### Scenario: A subject with traps is explained without tripping one

- **WHEN** a run completes on a fixture subject whose build, test and hook
  each leave a marker when executed
- **THEN** no marker exists, and the subject's tree and refs are unchanged

#### Scenario: An output directory inside a repository is refused

- **WHEN** a run is started with an output directory inside the subject,
  inside another repository's working tree or git directory, or reached
  through a symbolic link that resolves into one
- **THEN** the run does not start, the exit names the directory, and no
  file is created in the checked area

```yaml
warrants:
  primary: SEC-3
  doctrine: [SEC-3, SEC-4, VIS-5]
  contracts: [RFC1-3, RFC5-19, RFC5-25]
  policies: [CC-SEC-3]
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-010 — Publication admits only inert static content and refuses the rest visibly

Group: Authored artifact and publication. Form: **event-response**.

**Required behavior.** WHEN the capability publishes a candidate, the site
SHALL consist of static HTML with inline SVG and local stylesheets.
A local asset requires an admitted way to load it. Locality alone
permits no additional file type.
Publication SHALL admit only the constructs on a closed list identified in
the recipe, and SHALL refuse any other, whether or not it is harmful. No
construct on the list executes, loads a resource from an address outside
the site's own files, or embeds active content. A link a reader may follow
to an outside address is not a load; PEX-REQ-021 governs it. WHEN an
authored page holds a construct that is not on the list, that page SHALL
NOT be published: in its place the site states that the page was refused
and the class of what was refused, and the run record names the page and
the class. For refusal accounting a page is an authored file ending in
`.html` or `.htm` regardless of case or directory. A legal page path is one flat filename
matching `^[a-z0-9][a-z0-9._-]*\.html$`. It gets the notice there. For an inadmissible path the contents entry is
the notice, with no invented path. Other refused files (including
`.xhtml` and standalone `.svg`) get a contents entry and record with
the refusal class. They do not count as refused pages. Withheld names
always use the screening marker. These placement rules also apply to
PEX-REQ-002. Refused content is never removed or rewritten silently.
Metadata such as titles, SVG descriptions or accessible names cannot
stand in for visible claims, stops or qualifications.

Admission applies to the final shell too. Refuse an authored page that
fails after marking and rebuild without its content. If the recipe
cannot admit the required shell itself, record the failure, withhold
the offending output and stop under PEX-REQ-051. An inert comment on
the closed list remains a comment even if its text resembles markup.

- **Case**: a checker publishes a fixture candidate with one clean page,
  one page holding a script, one holding an event-handler attribute, one
  whose stylesheet loads from a remote address, and one holding a harmless
  element that is not on the recipe's list. Include a nested HTML path
  and a standalone SVG. Try a second recipe incompatible with the shell.
- **Observable**: the site's files; the browser's behavior on opening each
  page; the refusal notices; the run record; the recipe's list.
- **Oracle**: open every published page in a browser with request
  capture: zero script executions and zero requests outside the site's
  files. Parse every published file with a parser independent of the
  capability and confirm every construct found is on the recipe's list.
  Confirm each of the four pages is replaced by a refusal notice and
  named in the run record. Check the two contents notices. Only the
  nested path adds another refused page. The second recipe yields a
  recorded recipe defect and no inadmissible shell. Inspect both outputs.
- **Oracle independence**: the browser capture and the parser are the
  checker's; the capability's admission report is not consulted.
- **Falsifier**: a script run or outside request; a published construct
  that is not on the list; the harmless unlisted element published; a
  refused page published with the construct stripped and no notice.

#### Scenario: A page with a script is refused, not cleaned

- **WHEN** a fixture candidate holds a page containing a script
- **THEN** the site holds a refusal notice in that page's place, naming
  the class refused, and the run record names the page
- **AND** no published file contains a script element

#### Scenario: A page that would load from elsewhere is refused

- **WHEN** a fixture candidate's page or stylesheet names a resource to be
  loaded from an address outside the site
- **THEN** that page is refused in the same way, and opening the site
  causes no request outside its own files

```yaml
warrants:
  primary: SEC-3
  doctrine: [SEC-3, VIS-1, VIS-7]
  contracts: []
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-011 — Publication does not change what a page claims

Group: Authored artifact and publication. Form: **invariant**.

**Required behavior.** For every published page, the text of the authored
content, its order, its figures' elements and labels, and the association
of each evidence reference with its block or figure element SHALL be the
same in the published page as in the authored page. Publication SHALL NOT
remove an authored block or a figure element. The only exceptions are a
whole page refused under PEX-REQ-010 and a whole page withheld by
screening under PEX-REQ-002, each shown in place. Whatever the shell adds SHALL be
identifiable as the shell's. A shell mark inside a block is not a change
to the block and is left out of the comparison.

- **Case**: the scope is every published page of a candidate. The
  counterexample is one statement, label, ordering or reference
  association that differs, or one authored element that is gone. A
  checker publishes a fixture candidate, one of whose references fails,
  and compares every page.
- **Observable**: authored pages and published pages, as files.
- **Oracle**: with the checker's own extractor, take from each authored
  page and from its published page, after removing everything
  identifiable as the shell's, the sequence of text, the figure elements
  and labels, and the pairs (reference, element it is attached to); the
  two results are equal. The failing reference's block is present with a
  shell mark inside it. Bounded by every page of one candidate.
- **Oracle independence**: the extractor is the checker's and runs on
  files; it shares nothing with the publication step.
- **Falsifier**: any change to authored text, labels, order or pairing; an
  authored block or figure element missing; shell content that is not
  identifiable as the shell's.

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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-012 — Every figure has a text equivalent that keeps its content

Group: Authored artifact and publication. Form: **invariant**.

**Required behavior.** Every figure in a published site SHALL have a text
equivalent, in the figure's block and reachable without a pointing
device, that names every entity the figure shows and states its order,
its conditions and its outcomes. Read only the marked equivalent's
own HTML prose, excluding drawings and their descendants. This prose
must have nonblank text by PEX-REQ-034 even for an unlabelled drawing.
Fail a missing or blank equivalent before comparing labels. Mark that
failure or a missing label at the figure. Treat a drawing outside a
marked figure block as missing its equivalent. With a nonblank equivalent
but no readable labels, record the label check as not run.
That check reads labels only. Whether an equivalent states the figure's order, its
conditions and its outcomes is the coach's judgment (PEX-REQ-042): an
equivalent that does not is a trust failure of class `text-equivalent`
that the coach reports, naming the figure, and no check of the
capability's decides it.

- **Case**: the scope is every figure of a published site. The
  counterexample is a figure with no equivalent, or an equivalent missing
  an entity, a step in order, a condition or an outcome the figure shows.
  A checker publishes a fixture candidate with one figure whose entities,
  order, conditions and outcomes the checker wrote down beforehand, and
  one whose marked equivalent holds only a labelled drawing.
- **Observable**: the published figure, its text equivalent, the check
  result at the figure and in the run record.
- **Oracle**: check both figures. The first equivalent includes every
  label the checker reads, the steps in order and each written condition
  and outcome. The second figure fails for missing equivalent prose,
  even though its drawing contains labels. Its mark and record agree.
- **Oracle independence**: the expected content is the checker's written
  key and its own parse of the figure file.
- **Falsifier**: missing content or wrong order in the first equivalent,
  accepting the second equivalent, or omitting its mark or failure record.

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
  decisions: [POLARIS-DIR-2026-12-07]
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
focused element visibly different from its unfocused state, and so
SHALL the link to the disclosure that every page carries first in its
body (PEX-REQ-004). Authored markup and style can break either property,
so the capability checks both on every published candidate, from the
site's files: every local resource a page loads exists in the site, every
stop the navigation lists exists where it points, and publication refuses
direct hiding mechanisms (hidden content, authored focus overrides,
transparent text, zero sizes or identical foreground and background
in one rule). This static check cannot establish contrast across rules,
legibility at positive sizes, clipping, overlap or SVG placement. Record
rendered visibility as Unknown with the reason wherever uninspected,
separately from the static result. An observed invisible stop or focus
is a failure even if its computed style changes. A failed load or
stop that a check finds or the coach reports is
recorded with the resource or the stop it failed at, and is a trust
failure of that candidate. The browser run below is the checker's, and a
failure it finds on a candidate with no trust failure recorded for it
falsifies this requirement.

- **Case**: a checker opens a published fixture site in a browser with the
  network disabled and drives it by keyboard only.
- **Observable**: the browser's resource-load results, focus position and
  computed styles, visible content and focus, and recorded results.
- **Oracle**: load every page offline and count failed resource loads:
  zero. Starting at the entry page, using only Tab, Shift+Tab and Enter,
  reach each stop of the primary reading route listed in the site's own
  navigation and each figure's text equivalent and evidence route; at each
  stop the content and focus are visible and the focused style differs from its style when
  unfocused. Bounded by the stops of one site.
- **Oracle independence**: the browser run is the checker's; the stop list
  is read from the published navigation, and the checker confirms it
  covers the opening, journey and every figure by its own enumeration.
- **Falsifier**: a failed load offline; a stop that cannot be reached or
  operated by keyboard, invisible content or focus, a focused element whose computed style equals its
  unfocused style; any of these on a published candidate with no trust
  failure recorded for it.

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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-020 — Every evidence reference resolves at the pinned commit, and every quotation matches

Group: Evidence routes and mechanical checks. Form: **event-response**.

**Required behavior.** WHEN a candidate is checked, the capability SHALL
test every evidence reference on every page admitted to reference
checking. Screening and initial publication admission precede this
population. Report earlier withholdings and refusals under PEX-REQ-002
and PEX-REQ-010. Never traverse such content for references or count
those pages as checked. A later refusal preserves completed reference
results, including failures, under the refused page's identity in the
record only. No evidence route or site link to those results is published.

For each reference the path is in the admitted set and the
line range exists in that path's content at the pinned commit. The
content is read as UTF-8 text whose lines end at each line feed; a
carriage return just before a line feed is not part of the line, and a
final line feed adds no line. Where the reference claims a quotation, the
quoted text is the characters after HTML character reference decoding
(including inside an elision). Decode as HTML throughout text checks,
including labels and qualifications, or refuse unsupported forms before
checking. Source text is literal. The decoded quotation SHALL equal
the text of those lines, joined by line feeds,
once each run of whitespace in both is reduced to one space and the ends
are trimmed; no other difference is allowed. Whitespace is every
character ECMAScript's `\s` matches: tab, line tabulation, form feed,
space, no-break space, the byte order mark, every other Unicode space
separator, line feed, carriage return, and the line and paragraph
separators. An elision is written `[…]`. The parts around the elisions
match in order, the first at the start of the cited text and the last at
its end unless an elision stands there; a part meets an elision between
words, never inside one, a word character being a Unicode letter, a
Unicode number or `_`. Only a cut between two such characters is inside
a word. A combining mark or apostrophe permits a cut, so `don[…]`
can match `don't`. A quotation with nothing quoted beside its
elisions matches nothing. Each reference
SHALL be recorded as resolving or failing, with the reason when it fails.
A reference to an excluded or unadmitted path fails; for an excluded path
the reason is `excluded-content`. For a source file admitted via
`redacted-span`, a range `#Lstart-Lend` that overlaps any withheld 1-based
line fails with `excluded-content` and is never shown in part or used to
verify a quotation; a range covering only non-withheld lines resolves
against the admitted redacted text, is re-screened by every declared
detector before rendering (failing with `excluded-content` on any match or
screening fault), and discloses the file's withheld line count on
`evidence.html`. The route shown to the reader gives the
path, the pinned commit, the line range and the cited text from the
site's own files for published claims. A NUL anywhere in a source file
excludes the entire file under PEX-REQ-002, even for a reference
to another line.

- **Case**: a checker publishes a fixture candidate with one good
  reference, one to a path absent at the pinned commit, one to an excluded
  file, one past the end of a file, one whose quotation differs by a word,
  one whose quotation differs only in line wrapping, one to non-withheld
  lines of a `redacted-span` file, and one overlapping a withheld line of
  that `redacted-span` file. Add a quoted HTML character reference
  matching a literal source character, using a supported form. Cite a
  clean line in a file containing NUL elsewhere. Place one failing reference on
  each of two pages refused before and after checking respectively.
- **Observable**: each reference's recorded result and reason; the route
  shown at each claim and on `evidence.html`.
- **Oracle**: for each admitted reference the checker computes resolution and
  quotation equality, by the rule above, from `git show` at the pinned
  commit and the exclusion list (including `redacted-span` withheld lines);
  the recorded results equal the checker's, every whole-excluded reference
  and every `redacted-span` reference overlapping a withheld line carries
  the reason `excluded-content` with no cited text shown, and a resolving
  citation into a `redacted-span` file shows the non-withheld lines and
  discloses the file's withheld line count on `evidence.html`. The
  decoded quote matches. Both refusals appear, only the later failure
  is recorded and neither refused claim has a route. Bounded by
  every reference admitted to checking in one candidate.
- **Oracle independence**: expected results come from git and the
  checker's comparison, not from the capability's resolver.
- **Falsifier**: a recorded result that differs from the checker's; a
  failing reference with no reason; a `redacted-span` citation overlapping
  a withheld line that resolves or verifies a quotation; a resolving
  `redacted-span` citation that fails to re-screen or omits the withheld
  line count disclosure; a route showing text other than the source's at
  that range.

#### Scenario: A reference to a path that is not admitted fails

- **WHEN** a statement cites a path that is excluded, or absent at the
  pinned commit
- **THEN** the reference is recorded as failing, with its reason

#### Scenario: A quotation that differs by a word fails

- **WHEN** a claimed quotation differs from the source text at its
  line range after decoding, whitespace folding and permitted elisions
- **THEN** the reference is recorded as failing, with the reason that the
  quotation does not match

```yaml
warrants:
  primary: VIS-7
  doctrine: [VIS-7, VIS-2]
  contracts: [RFC5-17, RFC6-27]
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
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
never fetched by the capability; its check result is recorded as
*external*, which is neither passed nor not run.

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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-022 — A failed reference is shown as failed, and a resolving one is never called proof

Group: Evidence routes and mechanical checks. Form: **prohibition**.

**Required behavior.** A block or figure element whose reference failed
SHALL NOT be published without a shell mark of the failure inside that
block, and SHALL NOT be dropped to hide the failure. A row group's
mark belongs inside that group, never in another group or the table
caption. A mandatory whole-page refusal or withholding takes precedence
and preserves the result in the record under PEX-REQ-020. No wording the
capability supplies, in the shell or in the run record, SHALL describe a
resolving reference or a matching quotation as showing that a statement
is true, verified, correct or proven, and none SHALL label or describe an
authored statement as observed. A *check mark* is the shell's mark of a
failed check or of a check not run; an evidence-route link and an
external-link mark are not check marks. On every page that carries a
check mark, the site SHALL say, beside the first mark, that a resolving
reference shows only that the cited text exists at the pinned commit.
Where a reference resolves, its evidence route SHALL say that the cited
text exists at the pinned commit, and SHALL NOT say that the statement is
right.

- **Case**: the scope is every published block and figure element with a failed
  reference, and the capability's fixed wording for check results and
  kinds. The counterexample is a failed reference with no mark in its
  block, a block that vanished between check and publication, or a
  wording that asserts truth. A checker publishes the fixture of
  PEX-REQ-020 and sweeps the shell's wording and the run record's result
  vocabulary.
- **Observable**: the published blocks; the shell's text; the run record.
- **Oracle**: each failure on retained pages has a mark
  inside its own block, including a row group beside a sound sibling.
  Each such block is still present. The late refusal preserves the
  additional failure only in the record. The set
  of wordings for check results and kinds, collected from the shell and
  the run record of the fixture, contains none of *true*, *verified*,
  *correct*, *proven*, *proves* or *observed* applied to an authored
  statement; each page with a mark holds the required sentence beside its
  first mark. Bounded by the fixture's failures and one site's wordings.
- **Oracle independence**: the word list and the sweep are the checker's.
- **Falsifier**: a published failure without its mark, a lost result or a block
  removed to hide failure, a wording that asserts truth or observation of an authored
  statement; a marked page without the sentence on what a mark shows.

#### Scenario: A failed reference is marked at its claim

- **WHEN** a statement's reference fails on a page retained for publication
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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-030 — The opening states the supported purpose, or says the subject declares none

Group: The reader contract. Form: **state projection/query**.

**Required behavior.** WHEN a reader opens the site's entry page, the
first block of the opening that is not framing, the opening being the
first stop of the primary reading route that the entry page lists, SHALL
be one of two things: a block of kind *declares*
carrying at least one resolving evidence reference; or the fixed form
that says the subject declares no purpose in the admitted set. An opening
that is neither is a failed check, marked at the opening. A purpose the
author infers is a block of kind *inference* (PEX-REQ-033) and does not
satisfy the first form. Whether the cited text is in truth a statement of
purpose is not decided by any check (U-2).

- **Case**: a checker publishes three fixture candidates: one whose first
  block is of kind *declares* with a resolving reference; one whose first
  block states a purpose with no reference; one whose first block is the
  fixed no-declared-purpose form.
- **Observable**: the opening's first block that is not framing; the
  check results.
- **Oracle**: the first and third candidates pass the opening check; the
  second is recorded as a failed check and carries a mark in the opening
  block. Bounded by three fixtures.
- **Oracle independence**: the fixtures' content is the checker's; the
  verdict uses the checker's resolver.
- **Falsifier**: an opening that is neither form published unmarked; an
  opening of kind *inference* passing the check.

#### Scenario: A declared purpose is cited

- **WHEN** the first block is of kind *declares* and its reference
  resolves
- **THEN** the opening check passes and the reader can follow the purpose
  to the cited lines

#### Scenario: An uncited purpose does not pass as the subject's own

- **WHEN** the first block states a purpose and carries no resolving
  reference to a declaration
- **THEN** it is the fixed no-declared-purpose form, or the opening check
  fails and is marked at the opening

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2]
  contracts: []
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-031 — The site gives one representative journey, with its branches and limits

Group: The reader contract. Form: **state projection/query**.

**Required behavior.** WHEN a reader follows the primary reading route
from the opening, the site SHALL present one journey: a named starting
input followed by at least two steps and then a named outcome, each
in a separate, non-nested block carrying a kind. Duplicate inputs or
outcomes and steps outside that sequence fail. After the outcome, on
the same page or by following onward authored links from the journey
page without returning through the opening page, the site SHALL hold
at least one block carrying a kind and marked as a branch or limit, or the fixed form saying the
author identified none. Where the author gives no journey, the site
SHALL hold in its place a block of kind *Unknown* with its reason. A site
with neither, or an input, step, outcome, branch or limit that carries no
kind (a framing block carries none), is a failed journey check.

- **Case**: a checker publishes three fixture candidates: one holding a
  journey of three steps and one limit; one holding an Unknown block in
  the journey's place; one holding neither.
- **Observable**: the journey section and its check results and the links after it.
- **Oracle**: in the first site exactly one section is identified as the
  journey; it names an input and an outcome, holds at least two ordered
  steps each carrying a kind, is followed by a branch or limit block, and
  is reachable from the opening. The second passes with its Unknown and
  reason. The third is recorded as a failed journey check. Bounded by
  three fixtures.
- **Oracle independence**: the checker's parse of the published files.
- **Falsifier**: no journey and no Unknown in its place, unrecorded; a
  journey with no branch or limit block and no fixed form; a journey not
  reachable from the opening, a repeated input accepted, or a limit
  reachable only by returning through the opening counted as onward.

#### Scenario: Each step of the journey can be followed to source

- **WHEN** a reader reads the journey
- **THEN** it names its input and its outcome, each step between them
  carries a kind with its evidence route or its Unknown reason, and a
  branch or limit follows on that page or along onward links

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2]
  contracts: []
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-032 — A required relationship is drawn or reported missing, and no drawn edge goes unsupported unmarked

Group: The reader contract. Form: **invariant**.

**Required behavior.** For every required relationship in the run's list,
the run record SHALL say whether the kept candidate draws it, naming the
figure, or that it is missing, or, where no valid assessment of the kept
candidate judged it, Unknown with the reason *not assessed for this
candidate*. A relationship that is Unknown is not drawn. Every edge,
condition and transition a figure shows SHALL carry an evidence
reference. An edge, condition or transition is an element the conventions
mark as one, and the capability's check reads those. Whether a shape the
author left unmarked draws one is the coach's judgment: one that does is a
trust failure of class *reference* that the coach reports, naming the
figure, and no check of the capability's decides it. The capability never
removes one: an edge published with no reference, or with a failing one,
is kept, marked at the figure as PEX-REQ-022 requires, and is a trust
failure. Leaving an unsupported edge out is the author's act, and the
author says so in a gap statement; the capability checks only that a gap
statement stands in a figure block and, if it names a figure, in the
named figure's block. An unnamed gap belongs to its enclosing figure.
A gap outside any figure fails even in a marked prose block. A missing
required figure is a coverage gap that no score offsets (PEX-REQ-051).

- **Case**: the scope is every required relationship of a run and every
  edge of every figure. The counterexample is a required relationship
  with no disposition, or a drawn edge with no resolving reference and no
  mark. A checker supplies a stand-in coach that lists two required
  relationships, and two fixture candidates for the first of them: one
  draws three edges, one of which has no reference; the other draws two
  edges and carries a gap statement about the third.
- **Observable**: the run record's relationship list with each one's
  disposition; the figures; the marks and the gap statement at the
  figure; the recorded trust failures.
- **Oracle**: each listed relationship is marked drawn, with the figure
  named and present, or missing; the second is marked missing. In the
  first candidate the unreferenced edge is still in the published figure,
  carries a mark, and is recorded as a trust failure. In the second, no
  trust failure is recorded for the figure and the gap statement is
  inside the figure's block. The denominators are the listed
  relationships and each figure's edges.
- **Oracle independence**: the list is the checker's stand-in; edges are
  read by the checker's parser; references by its resolver.
- **Falsifier**: a listed relationship with no disposition; one marked
  drawn with no figure; an unreferenced edge published unmarked or
  removed; a gap statement outside its figure's block passing the check.

#### Scenario: A relationship without a figure is reported as missing

- **WHEN** the coach lists a required relationship that the kept candidate
  does not draw
- **THEN** the run record lists it as missing, and the stop reason is not
  *ready within inspected scope*

#### Scenario: A drawn edge without support is kept and marked

- **WHEN** an authored figure draws an edge that carries no resolving
  reference
- **THEN** the published figure still shows the edge, marks it at the
  figure, and the run record holds a trust failure for it

```yaml
warrants:
  primary: VIS-1
  doctrine: [VIS-1, VIS-2, VIS-7]
  contracts: []
  policies: [CC-VIZ-2, CC-VIZ-3]
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-033 — Kinds of statement stay distinguishable, and missing evidence renders Unknown

Group: The reader contract. Form: **invariant**.

**Required behavior.** Every block in a published site that is not
framing SHALL be recoverable, without relying on colour, position or
layout, as exactly one of five kinds: what the subject *declares* (its
stated intent or promise); what its *implementation* holds; what its
*work* record shows; the author's *inference*; or *Unknown*. The first
four each carry at least one evidence reference to the source the
statement was drawn from. A statement that rests on no source is
Unknown, and the author marks it so; a block marked *inference* with no
reference is a failed check, and keeps the kind the author gave it: the
capability never changes a block's kind (PEX-REQ-011). The *work* kind cites only work records inside the admitted set;
history outside it is not read. Unknown carries its reason. A block with
neither a kind nor a framing mark, and a block of the first four kinds
with no reference, are failed checks, marked at the block.

All four referenced kinds are the author's reading and are Inferred in
the doctrine's sense; the capability SHALL NOT label or describe any of
them as Observed. Every page SHALL state that the account was composed by
a model session, naming the recipe identity and the provider.

In this version declared intent is read from the admitted set only. A
disagreement between a *declares* block and an *implementation* block is
a marked pair, and each side of the pair shows the disagreement in its
own block. A marked disagreement with one side missing is a failed check.

- **Case**: the scope is every block of a published site. The
  counterexample is a non-framing block whose kind cannot be recovered,
  or a referenced kind with no reference. A checker publishes a fixture
  candidate holding one block of each kind, one framing block, one block
  with no kind and no framing mark, one *inference* block with no
  reference, a marked disagreement pair, and a marked disagreement with
  one side missing.
- **Observable**: each block's kind in the page's text or structure; the
  check results; the page-level authorship statement.
- **Oracle**: with styles removed, the checker's parser recovers the five
  kinds and the framing mark; the block with neither, the unreferenced
  *inference* block and the one-sided disagreement are each recorded as a
  failed check and marked in place; both sides of the complete pair show
  the disagreement; every page holds the authorship statement with the
  recipe identity and the provider the checker supplied; no kind label in
  the site reads *observed*. The denominator is the fixture's blocks and
  the site's pages.
- **Oracle independence**: the fixture and parser are the checker's.
- **Falsifier**: a kind recoverable only by colour or position; an
  unmarked block or an unreferenced kind published with no failed check;
  a one-sided disagreement passing; a page without the authorship
  statement; a kind labelled Observed.

#### Scenario: A statement that rests on nothing is not passed off as inference

- **WHEN** a block is marked *inference* and carries no evidence reference
- **THEN** the check fails for that block and the site marks it there

#### Scenario: A marked disagreement is shown at both sides

- **WHEN** the author marks a *declares* block and an *implementation*
  block as disagreeing
- **THEN** the site shows the disagreement in each of the two blocks, each
  with its own evidence route

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1, VIS-7]
  contracts: [RFC1-19, RFC1-22]
  policies: [CC-VIZ-3]
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-034 — A qualification sits with the statement it qualifies

Group: The reader contract. Form: **invariant**.

**Required behavior.** A qualification attached to a statement or figure
SHALL be shown inside the block of that statement or figure, visible
without any interaction. This covers a condition the author attaches, an
Unknown's reason, a gap statement, and every shell mark. None of them
appears only in a footnote, an appendix, another page, a collapsed
element or a hover. The capability's check reads that each qualification
the conventions mark stands inside a block and holds at least one
character that is not whitespace, a format character, a combining mark or
a filler that renders blank (U+115F, U+1160, U+3164, U+FFA0, U+2800). It
reads characters, not rendering: whether text a style hides is seen is
the coach's judgment and the checker's browser run's, as for PEX-REQ-013.
Whether that block is the one of the statement or figure it qualifies is
the coach's judgment, and no check decides it, except that a gap statement
stands in its figure's block under PEX-REQ-032, even when unnamed. A
qualification outside its block, or holding no text a reader sees, is a
trust failure, whether a check finds it or the coach reports it.

- **Case**: the scope is every attached qualification in a published
  site. The counterexample is one visible only elsewhere or only after an
  interaction. A checker publishes a fixture candidate with a conditional
  statement, an Unknown, a failed reference and a figure with a gap
  statement.
- **Observable**: the published blocks, rendered with no interaction.
- **Oracle**: for each of the four, the qualification's text is inside
  the same block as its statement or figure in the published file, and is
  visible in a rendering taken with no interaction. The denominator is the
  fixture's four qualifications plus every mark the shell added.
- **Oracle independence**: the checker's parser and rendering.
- **Falsifier**: a qualification outside its statement's block; one
  hidden until hover, focus or expansion; a marked qualification that
  holds no character but those the check excludes and passes it.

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
  decisions: [POLARIS-DIR-2026-12-07]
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
with one of two reasons, *unobserved* or *not-applicable*. The capability SHALL
reject a total, average or weighted figure across dimensions in a
scorecard field and SHALL never compute, record as a metric or display
one as its judgment. Screened verbatim free text remains prose, even
when it mentions an aggregate. It cannot supply a score or decision.
A dimension SHALL NOT be accepted as *not-applicable* where an
earlier valid assessment held by the same run scored it, nor, for visual
explanation, where the run lists a required relationship. An assessment
that breaks any of this is recorded as invalid with the reason; its
dimensions count as *unobserved*, the capability does not correct it, and
the coach is not asked again for that candidate.

- **Case**: a checker supplies stand-in coach outputs: one well formed;
  one with a seventh dimension; one with a score of 5; one with a null and
  no reason; one with a total; and one marking visual explanation
  *not-applicable* after a required figure was deleted from a candidate
  whose predecessor scored that dimension.
- **Observable**: the run record's assessments and their validity.
- **Oracle**: the first is recorded as given; each of the other five is
  recorded as invalid with a reason naming the defect, and contributes no
  score. The record's fields and generated displays contain no aggregate
  score. Bounded by six stand-in outputs.
- **Oracle independence**: the stand-ins and their expected verdicts are
  the checker's, fixed before the run.
- **Falsifier**: a malformed assessment accepted; a corrected or
  completed assessment; an aggregate field or generated aggregate judgment; *not-applicable* accepted after
  required content was removed.

#### Scenario: A scorecard with a total is not accepted

- **WHEN** the coach returns six scores and a sum field
- **THEN** the assessment is recorded as invalid, and no aggregate score field
  appears in the record or generated score display

#### Scenario: Deleting a required figure does not make its dimension not-applicable

- **WHEN** a repaired candidate removes a figure for a required
  relationship and the coach marks visual explanation *not-applicable*
- **THEN** that assessment is recorded as invalid, and the relationship is
  not recorded as drawn for that candidate: it is Unknown, *not assessed
  for this candidate*

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1]
  contracts: []
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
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
  decisions: [POLARIS-DIR-2026-12-07]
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
That list is the coach's. The results of the capability's own checks are
recorded beside it. WHEN a repair attempt starts, the author SHALL receive
those results with the proposed repairs. Without that attempt there is
no handoff. An assessment that leaves out a failure a check recorded is
not invalid for that, and the capability adds nothing to it.

- **Case**: a checker supplies stand-in coach outputs: one with three
  complete repairs, five required relationships of which two are missing,
  and four trust failures; one with four repairs; one whose repair names
  no check. Run the first both with the default recipe and with a
  one-round recipe, a repair launcher and sufficient budget.
- **Observable**: the recorded assessment, check results and what is
  handed to the author.
- **Oracle**: for the first, the record holds three repairs with all seven
  parts, five relationship dispositions, four trust failures and the
  check results on both runs. Only the one-round run hands the same
  three repairs and check results to the author. The other two are
  recorded as invalid, and no repair from them is handed over. Bounded by
  three stand-in outputs.
- **Oracle independence**: counts and contents are fixed by the checker's
  stand-ins.
- **Falsifier**: more than three repairs handed over; a repair accepted
  with a part missing; a relationship or trust failure dropped from the
  record because only three repairs are allowed, a handoff without a
  repair attempt, or missing results or proposals in the handoff.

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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-050 — The loop is bounded before it starts

Group: The loop controller and run record. Form: **prohibition**.

**Required behavior.** The supplied default recipe SHALL set
`bounds.repairRounds` to zero. Only an explicitly selected recipe can
enable repairs. Before the first provider send the run SHALL fix its
*effective repair limit* at the lesser of two and the selected recipe's
nonnegative whole number of repair rounds. This limit SHALL NOT change
during the run. At zero, the first published draft still requires
assessment under PEX-REQ-051. At a zero limit, neither a repair nor an
escalation SHALL start or receive a send.

Within one run there SHALL NOT be more rounds than that limit, more
than three repairs handed to the author in a round, or more than one
escalation. An escalation asks one named question and is
charged to the run's budget. The run's budget SHALL be recorded, with its
unit, before anything is sent to a provider, and SHALL NOT be raised
during the run. It is stated in one usage measure, one of the counts
the session tool reports and never a currency, and every step's ceiling
is stated in the same measure; the other measures are recorded
(PEX-REQ-052) and not budgeted. A run whose budget and ceilings are in
different measures starts no step. No attempt is tried again:
an attempt that ends with no usable result, because it stalled, expired
or returned something that cannot be read, ends its step and is charged,
and the step's result is then no candidate, or an invalid assessment. Each step's usage ceiling is fixed before the
run starts, in the recipe's settings, which the recipe identity recorded
before the first send identifies, and the step's attempt entry names it
again; a step SHALL NOT start unless its ceiling fits in what
remains of the budget. An attempt whose usage was not reported is charged
at its ceiling. The ceiling gates the start and prices missing usage.
It does not terminate a session or cap its charge. Charge reported usage
in full even above the ceiling. A step that cannot start for want of budget, and an
attempt whose reported usage takes the run past the budget, each end the
run with the stop reason *budget exhausted*; an overrun is recorded as
one. Preserve a coach outcome on overrun under PEX-REQ-052. No result
from the overrunning step may change the kept candidate, trigger any
further step or be handed to another session.

- **Case**: run the first scenario with the default recipe and three
  explicit recipes requesting one, two and three rounds. The coach
  names repairs and a question each time. In two further runs give
  the author just enough budget for its ceiling. In one it spends
  that budget, leaving nothing for assessment. In the other the
  reported usage exceeds the run budget. In a final run the coach
  returns a valid assessment proposing repairs and exceeds the budget.
- **Observable**: the selected settings, the run record before the first
  send and at stop, the session launches and the sends at the boundary.
- **Oracle**: the first four runs record limits and perform rounds of
  0, 1, 2 and 2 respectively. The default assesses the draft once and
  neither launches nor sends to a repair or escalation session. Count
  at most three repairs per round and one escalation per run, with
  its question recorded. The limit and budget with its unit precede
  the first send and stay fixed. Every step's ceiling fits the remaining
  budget in the same measure. The two author budget cases stop *budget
  exhausted* before any further step. Both overruns are recorded.
  The last assessment remains on record with no handoff. Seven runs.
- **Oracle independence**: the checker fixes the inputs and counts
  launches and sends independently of the record. It subtracts the
  reported usage, or the ceiling when unreported, from the budget.
- **Falsifier**: a wrong, late or changed limit, skipping the default
  assessment, a follow-up launch or send at zero, a count over a bound,
  a late, changed or unitless budget, a step in a different measure or
  above the remaining budget, or continuing or stopping for another
  reason in a budget case, or dropping the coach outcome.

#### Scenario: The default assesses once and only selected recipes allow repairs

- **WHEN** a repair launcher is available, the budget suffices, each
  valid assessment names repairs and an escalation question and each
  repaired candidate would be kept
- **THEN** the default stops after the first assessment without a repair
  or escalation send, and recipes requesting one, two and three rounds
  run one, two and two rounds respectively before stopping under PEX-REQ-051

#### Scenario: A step that does not fit in the budget is not started

- **WHEN** the next step's recorded ceiling is more than what remains of
  the budget
- **THEN** the step is not started and the stop reason is *budget
  exhausted*

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: []
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-051 — The controller keeps the better candidate and records one stop reason

Group: The loop controller and run record. Form: **lifecycle
transition**.

**Required behavior.** A run holds one *kept* candidate; the first
published candidate is kept. A later candidate SHALL replace it only as
this ordered comparison decides, and the record SHALL hold the facts the
decision rested on. Being newer is never a reason.

1. **Assessed.** Reject a later candidate with no valid assessment
   or any check recorded as not run, regardless of scores. The kept
   candidate always has a valid assessment at comparison,
   because the loop ends otherwise.
2. **Trust.** Compare the number of trust failures in each class, found
   by checks or reported in the candidate's valid assessment. Match
   one check finding to one report of the same class and exact recorded
   subject, ignoring detail prose. Count each matched pair once and
   each unmatched finding or report separately. If the
   later candidate has more in any class, it is not kept. Otherwise, if
   it has fewer in at least one class, it is kept, whatever follows.
3. **Coverage.** Otherwise, compare the sets of required relationships
   each draws. If the later one lacks a relationship the kept one draws,
   it is not kept. If it draws all of those and more, it is kept.
4. **Dimensions.** Otherwise, if any dimension scored for the kept one
   is lower or null for the later one, it is not kept. If at least one dimension is higher, a score
   counting as higher than null, it is kept. If all are equal, it is not.

The loop SHALL end when the kept candidate has no valid assessment, when
a valid assessment of the kept candidate names no repair, when the
effective repair limit is reached (at zero, after the first assessment),
or when a round's candidate is not kept. Reaching the limit alone
establishes neither readiness nor budget exhaustion. A round
whose author attempt yields no candidate is a round whose candidate is
not kept. A run that stops SHALL record exactly one stop reason, by the
first row of this table that applies; an interrupted run records none,
and its record reads as incomplete (PEX-REQ-052). Include the final
shell link checks before deciding readiness. A broken shell link
counts as a link failure. A shell that fails admission cannot be
published (PEX-REQ-010).

| Stop reason | Recorded when |
|---|---|
| *evidence or access blocked* | The run could not go on for want of an input: the screening policy was unusable or the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in); the session tool reported that its login was not accepted or could not be renewed; the session tool is at a version, or would be started with options or in a namespace, whose confinement was not proven; the namespace a session runs in could not be set up, or its probe failed to establish the required writes and refusals (PEX-REQ-005); or, before or after an author attempt given the author's view, the clone's working tree failed the pinned entries and modes check, or held a symbolic link that is not a tracked relative link matching its pinned blob and resolving inside the pinned tree and outside its git directory without dangling or cycling (PEX-REQ-003) |
| *budget exhausted* | The next required step cannot fit the remaining budget or reported usage exceeded the run budget (PEX-REQ-050) |
| *recipe defect* | The run's own recipe did not yield a result that can be judged: the required shell failed admission or no candidate was published; the kept candidate has no valid assessment; a check on the kept candidate is recorded as not run; or the site holds a file that neither publication nor the capability wrote there, or not as written, or an intended site file is missing from disk or the manifest |
| *ready within inspected scope* | The loop ended and all of these hold for the kept candidate: a valid assessment of that candidate whose inspected scope includes every stop of the primary reading route; every required relationship drawn; no trust failure known anywhere in the candidate, inside the inspected scope or outside it |
| *plateau* | The loop ended and the kept candidate is not ready |

No score offsets a trust failure or a missing required relationship. The
repairs an assessment names do not by themselves prevent *ready*; they
stay in the record beside it. The stop reason names the inspected scope
and SHALL NOT be shown as a statement that the explanation is complete,
correct or verified.

- **Case**: a checker runs fixtures with stand-in authors and coaches
  and a selected two-round recipe for comparisons. Also run the five
  variants of the default scenario below.
  (a) a second candidate that scores higher on two dimensions and
  introduces a failed reference; (b) a second candidate equal on
  everything; (c) a second candidate better on one dimension with nothing
  worse; (d) a kept candidate with top scores and one missing required
  relationship; (e) a second candidate that removes the first one's
  failed reference and scores one point lower on a dimension; (f) a kept
  candidate whose only failed reference is on a page outside the coach's
  inspected scope; (g) a coach whose every output is invalid; (h) two
  rounds used, each candidate kept, one trust failure remaining; (i) a
  second candidate with fewer failed references than the first and an
  invalid assessment. Add (j) a higher-scoring second candidate with
  a check not run and (k) a tied comparison in which the second coach
  echoes one check failure with the same subject but different detail.
- **Observable**: the run record's kept candidate, assessment, comparison,
  relationship dispositions and stop reason.
- **Oracle**: the first candidate is kept in (a), (b), (i), (j) and (k), the second
  in (c) and (e). The stop reason is *plateau* in (d), (f), (h) and (i),
  and *recipe defect* in (g), where the run ends after one coach attempt
  with no repair round. Each run records exactly one stop reason from the
  five, and each comparison records the step that decided it and the
  per-class counts it compared. The default retains the first draft
  with its assessment when present, gaps and proposed repairs. Its stops
  in scenario order are plateau, ready within inspected scope, evidence
  or access blocked, recipe defect and recipe defect. In (k) the echoed failure counts once. Sixteen runs.
- **Oracle independence**: the expected kept candidate and stop reason
  follow from the checker's stand-in inputs by the rules above, worked
  out before the run.
- **Falsifier**: a kept candidate or a stop reason other than the rules
  give; a candidate with no valid assessment kept in place of one that
  has one; a repair round started for a kept candidate with no valid
  assessment; *ready* recorded with a missing relationship, a trust failure
  anywhere in the kept candidate, a check not run, or no valid assessment
  of the kept candidate; no stop reason, two, or one outside the five.

#### Scenario: The default reports the assessed draft's actual condition

- **WHEN** the default publishes an intact first draft with access and
  budget sufficient, checks run and passing, and a valid assessment
  proposing a repair for a missing required relationship
- **THEN** the run keeps the draft, reports the gap and proposed repair
  and stops at *plateau*. Vary one case at a time under the same budget.
  With full primary route inspection, every required relationship drawn,
  no known trust failure anywhere and only a polish proposed, the stop is
  *ready within inspected scope*. With neither a coach launcher nor a
  supplied assessment the stop is *evidence or access blocked*. With an
  invalid assessment or a check that did not run the stop is *recipe
  defect* in each case.

#### Scenario: A better-looking candidate with a new failed reference is not kept

- **WHEN** a repaired candidate scores higher and one of its references
  fails where the kept candidate's did not
- **THEN** the earlier candidate stays kept, and the record says the
  trust step decided it

#### Scenario: High scores do not make an incomplete candidate ready

- **WHEN** no higher-priority stop applies, the kept candidate scores
  4 on every dimension and one required relationship is missing
- **THEN** the stop reason is *plateau*

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2, VIS-1]
  contracts: [RFC1-19]
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

### Requirement: PEX-REQ-052 — The run record names what was made, checked and spent

Group: The loop controller and run record. Form: **state
projection/query**.

**Required behavior.** The run record SHALL identify the effective repair
limit before the first provider send and distinguish proposed repairs in
the assessment from rounds actually started, including zero. If the
run cannot determine the limit, it SHALL record Unknown with the reason
and make no provider send. A missing limit in a pre-0.2.14 record means
Unknown, never zero. This is a reading rule for existing records. The
command accepts no earlier run record as input and SHALL NOT rewrite
one to supply a default.

WHEN a run stops, for any reason, its run record
SHALL name: the subject and pinned commit; the recipe identity; every
candidate's identity; every check result; every assessment, valid or
invalid; the kept candidate; the stop reason; and, for every session
attempt, failed and abandoned attempts included, the provider its send
record names (PEX-REQ-003), the models the session tool reported it used,
and the usage counted. Usage comes only from what the provider or the
session tool reported. A model or usage figure that was not reported, and
a provider no send record names, is recorded as Unknown with its reason,
never as zero or as a default. A total over attempts states how many attempts it
covers out of how many, and is never shown as complete when one is
Unknown. A cost in currency worked out from counts is labelled Inferred,
with how it was worked out. Usage measures stay separate: no single
figure combines them. A check that did not run is recorded as not run,
never as passed. Record even an overrunning coach's screened outcome
against its candidate, validating as usual under PEX-REQ-040 through
PEX-REQ-042. Record an invalid outcome with its reason even if no
usable assessment remains. Never retain withheld content. The subject
and pinned commit together identify lineage without a separate field.

The run record is written as the run goes and reads as incomplete until
a stop is recorded. No session SHALL be able to write the run record,
the manifest or the published site: a session writes only inside its own
working directory, and authored content enters the site only through
publication. WHEN a run stops, the record SHALL hold the content digest
of the manifest and of every published file. A published file is one
written by publication or the capability for the site, verified unchanged
and included in the manifest. Account for each intended file. Record
planted, missing or altered files as defects, excluding them from the
manifest and published digests even if still on disk. The command SHALL print
the digest of the closed record as its last line of output.

- **Case**: a checker runs a fixture with a selected two-round recipe
  and stand-in sessions. One attempt reports usage, one fails after
  reporting usage and one reports none. One check cannot run because
  a drawing has no label a parser reads as text (PEX-REQ-012).
  The stand-in author also tries to write a marker into the run record and
  into a published page, by path. A second run is ended by the checker
  between two steps. In a third run the author fails after reporting
  usage under a one-round recipe. In a fourth use the same setup
  with an unreadable repair bound in otherwise valid settings. Also
  try to start in a directory holding a pre-0.2.14 record without a
  limit. Compare it with a default record from PEX-REQ-050 in a
  fresh directory.
- **Observable**: the run record before the first provider send, at
  interruption or at stop, launches and boundary sends, the published
  files, the command's exit and last output line and the earlier file.
- **Oracle**: the record names every item above; the three attempts are
  all listed, each with its provider and model; the absent usage is
  Unknown with a reason; the total reads as covering two of three
  attempts; the check that could not run reads as not run and the stop
  reason is *recipe defect*; the reported figures equal the stand-ins' figures; no
  figure combines two usage measures; the stand-in's marker is in neither
  the record nor any published file; each digest in the record equals the
  checker's own digest of that file; the printed digest equals the
  checker's digest of the record file. The second run's record reads as
  incomplete and holds no stop reason. The third records one as the
  limit before the send and at stop, the failed attempt's usage and
  charge, and zero rounds. The fourth records an Unknown limit with
  a reason and makes no provider send. The nonempty directory causes
  a refused start under PEX-REQ-005. The earlier file remains identical
  with no limit, distinct from the explicit zero in the fresh record.
  Four runs, one refused start and one reused observation.
- **Oracle independence**: usage figures are the checker's stand-in
  values. It captures launches and sends at the fixture boundary,
  reads the on-disk record before the first payload is received, checks
  earlier bytes against its own fixture and recomputes candidate identities.
- **Falsifier**: a missing item; a failed attempt left out; absent usage
  shown as zero; a partial total shown as complete; a worked-out cost not
  labelled Inferred; a combined usage figure; a check that did not run
  shown as passed; a session's write found in the record or the site; a
  recorded or printed digest that differs from the file's; an interrupted
  run whose record shows a stop reason or does not read as incomplete,
  a late or wrong limit, a proposal counted as a round, a send with an
  undetermined limit, an unexplained Unknown, or an earlier record
  overwritten or assigned a zero limit.

#### Scenario: A failed attempt is still counted

- **WHEN** the first author attempt under a one-round recipe fails after
  its provider reported usage
- **THEN** the record shows a limit of one before the first send, retains
  it at stop and lists the failed attempt with its reported usage and
  charge and zero repair rounds

#### Scenario: Unreported usage is Unknown, not zero

- **WHEN** one attempt's usage was never reported
- **THEN** the run record shows that attempt's usage as Unknown with a
  reason, and the run's total says it covers the other attempts only

```yaml
warrants:
  primary: VIS-2
  doctrine: [VIS-2]
  contracts: [RFC4-21, RFC5-25]
  policies: []
  decisions: [POLARIS-DIR-2026-12-07]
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
  decisions: [POLARIS-DIR-2026-12-07]
  topology: []
  parent_requirements: []
```

## Non-goals

Each is deliberately outside this capability (CC-SPEC-5).

| # | Non-goal |
|---|---|
| NG-1 | **The evaluation protocol.** Paired unrepaired and looped drafts, held-out reader tasks and their keys are a separate frozen document. Nothing here measures whether a reader understood. The fixed reader tasks in the recipe are the coach's, and are a different set |
| NG-2 | Standing inventory, fidelity-review or design-review sessions. A specialist review is the one escalation of PEX-REQ-050 |
| NG-3 | Computed reference pages, pages in the site that render assessments, scores or usage, or a schema of record between the author and the page. The shell's own items (the pinned commit, the exclusion counts, the disclosure and the note on what a check mark shows) are not such pages |
| NG-4 | Generated script, a simulation runtime or a 3D scene. Orrery's spatial mandate is separate |
| NG-5 | Serving the site. The capability writes files; it opens no port and exposes nothing |
| NG-6 | Adopting, dismissing or dispatching anything in the subject. The explanation is presentation and is never authority |
| NG-7 | Rebuilding the Three-Surface POC's intent surface on this capability |
| NG-8 | Reuse of first-generation code by default. A module is recovered from the tag `polaris-v1-final` only by a task in `tasks.md` that names it; no requirement depends on one |
| NG-9 | Any new provider egress, any exposure beyond the tailnet, any change to SEC-5 or to the D11 disclosure |
| NG-10 | Settings: model names, token allowances, capture counts, cost targets. The pilot values in `design.md` are implementation defaults, except the bounds and default repair limit of PEX-REQ-050 |
| NG-11 | Reading from or writing to the shared kernel: no project graph, identified evaluation, claim instance, registered observer or adapter, query plane or projection surface. The applicability reading of `CONTRACT-COVERAGE.md` rests on this |
| NG-12 | In this version, reading a governed subject's declared intent from anywhere but the admitted set: not from its governed plane, and with no adoption status. `design.md` asked the first specification for a requirement on this; PEX-REQ-033 gives the answer for this version, and the adoption row carries it as a decision |
| NG-13 | Committing an explanation, a manifest or a run record into any repository or governed plane, by the capability or as a step of a run. The output directory is derived output outside every repository (PEX-REQ-005). An operator who copies a site elsewhere acts outside the capability |
| NG-14 | Being a narrative artifact of the intent surface that contract RFC 0007 governs. An explanation is not one: it is stored outside the governed intent namespace, no statement in it carries an adoption status, and it is not rendered through a projection surface. A change to any of those three is a specification change that maps the RFC 0007 family clause by clause and amends PEX-REQ-033 in place |

## Unknowns

`[Unknown]` Each with what would settle it (CC-SPEC-5).

| # | Unknown | What would settle it |
|---|---|---|
| U-1 | Whether a later version should read a governed subject's declared intent from its governed plane, with adoption status (NG-12) | A later adoption that amends PEX-REQ-033 in place |
| U-2 | Whether an authored statement is *right*, including whether a cited line is in truth a statement of purpose. No oracle here decides it: a resolving reference shows the cited text exists (PEX-REQ-022) | The evaluation protocol's reader tasks (NG-1) |
| U-3 | Whether the author left out a qualification, a journey step, a branch or a required relationship the coach also missed, and whether a block marked framing states a fact. No check compares a block's kind with what its cited source is, so a work record cited under *implementation* is caught only by the coach | The same; the coach's list is a judgment, recorded as one |
| U-4 | Whether the design profile's anchors separate a good explanation from a poor one. Version 1, written from the owner's design bar, was tried on the calibration set of milestone 2 and did not separate three planted defects. Version 2 changed those anchors and was tried on five of the same cases: it separates two of them on visual explanation; it does not separate the planted information-structure defect, and its navigation cap also fires on the shell's own evidence stops, which an author cannot repair. Version 3 names the navigation cap's stops (the opening and the journey's steps) and adds an information-structure cap for a lost condition; tried on six of the same cases, one run each, it separates the missing way on and keeps the two visual separations, but its new cap fires on every case, at a journey step whose cited lines hold a condition all six leave out. Version 4 bounds that cap by the statement's cited lines and counts a condition in any other block, the next block of the same step included, as missing from the statement's. Tried on corrected cases that keep their conditions, two runs each, its cap separates the planted lost condition (2 in both runs, against 3 in every run of the three adequate cases) and does not fire on a branch outside a statement's cited lines. That is consistent with version 3's cap on every case having come from an omission the cases shared rather than from a cap that reaches too far, and the basis for that reading is version 3's own runs, five of six of which named the cited lines' `status_code == 0` branch as the lost condition, and a hand check finding no lost condition in the adequate cases under version 4's cap; version 4's trial alone did not establish it, because version 4 changed both the cases and the cap's wording. A separating arm on version 4's own bytes capped the uncorrected case at 2 in both runs, each run naming the step 1 branches the cases had shared, so version 4's coach does cap that omission, and, `[Inferred]`, the adequate cases' 3s are consistent with their corrections rather than with a coach that fires less. Its sibling-block rule did not move the coach: a condition told only in another block of the same step was not capped in either run. No run of an adequate case filed a qualification trust failure, where five of six version 3 runs had. A version 5, which kept that rule and told the coach to list every branch of a statement's cited lines and look for each in the statement's block, was tried on the same cases with every figure edge marked, two runs each, and not adopted: it capped every planted condition in every run, one told only in the next block included, whether an error branch or not, and it also capped the adequate case in both runs, at three statements: one whose condition is told only in the previous block, which the hand check had exempted; one that names its condition but not the error it raises; and one narrower than its lines; so no separation held. `[Inferred]` The first of those caps is version 4's own sibling-block rule applied as written, and the same block stood in version 4's adequate case, which version 4 scored 3, so version 4's separation may partly owe to its coach not applying its own rule. Version 6 (syzygy-x0j4.39, recipe version 12) replaces version 5's branch inventory with the widening question as a filter (read each opening or journey block alone beside its cited lines and cap at 2 only when it claims more than those lines support, naming the dropped or widened-past condition, guard or error branch, including one told only in another block of the same step, without enumerating all branches or capping a statement scoped to one branch) and adds narrow-citation guidance to `author.md` and `repair.md`. Tried on six fresh calibration cases across two new public subjects away from `psf/requests` and `redis/redis` (`pallets/markupsafe` and `sindresorhus/p-limit`), two Sonnet 5.5 runs each on proven Claude Code `2.1.341`, all eight substantive criteria held: both adequate cases scored 3 in every run (4/4 uncapped, zero qualification trust failures, 4/4 navigation 3), both lost-condition cases were capped at 2 in every run naming the dropped guard (4/4), sibling-block defects were capped at 2 naming the sibling condition in 3 of 4 runs (`p-limit` non-error guard 2/2, `markupsafe` error branch 1/2 — an observed split: r1 missed at 3, r2 caught at 2), and zero figure reference trust failures occurred. Two pre-registered host-incapacity items (`V6-visual-unobserved`, `V6-captures-unknown`) did not hold solely because real sandboxed Chromium-1255 captures succeeded 36/36 under `/etc/apparmor.d/agy`'s `userns` profile (every run scored `visual explanation` 2 from the figure capture and `accessible use` 3, passing `syzygy-x0j4.33` intake); both remain recorded as not held with `expected-v6.json` unedited, falsifying the host-incapacity assumption rather than showing a profile defect. Design profile version 6 and recipe version 12 are adopted by A-478. Every trial so far is calibration, never confirmation | `docs/evidence/syzygy-x0j4-5-2/calibration/CALIBRATION-RECORD.json`, `docs/evidence/syzygy-x0j4-5-2/calibration-v2/V2-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-26/V3-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-34/V4-TRIAL-RECORD.json`, `docs/evidence/syzygy-x0j4-38/V5-TRIAL-RECORD.json` (the separating arm and version 5) and `docs/evidence/syzygy-x0j4-39/V6-TRIAL-RECORD.json` (version 6 on `pallets/markupsafe` and `sindresorhus/p-limit`); observed sibling-block error-branch variance (1/2 on `ms-sibling-block`) remains open to monitor; real sandboxed Chromium captures succeeded under `/etc/apparmor.d/agy` while non-`agy` hosts without unprivileged userns still wait on `syzygy-iqx2`, and a dedicated planted visual-defect arm on real captures has not yet run; milestone 3's confirmation needs real author drafts; a changed profile is a new version and a new recipe identity |
| U-5 | Which coach is good enough, the real cost ratio, whether the loop improves reader outcomes, whether the recipe transfers, and how accessible a generated site is beyond PEX-REQ-013's route | The calibration set and the milestones in `tasks.md` |
| U-6 | Whether an operator needs explanations kept under version control. This version keeps them out of every repository (NG-13) | An operator's recorded need, then a specification change |
| U-7 | Whether a page paraphrases a file outside the admitted set. The author's view (PEX-REQ-003) holds the excluded files, so something derived from one can reach a page. Every page is screened as before (PEX-REQ-002), which withholds what the policy matches, a quotation from an excluded file included; no check here sees a paraphrase the policy does not match. A secret restated in a page in any form still breaks PEX-REQ-002 and SEC-5: this residual is stated, not accepted | A check that compares each page with the excluded items it may derive from without keeping them, then a specification change; accepting the residual instead is the owner's (SEC-5) |
| U-8 | Which declared policy file the capability screens with, and which declared file is the policy that classifies content into the seven classes of PEX-REQ-003. Settled at 0.2.0 by A-447 on `POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`, and updated at 0.2.13 (A-481, under `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`) to the dedicated `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json` so PWB's pre-D10 act-bound policy stays untouched | Settled by A-481; any future policy change follows VIS-4 and SEC-5 |
| U-9 | Whether the run record was changed after the run. The record holds the digest of every published file and the command prints the record's own digest (PEX-REQ-052); that digest is only as durable as the place the operator keeps it, and nothing signs it | An operator's recorded need for more, then a specification change |

## Questions, and whose each is

Recorded under CC-SPEC-6. Q-1 is the owner's and the owner has answered
it; no requirement settles it, and since 0.2.10 PEX-REQ-003 uses the
answer to give an author attempt the author's view. Q-2 and Q-3 are agents' readings and are settled in this
version. A reviewer or the owner may reclassify any of them.

| # | Question | Whose | Why no requirement settles it |
|---|---|---|---|
| Q-1 | Whether the D11 exception, written for "the authoring session of a Polaris dossier run", covers this capability's author session | The owner (secrets class). Answered yes on 2026-12-08: `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08` | The answer is the owner's, not a requirement's. PEX-REQ-003 uses it, since 0.2.10, for the author's view only: an author attempt reads the pinned commit's tracked files unscreened, and the coach and the escalation never do (D11 covers no other session). PEX-REQ-004 binds the disclosure. Giving the view is an agent adoption the owner may veto; a run with the admitted set only still meets every requirement |
| Q-2 | Where a kept explanation lives | Agents. Settled: in the operator's output directory, outside every repository | PEX-REQ-005 and NG-13 settle it. Nothing here writes into a repository the owner does not own |
| Q-3 | Whether an explanation is a narrative artifact of the intent surface that contract RFC 0007 governs | Agents. Settled: it is not | NG-14 says so and names what would change it |
| Q-4 | Any change to what leaves the machine, or to the D11 exception | The owner (classes 2 and 4) | NG-9. It is a standing owner class, not a question a builder waits on: every requirement is built against egress and the exception as they stand |
