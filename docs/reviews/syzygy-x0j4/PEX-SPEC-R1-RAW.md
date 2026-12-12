# Fresh-context review R1 — candidate specification `polaris-explanation`

Reviewed commit: 09ec1444b
Verdict: REVISE
Reviewer: fresh-context agent, 2026-12-08

Bytes reviewed, all at `09ec1444b` under
`openspec/changes/polaris-explanation-rewrite/`:
`specs/polaris-explanation/spec.md` (sha256
`caa1b9255f01462adc87e1eb3c53914006b4f6e566e435cd43104b3ef56ef1d2`, computed
by the reviewer; it equals the digest `GOVERNING-DEPENDENCIES.md` names),
`CONTRACT-COVERAGE.md`, `CAPABILITY-COVERAGE.md`, `GOVERNING-DEPENDENCIES.md`,
`tasks.md`. Governing references read at the same commit: `proposal.md`,
`design.md`, the owner direction of 2026-12-07, the specification acceptance
policy (CC-SPEC-1…11), `vision.md` (VIS-1…7), `trust-and-evidence.md`,
`security.md`, and the installed contract clauses named below.
`openspec/changes/archive/` was not opened. Nothing in the repository was
checked out or edited. Line numbers are those of `spec.md` at the commit.

Severity counts: 4 blocking, 12 should-fix, 5 note.

The four blocking findings are all definitional. None needs a new
requirement; each is repaired by amending text in place. They block because
the terms involved carry the oracles of ten requirements, so two implementers
would build different checkers and both would pass.

## Summary against the acceptance criteria

| Clause | Result | Findings |
|---|---|---|
| CC-SPEC-1 one capability, scope in and out | Met. [Observed] One purpose sentence (L14–17), a 33-row scope table, ten non-goals | F12 (a premise of the scope is unstated) |
| CC-SPEC-2 all material warrants | Met in form: 24 of 24 requirements carry the six fields. [Observed] by script | F17 (thin warrants), note |
| CC-SPEC-3 stable identity | Met. [Observed] 24 distinct `PEX-REQ-NNN`, rule stated at L75–77 | F15 (retired entries and the ceiling) |
| CC-SPEC-4 falsifiable in a named form | **Not met** for ten requirements. [Observed] All 24 name one of the five forms and carry the five parts; the defects are in what the parts say | F1–F4 blocking; F5–F9, F13, F14 |
| CC-SPEC-5 non-goals and Unknowns | Met, with two Unknowns missing | F9, F12 |
| CC-SPEC-6 no owner question settled by implication | Met in substance; two wordings presuppose the answer to Q-1 | F10 |
| CC-SPEC-7 no mechanism unless it is behavior | Met. Static HTML/CSS/SVG, git and keyboard keys are the product's interface, not a stack choice | F20 (note) |
| CC-SPEC-8 contract coverage | **Not discharged**: 9 consequence rows and 3 clauses are applicable and neither covered nor N/A | F11, F12 |
| CC-SPEC-9 restatable | Restated below. The restatement matches the proposal except where F1–F4 leave a reader guessing, and at three fidelity gaps | F16 |
| CC-SPEC-10 adoption recorded | Not yet applicable; the head banner says candidate correctly | — |
| CC-SPEC-11 obligations covered | Met. [Observed] 33 scope rows, 33 coverage rows, same set; 30 covered, 1 out of scope, 2 Unknown; every requirement named by a row. Confirmed by this review as the party other than the author | — |

### The budget (criterion 5)

[Observed] 24 requirements and 38 scenarios. Method: a Python script over
`spec.md` at the commit, skipping fenced blocks, counting lines that match
`^### Requirement: (PEX-REQ-\d{3}) ` and lines that start `#### Scenario:`,
each scenario attributed to the requirement heading above it. Second method:
`re.findall` with `(?m)^### Requirement:` and `(?m)^#### Scenario:` over the
whole file, fences included: 24 and 38. Both are inside the ceiling of 24 and
40, and the ceiling is stated as a rule at L64–69. Per group: 5, 4, 3, 5, 3,
4 requirements. See F15: the requirement count is already at the ceiling.

### CC-SPEC-9 restatement, from the specification alone

The capability takes one repository at one commit. It records which files it
admitted and which it excluded, screens everything it sends, keeps or renders
for secrets and stops if it has no policy, sends content only to providers it
declared first, never runs the repository's code and never writes into it.
One author session writes static pages with figures; each statement and
figure element may point at a path and location in the admitted files. The
capability publishes those pages unchanged inside a shell, refuses any page
that is not inert, and checks that each reference resolves, each quotation
matches and each link lands. A failure is shown at the claim, and a pass is
never called proof. The site must open with a cited purpose or say none is
declared, give one journey, draw a figure for each relationship a coach lists
as needing one, keep five kinds of statement apart and keep each
qualification beside what it qualifies. A separate coach scores six
dimensions with no total and names at most three repairs. The run is limited
to two repair rounds, one escalation and a budget fixed in advance; it keeps
a later candidate only if nothing got worse and something got better; it ends
with one of five stop reasons and a record of what was made, checked and
spent. A new commit starts again with nothing inherited. It does not measure
whether a reader understood, does not serve the site, and says nothing about
where the result is stored.

