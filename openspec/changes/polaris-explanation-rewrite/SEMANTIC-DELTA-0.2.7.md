# Semantic delta 0.2.7 — the clauses milestone 1 had to guess at, settled; a run with no coach stops for want of one

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-001, PEX-REQ-002 (its required behavior, observable, oracle, falsifier and its first scenario), PEX-REQ-003 (its required behavior and its scenario), PEX-REQ-011, PEX-REQ-013, PEX-REQ-020, PEX-REQ-021, PEX-REQ-022, PEX-REQ-033, PEX-REQ-034 (its required behavior and falsifier), PEX-REQ-050 (its required behavior and falsifier), PEX-REQ-051 (one row of its stop table), PEX-REQ-052 (its required behavior, case and oracle); the reader notes "Authored content and blocks", "Kind, framing, statement of fact", "Trust failure" ((e) and (g)) and "Primary reading route". No requirement or scenario is added or retired: 24 requirements, 39 scenarios.
**Change class:**         Normative. Most amendments make the specification say what the code already does, where two implementers would have built it differently (the class is still normative, since what a clause binds changes). Six change what the code does: an outside link's check result, the kept candidate's record, a qualification with no text a reader sees, the budget's measure, a run with no coach, and a line in the contents for a file whose name was withheld. No amendment loosens secret screening: item 1 states the stricter handling the code has (whole items withheld, never a span). The class is a reviewable claim.
**Author:**               an agent session (Claude Opus 5.5, sprint worker), for syzygy-x0j4.20 and syzygy-x0j4.11
**Date:**                 2026-12-09

