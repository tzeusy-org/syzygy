# Semantic delta 0.2.13 — span-level redaction (`redacted-span`) for source files under owner Class-2 SEC-5 ruling

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`; `openspec/changes/polaris-explanation-rewrite/CONTRACT-COVERAGE.md`
**Stable IDs affected:**  PEX-REQ-001, PEX-REQ-002, PEX-REQ-020, Unknown U-8, and `CONTRACT-COVERAGE.md` RFC5-17 redacted-span row. No scenario is added, retired or changed.
**Change class:**         Normative, authorized by owner VIS-4 Class-2 (secrets) ruling `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11` (answering `syzygy-08i9`, option (c)). The class is a reviewable claim.
**Author:**               the agent session for syzygy-x0j4.44
**Date:**                 2026-12-11

Adopted by agent adoption A-481 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`). The lead creates the tag
`polaris-explanation-v0.2.13` on the merge commit on main. Predecessor: 0.2.12, adopted by A-478, tag
`polaris-explanation-v0.2.12` (`SEMANTIC-DELTA-0.2.12.md`). A-479 (closed-vocabulary refusal diagnostics) and A-480
(Recipe v13 coach turn-limit fix) changed no specification text. Every quotation under "Current meaning and proposed
meaning" is extracted by script from the 0.2.12 bytes at `origin/main` (`d47ec4699`) and from this change's bytes,
never transcribed.

## The decision

During Milestone 3 (`syzygy-x0j4.6.3`) and Milestone 4 (`syzygy-x0j4.7`) on `psf/requests@76dfda3d`, three core source
modules (`psf/requests:src/requests/sessions.py`, `psf/requests:src/requests/adapters.py`, `psf/requests:src/requests/auth.py`) matched the declared
`credential-assignment` detector on ordinary code attribute/parameter assignments (`self.auth = ...`, proxy/token
helpers) and were withheld whole under 0.2.12's whole-file withholding rule, leaving `T1` ("session-level auth and
redirect handling") unable to cite admitted core source lines.

Because allowing span-level redaction for `code-content` touches SEC-5's secrets boundary, the decision was escalated
to the owner under `syzygy-08i9` with three options: (a) keep whole-file withholding, (b) narrow `credential-assignment`
to literal RHS, or (c) allow span-level redaction (`redacted-span`, RFC5-17) instead of whole-item withholding for
source files. On 2026-12-11 the owner ruled (`OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`):

> `1. (c). 2. Yes a new paired-draft round please, then review it and close x0j4.`

This change implements that ruling without touching PWB's pre-D10 digest-bound candidate policy
(`.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`, pinned by
`PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V8-ACT.md`):

1. **Dedicated declared policy file (U-8 updated):** creates
   `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json` (SHA-256
   `385a9f9919caa212fc3bdd3c29a9d6a878ac8ae595e610acf477ede923c31477`), keeping all 8 declared detectors, denied path
   rules, `contentClassification`, `wholeArtifactDetectors`, `wholeArtifactLinePattern`, `wholeArtifactFragments`, and
   `guardLines: 1` byte-for-byte identical, and updating `publicSourceScope.secretRedaction.redactedClasses` to
   `["project-documentation", "code-content"]` under `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`.
2. **Fail-closed line-preserving `redacted-span` for source files (PEX-REQ-001, PEX-REQ-002):** when a source file's
   body matches one or more detectors and its content class is in `secretRedaction.redactedClasses`, every 1-based line
   touched by any match (overlapping matches included) plus `guardLines` lines before and after is replaced 1-to-1 with
   the fixed single-line marker `[withheld: line redacted by screening policy]` preserving exact original line
   terminators (`CRLF`, `LF`, `CR`) and line numbering. Any match from `wholeArtifactDetectors`
   (`private-key-material`, `known-token-formats`, `private-key-header`, `known-token-formats-extended`), any line
   matching `wholeArtifactLinePattern`, any exact case-sensitive substring in `wholeArtifactFragments`, any unplaceable
   span, or any detector match or fault when re-screening BOTH the empty-line retained text and the marked retained
   text fails closed to whole-file `excluded-artifact`.