Against `proposal.md`: the seven additions of its table are all present. The
four roles are present. Three things the proposal promises are absent or
changed (F16): the branches and limits that follow the journey; fixed reader
tasks as an input of the coach; and "the three states" has become five kinds
whose relation to the doctrine labels is not stated (F6). What I could not
restate with confidence: what a trust failure is (F1), when a run stops and
with which reason (F2), what a "block" or a "statement of fact" is (F3), and
who removes an unsupported edge from a figure (F4).

## Blocking findings

### F1 — blocking — "Trust failure" is defined as an unmet requirement, which is not what the requirements that use it mean

Location: `spec.md` reader notes L99–101; used by PEX-REQ-042 (L1100–1102),
PEX-REQ-051 (L1204–1215), PEX-REQ-034 (L952–953).

[Observed] The definition reads "An unmet requirement of groups one to
three, or of PEX-REQ-033 or PEX-REQ-034, that the run knows of". Those
requirements bind the capability. PEX-REQ-020 is *met* when a bad reference
is recorded as failing, and PEX-REQ-022 is met when the failure is marked.
So a candidate with a failed reference, correctly recorded and marked, has
no unmet requirement and, read literally, no trust failure. Yet PEX-REQ-051's
case (a) treats "introduces a failed reference" as the trust failure that
stops a candidate being kept.

[Observed] The definition also leaves out PEX-REQ-030 and PEX-REQ-031, whose
oracles record "a failed check" (L747–749, L798–799). [Inferred] A candidate
whose opening states a purpose with no reference therefore has no trust
failure and no coverage gap, and may stop *ready within inspected scope*.

Two implementers will compute different sets, and the set decides which
candidate is kept and whether a run is ready.

Smallest repair: replace the definition with a closed list of check results
on a candidate, for example: a failing evidence reference (020); an
unresolved internal link (021); a figure with no text equivalent (012); a
refused page (010); a refusal under screening (002); a failed opening or
journey check (030, 031); a statement with no recoverable kind (033); a
separated qualification the coach reports (034). Say that a correctly
rendered Unknown is not one.

### F2 — blocking — The stop reasons and the loop's next step are not defined

Location: PEX-REQ-051 (L1210–1217); PEX-REQ-050 scenario L1175–1179;
PEX-REQ-040 L1000–1001.

[Observed] Five stop reasons are named. Conditions are given for *ready*,
for *budget exhausted* (PEX-REQ-050) and for one case of *evidence or access
blocked* (PEX-REQ-002). *Plateau* and *recipe defect* have no condition
anywhere in the file. The commonest ending, two repair rounds used and the
candidate not ready, maps to no reason: the scenario at L1175–1179 says the
run "stops" and names none. Nothing says what follows an invalid assessment
(ask again, or stop with *recipe defect*). The oracle (L1229) only requires
"exactly one stop reason from the five", so any choice passes.

[Observed] *Ready* has three further gaps:

- it requires "no trust failure … known within the inspected scope"
  (L1214). The mechanical checks run over the whole site. A failed
  reference on a page the coach did not look at is known and outside the
  inspected scope, so the run may stop *ready*;
- it does not require that every check ran. PEX-REQ-052 records a check that
  did not run as "not run" (L1277–1278) and nothing keeps such a run from
  *ready*. The proposal says "an inspection that did not run is Unknown, not
  a pass";
- it has no relation to the coach's named repairs or to the inspected scope's
  extent. A valid assessment that inspected one page, or that names three
  repairs, still permits *ready*.

Smallest repair: one decision table in PEX-REQ-051 giving, for each of the
five reasons, the condition under which it is recorded, covering at least:
rounds used up; an invalid assessment; no later candidate kept; a missing
provider or policy. For *ready*, require a valid assessment whose inspected
scope includes every stop of the primary reading route, no trust failure
known anywhere in the kept candidate, and no check recorded as not run. Add
case (e) to the fixture set: a failed reference outside the coach's scope.

### F3 — blocking — "Block", "statement of fact" and "authored content" are undefined, and PEX-REQ-011 contradicts PEX-REQ-022 and PEX-REQ-034 on where a shell mark may sit

Location: PEX-REQ-011 (L446–448, falsifier L461–462); PEX-REQ-022
(L694–695, L708–709); PEX-REQ-034 (L947–953, oracle L961–964); PEX-REQ-033
(L882–889); reader note "Shell" (L106–107).

