# Semantic delta 0.2.10 — the author reads the pinned commit unscreened

**Artifact(s):**         `openspec/changes/polaris-explanation-rewrite/specs/polaris-explanation/spec.md`
**Stable IDs affected:**  PEX-REQ-003 (its required behavior, case, oracle and falsifier); PEX-REQ-004 (its second paragraph); PEX-REQ-005 (one sentence); PEX-REQ-051 (one row of its stop table); O-4; the "Sessions" reader note; U-7; Q-1 and the questions preamble. No scenario is added, retired or changed.
**Change class:**         Normative. An author attempt is given a read-only, unscreened view of the pinned commit's tracked files, which 0.2.9 gave no session. The class is a reviewable claim.
**Author:**               the agent session for syzygy-x0j4.10
**Date:**                 2026-12-09

Adopted by agent adoption A-475 (`.syzygy/governance/decisions/AGENT-ADOPTIONS.md`). The lead creates the tag
`polaris-explanation-v0.2.10` on the merge commit on main. Predecessor: 0.2.9, adopted by A-474, tag
`polaris-explanation-v0.2.9` (`SEMANTIC-DELTA-0.2.9.md`). This change was drafted on 0.2.8 (A-472) and re-based on
0.2.9 when main moved to `a20bd16f9`; 0.2.9 changed U-4 alone, which no clause below touches. This change neither
touches nor restates what 0.2.9 and 0.2.8 changed (U-4, and the "Design profile" note). Every quotation under "Current
meaning and proposed meaning" is taken by script from the 0.2.9 bytes at `a20bd16f9` and from this change's bytes,
never transcribed.

## The decision

The owner ruled on 2026-12-08 that an author session of this capability may read a subject's source unscreened, and
that what it reads may reach the declared provider (`OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`). The ruling
does not say the capability must use that; it leaves the choice to an agent adoption, to be weighed with the owner's
stated trade-off. The owner's words, quoted exactly:

> "I'm not so fussed about data controls; care a lot more about being able to build a functional and usable platform"

This change uses the ruling. Unless the operator passes `--admitted-only`, every author attempt, the first and each
repair, reads the pinned commit's tracked files unscreened, as well as the admitted set. The reason is the first real
run. On psf/requests at `76dfda3d` the admitted set held 50 of 130 tracked files. It kept out the Session, transport
and authentication modules, so the run could not explain how a request is sent. Its mechanism was chosen as request
preparation for that reason. The fresh assessment found the explanation worse for it in six places, each quoted by line
("Evidence or decision basis" below). Of the assessment's seven "cannot tell" judgements, five give the admitted set
as their reason, and so does one of its four "does not support" judgements.

The view is narrower than doctrine's exception allows. That is an agent's choice, and it weakens nothing:

- The view holds the pinned commit's tracked files, and nothing else of the clone: no git directory, no untracked,
  ignored or changed file. D11 accepts all of those reaching the provider.
- It is refused when the pinned tree holds a symbolic link. A tracked link would let the author read files of the host
  outside the subject, which D11 does not cover.
- The coach and the escalation never have it. D11 "covers no other session or feature".
- The command writes nothing of the view into a file and builds no payload from it. Only the session's own tool reads
  it, so PEX-REQ-002's prohibition on what the run keeps, sends or renders is unchanged.

## Current meaning and proposed meaning

PEX-REQ-003, the paragraph on what a session receives, at 0.2.9:

> A session receives repository content only as a working directory the
> capability builds, which holds nothing of the subject but content that
> passed this check. Giving a session attempt its working directory is one
> send, to the provider that session runs on, recorded as above with the
> classes of everything in the directory; no session attempt starts without
> that record. This is true of the author session, the coach and the
> escalation alike, and this specification defines no other route by which
> a session started on a provider reads the subject. Whether an author
> session may ever read the clone unscreened is decided by doctrine (SEC-5
> and its D11 exception) and by the owner, not by this specification (Q-1);
> a run whose recorded configuration has such a read is bound by
> PEX-REQ-004.

At 0.2.10:

> A session receives repository content only as a working directory the
> capability builds, which holds nothing of the subject but content that
> passed this check, and, for an author attempt, the author's view below.
> Giving a session attempt its working directory is one send, to the
> provider that session runs on, recorded as above with the classes of
> everything in the directory; no session attempt starts without that
> record. This is true of the author session, the coach and the escalation
> alike, and this specification defines no other route by which a session
> started on a provider reads the subject.
>
> The *author's view* is the unscreened read that doctrine's D11 exception
> allows, and that the owner ruled this capability's author session may
> have (Q-1; `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08` in
> `.syzygy/governance/decisions/`). Unless the operator asks for the admitted set only, every
> author attempt, the first and each repair, SHALL also be given,
> read-only inside its working directory, the subject's tracked files
> exactly as they are at the pinned commit, and nothing else of the clone:
> no git directory, and no untracked, ignored or changed file. The run
> record SHALL say for every run whether the author was given the view,
> and PEX-REQ-004 binds the disclosure of every run that gives it. The
> send record of an attempt given the view says that it carries the view,
> whose content classes are not determined, and the attempt goes only to
> a provider declared for the run. The capability writes nothing of the
> view into any file and puts nothing of it into a payload it builds; the
> session's own tool reads it. The view is given only when the clone's
> working tree is the pinned commit with no file changed, untracked or
> ignored, and the pinned tree holds no symbolic link. This is checked
> before and after each author attempt: a failed check stops the run
> *evidence or access blocked*, before that attempt's send or, after it,
> with nothing of that attempt taken in. The coach and the escalation are
> never given the view. What the author returns is screened like any other
> generated content (PEX-REQ-002), and a reference into a file outside the
> admitted set still fails (PEX-REQ-020).

PEX-REQ-003, the sentence on undetermined classes, at 0.2.9:

> transmitted to any other destination, and nothing SHALL be transmitted
> whose content class cannot be determined. Every transmission the

At 0.2.10:

> transmitted to any other destination, and, but for the author's view
> below, nothing SHALL be transmitted whose content class cannot be
> determined. Every transmission the

PEX-REQ-003's case, at 0.2.9:

> - **Case**: the scope is every network transmission by the run's
>   processes. The counterexample is one transmission carrying subject
>   content to an undeclared destination, or one not recorded. A checker
>   runs a fixture with one declared provider and observes the network
>   boundary; a second fixture names a destination the run did not
>   declare; a third holds a file the classification policy cannot place
>   in one content class, with a marker string in it, and an excluded file
>   with a second marker; a fourth withdraws its only provider after the
>   first send.

At 0.2.10:

> - **Case**: the scope is every network transmission by the run's
>   processes. The counterexample is one transmission carrying subject
>   content to an undeclared destination, or one not recorded. A checker
>   runs a fixture with one declared provider and observes the network
>   boundary; a second fixture names a destination the run did not
>   declare; a third holds a file the classification policy cannot place
>   in one content class, with a marker string in it, and an excluded file
>   with a second marker; a fourth withdraws its only provider after the
>   first send; a fifth gives its author the view on a clone that holds
>   one untracked file.

PEX-REQ-003's oracle, at 0.2.9:

> - **Oracle**: every destination observed is a declared provider; every
>   session attempt the checker's stand-ins saw start has exactly one send
>   record, made before it started, and each record names a class from the
>   seven and a session attempt; the undeclared destination received
>   nothing; every file in every working directory is either a file of the
>   admitted set, equal to it by digest, or one the capability built; the
>   third fixture's two markers occur in no working directory and in no
>   captured payload; in the fourth, the withdrawal is recorded with its
>   instant, no transmission and no session attempt follows it, and the
>   stop reason is *evidence or access blocked*; the site names the
>   declared provider. Bounded by four runs' transmissions and working
>   directories.

At 0.2.10:

> - **Oracle**: every destination observed is a declared provider; every
>   session attempt the checker's stand-ins saw start has exactly one send
>   record, made before it started, and each record names a class from the
>   seven, a session attempt and whether it carries the author's view; the
>   undeclared destination received nothing; every file in every working
>   directory is either a file of the admitted set, equal to it by digest,
>   one the capability built, or, in an author attempt's view, a tracked
>   file equal by digest to its blob at the pinned commit, with no git
>   directory in the view and no view in a coach's or the escalation's
>   directory; the third fixture's two markers occur in no payload the
>   capability built and, outside an author's view, in no working directory;
>   in the fourth, the withdrawal is recorded with its instant, no
>   transmission and no session attempt follows it, and the stop reason is
>   *evidence or access blocked*; in the fifth, no session attempt starts,
>   nothing is sent and the stop reason is *evidence or access blocked*; the
>   site names the declared provider. Bounded by five runs' transmissions
>   and working directories.

PEX-REQ-003's falsifier, at 0.2.9:

>   or a started session attempt with no record; a record holding payload
>   content or a class outside the seven; a send after a withdrawal, or a
>   withdrawal with no recorded instant; a working directory or payload
>   holding subject content that did not pass the check; a site that names
>   no provider.

At 0.2.10:

>   or a started session attempt with no record; a record holding payload
>   content or a class outside the seven; a send after a withdrawal, or a
>   withdrawal with no recorded instant; a payload the capability built, or
>   a working directory outside an author's view, holding subject content
>   that did not pass the check; a view holding a file that differs from
>   the pinned commit, a git directory, or an untracked file, or given to a
>   coach or an escalation; a site that names no provider.

PEX-REQ-004, its second paragraph, at 0.2.9:

> This requirement binds the disclosure. It grants no read, and it does not
> say that such a read is permitted: that is decided by doctrine (SEC-5 and
> its D11 exception) and by the owner (Q-1). A run whose configuration gives
> no session that access satisfies this requirement by recording that it
> gave none. PEX-REQ-003 defines no route by which a session started on a
> provider has that access, so the configured fixtures below use a
> stand-in author.

At 0.2.10:

> This requirement binds the disclosure. It grants no read: the read is
> PEX-REQ-003's author's view, which doctrine's D11 exception allows and
> the owner's answer to Q-1 extends to this capability's author. The
> statement keeps doctrine's words although the view is narrower than the
> raw clone. A run whose configuration gives no session that access
> satisfies this requirement by recording that it gave none. The
> configuration, not what the session did, decides the statement, so the
> configured fixtures below may use a stand-in author.

PEX-REQ-005, its namespace sentence, at 0.2.9:

> Every process of a session tool SHALL run in a namespace in which every
> path is read-only but the session's working directory and its temporary
> directory, so the bookkeeping the tool would keep under the operator's
> home directory is refused, not written; the run record names the

At 0.2.10:

> Every process of a session tool SHALL run in a namespace in which every
> path is read-only but the session's working directory and its temporary
> directory, and the author's view inside that working directory is
> read-only too, so the bookkeeping the tool would keep under the operator's

PEX-REQ-051's stop table, the *evidence or access blocked* row, at 0.2.9:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in); the session tool reported that its login was not accepted or could not be renewed; the session tool is at a version, or would be started with options or in a namespace, whose confinement was not proven; or the namespace a session runs in could not be set up, or its check found a write outside the session's directories not refused (PEX-REQ-005) |

At 0.2.10:

> | *evidence or access blocked* | The run could not go on for want of an input: the screening policy, the subject or the pinned commit could not be read; no declared provider remained; a provider refused or could not be reached; a candidate was published and the run had no coach to assess it (no session launcher for the coach, and no coach result handed in); the session tool reported that its login was not accepted or could not be renewed; the session tool is at a version, or would be started with options or in a namespace, whose confinement was not proven; the namespace a session runs in could not be set up, or its check found a write outside the session's directories not refused (PEX-REQ-005); or, before or after an author attempt given the author's view, the clone's working tree was not the pinned commit with no file changed, untracked or ignored, or the pinned tree held a symbolic link (PEX-REQ-003) |

Scope, O-4, at 0.2.9:

> | O-4 | Send repository content only to a provider declared for the run, give a session only content that passed that check, and record each send |

At 0.2.10:

> | O-4 | Send repository content only to a provider declared for the run, give a session only content that passed that check, but for an author attempt's read-only view of the pinned commit, and record each send |

The "Sessions" reader note, its sentence on where a session reads, at 0.2.9:

>   reads the subject only from the *working directory* the capability
>   builds for it (PEX-REQ-003). A *session attempt* is one start of a

At 0.2.10:

>   reads the subject only from the *working directory* the capability
>   builds for it; an author attempt's working directory also holds the
>   *author's view*, the pinned commit's tracked files, read-only and
>   unscreened (PEX-REQ-003). A *session attempt* is one start of a

U-7, at 0.2.9:

> | U-7 | Whether a page could paraphrase an excluded file under a configuration this version does not define. As specified, a session reads only its working directory, which holds no excluded content (PEX-REQ-003), so nothing derived from one can reach a page. If a later version configures an unscreened read, no check here would see a paraphrase | The owner's answer to Q-1, then a specification change that adds the check or accepts the residual |

At 0.2.10:

> | U-7 | Whether a page paraphrases a file outside the admitted set. The author's view (PEX-REQ-003) holds the excluded files, so something derived from one can reach a page. Every page is screened as before (PEX-REQ-002), which withholds what the policy matches, a quotation from an excluded file included; no check here sees a paraphrase the policy does not match. A secret restated in a page in any form still breaks PEX-REQ-002 and SEC-5: this residual is stated, not accepted | A check that compares each page with the excluded items it may derive from without keeping them, then a specification change; accepting the residual instead is the owner's (SEC-5) |

The questions preamble, at 0.2.9:

> Recorded under CC-SPEC-6. Q-1 is the owner's and the owner has answered
> it; no requirement settles it, and this version, which gives no session
> the unscreened clone (PEX-REQ-003), does not use the answer. Q-2 and Q-3 are agents' readings and are settled in this

At 0.2.10:

> Recorded under CC-SPEC-6. Q-1 is the owner's and the owner has answered
> it; no requirement settles it, and since 0.2.10 PEX-REQ-003 uses the
> answer to give an author attempt the author's view. Q-2 and Q-3 are agents' readings and are settled in this

Q-1, at 0.2.9:

> | Q-1 | Whether the D11 exception, written for "the authoring session of a Polaris dossier run", covers this capability's author session | The owner (secrets class). Answered yes on 2026-12-08: `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08` | PEX-REQ-004 binds the disclosure wherever such a read occurs and grants no read. PEX-REQ-003 gives no other session access to the clone and says who decides. Every requirement is met by a run in which no session reads the unscreened clone, and this version specifies no other kind for a session started on a provider, whether the subject is public or not |

At 0.2.10:

> | Q-1 | Whether the D11 exception, written for "the authoring session of a Polaris dossier run", covers this capability's author session | The owner (secrets class). Answered yes on 2026-12-08: `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08` | The answer is the owner's, not a requirement's. PEX-REQ-003 uses it, since 0.2.10, for the author's view only: an author attempt reads the pinned commit's tracked files unscreened, and the coach and the escalation never do (D11 covers no other session). PEX-REQ-004 binds the disclosure. Giving the view is an agent adoption the owner may veto; a run with the admitted set only still meets every requirement |

The head banner names 0.2.10, A-475 and the tag, says what 0.2.10 changes, names its predecessor and carries the earlier
versions' notes.

## What explicitly does NOT change

- Every scenario. The counts stay at 24 requirements and 39 scenarios, against a ceiling of 40.
- PEX-REQ-002 in every word: the detectors and the declared policy; the screening of everything the author returns,
  coach output and publication metadata; whole-item withholding. A quotation the author takes from a file outside the
  admitted set is generated content, and is screened and withheld like any other.
- PEX-REQ-020 in every word. A reference into a file outside the admitted set still fails, with the reason
  `excluded-content`, and is shown failed at its claim. The author's view changes what the author understands, not what
  a reader can check.