3. **Record and site honesty (PEX-REQ-001):** each `redacted-span` file is recorded in `excluded` with its path,
   complete unredacted blob SHA-256 (RFC5-17), policy identity, class `redacted-span`, matching detector identifiers,
   and 1-based withheld line numbers (never withheld-line text or withheld-line digests); it is recorded in `admitted`
   with the redacted text's SHA-256, content class, and withheld line count, and only the redacted bytes are held in
   `admittedBytes`, written into `source/` of any session working directory, or resolved by evidence citations. The
   site's `source.html` counts `redacted-span` files and lists them with their withheld line counts and detectors.
4. **Evidence citation boundary (PEX-REQ-020):** a citation `#Lstart-Lend` into a `redacted-span` file whose range
   overlaps any withheld line fails with `excluded-content` (never shown in part, never used to verify a quotation); a
   citation covering only non-withheld lines resolves against the admitted text, is re-screened by every declared
   detector before rendering (failing `excluded-content` on any match or fault), and discloses the file's withheld line
   count beside the cited entry on `evidence.html`.
5. **Generated content unchanged (PEX-REQ-002):** all generated content (author, repair, coach and escalation outputs,
   titles, labels, filenames, link text, and run-built files) remains withheld whole on every detector match.

## Current meaning and proposed meaning

### PEX-REQ-001

At 0.2.12 (`d47ec4699`, `spec.md` lines 314–353):

> ### Requirement: PEX-REQ-001 — A run pins one commit and records what it admitted and excluded
>
> Group: Source preparation, screening and disclosure. Form:
> **event-response**.
>
> **Required behavior.** WHEN a run starts, the capability SHALL resolve the
> subject to exactly one commit, and SHALL read, admit, cite, keep and send
> source only as it is at that commit. It reads the subject from a local
> clone the operator names and fetches nothing. A session reads the subject
> only as PEX-REQ-003 provides. The run record SHALL hold the commit, the admitted set by
> path and content digest, and every excluded item by path, content digest,
> screening-policy identity and exclusion class. The class is one of the
> three that contract clause RFC5-17 closes: `excluded-artifact` and
> `unclassifiable-excluded` withhold an item whole; `redacted-span`, which
> keeps an item with spans replaced, is recorded for no item in this
> version, because the capability withholds whole every item it does not
> admit, generated content included (PEX-REQ-002). An excluded item's
> content SHALL appear nowhere in the run record, the site or anything
> sent. The site SHALL state the pinned commit and the count of the
> subject's excluded items in each of the three classes; generated content
> withheld under PEX-REQ-002 is shown where it stood, not in that count.
>
> - **Case**: a checker runs the capability on a fixture subject at a known
>   commit, with one file the screening policy excludes and a later commit
>   present in the clone.
> - **Observable**: the run record's commit, admitted list and exclusion
>   list; the site's statement of the commit and the exclusion counts.
> - **Oracle**: compare the recorded commit with `git rev-parse` of the
>   requested revision; compare each admitted path's digest with an
>   independent digest of that blob at that commit; confirm the excluded
>   file is listed with its digest and one of the three classes, that its
>   bytes occur in no output file, and that the site's counts equal the
>   list's. Bounded: every admitted and excluded entry of one fixture.
> - **Oracle independence**: expected values come from git and from the
>   checker's own digests, never from the capability's output.
> - **Falsifier**: a recorded commit other than the requested one; content
>   from the later commit in an admitted digest, an excerpt or a payload the
>   capability built; an admitted digest that differs; an excluded item
>   missing from the record, present by content, classed outside the three,
>   or absent from the site's counts.

At 0.2.13 (`spec.md` lines 331–387):