[Observed] PEX-REQ-011 says whatever the shell adds "SHALL be outside the
authored content", and its falsifier is "shell content inside the authored
region". PEX-REQ-022 requires a failure mark "in the same block as its
claim", and PEX-REQ-034's denominator includes "every mark the shell added",
each required inside the block of its statement. If a block is an authored
element, a conforming failure mark is PEX-REQ-011's falsifier. None of
"block", "authored content" and "authored region" is defined.

[Observed] PEX-REQ-033 quantifies over "every statement of fact about the
subject in a published site". No procedure says what is a statement of fact
and what is framing or transition. The oracle works only because the checker
wrote a fixture with exactly one unmarked statement; it does not say how the
capability finds that statement in free prose. CC-SPEC-4 asks for a
procedure "without judgment". One implementer will treat every unmarked
paragraph as Unknown; another only elements flagged as statements.

Six requirements (011, 022, 030, 031, 033, 034) rest on these units.

Smallest repair: three reader notes. (1) A *block* is the smallest authored
unit that carries a statement or a figure, such as a paragraph, a list item
or a figure with its caption. (2) Every authored block either carries
exactly one kind or is marked as framing, which states no fact about the
subject; a block with neither is the unmarked case of PEX-REQ-033. Whether a
framing block in truth states a fact is a coach judgment (U-3). (3) A shell
mark sits inside the block it qualifies, is identifiable as the shell's, and
is left out of PEX-REQ-011's comparison; change that falsifier to "shell
content not identifiable as the shell's, or any change to authored text".

### F4 — blocking — PEX-REQ-032 says an unsupported edge is left out; PEX-REQ-022, PEX-REQ-011 and PEX-REQ-010 say nothing authored is dropped

Location: PEX-REQ-032 (L829–833, case L838–840, oracle L845–847, falsifier
L851–852, scenario L861–865); PEX-REQ-022 (L678–680); PEX-REQ-011
(L443–446); PEX-REQ-010 (L395).

[Observed] PEX-REQ-032's case is a fixture candidate that *draws* three
edges, one with no supporting source, and its scenario requires that "the
published figure omits that edge". That has publication removing an authored
figure element and writing a gap statement. PEX-REQ-011 requires a figure's
elements to be the same in the published page; PEX-REQ-022 says a figure
element whose reference failed "SHALL NOT be dropped to hide the failure";
`design.md` says the adapter must not become "a rewriter of what the author
claimed". Within PEX-REQ-032 itself the oracle demands the edge be "absent"
while the falsifier objects only to an edge "published unmarked".

[Inferred] The intent is an authoring rule: the author leaves the edge out
and says so. As written it reads as a publication duty, and an edge whose
reference *fails* (as opposed to having none) falls under two opposite
rules.

Smallest repair: in PEX-REQ-032, say the capability never removes an edge.
An edge published with no reference, or a failing one, is kept and marked at
the figure as PEX-REQ-022 requires, and is a trust failure. A gap statement
is what the author writes when leaving an edge out; the capability checks
only that a gap statement, where present, is in the figure's block. Change
the fixture to two candidates: one that draws the unsupported edge (expect a
mark and a trust failure) and one that omits it with a gap statement (expect
no failure).

## Should-fix findings

### F5 — should-fix — The keep rule lets a score keep a candidate with more trust failures, and three of its terms are open

Location: PEX-REQ-051 (L1203–1208); reader note "Required relationship"
(L95–98); PEX-REQ-032 (L827–829).

[Observed] A later candidate is kept only when all four conditions hold. A
candidate that removes a failed reference and scores one point lower on any
dimension is therefore not kept, and the earlier candidate, with the known
trust failure, stays. [Inferred] That spends truth to protect a presentation
score, against VIS-1's order ("lower ranks are spent before higher ones").
No fixture of (a) to (d) exercises it.

[Observed] Open terms: "strictly better" is not defined for a dimension that
was null and is now scored; "covers no fewer required relationships" does
not say count or set; and the list of required relationships is whatever the
coach records, with no rule that it cannot shrink. A second assessment that
lists fewer relationships turns a missing figure into nothing missing, the
same move PEX-REQ-040 closes for *not-applicable*. With no valid assessment
the list's state is unsaid; VIS-2 makes it Unknown, not empty.

Verdict on judgment call (d): a no-regression rule is the right shape and is
consistent with "no score offsets a trust failure". Make it ordered.

Smallest repair: compare in order. First trust failures: a candidate with a
failure the kept one lacks is never kept; one whose failures are a strict
subset is kept whatever the scores. Then coverage, as a set. Then dimensions,
with a scored dimension counted better than null. State that the run's list
of required relationships is the union of every valid assessment's list in
the run, and is Unknown until one exists.

### F6 — should-fix — The five kinds are not tied to the doctrine labels, and "inference" needs no basis

