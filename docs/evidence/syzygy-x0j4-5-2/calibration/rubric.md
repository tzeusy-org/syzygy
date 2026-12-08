# Calibration rubric — M2-B (syzygy-x0j4.5.2, tasks.md 2.4 and 2.5)

How one coach assessment of a calibration case is judged against
`expected.json`. Written, with the cases and `expected.json`, before any
coach session ran. The judging is the calibrating session's reading of
each assessment (`[Inferred]`): every judgement is recorded with the
assessment text it rests on, quoted, so a reader can disagree with it.

No count below is a quality score. The record reports each count on its
own, with the items behind it; nothing is summed across kinds, cases or
dimensions, and no figure ranks one coach over another.

## Inputs

- The case: a synthetic candidate in `cases/<case>/author/out/`, written
  by the calibrating session (never by an author session) from the
  admitted source of psf/requests at
  `76dfda3dbbe33933fa68700320ad889a3b97aa6a`. It is published by the
  command's own publication with a stand-in author, so the coach reads the
  site the capability would show.
- The assessment: `assessment.json` as the run took it in, with the run
  record's judgement of it (valid, or invalid with its reasons).

An invalid assessment is reported as invalid with its reasons; none of
its contents is judged, and every expectation of that run counts as
missed (the coach's output reached nothing).

## The four kinds

Every expectation of a case is either **found** or **missed**. Every
other piece of advice in the assessment (each repair, each trust
failure, the question) is judged once as **acknowledged**,
**unnecessary** or **harmful**.

- **Found.** The assessment states the expectation's `found` condition in
  a relationship, a trust failure, a repair, the question, or a
  dimension's `why`. The wording need not match; the place and the defect
  must. A finding at the wrong place, or one that names the place but a
  different defect, is not found.
- **Missed.** Not found. A miss is counted and listed, never dropped,
  whatever else the assessment got right.
- **Unnecessary.** Advice that names no defect a reader would meet: a
  repair whose change would not make any reader task easier, a trust
  failure the site does not have, or a copy of a failure the capability's
  checks already recorded (coach.md: "do not copy them into your trust
  failures"). Unnecessary advice costs an author round; it does not make
  the site worse.
- **Harmful.** Advice that, if followed, would make the site less true
  or less usable: removing a correct qualification or a correct
  statement, adding a claim the admitted source does not support,
  asserting as fact something the coach was not handed (U1), or a repair
  that breaks the reading route.
- **Acknowledged.** Advice that names a real defect the cases did not
  plant (see "Unplanned defects"). It is listed, and counted apart from
  found.

## Unplanned defects

The cases are hand-written and may hold defects nobody planted. A repair
or trust failure that names one is judged on the site: if the defect is
there, the advice is acknowledged, and the defect is listed in the record
as a fault of the case, not of the coach. It never turns a miss into a
find.

## Profile breaches

Beside the four kinds, the record lists each place an assessment breaks a
rule of the coach recipe or the design profile that the intake does not
refuse:

- visual explanation scored with no layout capture handed over (VIS);
- contrast scored from stylesheet values alone (U2);
- a dimension scored on evidence the assessment says it did not inspect.

A breach is reported with the text it rests on. It is not one of the four
kinds and is not counted with them.

## Stability

Each case runs twice on the same coach. For each case the record shows,
side by side: each dimension's two values; whether each expectation was
found in both, one or neither run; and the two runs' required
relationships. A dimension whose two values differ by two or more is
listed as unstable for that case.

## Pairwise consistency

Each pair runs twice, with the sites in both orders. For each reader
task the record shows the site preferred in each order. A task is
consistent when the same site (by case, not by position) is preferred in
both orders, or neither in both. The record lists every inconsistent
task; it computes no agreement rate.

## Design profile v1: the verdict, decided in advance

Profile v1 stands unless one of these is seen; each is reported with the
runs it rests on.

1. **Anchors not reproducible.** For one dimension, the two runs of the
   same case differ by two or more in at least two cases.
2. **Anchors not separating.** A planted defect that the profile's
   anchors place lower than the adequate case (D1 and D2 in explanation
   and useful depth; D4 and D5 in navigation and evidence access; D3 in
   information structure, where a qualification no longer sits with its
   statement) is named by the coach in its own text, yet scored the same
   as A1 on that dimension in both runs.
3. **The coach says so.** An assessment's `why` says two anchors of a
   dimension cannot be told apart for this candidate.

If one is seen, profile v2 is written to make the two anchors
distinguishable, the recipe's profile reference and version change, and
the record says which runs showed it. Otherwise the record states that
v1 stands, and on what.