> ### Requirement: PEX-REQ-001 — A run pins one commit and records what it admitted and excluded
>
> Group: Source preparation, screening and disclosure. Form:
> **event-response**.
>
> **Required behavior.** WHEN a run starts, the capability SHALL resolve the
> subject to exactly one commit, and SHALL read, admit, cite, keep and send
> source only as it is at that commit. It reads the subject from a local
> clone the operator names and fetches nothing. A session reads the subject
> only as PEX-REQ-003 provides. The run record SHALL hold the commit, the admitted set by
> path and content digest, and every excluded item by path, content digest,
> screening-policy identity and exclusion class. The class is one of the
> three that contract clause RFC5-17 closes: `excluded-artifact` and
> `unclassifiable-excluded` withhold an item whole; `redacted-span` retains
> a source file admitted under the declared policy's `secretRedaction` rules
> (PEX-REQ-002) with matched lines and policy-defined guard lines replaced
> 1-to-1 by a fixed redaction marker. For a `redacted-span` file, the run
> record's `excluded` list holds the path, the content digest of the
> complete unredacted blob (RFC5-17), the screening-policy identity, class
> `redacted-span`, the matching detector identifiers and the 1-based
> withheld line numbers (never any withheld-line text or withheld-line
> digest); the run record's `admitted` list holds the path, the content
> digest of the line-preserving redacted text (which is the only bytes read,
> placed in `source/` or cited), its content class and its withheld line
> count. Neither an excluded item's content nor any withheld line's text
> SHALL appear anywhere in the run record, the site or anything sent. The
> site SHALL state the pinned commit and the count of the subject's excluded
> items in each of the three classes (counting `redacted-span` files in
> `redacted-span` and listing them with their withheld line counts, never
> withheld content); generated content withheld under PEX-REQ-002 is shown
> where it stood, not in that count.
>
> - **Case**: a checker runs the capability on a fixture subject at a known
>   commit, with one file the screening policy excludes whole, one source
>   file the declared policy retains as `redacted-span`, and a later commit
>   present in the clone.
> - **Observable**: the run record's commit, admitted list and exclusion
>   list; the site's statement of the commit and the exclusion counts.
> - **Oracle**: compare the recorded commit with `git rev-parse` of the
>   requested revision; compare each unredacted admitted path's digest with
>   an independent digest of that blob at that commit, and each
>   `redacted-span` admitted path's digest with an independent digest of its
>   line-preserving redacted bytes; confirm every excluded file is listed
>   with its complete raw blob digest and one of the three classes (and
>   matching detector ids and 1-based withheld line numbers for
>   `redacted-span`), that neither whole-excluded bytes nor withheld-line
>   bytes occur in any output file, and that the site's counts equal the
>   list's. Bounded: every admitted and excluded entry of one fixture.
> - **Oracle independence**: expected values come from git and from the
>   checker's own digests, never from the capability's output.
> - **Falsifier**: a recorded commit other than the requested one; content
>   from the later commit in an admitted digest, an excerpt or a payload the
>   capability built; an admitted digest that differs; a `redacted-span`
>   file admitted with raw bytes or missing its raw-body `excluded` entry,
>   detector ids or withheld line numbers; an excluded item missing from the
>   record, present by content or withheld-line content, classed outside the
>   three, or absent from the site's counts.

### PEX-REQ-002

At 0.2.12 (`d47ec4699`, `spec.md` lines 381–434):

