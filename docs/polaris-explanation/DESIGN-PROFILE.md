# Polaris explanation — design profile, version 6

**Working guidance, never authority.** This page tells an author session
what a good explanation looks like and tells a coach what each score
means. It is not a requirement and not a completion oracle: no check in
`polaris-explanation` reads it, and a high score certifies nothing. The
specification
(`openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`)
names this page by version in its reader notes, and a run's recipe carries
that version in its identity (PEX-REQ-052). A change to an anchor is a new
version.

`[Observed]` Version 1 was written on 2026-12-08 from the owner's design
bar. Each version since answers what the trial of the version before it
found, and "What changed from version 4 (after version 5's trial)" at the end says how this one
does. What each version's trial found, on which cases and with how many
runs, is in the specification's open question U-4 and the records it
names, never here: this page holds the anchors. A trial on calibration
cases is calibration, never confirmation.

## Where it comes from

| Source | Used for |
|---|---|
| The `th-design` skill, `design-bar` subskill (last reviewed 2026-07-19) | The goal (a reader never hunts, waits or re-reads), the walkthrough questions, the tiebreak |
| The same skill, `information-design` subskill (last reviewed 2026-07-03) | Hierarchy and density in dimensions 2 and 3 |
| The same skill, `accessibility` subskill (last reviewed 2026-07-03) | Keyboard, contrast and semantics in dimension 6 |
| Doctrine VIS-2 and VIS-5; craft clauses CC-VIZ-2 and CC-VIZ-3 | Truth before comprehension before presentation; Unknown stays visible |

The skill is cited, not copied: where an anchor below and the skill
disagree, the skill is the owner's bar and this page is what has to
change. Parts of the bar that need a running interface (wait
acknowledgement, repeat-safe controls, command palettes, motion) have no
anchor here, because a published site is static and carries no script
(PEX-REQ-010).

## How a coach uses it

- Score each dimension as a whole number from 0 to 4. The anchors below
  describe 0, 2 and 4; give 1 or 3 when a candidate sits between two
  anchors, and say which side it leans to.
- Score only what was inspected. Each dimension lists the evidence a
  score needs; without it the dimension is null, reason *unobserved*.
  *Not-applicable* is for a dimension the candidate cannot have, and the
  specification refuses it in two cases (PEX-REQ-040).
- There is no total. A dimension is not traded against another, and no
  score offsets a trust failure or a missing required relationship
  (PEX-REQ-051). Report those in full beside the scorecard (PEX-REQ-042).
- A score describes a reader's experience, not truth. Whether a statement
  is right is outside this profile (U-2).
- Rank repairs by friction times frequency: a defect on the primary
  reading route outranks one on a deep page.
- When two dimensions pull apart, prefer the one that protects the
  reader's ability to follow and act, and say which was chosen.

## The six dimensions

### 1. Orientation

Can a newcomer say, from the opening alone, what the subject is for, who
uses it, and where to read next?

| Score | Anchor |
|---|---|
| 0 | The opening does not say what the subject is for. A reader has to open source or a second page to find out, or the first screen is navigation and metadata |
| 2 | The purpose is stated and supported, but a reader re-reads to place it: the audience, the main parts or the next step is missing, or sits below a block of setup detail |
| 4 | The first screen states the purpose in the subject's own terms, names who it serves and its main parts, and offers one obvious next step into the journey. Nothing the reader came for is behind a click |

A subject that declares no purpose is not a 0. The opening that says so
in the fixed form, followed by a marked inference of what the subject is
for, is scored on these same anchors as a declared purpose. An opening
that asserts a purpose the source does not declare is never the better
one.

**Evidence a coach needs:** the opening page's text and markup, read in
reading order, with the first blocks in that order standing for the first
screen; the opening's evidence references; the fixed reader task that
asks what the subject is for. A layout capture of the opening, where one
was handed over, shows the first screen itself: read it, and say in the
`why` whether the first screen was read from a capture or from reading
order.

### 2. Explanation and useful depth

Does the account explain how and why, at the depth a reader of this
subject needs, without padding or gaps?

| Score | Anchor |
|---|---|
| 0 | The pages list files, names or features without saying how one leads to another. The journey is absent, or is a table of contents |
| 2 | The journey runs from an input to an outcome and names its steps, but depth is uneven: a hard step gets a sentence while an easy one gets a page, branches or limits are thin, or the reader must already know the vocabulary |
| 4 | Each step says what happens, why, and what it hands to the next. Terms are introduced before use. Depth follows difficulty. Branches, limits and Unknowns are stated where a reader meets them, and nothing is there only to look thorough |