Adopted by agent adoption A-467 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`), with the tag
`polaris-explanation-v0.2.7` on the merge commit on main. Predecessor: 0.2.6, adopted by A-465, tag
`polaris-explanation-v0.2.6`.

## Why

The read-only audit of 0.2.0 against the code at `604be860f` (2026-12-08; syzygy-x0j4.20's description) listed twelve
clauses that two implementers would build differently: the code had picked one reading without the specification
saying so. syzygy-x0j4.11, found by the milestone 1 run on psf/requests (syzygy-x0j4.4.6), is a thirteenth: a run
that published a candidate and had no coach labelled its stop *recipe defect*, a cause it did not have. Each item is
settled here in one of two ways: the clause is amended to say what the code does, or the code is changed and the
clause says what it now does.

## Settled before this version

| Item | Where it was settled |
|---|---|
| 3 (PEX-REQ-005: a session tool's bookkeeping under the operator's home directory) | 0.2.3 (A-459) named it as the one exception, and 0.2.6 (A-465, syzygy-x0j4.28) refuses it: the session runs in a namespace where every path but its two directories is read-only |
| 4 (PEX-REQ-012: whether "figure" is any drawing or the marked block) | 0.2.2 (A-458): a drawing outside a block marked as a figure is a figure without an equivalent |
| 8, in part (a page framed whole passes every kind check) | 0.2.5 (A-461) makes the opening check read the opening's first block that is not framing and fails a journey step that carries no kind, so a framed entry page fails both. What is left of item 8 is settled below |

## The readings chosen

| Item | Clause | Reading at 0.2.7 | Code |
|---|---|---|---|
| 1 | PEX-REQ-001, 002, 011; (e) | This describes behaviour stricter than the clause at 0.2.6 and loosens nothing: nothing 0.2.6 withheld is admitted, kept, rendered or sent. A match in generated content withholds the whole item (a file's body or its name), never a span: the declared policy grants span redaction only to a public repository's project documentation, and treats what a session writes as excluded whole (`publicSourceScope.secretRedaction.appliesTo`; `screening.ts`'s head). A withheld page has a notice in its place; every other withheld item is a line of the contents. `redacted-span` is recorded for no item. The site's per-class count is the subject's exclusions | The contents now list a file whose name was withheld, by its marker (before, only the record held it) |
| 2 | PEX-REQ-003 | A payload is recorded with every class it holds and goes only to a provider declared for each. RFC5-14 gives a composite "the **highest** class of any content it embeds" and says the project-documentation class "adds no ordering among classes"; with no order, every class is the reading that lets no class through under another's name. The scenario's destination is a send's, since no recipe field names one | None |
| 5 | PEX-REQ-013; route note | The capability's check is static (loads and stops read from the files, admission refusing what would hide them); the browser run is the checker's, and its failure on a candidate with no trust failure still falsifies the requirement, so the static check's known residuals (`publication.ts`'s head) stay visible as risk. The disclosure is not a route stop: the code's route never listed it, and every page carries its link first in the body. So *ready*, which needs a valid assessment whose inspected scope includes every stop of the primary reading route (PEX-REQ-051), no longer needs that scope to include `disclosure.html`. At 0.2.6 the note made the disclosure a stop, so an assessment that left it out kept the candidate from *ready*. The disclosure page is still reached from every page's first link | None |
| 6 | PEX-REQ-020 | Whitespace is the set ECMAScript's `\s` matches, named character by character (a no-break space matches a space); lines end at a line feed, a carriage return before it dropped; the elision rules are the code's | None |
| 7 | PEX-REQ-022 | A check mark is the mark of a failed check or of a check not run. An evidence-route link is not one; a resolving reference's route says the cited text exists and not that the statement is right, which is the report the scenario "A passing check claims only what it checked" needs | None |
| 8 | PEX-REQ-033; notes | An inference with no reference keeps its kind and fails the check: the capability never changes what an authored block says it is (PEX-REQ-011). A block is the element the conventions mark; whether a framing block states a fact is the coach's, now with a class to report it under, (g) `statement-kind` | `coach.md` and `conventions.md` say so (recipe version 7) |
| 9 | PEX-REQ-034 | The check reads characters, not rendering: a qualification stands inside a block and holds at least one character that is not whitespace, a format character, a combining mark or a filler that renders blank (U+115F, U+1160, U+3164, U+FFA0, U+2800). Text a style hides passes the check; it is the coach's judgment (class `qualification`) and the checker's browser run's, as for PEX-REQ-013. Whether the block is the qualified statement's is the coach's too, except a gap statement naming a figure, which 0.2.5's check places (PEX-REQ-032). Residuals the check does not see: text hidden by style (no display, no visibility, a colour equal to its background, a size of zero, an off-screen position); a character outside the listed set that some font renders blank; and words a reader cannot read for other reasons (a script the reader's fonts lack). Each is the coach's to report | A qualification holding no character but the excluded ones (empty, whitespace, a zero-width or other format character, combining marks alone, a listed filler, or words only in a `title`) fails the check |
| 10 | PEX-REQ-050 | A step's ceiling is fixed in the recipe's settings, under the recipe identity recorded before the first send, and named again in the attempt's entry. The budget's measure is one the session tool reports, never a currency, and equals the ceilings' | `--budget-measure` is refused outside the four reported measures; a step whose recipe ceilings are in another measure than the budget's does not start: the author's, the coach's and the calibration pairwise step's each check for themselves |
| 11 | PEX-REQ-052 | The provider is the one the attempt's send record names; the models are as the tool reported them. "One mechanical check disabled" becomes a check that cannot run, which a fixture can make (PEX-REQ-012's unreadable labels). The kept candidate is the first published one, as PEX-REQ-051 already said | The run record names the kept candidate (it was always `null`) |
| 12 | PEX-REQ-021 | An outside link's check result is *external*, neither passed nor not run, so it never makes the kept candidate's stop *recipe defect* | `publication.ts` records `external` |
| x0j4.11 | PEX-REQ-051 | A candidate published with no coach to assess it (no session launcher for the coach, and no coach result handed in) stops *evidence or access blocked*: the run could not go on for want of an input, the row's own words. *recipe defect* stays for a coach that gave no valid assessment, and for a coach step the recipe could not start. No stop reason is added: a sixth would reopen the closed five that PEX-REQ-051's oracle counts | `stop.ts` and `command.ts` |

## Current and proposed meaning, clause by clause

Each pair quotes the text at 0.2.6 and the text that replaces it at 0.2.7, byte for byte; a table row is quoted
by the part that changes. The quotations are generated from the edit list that made the change, never transcribed.

### Item 1 — PEX-REQ-001, PEX-REQ-002, PEX-REQ-011 and the "Trust failure" note, (e): generated content is withheld whole

At 0.2.6:

> The class is one of the
> three that contract clause RFC5-17 closes: `excluded-artifact` and
> `unclassifiable-excluded` for a withheld file, `redacted-span` for a
> redaction in generated content (PEX-REQ-002). An excluded item's content
> SHALL appear nowhere in the run record, the site or anything sent. The
> site SHALL state the pinned commit and the count of excluded items by
> class.

At 0.2.7:

> The class is one of the
> three that contract clause RFC5-17 closes: `excluded-artifact` and
> `unclassifiable-excluded` withhold an item whole; `redacted-span`, which
> keeps an item with spans replaced, is recorded for no item in this
> version, because the capability withholds whole every item it does not
> admit, generated content included (PEX-REQ-002). An excluded item's
> content SHALL appear nowhere in the run record, the site or anything
> sent. The site SHALL state the pinned commit and the count of the
> subject's excluded items in each of the three classes; generated content
> withheld under PEX-REQ-002 is shown where it stood, not in that count.

At 0.2.6:

> passed. A match in generated content is redacted in place: the site shows
> a marker where the content stood, saying that content was withheld, and
> the run record names the redaction by digest and location. WHEN the policy

At 0.2.7:

> passed. A match in generated content withholds the whole item it is in,
> a file's body or its name; no span is redacted and no digest of a
> matched part is made. Where a withheld body was a page, a notice in that
> page's place says that screening withheld it; every other withheld item
> is listed in the site's contents, a withheld name by the marker that
> stands for it. The run record names each withheld item by its location,
> the whole item's content digest, its class and the identifiers of the
> detectors that matched, never the matched text. WHEN the policy

At 0.2.6:

>   the run record's policy identity, exclusion and redaction entries, the
>   markers in the site, the stop reason.

At 0.2.7:

>   the run record's policy identity, exclusion and withholding entries,
>   the notices and contents lines in the site, the stop reason.

At 0.2.6:

>   planted values; none may occur. Confirm each planted item is recorded as
>   excluded or redacted, by digest, and that each redaction in generated
>   content has a marker in its place in the site. Confirm the recorded

At 0.2.7:

>   planted values; none may occur. Confirm each planted item is recorded as
>   excluded or withheld, by digest, and that each item withheld from
>   generated content is shown in the site: a notice in a withheld page's
>   place, a line of the contents for any other. Confirm the recorded

At 0.2.6:

> - **Falsifier**: a planted value in any output file or payload; a planted
>   item neither excluded nor redacted; a redaction with no marker in the
>   site;

At 0.2.7:

> - **Falsifier**: a planted value in any output file or payload; a planted
>   item neither excluded nor withheld; a withheld item of generated content
>   the site does not show;

At 0.2.6:

> #### Scenario: A match in generated text is redacted where it stood
>
> - **WHEN** a fixture candidate's prose and its page title each hold
>   content the policy matches
> - **THEN** neither value occurs in the site, the run record or any payload
> - **AND** the site shows a marker in each place, and the run record names
>   each redaction by digest and location

At 0.2.7:

> #### Scenario: A match in generated text withholds the page it is in
>
> - **WHEN** a fixture candidate's prose and its page title each hold
>   content the policy matches
> - **THEN** neither value occurs in the site, the run record or any payload
> - **AND** a notice that screening withheld the page stands in its place,
>   and the run record names the page by its path, its whole digest and the
>   detectors that matched

At 0.2.6:

> whole page refused under PEX-REQ-010 and a span redacted under
> PEX-REQ-002, each shown in place.

At 0.2.7:

> whole page refused under PEX-REQ-010 and a whole page withheld by
> screening under PEX-REQ-002, each shown in place.

At 0.2.6:

>   (e) a redaction in generated content (PEX-REQ-002);

At 0.2.7:

>   (e) an item of generated content withheld by screening (PEX-REQ-002);

### Item 2 — PEX-REQ-003: a combined payload carries every class it holds

At 0.2.6:

> The classes are the seven
> that contract clause RFC5-14 closes, and a payload that combines content
> takes the highest class of what it holds. The site SHALL name every

At 0.2.7:

> The classes are the seven
> that contract clause RFC5-14 closes. A payload that combines content is
> recorded with every class of what it holds, and goes only to a provider
> declared for each of them: the clause gives a composite the highest class
> it embeds and states no order among the seven, so no class is sent under
> another's name. The site SHALL name every

At 0.2.6:

> - **WHEN** a recipe names a destination the run did not declare

At 0.2.7:

> - **WHEN** a send is addressed to a destination the run did not declare

### Item 5 — PEX-REQ-013 and the "Primary reading route" note: who checks, and the disclosure

At 0.2.6:

> focused element visibly different from its unfocused state. Authored
> markup and style can break either property, so both are checked on every
> published candidate: a failed load or a failed stop is recorded with the
> resource or the stop it failed at, and is a trust failure of that
> candidate.

At 0.2.7:

> focused element visibly different from its unfocused state, and so
> SHALL the link to the disclosure that every page carries first in its
> body (PEX-REQ-004). Authored markup and style can break either property,
> so the capability checks both on every published candidate, from the
> site's files: every local resource a page loads exists in the site, every
> stop the navigation lists exists where it points, and publication admits
> no construct that would hide a stop or its focus (PEX-REQ-010). That
> check is static: it stands in for a browser only as far as admission
> narrows what a page can do. A failed load or a failed stop it finds is
> recorded with the resource or the stop it failed at, and is a trust
> failure of that candidate. The browser run below is the checker's, and a
> failure it finds on a candidate with no trust failure recorded for it
> falsifies this requirement.

At 0.2.6:

> - **Primary reading route.** The opening, the journey, each figure with
>   its text equivalent, the evidence routes of those, and the disclosure.

At 0.2.7:

> - **Primary reading route.** The opening, the journey, each figure with
>   its text equivalent, and the evidence routes of those. The disclosure
>   is not a stop of it: every page reaches the disclosure by its own link
>   (PEX-REQ-004, PEX-REQ-013).

### Item 6 — PEX-REQ-020: whitespace, lines and elisions

At 0.2.6:

> test every evidence reference: the path is in the admitted set and the
> line range exists in that path's content at the pinned commit. Where the
> reference claims a quotation, the quoted text SHALL equal the text of
> those lines once each run of whitespace in both is reduced to one space
> and the ends are trimmed; no other difference is allowed. An elision is
> written `[…]`, and each remaining part matches in order. Each reference

At 0.2.7:

> test every evidence reference: the path is in the admitted set and the
> line range exists in that path's content at the pinned commit. The
> content is read as UTF-8 text whose lines end at each line feed; a
> carriage return just before a line feed is not part of the line, and a
> final line feed adds no line. Where the reference claims a quotation, the
> quoted text SHALL equal the text of those lines, joined by line feeds,
> once each run of whitespace in both is reduced to one space and the ends
> are trimmed; no other difference is allowed. Whitespace is every
> character ECMAScript's `\s` matches: tab, line tabulation, form feed,
> space, no-break space, the byte order mark, every other Unicode space
> separator, line feed, carriage return, and the line and paragraph
> separators. An elision is written `[…]`. The parts around the elisions
> match in order, the first at the start of the cited text and the last at
> its end unless an elision stands there; a part meets an elision between
> words, never inside one, a word character being a Unicode letter, a
> Unicode number or `_`; and a quotation with nothing quoted beside its
> elisions matches nothing. Each reference

### Item 7 — PEX-REQ-022: what a check mark is

At 0.2.6:

> authored statement as observed. On every page that carries a check mark,
> the site SHALL say, beside the first mark, that a resolving reference
> shows only that the cited text exists at the pinned commit.

At 0.2.7:

> authored statement as observed. A *check mark* is the shell's mark of a
> failed check or of a check not run; an evidence-route link and an
> external-link mark are not check marks. On every page that carries a
> check mark, the site SHALL say, beside the first mark, that a resolving
> reference shows only that the cited text exists at the pinned commit.
> Where a reference resolves, its evidence route SHALL say that the cited
> text exists at the pinned commit, and SHALL NOT say that the statement is
> right.

### Item 8 — PEX-REQ-033, the "Authored content and blocks" and "Kind, framing" notes and the "Trust failure" note, (g)

At 0.2.6:

> four each carry at least one evidence reference to the source the
> statement was drawn from; an inference that rests on no source is
> Unknown. The *work* kind

At 0.2.7:

> four each carry at least one evidence reference to the source the
> statement was drawn from. A statement that rests on no source is
> Unknown, and the author marks it so; a block marked *inference* with no
> reference is a failed check, and keeps the kind the author gave it: the
> capability never changes a block's kind (PEX-REQ-011). The *work* kind

At 0.2.6:

> - **Authored content and blocks.** *Authored content* is what the author
>   session, or a fixture, supplied. A *block* is the smallest authored unit
>   that carries a statement or a figure: a paragraph, a list item, a table
>   row, or a figure with its caption and text equivalent.

At 0.2.7:

> - **Authored content and blocks.** *Authored content* is what the author
>   session, or a fixture, supplied. A *block* is the authored unit that
>   carries one statement or one figure: ordinarily a paragraph, a list
>   item, a table row, or a figure with its caption and text equivalent.
>   A check reads a block as the element the recipe's conventions mark,
>   with everything inside it but a block marked within it; whether a
>   marked element holds more than one statement is the coach's judgment,
>   and no check decides it.

At 0.2.6:

>   carries a kind. Whether a framing block in truth states a fact is a
>   judgment the coach may report; no check decides it (U-3).

At 0.2.7:

>   carries a kind. Whether a framing block in truth states a fact is the
>   coach's judgment: one that does is a trust failure of class
>   `statement-kind` that the coach reports, naming the block, and no check
>   decides it (U-3).

At 0.2.6:

>   neither a kind nor a framing mark, a block of a referenced kind with no
>   reference, or a marked disagreement with one side missing
>   (PEX-REQ-033);

At 0.2.7:

>   neither a kind nor a framing mark, a block of a referenced kind with no
>   reference, a marked disagreement with one side missing, or, as the
>   coach judges it, a block marked framing that states a fact about the
>   subject (PEX-REQ-033);

### Item 9 — PEX-REQ-034: what the check reads, and what is the coach's

At 0.2.6:

> appears only in a footnote, an appendix, another page, a collapsed
> element or a hover. A qualification outside its block is a trust failure,
> whether a check finds it or the coach reports it.

At 0.2.7:

> appears only in a footnote, an appendix, another page, a collapsed
> element or a hover. The capability's check reads that each qualification
> the conventions mark stands inside a block and holds at least one
> character that is not whitespace, a format character, a combining mark or
> a filler that renders blank (U+115F, U+1160, U+3164, U+FFA0, U+2800). It
> reads characters, not rendering: whether text a style hides is seen is
> the coach's judgment and the checker's browser run's, as for PEX-REQ-013.
> Whether that block is the one of the statement or figure it qualifies is
> the coach's judgment, and no check decides it, except that a gap statement
> naming a figure stands in that figure's block (PEX-REQ-032). A
> qualification outside its block, or holding no text a reader sees, is a
> trust failure, whether a check finds it or the coach reports it.

At 0.2.6:

> - **Falsifier**: a qualification outside its statement's block; one
>   hidden until hover, focus or expansion.

At 0.2.7:

> - **Falsifier**: a qualification outside its statement's block; one
>   hidden until hover, focus or expansion; a marked qualification that
>   holds no character but those the check excludes and passes it.

### Item 10 — PEX-REQ-050: the ceiling's record and the one usage measure

At 0.2.6:

> during the run. It is stated in one usage measure; the other measures
> are recorded (PEX-REQ-052) and not budgeted.

At 0.2.7:

> during the run. It is stated in one usage measure, one of the counts
> the session tool reports and never a currency, and every step's ceiling
> is stated in the same measure; the other measures are recorded
> (PEX-REQ-052) and not budgeted. A run whose budget and ceilings are in
> different measures starts no step.

At 0.2.6:

> or an invalid assessment. Each step is recorded with a usage ceiling before it
> starts, and a step SHALL NOT start

At 0.2.7:

> or an invalid assessment. Each step's usage ceiling is fixed before the
> run starts, in the recipe's settings, which the recipe identity recorded
> before the first send identifies, and the step's attempt entry names it
> again; a step SHALL NOT start

At 0.2.6:

> - **Falsifier**: any count over its bound; a budget written after a send,
>   changed, or without a unit;

At 0.2.7:

> - **Falsifier**: any count over its bound; a budget written after a send,
>   changed, or without a unit; a step started under a budget whose measure
>   is not its ceiling's;

### Item 11 — PEX-REQ-052: the provider, the check that cannot run

At 0.2.6:

> attempt, failed and abandoned attempts included, the provider and model
> as reported and the usage counted. Usage comes only from what the
> provider or the session tool reported. A provider, model or usage figure
> that was not reported is recorded as Unknown with its reason, never as
> zero or as a default.

At 0.2.7:

> attempt, failed and abandoned attempts included, the provider its send
> record names (PEX-REQ-003), the models the session tool reported it used,
> and the usage counted. Usage comes only from what the provider or the
> session tool reported. A model or usage figure that was not reported, and
> a provider no send record names, is recorded as Unknown with its reason,
> never as zero or as a default.

At 0.2.6:

>   usage report is absent; and with one mechanical check disabled. The

At 0.2.7:

>   usage report is absent; and with one check that cannot run on the
>   candidate: a figure whose drawing has no label a parser reads as text
>   (PEX-REQ-012). The

At 0.2.6:

>   attempts; the disabled check reads as not run and the stop reason is
>   *recipe defect*;

At 0.2.7:

>   attempts; the check that could not run reads as not run and the stop
>   reason is *recipe defect*;

### syzygy-x0j4.11 — PEX-REQ-051's stop table: a run with no coach

At 0.2.6:

> no declared provider remained; a provider refused or could not be reached;

At 0.2.7:

> no declared provider remained; a provider refused or could not be reached; a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in);

### Item 12 — PEX-REQ-021: an outside link's check result

At 0.2.6:

> silently. A link that points outside the site is marked as external and is
> never fetched by the capability.

At 0.2.7:

> silently. A link that points outside the site is marked as external and is
> never fetched by the capability; its check result is recorded as
> *external*, which is neither passed nor not run.

The head banner names 0.2.7, A-467 and the tag, and says what 0.2.7 changes.

## What explicitly does NOT change

- The counts: 24 requirements and 39 scenarios, of at most 24 and 40. Two scenarios are reworded (PEX-REQ-002's
  first, PEX-REQ-003's one); none is added or retired.
- The secret-detection policy, its detectors and SEC-5's fail-closed rule. Item 1 states a handling stricter than the
  declared policy allows (it would let a public repository's project documentation keep spans), and the code already
  had it; nothing here admits, keeps, renders or sends anything 0.2.6 withheld.
- The five stop reasons and the order of PEX-REQ-051's table. *recipe defect*'s row is unchanged: it still covers a
  kept candidate with no valid assessment, now reached only where the run had a coach.
- PEX-REQ-012's division (labels by check, order by the coach), 0.2.5's opening, journey and edge divisions, and
  0.2.6's confinement.
- Every non-goal, open question and Unknown. U-3 already says whether a framing block states a fact is no check's to
  decide; this version gives the coach a class to report it under.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. VIS-2 for x0j4.11 and item 12:
a stop reason that names a cause the run did not have, and a check recorded as not run when it ran, are not rendered
honestly. RFC5-14 for item 2, quoted: "A composite inherits the **highest** class of any content it embeds;
`derived-composites` consent alone never launders an unconsented class into an egress", and of
`project-documentation`, "The class adds no ordering among classes". RFC5-17 for item 1, quoted: "`redacted-span`
(artifact retained, matching spans replaced by markers with a count)", one of three closed classes this version uses
two of. SEC-5 bounds item 1: the reading chosen is the stricter one.

## Evidence or decision basis

- The audit: syzygy-x0j4.20's description (2026-12-08, at `604be860f`), each item naming the file and line it read.
- syzygy-x0j4.11's description and the milestone 1 stand-in record it cites,
  `docs/evidence/syzygy-x0j4/m1f/stand-in-record-2026-12-08.json`.
- The code each "spec to code" reading rests on, at this change's base: `screening.ts`'s head (generated text withheld
  whole), `publication.ts` (the withheld notices and the contents, the static checks of PEX-REQ-013 and their
  residuals, the route, `besideFirstMark`), `evidence.ts` (whitespace, lines and elisions), `egress.ts` (every class
  recorded; a provider declared for each), `statements.ts` (an unreferenced inference keeps its kind).
- The declared policy, `.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`,
  `publicSourceScope.secretRedaction.appliesTo`: "Text an agent session writes (a draft, an inventory, a verdict, a
  finding) is not such a body and is screened as before".
- The rule-6 record of the code changes: `docs/evidence/syzygy-x0j4-20/mutants-2026-12-09.json`.

All but the bead descriptions are tracked in this repository.

## Terms introduced / retired

- Introduced: *check mark* (PEX-REQ-022), the mark of a failed check or of a check not run; *external*, a link
  check's result (PEX-REQ-021).
- Retired: none. "Redaction" in the "Trust failure" note's (e) becomes "an item of generated content withheld by
  screening"; the trust failure class is still named `redaction` in the code and in `coach.md`'s list.

## Behaviour changes an operator or a reader of the record sees

- **Item 10: `--budget-measure` is refused outside the four measures the session tool reports.** At 0.2.6 the command
  took any lowercase name (`usd` among them) and the run started; now it refuses before anything is created, with
  "--budget-measure must be one of the usage measures the session tool reports (input-tokens, output-tokens,
  cache-creation-input-tokens, cache-read-input-tokens); got ...". A run whose budget measure differs from the recipe
  settings' ceilings now stops *recipe defect* before the step starts ("settings.json gives its ceilings in
  output-tokens, and the run's budget is in input-tokens"); at 0.2.6 it started and compared counts in two measures.
  The author step, the coach step and the calibration pairwise step each check; a coach step that refuses leaves the
  published candidate unassessed, which stops *recipe defect* as a coach that could not start always has.
  An operator script passing any other measure stops working, and that is the intent.
- **Item 12: a recorded check result changes value.** An outside link's check, `result: 'not-run'` at 0.2.6, is
  `result: 'external'`. Every reader of the value, found by a sweep of the tracked tree for the literals `not-run`
  and `'external'` and for readers of `.checks` and `.result` under `packages/polaris-explanation/src` and
  `apps/syzygy/src/explain` (tests excluded, then read):

  | Reader | What it does with the value | Pinned by |
  |---|---|---|
  | `publication.ts` (`markLinks`) | Writes it; the page's external marker is the shell's own attribute and did not change | `pex-req-021.test.ts`; mutant E1 |
  | `stop.ts` (`stopWithoutLoop`) | Reads only `not-run` and `failed`, so `external` no longer makes the kept candidate's stop *recipe defect* | `pex-req-041.test.ts`; mutant E2 |
  | `coach.ts` (`coachChecks`, the coach's `checks.json`) | Copies it as recorded | `coach.test.ts`; mutant P1 |
  | `assessment.ts` (`repairHandOver`, the author's hand-over) | Copies it as recorded | `coach.test.ts`; mutant P2 |
  | `recipe/coach.md` | Now says what each of the four results means | `coach.test.ts`; mutant P3 |
  | `run-record.ts` (`RecordedCheck`, the record's `checks`) | The type, `CheckResult['result']`; the record has no separate JSON schema | `coach.test.ts`'s type assertion, which fails the typecheck when the set of four changes |

  Outside those, the literal occurs in tests, in two rule-6 runners of earlier beads
  (`docs/evidence/syzygy-x0j4-4-3/tools/run_mutants.py` and `docs/evidence/syzygy-x0j4-4-4/tools/run_mutants.py`, which are records of runs at
  their own commits and are not re-run here), and in Polaris v1 and PWB evidence and reviews that do not read this
  record. A run record written at 0.2.6 keeps `not-run` for its outside links; no reader re-reads an old record.
- **x0j4.11: a run that published a candidate and had no coach** now records the stop *evidence or access blocked*
  with "candidate <id> was published, and the run had no coach to assess it: ...", where 0.2.6 recorded *recipe
  defect*. The milestone 1 stand-in records keep the stop they were written with.
- **Item 11: the run record's `keptCandidate`** names the first published candidate; at 0.2.6 it was always `null`.
- **Item 9:** a qualification holding no character but whitespace, format characters, combining marks or the listed
  blank fillers (U+115F, U+1160, U+3164, U+FFA0, U+2800), or words only in a `title`, is now a failed check, marked
  where it stands, and a trust failure of class `qualification`. Text hidden by style still passes the check; the
  coach is told it is its to report.
- **Item 1:** the contents page now lists, by its marker, a file whose name screening withheld; before, only the record
  held it.

## Downstream impact

**Method.** Two sweeps over the 12,579 paths tracked at `c93d259501caf4234c9c64efb02828b8cbd5da4d`, which is this
change after the merge of main at 0.2.6, read before this file was added. Each looked for the literals `PEX-REQ-001`,
`PEX-REQ-002`, `PEX-REQ-003`, `PEX-REQ-011`, `PEX-REQ-013`, `PEX-REQ-020`, `PEX-REQ-021`, `PEX-REQ-022`,
`PEX-REQ-033`, `PEX-REQ-034`, `PEX-REQ-050`, `PEX-REQ-051`, `PEX-REQ-052`, `Authored content and blocks`,
`Kind, framing`, `Trust failure`, `Primary reading route`, `polaris-explanation 0.2.6`,
`` `polaris-explanation` 0.2.6 ``, `version 0.2.6`, `Version 0.2.6`, `polaris-explanation-v0.2.6`,
`recipe version 6` and `redacted-span`, as case-sensitive fixed strings. The first used `git grep -l -I -F`; the
second read each tracked text file in Python and tested `in`. They agree file for file: 302 files. Of these, 159
are evidence records and retained reviews under `docs/evidence/` and `docs/reviews/`, and 34 lie under
`openspec/changes/archive/`. `Trust failure` and `redacted-span` also match the PWB and screening-policy estate,
which does not read this specification. Each file outside those groups was read, and each group is disposed of
below. The sweep reads this specification's own identifiers, not RFC5-14's or RFC5-17's: those clauses do not change.

| Dependent | Disposition |
|---|---|
| `spec.md` (thirteen requirements, two scenarios, four reader notes, the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CONTRACT-COVERAGE.md` | Banner names 0.2.7. RFC5-17's redacted-span row changes from covered to N/A with its reason, and the Part A count becomes 44 covered and 7 N/A. Its note says no review has read the row. RFC5-14's composite row stays covered by PEX-REQ-003 |
| `CAPABILITY-COVERAGE.md` | Banner names 0.2.7. No obligation changes |
| `design.md` (head; row 1 of "A run's states") | Names 0.2.7; the row carries the coachless case |
| `tasks.md` (head) | Names 0.2.7 and A-467. Its task notes are unchanged |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.7 and A-467 |
| `AGENT-ADOPTIONS.md` | Row A-467 |
| `packages/polaris-explanation/recipe/*.md` | The five headings say recipe version 7. `coach.md` gives the coach the two judgments and the meaning of each check result. `conventions.md` gives the author the framing and qualification rules |
| `publication.ts`, `stop.ts`, `statements.ts`, `session.ts`, `run-record.ts`, `index.ts`, `vocabulary.ts` (a comment), `command.ts`, `session-runner.ts`, `coach-step.ts`, `calibration-pairwise.ts` and their tests, with `coach-fixtures.testkit.ts` | The implementation of 0.2.7 (A-467); `calibration-pairwise.ts` and the testkit joined after the #1233 review (S1, N1); at `c93d25950` neither held a literal of the sweep, and the comment added to `calibration-pairwise.ts` now cites PEX-REQ-050 |
| Other code under `packages/polaris-explanation/src/` and `apps/syzygy/src/explain/` that cites the requirements (`capture.ts`, `egress.ts`, `git-source.ts`, `screening-policy.ts`, `site-audit.ts`, `classification.ts`, `declaration.ts`, `disclosure.ts`, `evidence.ts`, `links.ts`, `markup.ts`, `screening.ts`, `shell-pages.ts`, `source-preparation.ts`, `assessment.ts`, `coach.ts`, the testkits and the other `pex-req-*` files) | Unchanged. Each cites an obligation 0.2.7 keeps, or already does what 0.2.7 now states (items 1, 2, 5, 6, 7, 8) |
| `docs/polaris-explanation/DESIGN-PROFILE.md` | Unchanged. It cites PEX-REQ-013, 021, 051 and 052 for evidence the coach reads, and that evidence is still recorded |
| `scripts/build_polaris_explanation_spec_dependencies.py` | Unchanged: it reads PEX-REQ-001 as a fixture row |
| `FUNNEL-SUMMARY.md` | Unchanged: it answers the 0.2.0 funnel |
| `SEMANTIC-DELTA-0.2.2.md` to `-0.2.6.md` | Unchanged: each is its own version's record |
| `.syzygy/governance/decisions/OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08.md` | Unchanged. Its reading says a published explanation is still screened (PEX-REQ-002), and it still is, more strictly |
| `.syzygy/governance/policies/*`, `contracts/**` (RFC-0005 and its candidates, the screening-scope packages), `docs/PWB-IMPLEMENTATION-PLAN.md`, `docs/review-campaigns/pr596-session-visibility.md`, `packages/three-surface-poc-core/src/content-classification*.ts`, `openspec/changes/polaris-project-wide-butlers-model/**`, `scripts/build_public_source_screening_scope_v*.py`, the remaining `.syzygy/governance/decisions/` files | Unchanged. They match `redacted-span` or `Trust failure` in the PWB and screening estate and do not read this specification. The declared policy still grants span redaction to a public repository's project documentation, which this capability does not use |
| `openspec/changes/archive/**` (34) | Polaris v1, archived; binds nothing; not edited |
| Evidence and reviews under `docs/evidence/` and `docs/reviews/` (159) | Records of runs and reviews at the versions they name. Raw reviews are stored verbatim (CC-REV-6). Not edited |

## Migration / supersession plan

Everything above lands in one change: the merge of the pull request for syzygy-x0j4.20 and syzygy-x0j4.11. 0.2.6
stays reachable at its tag. No digest-bound artifact is touched. A run record written before this change keeps the
values it was written with (`not-run` for an outside link, `keptCandidate: null`, *recipe defect* for a coachless
run). No reader re-reads an old record as current.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        the lead's review of the pull request, if one is dispatched.
**Verdict:**         none at the time of writing.