> ### Requirement: PEX-REQ-002 — Secret screening covers everything sent, kept or rendered, and fails closed
>
> Group: Source preparation, screening and disclosure. Form:
> **prohibition**.
>
> **Required behavior.** Content that matches the secret-detection policy,
> or that the policy cannot classify, SHALL NOT be sent by the capability,
> kept in the run record or any other file the run writes, or rendered in
> the site. The policy is the one declared under SEC-5 in
> `.syzygy/governance/`: nothing in the subject, and no setting, recipe or
> session output, changes or relaxes it. Every run record SHALL name the
> policy's identity, whether or not anything was excluded. The prohibition
> covers source the capability reads, text and figures the author session
> hands back, coach output, and publication metadata such as titles, labels,
> file names and link text. An image is made only from content that already
> passed. A match in generated content withholds the whole item it is in,
> a file's body or its name; no span is redacted and no digest of a
> matched part is made. Where a withheld body was a page, a notice in that
> page's place says that screening withheld it; every other withheld item
> is listed in the site's contents, a withheld name by the marker that
> stands for it. The run record names each withheld item by its location,
> the whole item's content digest, its class and the identifiers of the
> detectors that matched, never the matched text. WHEN the policy
> is missing or unreadable, the run SHALL stop before reading source, with
> the stop reason *evidence or access blocked*.
>
> - **Case**: the scope is every file a run writes and every payload it
>   builds. The counterexample is one such file or payload holding content
>   the policy matches or cannot classify. A checker produces the case with
>   a fixture subject holding a planted match, with a fixture candidate
>   whose text and whose page title hold a planted match, with a stand-in
>   coach output holding a planted match, with a fixture subject that
>   carries a permissive policy file of its own beside a planted match, and
>   with the policy removed. The planted values are ones the policy declared
>   in `.syzygy/governance/` matches. The sweep is over every output file
>   and every captured payload of those runs.
> - **Observable**: the output files, the payloads at the network boundary,
>   the run record's policy identity, exclusion and withholding entries,
>   the notices and contents lines in the site, the stop reason.
> - **Oracle**: search every output file and captured payload for the
>   planted values; none may occur. Confirm each planted item is recorded as
>   excluded or withheld, by digest, and that each item withheld from
>   generated content is shown in the site: a notice in a withheld page's
>   place, a line of the contents for any other. Confirm the recorded
>   policy identity equals the checker's digest of the declared policy file.
>   Confirm the run without a policy read no source and recorded the stop
>   reason. Bounded by the files and payloads of five fixture runs.
> - **Oracle independence**: the planted values, the search and the policy
>   digest are the checker's; the capability's own screening report is not
>   consulted for the verdict.
> - **Falsifier**: a planted value in any output file or payload; a planted
>   item neither excluded nor withheld; a withheld item of generated content
>   the site does not show; a policy identity that is absent or differs from the declared
>   file's; a run that proceeds without a policy.

At 0.2.13 (`spec.md` lines 415–484):