**Evidence a coach needs:** the journey page or pages in full text; the
required-relationship list as the coach judges it; at least two of the
fixed reader tasks attempted from the pages alone.

### 3. Information structure

Is each page ordered so that a reader finds the main point first and can
skip what they do not need?

| Score | Anchor |
|---|---|
| 0 | Headings do not describe their sections, or the main point of a page sits in its middle. Long undivided text, or many fragments with no order |
| 2 | Pages have a visible hierarchy, but it does not match importance: a caveat outranks the claim, lists and tables are used where the content is not a list or a table, or density swings between cramped and diluted |
| 4 | Each page opens with its point; headings read as an outline of the argument; a qualification sits with its statement; tables hold tabular facts and prose holds reasoning. Density fits a reader who is studying, neither thinned out nor crammed |

**Cap.** When a statement on the primary reading route, in the opening
or a journey step and outside a figure, reads in its own block as
holding more widely than its cited lines say, because a condition or
branch those lines hold, and that limits it, is missing from that block,
the score is at most 2, whatever else holds: a reader who reads that
block alone takes away a rule that is not true. A condition stated
anywhere but the statement's own block is missing from it: in another
block of the same step, even the very next one and even one that cites
its own lines, in another step, in a link's words, in a heading or on
another page.

A coach applies the cap as a filter, statement by statement, never as a
branch inventory. For each opening or journey statement, read its block
alone beside its cited lines and ask one question: *does this block
claim more than its cited lines support?* Answer `yes` only when the
cited lines hold a specific condition, guard or error branch (a raise,
throw, early return or alternate outcome) that makes the block's claim
false or narrower than stated — including when that condition or error
branch is told only in another block of the same step. Cap only on a
`yes`, and name in the `why` the statement, its cited lines and the
specific condition or branch the claim drops or widens past. Never
enumerate all branches of a statement's cited lines, and do not cap a
statement merely because its cited lines contain other branches it does
not name: a statement whose claim stays scoped to the case or branch it
describes (for instance, "when X holds, it returns Y", where the cited
lines also handle not-X) is narrower than its lines, not a widening.

The cap reads the statement's cited lines and nothing wider. A branch
those lines do not hold is not this cap, even where the source has it
just beside them; whether a reader needs that branch told is explanation
and useful depth. So an author meets the cap in one of two ways: write
every condition that limits the statement into the statement's own
block, or cite only the lines that cover the claim and no more, telling
other branches as statements of their own. Two neighbours are not this
cap either: a figure's text equivalent that leaves out a condition is
scored under visual explanation, and an Unknown stated on another page
under explanation and useful depth.

**Evidence a coach needs:** the heading outline of every inspected page;
two inspected pages read in full, text and markup. A layout capture, where
one was handed over, adds what sits beside what; without one, density is
judged from the text and its blocks, and the `why` says so.

### 4. Navigation and evidence access

Can a reader move through the site, and from a statement to its source,
without hunting?

| Score | Anchor |
|---|---|
| 0 | A reader cannot tell where they are or what comes next, or cannot get from a statement to the lines it cites. Links are unlabelled or look alike whatever they do |
| 2 | Next and previous steps work and references resolve, but following one costs effort: the reference is far from the claim, the cited lines are not visible at the target, or returning loses the reader's place |
| 4 | Every page shows where it sits and what follows. A reference sits at its claim, opens on the cited lines at the pinned commit, and the way back is one step. Internal, evidence and external links are told apart at a glance, the same way on every page |

**Cap.** The stops this cap sees are the opening and then each step of
the journey, in reading order; a step is a section of the journey with
its own heading. When one of them, other than the journey's last step,
offers no link on to the next, the score is at most 2, whatever else
holds: a reader there has to go back to the navigation to go on. Name the
stop in the `why`. The figures, text equivalents and evidence entries
that the contents' route also lists are not stops for this cap. A figure
and its text equivalent are read where they stand on their page. An
evidence entry is a side trip, written by the shell rather than the
author, and the 2 and 4 anchors judge its way back.

**Evidence a coach needs:** one reference followed from each inspected
page and back; the site's navigation on two pages; the link check's
recorded results (PEX-REQ-021).

### 5. Visual explanation

Where a relationship is easier to see than to read, is it drawn, and does
the drawing explain?