Location: PEX-REQ-033 (L882–891); PEX-REQ-031 (L787–788); PEX-REQ-022 oracle
(L696–698).

[Observed] `trust-and-evidence.md`: narrative claims carry exactly one of
Observed, Inferred, Unknown; "An LLM assertion is Inferred, never Observed";
"Missing evidence never makes a claim Inferred". The specification's kinds
are *declares*, *implementation*, *work*, *inference*, *Unknown*. The file
never says how they map. The kind's own wording is "what its
*implementation* is observed to hold" (L885), and the scope table says "the
observed implementation" (O-21).

Verdict on judgment call (c): correct. Every authored statement is a model
session's reading, so none may be labelled Observed; what is Observed in the
site is the shell's own facts (the pin, the exclusion counts, each reference
result). But the specification does not say so, and nothing stops an
implementation from labelling the *implementation* kind "Observed": the
wording sweep of PEX-REQ-022 lists *true, verified, correct, proven, proves*
only.

[Observed] An *inference* carries nothing: no reference, no stated basis.
PEX-REQ-031 accepts a step "marked as inference". [Inferred] A statement
whose reference failed can be re-marked as inference in the next candidate,
which removes a trust failure at no cost; and an unevidenced claim with a
mark is exactly the case the doctrine sentence above forbids.

[Observed] The authorship statement is "composed by a model session". The
doctrine's Inferred label carries "its inference provenance".

Smallest repair, all inside PEX-REQ-033: (1) one sentence that the first
four kinds are all Inferred in the doctrine's sense and that no authored
statement is labelled or described as Observed; add *observed* to the sweep
for kind labels. (2) An inference states what it rests on, by at least one
evidence reference to the source it was drawn from; one that rests on
nothing is Unknown. (3) The authorship statement names the recipe identity
and the provider.

### F7 — should-fix — Four obligations are semantic, and their oracles either cannot be met by a mechanism or pass trivially

Location: PEX-REQ-030 (L733–738, third fixture L749–752); PEX-REQ-033 second
paragraph and scenario (L893–896, L925–930); PEX-REQ-001 (L136–137); mapped
row RFC6-27 in `CONTRACT-COVERAGE.md` (L124).

[Observed] PEX-REQ-030's third fixture makes "any purpose statement there
with a resolving reference to a declaration" the falsifier. The capability
can tell that a reference resolves; it cannot tell that the cited sentence
is or is not a statement of purpose. It would fail for an author's error it
has no means to detect.

[Observed] PEX-REQ-033 requires a disagreement to be "stated at both". The
fixture candidate is written by the checker. If it contains both statements
the test passes because publication preserved them; if it does not, the
capability has nothing to add. Nothing the capability does is under test.

[Observed] PEX-REQ-001 says "nothing derived from an excluded item SHALL
appear" in the site. The oracle checks that the excluded file's bytes occur
in no output file. With an author session that reads the raw clone
(PEX-REQ-004), a paraphrase of an excluded file can reach a page and no
check sees it. The matrix marks RFC6-27's "nothing derived" row covered.

Smallest repair: state each of these as the structural check the capability
runs, and move the rest to U-2 or U-3. For 030: the opening block is of kind
*declares* with a resolving reference, or is the fixed no-declared-purpose
form; drop the falsifier of the third fixture. For 033: a disagreement is a
marked pair, and a marked disagreement with one side missing is a failed
check. For 001: narrow the SHALL to content and to references (PEX-REQ-020
already fails a reference to an excluded path) and add an Unknown for
paraphrase by a raw-reading author; change the RFC6-27 row to Unknown.

### F8 — should-fix — PEX-REQ-010 does not make default-deny falsifiable, and its second scenario conflicts with PEX-REQ-021

Location: PEX-REQ-010 (L388–395, oracle L402–407, scenario L421–426);
PEX-REQ-021 (L639–640); `design.md` "Publication contract".

[Observed] `design.md` decides "an inert allow-list written and tested for
this capability". The requirement forbids classes ("nothing that executes",
"no embedded active content") and its fixture plants three constructs: a
script, an event-handler attribute and a remote stylesheet address. An
implementation that blocks exactly those three passes. "Embedded active
content" is undefined; forms, `iframe`, `object`, `meta` refresh,
`javascript:` links, SMIL animation and `data:` addresses are each arguable.
[Inferred] Authored pages derive from untrusted repository content, so this
is the SEC-3 boundary of the site.

[Observed] The scenario at L421–426 refuses a page that "names an address
outside the site". PEX-REQ-021 allows a link that points outside the site,
marked as external. An ordinary external link is both.

Smallest repair: say that the capability admits only constructs on a closed
list identified in the recipe and refuses any other; add to the fixture one
construct that is harmless and not on the list, expected refused. Reword the
scenario's WHEN to "names a resource to be loaded from an address outside
the site".