> ### Requirement: PEX-REQ-002 — Secret screening covers everything sent, kept or rendered, and fails closed
>
> Group: Source preparation, screening and disclosure. Form:
> **prohibition**.
>
> **Required behavior.** Content that matches the secret-detection policy,
> or that the policy cannot classify, SHALL NOT be sent by the capability,
> kept in the run record or any other file the run writes, or rendered in
> the site. The policy is the one declared under SEC-5 in
> `.syzygy/governance/`: nothing in the subject, and no setting, recipe or
> session output, changes or relaxes it. Every run record SHALL name the
> policy's identity, whether or not anything was excluded. The prohibition
> covers source the capability reads, text and figures the author session
> hands back, coach output, and publication metadata such as titles, labels,
> file names and link text. An image is made only from content that already
> passed. For source files whose content class is listed in the declared
> policy's `publicSourceScope.secretRedaction.redactedClasses` (under
> `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`, `project-documentation`
> and `code-content`), the capability MAY retain the file as `redacted-span`
> (RFC5-17) by replacing every 1-based line touched by any detector match
> (overlapping matches included) plus `guardLines` lines before and after it
> with a fixed line-preserving marker; it SHALL fail closed to whole-file
> `excluded-artifact` on any match from `wholeArtifactDetectors`, any line
> matching `wholeArtifactLinePattern`, any substring in
> `wholeArtifactFragments`, any match that cannot be placed on lines, or any
> detector match or fault when re-screening the retained text (both with
> empty withheld lines and with the redaction marker). Denied paths,
> detector matches on file paths, NUL or non-UTF-8 bodies, unclassifiable
> files and classes outside `redactedClasses` remain withheld whole. A match
> in generated content (text and figures the author or repair session hands
> back, coach or escalation output, run-built files, and publication
> metadata such as titles, labels, file names and link text) ALWAYS
> withholds the whole item it is in, a file's body or its name; no span is
> redacted and no digest of a matched part is made. Where a withheld body was a page, a notice in that
> page's place says that screening withheld it; every other withheld item
> is listed in the site's contents, a withheld name by the marker that
> stands for it. The run record names each withheld item by its location,
> the whole item's content digest, its class and the identifiers of the
> detectors that matched, never the matched text. WHEN the policy
> is missing or unreadable, the run SHALL stop before reading source, with
> the stop reason *evidence or access blocked*.
>
> - **Case**: the scope is every file a run writes and every payload it
>   builds. The counterexample is one such file or payload holding content
>   the policy matches or cannot classify. A checker produces the case with
>   a fixture subject holding a planted match, with a fixture candidate
>   whose text and whose page title hold a planted match, with a stand-in
>   coach output holding a planted match, with a fixture subject that
>   carries a permissive policy file of its own beside a planted match, and
>   with the policy removed. The planted values are ones the policy declared
>   in `.syzygy/governance/` matches. The sweep is over every output file
>   and every captured payload of those runs.
> - **Observable**: the output files, the payloads at the network boundary,
>   the run record's policy identity, exclusion and withholding entries,
>   the notices and contents lines in the site, the stop reason.
> - **Oracle**: search every output file and captured payload for the
>   planted values; none may occur. Confirm each planted item is recorded as
>   excluded or withheld, by digest, and that each item withheld from
>   generated content is shown in the site: a notice in a withheld page's
>   place, a line of the contents for any other. Confirm the recorded
>   policy identity equals the checker's digest of the declared policy file.
>   Confirm the run without a policy read no source and recorded the stop
>   reason. Bounded by the files and payloads of five fixture runs.
> - **Oracle independence**: the planted values, the search and the policy
>   digest are the checker's; the capability's own screening report is not
>   consulted for the verdict.
> - **Falsifier**: a planted value in any output file or payload; a planted
>   item neither excluded nor withheld; a withheld item of generated content
>   the site does not show; a policy identity that is absent or differs from the declared
>   file's; a run that proceeds without a policy.

### PEX-REQ-020

At 0.2.12 (`d47ec4699`, `spec.md` lines 966–1010):

> ### Requirement: PEX-REQ-020 — Every evidence reference resolves at the pinned commit, and every quotation matches
>
> Group: Evidence routes and mechanical checks. Form: **event-response**.
>
> **Required behavior.** WHEN a candidate is checked, the capability SHALL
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
> SHALL be recorded as resolving or failing, with the reason when it fails.
> A reference to an excluded or unadmitted path fails; for an excluded path
> the reason is `excluded-content`. The route shown to the reader gives the
> path, the pinned commit, the line range and the cited text from the
> site's own files.
>
> - **Case**: a checker publishes a fixture candidate with one good
>   reference, one to a path absent at the pinned commit, one to an excluded
>   file, one past the end of a file, one whose quotation differs by a word,
>   and one whose quotation differs only in line wrapping.
> - **Observable**: each reference's recorded result and reason; the route
>   shown at each claim.
> - **Oracle**: for each reference the checker computes resolution and
>   quotation equality, by the rule above, from `git show` at the pinned
>   commit and the exclusion list; the recorded results equal the
>   checker's, six of six, and the excluded one carries the reason
>   `excluded-content`. The good reference's route shows the lines git
>   returns for that range. Bounded by every reference of one candidate.
> - **Oracle independence**: expected results come from git and the
>   checker's comparison, not from the capability's resolver.
> - **Falsifier**: a recorded result that differs from the checker's; a
>   failing reference with no reason; a route showing text other than the
>   source's at that range.