| Score | Anchor |
|---|---|
| 0 | No required relationship is drawn; or a figure says something its own page's text or its cited lines contradict (an edge, a label or an item of its text equivalent); or the figures decorate: boxes with no meaning on their edges |
| 2 | At least one required relationship is drawn and its edges carry references, but another required relationship is left to prose, or the figures are hard to read: too many elements, unlabelled edges, a shape or colour that means different things in different figures, or a caption that does not say what to notice |
| 4 | Each required relationship has one figure that shows it at a glance. Every edge and label means one thing everywhere, the caption says what to take away, the text equivalent tells the same story, and nothing is drawn that the admitted source does not support |

**Evidence a coach needs:** a capture of at least one figure's own view
at a readable size; every figure's markup, caption and text equivalent;
the required-relationship list. A capture shows a figure when its view
names the figure's fragment or its elements hold the figure's drawing; a
capture of the opening, or of a page with the figure out of view, does
not, even when the scope names it. The score rests on the figures
captured, and the assessment names them; the others are read for
coverage and for their text only. A figure is in the inspected scope by
its markup and text equivalent, with or without a capture.

With no capture of a figure, two cases of the 0 anchor can still be
seen, and only those: no required relationship is drawn, or a figure's
markup or text equivalent says something its own page's text or its
cited lines contradict. Then the score is 0, and the `why` names the
relationship that is not drawn or quotes both sides of the
contradiction. Any other score needs a capture of a figure; without one
the dimension is *unobserved*, never scored above 0 from the markup
alone.

### 6. Accessible use

Can the site be read and followed by keyboard, by a screen reader and at
a narrow width?

| Score | Anchor |
|---|---|
| 0 | A stop on the primary reading route cannot be reached or left by keyboard, focus is invisible, or text and its background are too close to read |
| 2 | The route works by keyboard with visible focus, but use is rough: the tab order does not follow reading order, headings or landmarks are missing or out of order, a figure's meaning rests on colour alone, or a narrow viewport needs sideways scrolling to read prose |
| 4 | Reading order, tab order and heading order agree. Focus is always visible. Text and meaningful marks meet AA contrast. No meaning rests on colour alone. Every figure's text equivalent stands in for it, and prose reflows at a narrow width |

**Evidence a coach needs:** the keyboard check's recorded results
(PEX-REQ-013); the heading and landmark outline of the inspected pages;
captures at a desktop and a narrow viewport. Contrast is scored only from
measured values or a capture; otherwise say what was not observed.

## What this profile does not do

- It does not decide truth, completeness or readiness. *Ready within
  inspected scope* has its own conditions (PEX-REQ-051).
- It does not measure whether a reader understood; that is the evaluation
  protocol's (the specification's NG-1).
- It sets no visual style. An author may choose type, colour and layout
  freely inside the anchors, and consistency within one site is what
  dimensions 4 and 5 ask for.

## What changed from version 4 (after version 5's trial)

Each change answers the trial of version 5, which was not adopted (the
open question U-4 names the records).

- **Information structure, the widening question as a filter.** Version
  4's sibling-block rule did not move the coach; version 5 kept that
  rule and told the coach to list every branch of each statement's cited
  lines and look for each in the statement's block. That caught sibling-block
  conditions and error branches, and also turned the cap into a
  branch-completeness inventory that capped statements narrower than
  their cited lines. Version 6 replaces the branch inventory with one
  filter question asked of each opening or journey statement, read alone
  beside its cited lines: *does this block claim more than its cited
  lines support?* The coach caps only on a `yes` — when a specific
  condition, guard or error branch those lines hold makes the block's
  claim false or narrower than stated, including when told only in
  another block of the same step — and names that condition or branch in
  the `why`. It never enumerates all branches of cited lines, and a
  statement whose claim stays scoped to the branch it describes is not a
  widening merely because its cited lines also handle another case.
- **Author narrow citations (recipe version 12).** Beside this profile,
  `author.md` and `repair.md` ask for a citation that covers the claim
  and no more, so a statement about one branch cites that branch's lines
  rather than a whole surrounding block.

Nothing else changed from version 4: the other anchors, the evidence
each dimension needs and how a coach uses this page are as in version 4.

## What changed from version 3 to version 4

Each change answers the trial of version 3 or the review of that trial
(the open question U-4 names the records).

- **Information structure, the cap's reach.** Version 3's cap fired on
  every case of its trial at one shared statement, which left out a
  branch its cited lines hold, so the trial could not tell a planted lost
  condition from an adequate page. It also left open how far the cap
  reaches. Version 4 settles both: the cap reads only the
  statement's cited lines, and a branch outside them is explanation and
  useful depth's to judge; and a condition anywhere but the statement's
  own block is missing from it, another block of the same step
  included. That is the block PEX-REQ-034 and the coach's
  `qualification` trust failure read, so the cap and that trust failure
  answer one question. It also says how an author meets the cap.