### F9 — should-fix — PEX-REQ-002 does not pin which policy, and does not say what the site shows for a refusal in generated text

Location: PEX-REQ-002 (L188–198, case L200–207, scenario L221–226);
PEX-REQ-001 (L132–134); PEX-REQ-052 (L1267–1271).

[Observed] "The declared secret-detection policy" is "Syzygy's own declared
policy". SEC-5 says where it is declared (`.syzygy/governance/`). The
oracle's planted values are "content the policy matches", so a private
policy that detects less still passes every fixture. [Inferred] Shipping the
capability with a weaker detector than the governance-declared one would be
the weakening SEC-5 reserves to the owner; the oracle should be able to see
it.

[Observed] The policy identity is recorded only per excluded item
(PEX-REQ-001). A run with no exclusion records no policy identity, and
PEX-REQ-052's list does not name it.

[Observed] For a match in generated text the scenario requires the value to
be absent and the run record to name the refusal. It does not say what the
reader sees. SEC-5: "a matching exclusion is rendered". PEX-REQ-034 lists "a
refusal notice" among qualifications, which suggests one was meant.

Smallest repair: PEX-REQ-002 names the policy as the one declared under
SEC-5 and requires its identity in the run record of every run; the checker
compares that identity with the declared file's digest. Add: a refusal in
generated text is shown in place, as PEX-REQ-010 shows a refused page. Add
an Unknown for which declared policy artifact the capability uses, since the
existing ones are named for the archived dossier.

### F10 — should-fix — Q-1 is owner-class and the requirements do not depend on it, but two wordings presuppose the answer and nothing normative holds a real author session back

Location: PEX-REQ-003 (L256–257); scope O-5 (L30); PEX-REQ-001 (L130–131);
Q-1 (L1399); `tasks.md` 0.6 and 1.4.

View on Q-1, as asked. **Owner-class: yes.** [Observed] `security.md` words
D11 for "the authoring session of a Polaris dossier run" and ends "The
exception covers no other session or feature"; SEC-5 says "Every other
weakening still waits for the owner". Whether this capability's author
session is that session or another feature is a reading of doctrine about an
unscreened route for secrets to a provider (VIS-4, class 2). The owner
direction's item 2 calls the reading that D11 applies unchanged
"[Inferred: the lead's reading]", so the owner has not said it.

**Does the specification as written depend on the answer: no, with two
wording exceptions.** [Observed] PEX-REQ-004 binds a disclosure "where the
read occurs" and "grants no read". Every oracle is run with a fixture
candidate or a stand-in. [Inferred] An author session given only admitted,
screened content would satisfy all 24 requirements, with PEX-REQ-004 vacuous.
So a "no" from the owner changes the implementation, not the requirements.

The exceptions: PEX-REQ-003's sentence "Only the author session reads the
clone directly" states the read as a fact, and Q-1's own reason says
PEX-REQ-003 "gives the exception to no other session", which implies the
author session has it. Scope row O-5 says the disclosure happens "on every
run". And the only thing holding back a run with a real author session is
`tasks.md` 1.4, which binds nothing after adoption.

[Observed] PEX-REQ-001 says the capability SHALL "read source only at that
commit". A raw-reading author session reads the working tree, ignored files
and other commits. The file does not say that PEX-REQ-001 binds what the
capability itself reads, admits and cites, and not the session's own reads.

Smallest repair: reword L256–257 to "No session other than the author
session reads the clone directly; whether the author session may is Q-1."
Reword O-5 to "wherever it occurs". Add to PEX-REQ-004 that a run starts an
author session with access to the unscreened clone only when the run record
cites the owner's recorded answer to Q-1. Add one sentence to PEX-REQ-001 on
whose reads it binds.

Other doctrine checks under criterion 3. [Observed] Nothing in the file
weakens SEC-5's fail-closed rule: unclassifiable content is refused in
PEX-REQ-002 and PEX-REQ-003, and a missing policy stops the run. Nothing
widens D11 to the coach or an escalation (PEX-REQ-003). No requirement
exposes anything or writes outside the run's own files (NG-5, PEX-REQ-005).
PEX-REQ-005 is stricter than SEC-3 allows, which is lawful. The places where
a score, a reference or a checklist could still stand in for truth are F2,
F5 and F6.

### F11 — should-fix — CC-SPEC-8 is not discharged: twelve applicable consequences are neither covered nor N/A, and five of them cost one phrase each

Location: `CONTRACT-COVERAGE.md` Part A (9 rows marked Unknown, L96–122) and
Part B1 (RFC3-8, RFC5-11, RFC5-13, L135–140).

[Observed] CC-SPEC-8: "Every applicable clause is covered by requirements or
carries a reviewed N/A judgment." The matrix renders these twelve Unknown,
which is honest and is not either disposition. Read against the clause text:

- RFC5-14, closed content-class vocabulary and the composite rule:
  PEX-REQ-003 can cite the clause's seven classes and its highest-class rule
  in one sentence;