At 0.2.13 (`spec.md` lines 1016–1075):

> ### Requirement: PEX-REQ-020 — Every evidence reference resolves at the pinned commit, and every quotation matches
>
> Group: Evidence routes and mechanical checks. Form: **event-response**.
>
> **Required behavior.** WHEN a candidate is checked, the capability SHALL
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
> SHALL be recorded as resolving or failing, with the reason when it fails.
> A reference to an excluded or unadmitted path fails; for an excluded path
> the reason is `excluded-content`. For a source file admitted via
> `redacted-span`, a range `#Lstart-Lend` that overlaps any withheld 1-based
> line fails with `excluded-content` and is never shown in part or used to
> verify a quotation; a range covering only non-withheld lines resolves
> against the admitted redacted text, is re-screened by every declared
> detector before rendering (failing with `excluded-content` on any match or
> screening fault), and discloses the file's withheld line count on
> `evidence.html`. The route shown to the reader gives the
> path, the pinned commit, the line range and the cited text from the
> site's own files.
>
> - **Case**: a checker publishes a fixture candidate with one good
>   reference, one to a path absent at the pinned commit, one to an excluded
>   file, one past the end of a file, one whose quotation differs by a word,
>   one whose quotation differs only in line wrapping, one to non-withheld
>   lines of a `redacted-span` file, and one overlapping a withheld line of
>   that `redacted-span` file.
> - **Observable**: each reference's recorded result and reason; the route
>   shown at each claim and on `evidence.html`.
> - **Oracle**: for each reference the checker computes resolution and
>   quotation equality, by the rule above, from `git show` at the pinned
>   commit and the exclusion list (including `redacted-span` withheld lines);
>   the recorded results equal the checker's, every whole-excluded reference
>   and every `redacted-span` reference overlapping a withheld line carries
>   the reason `excluded-content` with no cited text shown, and a resolving
>   citation into a `redacted-span` file shows the non-withheld lines and
>   discloses the file's withheld line count on `evidence.html`. Bounded by
>   every reference of one candidate.
> - **Oracle independence**: expected results come from git and the
>   checker's comparison, not from the capability's resolver.
> - **Falsifier**: a recorded result that differs from the checker's; a
>   failing reference with no reason; a `redacted-span` citation overlapping
>   a withheld line that resolves or verifies a quotation; a resolving
>   `redacted-span` citation that fails to re-screen or omits the withheld
>   line count disclosure; a route showing text other than the source's at
>   that range.

### Unknown U-8

At 0.2.12 (`d47ec4699`, `spec.md` line 1942):

> | U-8 | Which declared policy file the capability screens with, and which declared file is the policy that classifies content into the seven classes of PEX-REQ-003. The files now under `.syzygy/governance/` are named for the archived dossier | The implementation task that recovers a detector names both files, and weakens nothing (SEC-5) |

At 0.2.13 (`spec.md` line 2007):

> | U-8 | Which declared policy file the capability screens with, and which declared file is the policy that classifies content into the seven classes of PEX-REQ-003. Settled at 0.2.0 by A-447 on `POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`, and updated at 0.2.13 (A-481, under `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11`) to the dedicated `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json` so PWB's pre-D10 act-bound policy stays untouched | Settled by A-481; any future policy change follows VIS-4 and SEC-5 |

### `CONTRACT-COVERAGE.md` RFC5-17 redacted-span row

At 0.2.12 (`d47ec4699`, `CONTRACT-COVERAGE.md` line 168):

> | RFC5-17 | A redacted span keeps the artifact, with a marker in place and the redaction counted | N/A — this version redacts no span: every item it does not admit, generated content included, is withheld whole, the clause's stricter class (PEX-REQ-001, PEX-REQ-002 as 0.2.7 settles them) | — |