- **The opening note.** Version 3's said where its trial was to run, and
  went stale when the trial ran. Version 4's sends a reader to U-4 for
  every trial's result.

Nothing else changed: the other anchors, the evidence each dimension
needs and how a coach uses this page are as in version 3. The coach
instructions that go with version 4 say of a capture what this page's
visual explanation evidence says: a capture of the opening, or of a page
with the figure out of view, does not show the figure. Version 3's note
that the assessment intake did not check which capture a score rests on
is retired with it: the intake now refuses a visual explanation score
above 0 when no capture the scope names shows a figure (syzygy-x0j4.33).

## What changed from version 2 to version 3

Each change answers an item of version 2's trial that did not hold, or a
defect the review of that trial found in version 2's own words
(`docs/evidence/syzygy-x0j4-5-2/calibration-v2/reading.json`; the review
of #1222).

- **Information structure, a cap.** Version 2 put "a qualification sits
  with its statement" only at 4 and said nothing of what one lost
  qualification costs. The coach named step 3's lost condition in D3, in
  its `why` and as a trust failure, and still gave 3, as for the adequate
  case. Version 3 caps the score at 2 when a statement on the primary
  route reads, in its own block, as wider than its cited lines say. It
  leaves a figure's text equivalent to visual explanation and an Unknown
  placed elsewhere to explanation: coaches in the version 2 trial named
  each as a split qualification where none was planted (the figure's text
  equivalent in A1, an Unknown on the notes page in D5).
- **Navigation, which stops the cap sees.** Version 2 capped any "stop on
  the primary reading route" with no link on, and the contents' route
  lists the shell's evidence entries, which link only back to their
  citing statement and to the contents. So the cap fired on the adequate
  case, at an evidence entry, and would fire on any candidate with two or
  more references, at a stop its author cannot change. Version 3 names
  the stops: the opening and the journey's steps. An evidence entry is a
  side trip whose way back the anchors already judge. The shell is not
  changed: linking each evidence entry on to the next would give a
  reader a chain of lookups, not a route.
- **Visual explanation, the 2 anchor.** Version 2's "the main
  relationship is drawn" named a relationship nothing ranks: the
  required-relationship list has no order, so a site that drew only
  another required relationship met neither 0 nor 2. Version 3 reads "at
  least one required relationship is drawn".
- **Visual explanation, which capture.** Version 2 asked for "a capture
  of at least one figure", and the assessment intake accepted any handed
  capture the scope names, one of the opening included. Version 3 says
  that only a capture showing the figure's own view supports a score
  above 0.
- **The opening note.** It said version 2's trial was still to come; it
  then said what that trial found.

Nothing else changed in version 3: the other anchors, the evidence for
orientation, explanation, navigation and accessible use, and how a coach
uses this page were as in version 2.

## What changed from version 1 to version 2

Each change answers a planted defect that version 1's anchors scored the
same as the adequate case, in both runs, while the coach named it
(the calibration record's `profileCriteria`).

- **Visual explanation, without a capture.** Version 1 left the dimension
  *unobserved* whenever no capture was handed over, so a site with no
  figure (D1), a figure that contradicts its own text (D2) and a sound
  figure (A1) all scored null. Version 2 scores the first two 0 from the
  markup and text equivalent, and still needs a capture for any score
  above 0.
- **Visual explanation, the 0 anchor.** Version 1's 0 read "a required
  relationship has no figure": every assessment of the adequate cases
  listed at least one required relationship as missing, so with the rule
  above that anchor would have scored them 0 as well. Version 2 puts a
  site that draws none at 0, and one that draws the main relationship
  but leaves another to prose at 2.
- **Navigation, the cap.** Version 1's 2 anchor ("Next and previous steps
  work") did not say what a missing way on costs, and a journey step with
  no link on to the next (D5) sat beside a 3. Version 2 caps it at 2.
- **Orientation and information structure, their evidence.** Version 1
  asked for rendered pages; the coach instructions say a page is inspected
  when its text and markup are read. One coach followed the profile and
  left both *unobserved*, another followed the instructions and scored
  them. Version 2 asks for text and markup, read in reading order, and
  reads a capture where one is handed over.

Nothing else changed in version 2: the other anchors, the evidence for
explanation, navigation and accessible use, and how a coach uses this page
were as in version 1. Version 3 replaces the 2 anchor's "main
relationship" above.