- RFC5-17, the closed three redaction classes: PEX-REQ-001's "exclusion
  class" can name them;
- RFC5-17, the `excluded-content` reason on a dependent claim: PEX-REQ-020
  can require that reason when a reference fails for exclusion;
- RFC4-21, no composite effort number: one clause in PEX-REQ-052, in line
  with PEX-REQ-040's no-total rule;
- RFC5-25, principal and session identity on an egress record: add the
  session attempt to PEX-REQ-003's send record;
- RFC5-15 single choke point, RFC5-17 redacted span, RFC5-25 trail location:
  not observable or blocked on Q-2; say what would settle each.

[Observed] Limbs of mapped clauses with no row: RFC5-14 "The run's declared
providers are rendered on the project's surface" (also SEC-2); the
specification shows a provider on the site only through PEX-REQ-004, and
only one. RFC5-14 classification-policy version. RFC5-25 audit records as
integrity-verifiable evidence.

Verdict on judgment call (f), provider withdrawal: should-fix, not blocking.
[Observed] RFC3-8: enforcement "stops at the next act"; RFC5-11: an egress is
"judged at the instant it is attempted". PEX-REQ-003 fixes the declaration
before the first send and is silent after. A run is short and the capability
offers no act of withdrawal, but SEC-2's "a provider not declared for the
run receives nothing" should not depend on that.

Smallest repair for (f): one sentence in PEX-REQ-003: a provider withdrawn
from the run's declaration receives nothing from the next send on, and a run
left with no declared provider stops *evidence or access blocked*. Prior
sends stay recorded. The five phase rules in Part B1 are discharged by the
matrix itself; list them as such, not as Unknown.

### F12 — should-fix — The premise of 308 N/A judgments is not in the specification, and Q-3's "no requirement depends on the answer" is not right

Location: `CONTRACT-COVERAGE.md` L18–28; `spec.md` non-goals (L1366–1377),
Q-3 (L1401), head banner (L3–10).

[Observed] Every N/A rests on "It reads nothing from the shared kernel and
writes nothing to it". CC-SPEC-8 has the reviewer apply the applicability
test "against the specification's CC-SPEC-1 scope statement". Neither the
scope table nor a non-goal says the capability is kernel-free; NG-7 covers
only the Three-Surface POC's intent surface.

[Observed] RFC7-1 defines Polaris as "A projection surface over the one
shared kernel". The proposal defines Polaris as "an evidence-linked visual
explanation of one project at one pinned commit". The specification's head
does not tell a reader who knows RFC 0007 that this is a different thing
under the same codename; only the coverage file's family note does.

[Observed] Q-3 says no requirement depends on whether RFC 0007 governs an
explanation. If it did, RFC7-2 would require the three doctrine labels on
every claim, RFC7-20 the `editorial-draft` state with model, version and
inputs, and RFC7-33 a machine-readable non-citable attribute. PEX-REQ-033
would change.

Verdict on judgment call (a), RFC 0007 all N/A: upheld. [Observed] I read
RFC7-1, 2, 3, 4, 11, 12, 20, 28, 33 and 34 in full. Each binds entities in
`.syzygy/intent/**` or kernel-computed status; the capability has neither.
The condition is that the answer to Q-2 does not put an explanation in that
namespace; if it does, the family applies as a whole.

Smallest repair: add a non-goal, "Reading from or writing to the shared
kernel: no project graph, identified evaluation, claim instance, registered
observer or adapter, query plane or projection surface". Add one sentence to
the head banner that this capability is not the intent surface of RFC 0007.
Correct Q-3's last cell to name PEX-REQ-033 and say that an answer of yes, or
a Q-2 answer placing output under `.syzygy/intent/`, reopens the family.

### F13 — should-fix — Four terms that oracles compare on are undefined

Location: "Evidence reference" (L92–94) and PEX-REQ-020 (L582–589);
PEX-REQ-033 *work* (L886–887); PEX-REQ-004 (L305–306); PEX-REQ-012.

- **Location and exact match.** [Observed] A reference names "a path and a
  location"; a quotation "SHALL equal the text at that location exactly; an
  elision is marked". The form of a location, the elision mark, and whether
  reflowed whitespace is equal are unsaid. Source lines rewrapped in HTML
  will match under one reading and fail under another. Repair: location is a
  line range of the blob at the pin; state the one normalization allowed, or
  none; name the elision mark.
- **Work.** [Observed] A *work* statement "carries an evidence reference",
  which by definition is a path in the admitted set at the pinned commit.
  Commit history and hosted issues are not paths. Repair: say that the work
  kind cites only work records inside the admitted set, and that history
  outside it is not read.