At 0.2.13 (`CONTRACT-COVERAGE.md` line 173):

> | RFC5-17 | A redacted span keeps the artifact, with a marker in place and the redaction counted | covered | PEX-REQ-001, PEX-REQ-002, PEX-REQ-020 |

The head banner names 0.2.13, A-481 and the tag `polaris-explanation-v0.2.13`, says what 0.2.13 changes, names its
predecessor (0.2.12, A-478) and carries the earlier versions' notes.

## What explicitly does NOT change

- Every scenario. The counts stay at 24 of at most 24 requirements and 39 of at most 40 scenarios.
- All 8 secret detectors, denied path rules, `wholeArtifactDetectors`, `wholeArtifactLinePattern`,
  `wholeArtifactFragments`, `guardLines: 1`, and `contentClassification` rules.
- Whole-item withholding for all generated content (author, coach, repair, escalation outputs, titles, labels,
  filenames, link text, run-built files) and for source files outside `redactedClasses` (`governance-text`,
  indeterminate/unclassifiable, denied paths, path matches, NUL/non-UTF-8, symlinks, submodules, whole-artifact
  guards).
- `.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`, `PWB_SECRET_POLICY`,
  `scripts/build_act_ledger.py`, and `scripts/syzygy_gov/act_ledger.json` (0 bytes touched).
- `packages/polaris-explanation/recipe/` (Recipe v13, identity
  `a20c3c0b25be3dd24f2aeb45cf83502665dc4b71bc68f4cff14f1434bedc3628`, 0 bytes touched).
- `docs/polaris-explanation/DESIGN-PROFILE.md` (version 6), `CAPABILITY-COVERAGE.md` obligations (34 obligations: 31
  covered, 3 out of scope, 0 unresolved), every non-goal (NG-1 to NG-14), and every other Unknown and question.
- Doctrine (`governance/doctrine/`): 0 bytes edited.

## Warrant

- Owner Class-2 (secrets) ruling `OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11` (`.syzygy/governance/decisions/OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11.md`), answering `syzygy-08i9` option (c).
- VIS-4 as amended by D10 and CC-SPEC-10 (specification version 0.2.13 and dedicated policy pointer adopted by A-481).
- SEC-5 (fail-closed screening; zero detectors weakened) and RFC5-17 (`redacted-span` hash-not-body provenance and `excluded-content` citation failure).

## Evidence or decision basis

- `.syzygy/governance/decisions/OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11.md`: verbatim owner ruling on `syzygy-08i9`.
- `docs/evidence/syzygy-x0j4-44/requests-redaction-check-2026-12-11.json`: read-only verification against
  `psf/requests@76dfda3dbbe33933fa68700320ad889a3b97aa6a` confirming `psf/requests:src/requests/sessions.py`,
  `psf/requests:src/requests/adapters.py`, and `psf/requests:src/requests/auth.py` admit as `redacted-span` with 0 detector hits across all
  admitted bytes while all 7 `tests/certs/*.key`/`.pem` files remain whole `excluded-artifact`.
- `docs/evidence/syzygy-x0j4-44/tools/run_mutants.py` and `docs/evidence/syzygy-x0j4-44/mutants-2026-12-11.json`:
  rule-6 mutation record covering every new predicate in core screening, source preparation, evidence resolution, and
  policy parsing, bound to the code commit SHA and subject file digests.
- `docs/evidence/syzygy-x0j4-44/secret-scan-2026-12-11.json`: dual-method 8-detector secret scan across all files under
  `docs/evidence/syzygy-x0j4-44/` (0 hits).

## Terms introduced / retired

None. `redacted-span` is already one of RFC5-17's three closed exclusion classes in `vocabulary.ts` and PEX-REQ-001.

## Downstream impact