- PEX-REQ-004's statement, which keeps doctrine's words ("read the raw clone unscreened") although the view is
  narrower. Changing the disclosure is the owner's (NG-9, Q-4).
- PEX-REQ-005's other obligations: nothing of the subject is run, and no instruction asks for that; nothing is written
  into a repository; the output directory's refusals.
- PEX-REQ-001: the view is the pinned commit, checked before and after each author attempt.
- Every non-goal; NG-9 still holds, since nothing new leaves the machine (the declared provider is the only
  destination, and D11 already names this read).
- What 0.2.9 (A-474) and 0.2.8 (A-472) changed: U-4, and the "Design profile" note.

## One contract row

RFC6-27, "Excluded is a rendered state", says in full: "Content excluded by the secret-detection policy renders as
*excluded* with a count, never as absent (SEC-5; unclassifiable fails closed). Nothing derived from excluded content
appears in any surface, drawer, or endpoint — a secret in a query answer is a trust-floor violation, identical in
gravity to one in a tooltip." Its first sentence is unchanged here: excluded files still render as excluded, with a
count (PEX-REQ-002, PEX-REQ-020). Its second sentence is the limb this change touches. Review R2 did not uphold reading
that limb as N/A for this capability. Since 0.2.0 it has been a covered row: a session reads only a working directory
that holds none. That stays true for the coach, the escalation
and an author under `--admitted-only`. It is not true for an author given the view. An account of what an excluded
file does is derived from it, and saying what those files do is the point of the view. So the row is split.

The second row is N/A for an author given the view, adopted by A-475 and flagged for review. Doctrine outranks the
contract. SEC-5 bars a secret being indexed, rendered or sent; it does not bar derived content. D11's exception
expects the authoring session to write back what it read raw, and binds that write-back as SEC-5 does: "a secret
reproduced there breaks the trust floor". PEX-REQ-002 enforces that, unchanged, on every page the author returns. A
paraphrase the policy does not match is U-7's residual, stated and not accepted. Anyone who reads this row as
weakening SEC-5 ("lets a secret be … rendered") should take it to the owner; the decision then falls back to
`--admitted-only` until the owner answers.

## What stays the owner's

- syzygy-08i9 decides whether the detectors admit more of a subject's own code. Its options are to narrow
  credential-assignment to a literal right-hand side, or to redact spans rather than withhold whole items. Either
  would let references into sessions.py, adapters.py and auth.py resolve and be excerpted. This change makes them
  readable by the author, never citable or renderable. The two are independent: after this change the account of those
  mechanisms can be right, and their evidence routes still fail until 08i9 is answered. 08i9 also bears on the output
  side. An author who quotes or restates credential-handling code is screened by the same detector, which can withhold
  a whole page. `author.md` tells the author to quote only `source/`, which narrows that risk without removing it.
- U-7's residual: no check sees a paraphrase the policy does not match. This change states it and does not accept it.
- On psf/requests, seven test private keys and certificates under `tests/certs/` are tracked files:
  `tests/certs/expired/ca/ca-private.key`, `tests/certs/expired/server/server.key`,
  `tests/certs/expired/server/server.pem`, `tests/certs/mtls/client/client.key`, `tests/certs/mtls/client/client.pem`,
  `tests/certs/valid/server/server.key` and `tests/certs/valid/server/server.pem`. Under this configuration they reach
  the declared provider. D11's sentence covers that, as extended to this author by the ruling: "The owner accepts that a
  secret in the clone (tracked, untracked or ignored files, and git metadata alike) may reach the provider this way".
  It is named here so that the owner sees it, not as a new question.

## Warrant