- **Machine-readable form.** [Observed] PEX-REQ-004 requires the disclosure
  "in the machine-readable form of every rendered page". A static HTML page
  has no second form unless one is defined; the phrase comes from D11.
  Repair: a reader note, such as "a fixed, named metadata element in the
  page's own markup that a parser finds without rendering".
- **Figure.** [Observed] Undefined. A raster image has no labels for
  PEX-REQ-012's parser. Repair: define a figure as an authored figure unit;
  say that a figure whose labels cannot be read has its label check recorded
  as not run.

### F14 — should-fix — The budget rule of PEX-REQ-050 cannot be met as worded

Location: PEX-REQ-050 (L1150–1153, oracle L1166–1168, scenario L1181–1185).

[Observed] "A step that would exceed the budget is not started", judged by
"the next step's expected usage", with the oracle "counted usage does not
exceed the budget". A session's usage is known after it runs, so a step
started inside the budget can end past it. The budget's unit is not stated.
PEX-REQ-052 lets usage be Unknown, and the file does not say how Unknown
usage is charged.

Smallest repair: the budget is recorded with its unit. A step starts only if
the ceiling recorded for that step fits in what remains. An attempt whose
reported usage still passes the budget ends the run *budget exhausted* with
the overrun recorded. An attempt with Unknown usage is charged at its
ceiling. Change the oracle to match.

### F15 — should-fix — The ceiling is full, and it does not say whether a retired requirement counts

Location: reader note "The ceiling" (L64–69); `tasks.md` 5.3;
`scripts/check_polaris_explanation_spec.py` (L44–45, L104 at the commit).

[Observed] 24 of 24 requirements are used. `tasks.md` 5.3 plans to "add the
requirements for O-32 and O-33 within the ceiling". The rule says a change
that would exceed a number "retires or merges scenarios first"; it names
scenarios only. CC-SPEC-3 keeps a retired requirement's entry in place. The
script counts every `### Requirement:` heading, so a retired entry would
still count and the ceiling could never be relieved.

Smallest repair: say that a retired entry keeps its heading with a fixed
marker and is not counted, and that the rule covers requirements as well as
scenarios; teach the script the marker when it is registered. Note beside
5.3 that O-32 and O-33 can only arrive by amending a requirement in place.
Every repair proposed in this review is an amendment in place and adds no
requirement; F4 and F2 add fixture cases, not scenarios.

### F16 — should-fix — Three things the proposal or the design asked for are missing or changed without a record

Location: PEX-REQ-031; reader note "Candidate, lineage, recipe" (L86–91);
U-1, Q-4 (L1385, L1402); `design.md` "Open, and whose it is".

- [Observed] Proposal, "Understand": one journey, "then the branches and
  limits without which that journey misleads". PEX-REQ-031 has the journey
  only. No non-goal or Unknown records the omission.
- [Observed] Proposal: the coach reads "against fixed reader tasks and a
  compact design profile". The recipe is "instructions, design profile,
  rubric and settings". Reader tasks appear only inside a repair
  (PEX-REQ-042) and, as a different set, in NG-1.
- [Observed] `design.md` assigns where a governed subject's declared intent
  is read from to "Agents; a requirement in the first specification". The
  specification defers it to a later version (U-1, O-33). In effect it has
  decided "admitted source only" for this version without saying so.

Smallest repair: add branches and limits to PEX-REQ-031's required behavior
as marked blocks after the journey, or record the omission as an Unknown;
add reader tasks to the recipe; state the version-one answer to Q-4 as a
decision the adoption row carries, and move O-33 to a non-goal for this
version.

Nothing excluded by the proposal's "What is deliberately not here" has
entered as a requirement. [Observed] No inventory or review stage, no
generated script, no 3D scene, no recovered first-generation module, no
serving. One boundary is close: the site carries the pin, exclusion counts,
a disclosure page and an explanation of its check marks; NG-3 excludes
"run-report pages in the site". Say in NG-3 that it excludes pages rendering
assessments, scores and usage, and not those four shell items.

## Notes

### F17 — note — Warrants: sound for five of the seven scorecard and loop requirements, thin for two

Verdict on judgment call (e). [Observed] The owner direction says it "does
not adopt the architecture, rubric, budgets or evaluation design", so as a
`decisions` warrant it supports the rewrite existing, not any one
requirement; citing it on all 24 is navigation. VIS-2 is a real warrant for
PEX-REQ-040 (a null with a reason, no total), 041 (evidence bound to what it
inspected), 051 (no score offsets a failure), 052 (Unknown, never zero) and
053 (no stale certification). For PEX-REQ-042's cap of three and
PEX-REQ-050's bounds of two, three and one, VIS-2 reaches only the honest
stop. Those numbers are an agent's design choice, lawful under VIS-4. CC-SPEC-2
has no class for that, so say it in the adoption row. [Inferred] CC-VIZ-1
(every encoding has a legend) and CC-VIZ-4 (keyboard paths) look material to
PEX-REQ-012, 013 and 032 and are not cited; the author should check.