**Method.** Two sweeps over all 13,323 tracked paths in this change's worktree (before adding this file and
`docs/evidence/syzygy-x0j4-44/`), read with this change's edits, for the fixed literals `polaris-explanation 0.2.12`,
`` `polaris-explanation` 0.2.12 ``, `version 0.2.12`, `A-478`, `redacted-span`,
`POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json`, `DECLARED_POLICY_FILE`, and `U-8` (case-sensitive):
`git grep -l -I -F` found 219 files and a Python raw-bytes read of every tracked non-binary file found the same 219
files (0 differences). 116 are under `docs/evidence/` or `docs/reviews/` (historical records, not edited), 34 are
archived Polaris v1 files under `openspec/changes/archive/polaris-v1/` (binding nothing, not edited), and 37 are
historical governance, archived dossier, or PWB files (including `POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`,
`packages/three-surface-poc-core/src/content-classification.{ts,test.ts}`, and `scripts/build_public_source_screening_scope_v{4,8}.py`,
deliberately untouched). The remaining 32 tracked files (plus the 2 new governance files and regenerated `GOVERNING-DEPENDENCIES.md` / `design.md`):

| Dependent | Disposition |
|---|---|
| `.syzygy/governance/decisions/OWNER-RULING-POLARIS-SPAN-REDACTION-2026-12-11.md` | Added here; records owner Class-2 SEC-5 ruling |
| `.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json` | Added here; dedicated declared policy for `polaris-explanation` 0.2.13 |
| `spec.md` (head banner, PEX-REQ-001, PEX-REQ-002, PEX-REQ-020, U-8) | Changed here |
| `CONTRACT-COVERAGE.md` (banner, RFC5-17 redacted-span row, counts 45/7) | Changed here |
| `GOVERNING-DEPENDENCIES.md` (spec digest) | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`) |
| `CAPABILITY-COVERAGE.md`, `design.md`, `tasks.md` | Updated to 0.2.13 (task 1.21 recorded; no capability obligations changed) |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.13 and A-481 |
| `AGENT-ADOPTIONS.md` | Row A-481 added; earlier rows (including A-447, A-478) are history |
| `packages/polaris-explanation/src/{vocabulary,source-preparation,screening,evidence,shell-pages,publication,index}.ts` | Implemented fail-closed line-preserving `redacted-span` screening, `admittedBytes`/`withheldLines` plumbing, `source.html` listing, and `evidence.ts`/`evidence.html` withheld-line rejection, re-screen, and count disclosure |
| `apps/syzygy/src/explain/{screening-policy,command}.ts` | Pointed `DECLARED_POLICY_FILE` to `POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json`, implemented overlapping `findSpans` and strict `secretRedaction` validation, and wired `prepared.admittedBytes`, `withheldLines`, and `screenText` into `AdmittedSource` |
| `packages/polaris-explanation/src/{core,screening,evidence,publication}.test.ts` and `apps/syzygy/src/explain/{screening-policy,command,command-run,pex-req-001,pex-req-002,pex-req-003,pex-req-020,working-directory}.test.ts`, `sessions.testkit.ts` | Updated and expanded for 0.2.13 `redacted-span` behavior, fail-closed guards, and whole-artifact / generated-content invariants |
| `FUNNEL-SUMMARY.md`, `SEMANTIC-DELTA-0.2.7.md`, `SEMANTIC-DELTA-0.2.12.md` | Historical funnel/delta records; not edited |

## Migration / supersession plan

The owner ruling record, dedicated declared policy, specification 0.2.13, implementation, tests, `psf/requests@76dfda3d`
verification record, rule-6 mutant record, dual secret scan, and adoption row A-481 land in one change, the merge of
the `syzygy-x0j4.44` PR. 0.2.12 stays reachable at its tag `polaris-explanation-v0.2.12`. PWB's pre-D10 digest-bound
policy and Recipe v13 remain byte-identical. Unblocks the follow-on paired-draft round ordered by the owner in the same
2026-12-11 ruling.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