VIS-4 as amended by D10 (a specification version is an agent adoption) and CC-SPEC-10. SEC-2 and SEC-5 with the D11
exception, and `OWNER-RULING-POLARIS-AUTHOR-RAW-READ-2026-12-08`, which answers Q-1 and leaves the use of the answer
to an agent adoption ("Whether a version does so is an agent adoption, now permitted"). The ruling's "What it does not
decide" is kept clause by clause. The ruling is cited by identifier in PEX-REQ-003's text, not in a `warrants` block:
the PWB-REQ-014 authority sweep (`apps/three-surface-poc/src/polaris-authority-sweep.test.ts`) admits a Polaris-named
`decisions` entry only as `POLARIS-DIR-*`, and widening that is a test change this package does not make. SEC-5 is not withdrawn for what is kept, rendered or published (PEX-REQ-002
unchanged). The disclosure stays (PEX-REQ-004). No provider is added (PEX-REQ-003, the declared provider only). The
read is permitted, never required (`--admitted-only`).

## Evidence or decision basis

- `docs/evidence/syzygy-x0j4-10/m1f-admitted-set-cost-2026-12-09.json`, built by
  `docs/evidence/syzygy-x0j4-10/tools/admitted_set_cost.py` from the M1-F run record
  (`docs/evidence/syzygy-x0j4/m1f/real-2026-12-08/output/run-record.json`), the phase-1 stand-in record and the
  retained assessment `docs/evidence/syzygy-x0j4/m1f/assessment-2026-12-08/M1F-ASSESSMENT-RAW.md`. Each input is
  named by sha256. [Observed]:
  - 130 tracked, 50 admitted (32 `code-content`, 18 `project-documentation`), 80 excluded.
  - `excluded-artifact`, 14:
    - three library modules (sessions.py, adapters.py, auth.py, by `credential-assignment`);
    - two test modules;
    - two documentation files (by `credential-bearing-url`);
    - seven test keys and certificates.
  - `unclassifiable-excluded`, 66:
    - 20 more test TLS files;
    - 11 build, packaging and tool configuration files;
    - 10 GitHub community files;
    - 9 CI and bot configuration files;
    - 8 documentation theme and build files;
    - 7 images;
    - `py.typed`.
  - The grouping into kinds is the tool's `kindRules`, printed in the record.
  - The six places worse for it, each a quoted line of the assessment: lines 47, 48, 86, 90, 123 and 136.
- `docs/evidence/syzygy-x0j4/m1f/real-record-2026-12-08.json`, `target.why`: the mechanism was chosen after phase 1
  because the policy withholds the transport files.
- `docs/evidence/syzygy-x0j4-36/` and `docs/evidence/syzygy-x0j4-28/`: the namespace and its proofs, which task 1.19
  extends with the author's namespace (`design.md`, "The author's view").
- `docs/evidence/syzygy-x0j4-10/confinement-2026-12-09/<version>/CONFINEMENT-RECORD.json`, for 2.1.339 and 2.1.340:
  each version re-proven in the author's namespace by `reprove_session_tool.py --view`, with the four predicates it adds.
- `docs/evidence/syzygy-x0j4-10/mutants-2026-12-09.json`, `mutants-2026-12-09-s3.json`, `mutants-2026-12-10-merged.json` and `mutants-2026-12-10-review.json`: the rule-6 records for task 1.19's code, including the repair loop's author's view after merging #1239 (A-469) and the PR #1238 review corrections.

## Terms introduced / retired

Introduced: *author's view* (PEX-REQ-003; the "Sessions" note). Retired: none.

## Downstream impact

**Method.** Two sweeps over the 12,816 paths tracked in this change's worktree at `c2e91d3b8` (main at `a20bd16f9` merged), read with this change's edits, for the literals `unscreened clone`, `raw clone`, `Q-1`, `OWNER-RULING-POLARIS-AUTHOR-RAW-READ`, `gives no session`, `no session is given`, `polaris-explanation 0.2.9`, `` `polaris-explanation` 0.2.9 ``, `version 0.2.9`, `A-474` and `RFC6-27` (case-sensitive, fixed strings). `git grep -l -I -F` found 258 files and a Python read of each tracked file testing `in` found 260. The two it adds are binaries that `-I` skips, `docs/evidence/syzygy-bpyt-43/execution/attempt-and-driver-raw.json.gz` and `docs/evidence/syzygy-bpyt-73/raw/proof-objects.tar.gz`. 119 hits are under `docs/evidence/` and `docs/reviews/`, and are records, not edited. (The same sweep with the 0.2.8 literals and `A-472`, at `10843e098` before the re-base, found 244 and 246.) Of the rest, the following do not depend on this change; each was read path by path:

- the archived Polaris v1 tree;
- the doctrine and its restatements of D11 (`security.md`, the craft policy `security-and-secrets.md`, `docs/BOUNDARY-REGISTER.md` and its inputs, the decision log, the owner's answers);
- RFC 0005 and RFC 0006 themselves and their candidate, history and matrix copies;
- other capabilities' coverage files that cite RFC6-27;
- `Q-1` as another package's question number.

The dependents are in the table.

| Dependent | Disposition |
|---|---|
| `spec.md` (the clauses above; the head banner) | Changed here |
| `GOVERNING-DEPENDENCIES.md` | Regenerated (`scripts/build_polaris_explanation_spec_dependencies.py`): the spec digest; no warrant changes |
| `CAPABILITY-COVERAGE.md` (O-4's row; version banner) | O-4 restated to match; the banner names 0.2.10 |
| `CONTRACT-COVERAGE.md` (RFC6-27's derived-content row; banner and N/A count) | Split in two ("One contract row", above); the banner names 0.2.10 |
| `design.md` | "The command" (`--admitted-only`, the view by default), "The sessions" (working directory, source, send record, stand-in rows), a new "The author's view" paragraph, "Open, and whose it is"; head names 0.2.10 |
| `tasks.md` | 0.6 and 1.4 marked stale at the sentence; task 1.19 added (the implementation; M3-C waits for it); head names 0.2.10 |
| `proposal.md`, `FUNNEL-SUMMARY.md` | The sentences that said no session reads the clone are marked at the sentence, dated, not rewritten |
| `AGENTS.md`, `PROJECT-STATUS.md` | Name 0.2.10 and A-475 |
| `AGENT-ADOPTIONS.md` | Row A-475; earlier rows are history |
| `packages/polaris-explanation/src/disclosure.ts`, `run-record.ts`, `apps/syzygy/src/explain/command.ts`, `live-steps.test.ts` | Comments and a refusal that said no input gives a real session the clone; changed by task 1.19, in this change |
| `publication.test.ts`, `screening.test.ts`, `pex-req-004.test.ts` | Fixtures of the "gave none" statement, which a run under `--admitted-only` still records; unchanged |
| The code of task 1.19 (`apps/syzygy/src/explain/`: `git-source.ts`, `session-runner.ts`, `loop-step.ts`, `egress.ts`, `command.ts`; `packages/polaris-explanation/`: `egress.ts`, `session.ts`, `rounds.ts`, `working-directory.ts`, the recipe at version 11) | Added in this change |
| `SEMANTIC-DELTA-0.2.1.md` to `SEMANTIC-DELTA-0.2.9.md`, the M1-F evidence, `docs/reviews/` | History, not edited |

## Migration / supersession plan

The specification, design, implementation and adoption land in one change, the merge of the syzygy-x0j4.10 PR. 0.2.9
stays reachable at its tag. No digest-bound artifact is touched. Task 1.19 is the implementation, in the same change:
the bind, the clone checks, `--admitted-only`, the send record's flag, recipe version 11, the author's namespace proven
for 2.1.339 and 2.1.340, and the fifth fixture. A repair attempt is an author attempt and is given the view the same
way: `loop-step.ts` calls the same clone check before and after every
live repair attempt unless `--admitted-only` is passed, hands `subject/`
in the repair hand-over (`rounds.ts`), and `command.ts` discloses
`authorReadsUnscreenedClone` whenever a live author or live repair can
run without `--admitted-only`. Milestone 3's paired run
(M3-C, syzygy-x0j4.6.3) measures the configuration that ships, so it follows this change.

## Review

**Required class:**  one independent review (CC-REV-4 as amended 2026-11-21), gating nothing.
**Reviewer:**        to be named on the PR.
**Verdict:**         pending.