### F18 — note — PEX-REQ-051 contains no SHALL

[Observed] By script, PEX-REQ-051's body has zero occurrences of `SHALL`;
every other requirement has at least one. Its rules are written as "becomes
… only WHEN" and "is recorded only WHEN". Add the keyword so the binding
sentences are marked as in the other 23.

### F19 — note — Small gaps in individual requirements

- PEX-REQ-052 does not name the provider and model of each session attempt,
  as reported, or Unknown. Cost per usable artifact cannot be compared
  without it.
- PEX-REQ-040's rule on "an earlier assessment in the same lineage" reaches
  across runs, which needs stored records (Q-2). Limit it to assessments the
  run holds.
- PEX-REQ-004's trigger, "in which an author session reads the clone through
  its own tool", is a fact the capability must be told. Tie it to the run's
  recorded configuration.
- PEX-REQ-002's behavior names coach output; no fixture plants a match
  there.
- PEX-REQ-013's "visible focus indicator" needs a stated test, such as a
  computed style difference between focused and unfocused.
- PEX-REQ-022's word list is closed, which is right for an oracle; a green
  tick beside a statement says "verified" without a word. The required
  sentence on what a check mark means is the cover; keep it adjacent to the
  first mark on each page.

### F20 — note — Mechanism (CC-SPEC-7) and the schema boundary

[Observed] No stack or module leaks into a requirement. The repair's seven
parts (PEX-REQ-042) are a small schema, defensible as the handover's
behavior. [Inferred] The structural checks of group four, and the repairs
this review proposes for F3 and F7, need markup conventions on authored
pages: a kind per block, a journey marker, a disagreement pair. The proposal
says "No schema of record sits between the author and the page" and
`design.md` warns against the author becoming "a filler of metadata fields".
Keep the conventions in one named place in the recipe and count them.

### F21 — note — Judgment calls (a), (b) and (g): the N/A reading survives a sample

Verdict on (b). RFC2-24 and RFC2-25: N/A upheld; both bind kernel claim
instances. The doctrine three-label rule that RFC2-25 quotes applies
directly and is F6. Covering RFC5-17's reason row (F11) would import one
RFC2-24 reason, `excluded-content`, and no more. RFC4-18 and RFC4-19: N/A
upheld. [Observed] RFC4-19 makes work item identity a required field of an
Execution Record under `.syzygy/work/**`; a run here has no work item.
RFC4-21, from the same module, is rightly mapped because usage accounting
holds whatever the record is. RFC4-11 and RFC4-12: N/A upheld; both bind
registered adapters that feed the kernel, and the one behavior of RFC4-12
that matters here (the observing project's policy, never the subject's) is
tested by PEX-REQ-002's third fixture.

Verdict on (g). Population: the Part B2 rows the author says were judged
from 230 to 250 characters. [Observed] I read 35 of them in full, chosen for
the likeliest hidden applicability and spread over all nine contracts:
RFC1-3, 1-20, 1-21, 1-22, 1-23, 1-24; RFC2-2, 2-6, 2-8, 2-11, 2-15; RFC3-3,
3-7, 3-20, 3-27, 3-28; RFC4-3, 4-4, 4-20, 4-27; RFC5-12, 5-26; RFC6-13,
6-20, 6-26; RFC7-4, 7-11, 7-12, 7-33; RFC8-17, 8-19, 8-30; RFC9-9, 9-30,
9-44. The sample is targeted, not random, so it says nothing about a rate.

**Overturned outright: 0 of 35.** Two I would re-row, both already met in
behavior:

- RFC1-3, read-only limb ("Observed-source repositories are read-only to
  Syzygy"). The capability reads a repository and may not write it. Map it
  to PEX-REQ-005; the consent limb was retired by D10.
- RFC1-22, the state planes. CC-SPEC-8's test includes a "state vocabulary"
  the capability uses, and PEX-REQ-033's *declares*, *implementation* and
  *work* are the Desired, Observed and Execution planes under other names.
  Its rule that execution "may never satisfy a desired-state claim" has no
  counterpart in PEX-REQ-033. Flag the row for the adopting agent.

RFC2-11 (evidence is for the revision it names) and RFC8-30 (a sentence
doing a badge's work) state behavior PEX-REQ-053 and PEX-REQ-022 already
have; N/A stands, and a pointer in their rows would help a reader.

[Observed] Independent recount of the matrix: 325 clause identifiers for RFC
0001 to 0009 by the author's regular expression, restricted to matches that
open a line, over the installed module files at the commit (one further
identifier, of RFC 0010, is outside the population); Part A 9 clauses in 35 rows (26 covered, 9 Unknown),
Part B1 8, Part B2 308, no identifier in two parts; the `contracts` union of
the 24 warrants blocks equals Part A's clause set.
