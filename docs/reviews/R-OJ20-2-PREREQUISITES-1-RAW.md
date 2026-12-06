# Fresh-context review — Trajectory prerequisites delta and the materialize→commission rename (syzygy-oj20.2)
Reviewed commit: c82c03044db046dd310c3771642e64e4b4d59ed5
Verdict: REVISE
Findings: 12

Base: `git merge-base origin/main c82c03044` = `07d63d1b81af5d24f7858d83aa2dc92b0dbe662d`. The branch has two commits: `bba697a2e` (contracts, delta, regenerated views) and `c82c03044` (rows A-394..A-398, plus a one-line edit to the delta). Doctrine is unchanged in the diff [Observed: `git diff --stat 07d63d1b8 HEAD -- .syzygy/governance/doctrine` is empty].

## What holds (no finding)

- **Criterion 2.** [Observed] `diff -rq rfcs candidates/rfcs` prints only `Only in candidates/rfcs: RFC-0010` and `RFC-0011`. RFC 0001 to 0009 are byte-identical.
- **Criterion 1, the rename itself.** [Observed] A porcelain word-diff over the installed `rfcs/` plus candidate RFC 0010 contains only these kinds of token pair: materialization→commission (81/79 plus 12 capitalised), materialized→commissioned (17), queued-for-/queued_for_ (7/4), pre-/post-/re- prefixed forms, `materializes`→`commissions` (5 relation uses), `materialization-record(s)`→`commission-record(s)`, un-→uncommissioned, and the history-path swaps. The rest of the residue is the decision text (RFC1-28 sentence, q2, q4, §7, P-31). States, relations, the one-way door, the pinned revision and the orphan/Unknown-provenance split are unchanged apart from the word. The one ordinary-sense use (RFC 0007 violation 7, "A drafting queue materializes under") now reads "is stored under", which is correct. I found no worker-sense (doctrine-sense) use in the contracts at base: every base use names Syzygy's record act, its terminal state, or the RFC1-25 relation [Observed: the 164 base matches enumerated by the Python `re` sweep below]. After the change: [Observed] 4 matches in each tree (installed and mirror), all the protected module path `identity-authority-materialization`. Two methods: Python `re.finditer(r'materializ\w*', re.I)` over `git ls-tree -z` blobs, and `git grep -i`.
- **P-31 marker.** [Observed] SURFACE-DECISION-RECORD.md: "**SDR-34** (P-31): the merged-but-unreconciled Unknown reason ratifies the drafted `RFC2-19(a)` exemption as written … the closed twelve-reason list (decision `A5`) stays closed at twelve". The new marker (`RFC-0002/reconciliation-chain.md:279`) matches it.
- **q2.** [Observed] `RFC-0001-project-graph-identity-state-planes.md:773-775`: "The queued-for-commission stage RFC8-7 renders is a recorded work-plane fact on this approved Proposal under `.syzygy/work/**`, not a further kernel lifecycle state; RFC1-31's state names stand." This agrees with RFC3-19 ("`.syzygy/work/**` owns approved execution intent before commission") and with module 1's state diagram ("recorded queue act in .syzygy/work/**"). R1 is closed.
- **History spans.** [Observed] `.syzygy/governance/contracts/candidates/history/RFC-000N-history.md` exist for N = 1..10, so the root-relative spans resolve from both copies.
- **Rows.** [Observed] All five rows name `bba697a2e6bccd2994e06d1f0dd03f08d9e7b404`, which is the commit that lands the contract bytes. They are labelled agent adoptions. A-393 is absent on this branch but exists on `syzygy-oj20.1` (commit `31fb5bed6`), so the gap is a reservation, not a skip. See finding 9 for the revert command.
- [Observed] `python3 scripts/check_governance.py` on the worktree reports "22 OK, 17 WARN, 0 FAIL (39 checks)".

## Findings

1. **blocking. Module 1 §7 still sends the `work/` schemas to RFC 0003, so the circle R4/C2 names is not closed. It now gives two answers.**
   - The bytes:
     - `.syzygy/governance/contracts/rfcs/RFC-0008/identity-authority-materialization.md:435-436` (mirror identical): "- Physical schemas for plan items, queue records, commission records, and compaction records → RFC 0003."
     - `RFC-0008/README.md:290-294` now says: "→ the OpenSpec specification of record for Trajectory, within RFC 0003's namespace … RFC 0003 sends the internal schemas of `work/` to this package, and this package sends them to that specification; no contract fixes them."
   - The gate's C2 counterexample cites exactly this module line ("`RFC-0008/identity-authority-materialization.md:435-436` 'Physical schemas … → RFC 0003'"). The package README now contradicts its own module, and the module still closes the loop back to RFC 0003, which sends it to RFCs 0007–0009 (`RFC-0003/manifests-and-namespace.md:778-779`).
   - [Observed] The delta's "Stable IDs affected" list (SEMANTIC-DELTA.md:7-12) names only "the RFC 0008 README §5 summary, §7 and §8 index". Module 1 §7 is not on it.
   - **Repair:** in both copies, change module 1 §7's bullet to "→ the OpenSpec specification of record for Trajectory (README §7)". Add module 1 §7 to the delta's affected list. Sweep every `→ RFC 0003` deferral in RFC 0008 and publish the method.

2. **blocking. The status-mapping home contradicts RFC3-16(a) and RFC 0008 module 2, and the delta's premise that the mapping "had no home" is wrong.**
   - What RFC 0003 already says: `RFC-0003/governance-homes-and-owner-acts.md:219-225` lists among the examples of an "**owner-approved policy declaration whose effect is to unblock or widen what Syzygy may honor** (RFC3-15, `policies/`)" the "**substrate-to-normalized work-state derivation mapping** (RFC8-12) — a mapping row projecting a custom substrate status into `ready` or `active` makes the board and the endpoints report dispatch-eligible and live work".
   - What module 2 relies on: `RFC-0008/state-vocabulary-and-cost.md:437-439` relies on "**the owner-act provenance predicate governing the substrate-to-normalized derivation mapping (RFC3-16(a))**". Lines 423-424 of the same file enter "the derivation mapping and every declared policy value … as **RFC2-1 item 7**". RFC8-14 (`:245-248`) resolves an uncovered status by "amend the declared mapping, honored only under RFC3-16(a)".
   - So the contracts do name a class and home: a `policies/` declaration, snapshot input item 7. The new README §7 bullet (`README.md:295-299`) moves it to "the same specification, one table per substrate" and does not engage any of these clauses. That opens a contradiction: two homes for one declaration.
   - It also changes the declaration's nature. An observed project's custom statuses (RFC8-14 names `pinned` and `hooked`) cannot be covered by a per-substrate table in Syzygy's own specification without amending that specification for each project.
   - [Observed] The delta's Current meaning item 5 (SEMANTIC-DELTA.md:37-39) says RFC8-14 "names no artifact that holds it". The gate's C2 says `.syzygy/governance/policies/` "holds 10 entries, none a status mapping". That is an *empty* home, not an absent one.
   - **Repair, either of:**
     - (a) Say that the specification of record fixes the default per-substrate mapping, and that a project's declared mapping (its rows for custom statuses) stays an RFC3-16(a) `policies/` declaration entering at RFC2-1 item 7.
     - (b) Amend RFC3-16(a)'s example, module 2's reliance list and RFC8-14's resolution route in the same change, and say so in the delta.
   - Either way, correct Current meaning item 5.

3. **non-blocking. R4 is claimed closed, but its RFC 0004 half is untouched.**
   - The gate's R4 reads: "(circular deferral RFC-0008 §7 → RFC 0003 → RFCs 0007–0009; RFC-0004 §7 → RFC 0003). G2 and G4 write materialization records, queue acts and Execution Records".
   - [Observed] `RFC-0004/README.md:259-260` still reads "Physical schemas for the registry, envelope, coverage records, and labels → RFC 0003", and `:149` reads "physical schemas belong to RFC 0003". The run envelope is the Execution Record that G4 writes into `work/**` (RFC3-19).
   - The delta's Warrant cites R4 without restriction. Row A-396 says it "Ends the RFC 0003/0008 schema circle" but does not say that the 0004 circle stays open.
   - **Repair:** either route RFC 0004 §7's envelope and Execution Record schemas the same way, or state in the delta and in A-396 that R4's RFC 0004 limb stays open and who carries it.

4. **non-blocking. The section is misnamed.**
   - SEMANTIC-DELTA.md:35 says "RFC 0003 §7 sends the internal schemas of `work/` to RFCs 0007 to 0009".
   - [Observed] That deferral is in `RFC-0003/manifests-and-namespace.md` §6 "Deliberately deferred" (`:770`, bullet at `:778-779`). That module's §7 is "Open questions for acceptance".
   - The README bullet's "(RFC3-18 onward)" also points at the namespace clause, while versioning and migration begin at RFC3-22 (§2.6, `:463`).
   - **Repair:** write "RFC 0003 manifests module §6". Cite "RFC3-18, RFC3-22 onward" (or "§2.4 and §2.6").

5. **non-blocking. The 147-match figure does not re-derive.**
   - SEMANTIC-DELTA.md:105-106 says "before this change, 147 matches of `materializ` (case-insensitive) under `contracts/candidates/rfcs/` (9 forms)".
   - [Observed] Python `re` over every blob under `.syzygy/governance/contracts/candidates/rfcs` at `07d63d1b8` (39 files):
     - 164 matches on 145 lines, in 9 forms: materialization 118, Materialization 12, materialized 20, materializes 6, Materializing 1, materializable 1, materializing 2, Materialized 2, materialize 2.
     - 4 of those are the module path, leaving 160 non-path matches. RFC 0010 holds 4.
     - The installed tree has 160 matches (8 forms).
   - No population I tried gives 147: per-line, non-path, RFC 0001–0009-only, and the installed tree all miss it. The "9 forms" part does match.
   - **Repair:** publish the exact regex, file population and counting unit, re-run it at `07d63d1b8`, and correct the figure (rules 2, 3 and 9).

6. **non-blocking. The downstream-impact list does not match the changed files, and contract-sense uses remain in the regenerated views.**
   - What the list gets wrong:
     - [Observed] `WAVE-D1-MANIFEST.txt` and `WAVE-D2-MANIFEST.txt` changed (six digest rows) but are not listed.
     - Five RFC 0010 candidate files changed (`README.md`, `budget-reservation.md`, `effects-recovery-and-stop.md`, `mission-identity-approval-and-lifecycle.md`, `portfolio-and-cross-project-consent.md`, `prevention-envelope-and-attention.md`). The delta mentions RFC 0010 only as something the mirror "carries".
     - `TASK-ROUTER.md` is listed as "Regenerated" but is not in the diff. That is probably a no-op regeneration [Inferred]. If so, say so.
   - [Observed] These files still carry contract-sense "materialization" prose:
     - `fixtures/context-selection-10-trajectory-lifecycle.md` lines 1, 8, 13, 14, 18, 23, 24, 41, 53, 114, 117, 176 ("The materialization one-way door and pre-materialization authority");
     - `context-selection-5-cross-project-mission.md` lines 88 and 122;
     - `context-selection-9-evidence-adapter.md` line 257;
     - `CONTEXT-BUDGET-REPORT.md` lines 90 and 93;
     - `matrix-rows/RFC-0008-rows.md` lines 51-52 ("Approved-but-unmaterialized intent", "Open materialized items, each checked against the materialization record").
   - These are views, not authority, but a reader routed by fixture 10 meets the retired word.
   - **Repair:** correct the list. Either rename the fixture and budget prose (where it is not script-generated) or record those files as lagging alongside the POC specification.

7. **non-blocking. The default-selection limb sits inside the presentation bullet's single obligation, and module 1 does not carry it.**
   - `RFC-0008/README.md:300-309`: "— **with one obligation that does not defer**:" is followed by the two ladder sub-bullets and then, at the same level, "- A default selection that an answer's machine form must equal (RFC6-13, RFC6-14) is specification material, not presentation".
   - Read in place, the limb looks like part of the off-ladder obligation, and "one obligation" now heads two things.
   - Module 1 §7 (`identity-authority-materialization.md:437-439`) restates the presentation deferral without the limb.
   - RFC6-14 is "Label parity" (epistemic labels on machine answers). The anchor for "machine answer equals the default selection" is RFC6-13: "anything a surface renders is queryable, and anything queryable is renderable".
   - **Repair:** make the limb its own top-level bullet (adjust "Three are stated here"). Cite RFC6-13, adding RFC6-14 only for the labels the selection carries. Mirror it into module 1 §7, or point module 1 to README §7.

8. **non-blocking. Permitting raw-status column layouts weakens the off-ladder and closure-not-done obligations unless it is bound to them.**
   - `README.md:296-299`: "A board may lay out its columns by raw substrate status … provided the normalized state stays queryable beside each item."
   - The off-ladder obligation (`:303-308`) is phrased over RFC8-12's normalized partition. A raw layout ending in a substrate `closed` column puts closure at the last rung, which is the reading README §5's "a view in which closure renders as done" and RFC8-15 forbid [Inferred].
   - **Repair:** add that a raw-status layout obeys the same obligation. Raw statuses whose normalized state is terminal or an absence value sit off the ladder.

9. **non-blocking. The revert command does not apply cleanly.**
   - Rows A-394..A-398 (`AGENT-ADOPTIONS.md:191-195`) give "`git revert bba697a2e6bccd2994e06d1f0dd03f08d9e7b404` (reverts A-394 to A-398 together)".
   - [Observed] In a scratch clone at `c82c03044`, that command stops with a conflict: `UD .syzygy/governance/contracts/candidates/trajectory-prerequisites-amendment/SEMANTIC-DELTA.md`. The cause is that `c82c03044` edited the delta (adding "(A-398)") after `bba697a2e` created it.
   - **Repair:** either fold the one-line delta edit into the contract commit before merge, or note in the rows that the revert resolves by deleting the delta (`git rm` of that path, then `git revert --continue`).

10. **note. The q4 answer lives only in §8, and the clause is unchanged.**
    - `accounting-reconciliation-and-release.md:576-583` answers q4.
    - RFC8-23 (`:135-138`) still reads only "a first-class, filterable, counted rendered state". A spec author reading the clause and not §8 will not see the account-view pin. The precedent is mixed: q7's answer is restated inside RFC8-14.
    - **Repair:** add one sentence to RFC8-23: "The fleet-day account view pins it; other boards may filter it with the count disclosed (§8 q4, A-395)."

11. **note. The delta's form is short of NORMATIVE-CHANGE-WORKFLOW steps 1 and 2.**
    - Step 1 says "Quote current and proposed text in full". "Exact text" (SEMANTIC-DELTA.md:144-166) quotes only the after-text, and Current meaning paraphrases.
    - Step 2 says "State the method". A method is stated only for the rename sweep. No citer sweep is given for the §7 decisions, which is how findings 1 and 2 escaped.
    - **Repair:** quote the before-text of RFC 0008 README §7, module 1 §5/§8 q2 and module 3 §8 q4. State the citer sweep used for RFC8-12/8-14 and the schema deferrals.

12. **note. The owner's choice of the word is asserted without a record.**
    - SEMANTIC-DELTA.md Warrant and row A-398 say "The owner chose the word on 2026-12-06". [Unknown] I found no record of the owner's words in the reviewed bytes. The rows correctly stay agent adoptions; the claim about the owner is the only uncited part.
    - Minor: doctrine `vision.md:16` already uses "commissioning" in its ordinary sense ("I stop commissioning ad-hoc deep-dive …"). That does not conflict, but the delta's "Terms introduced" could note that the word is not new to the corpus.
    - **Repair:** cite where the owner's answer is recorded (bead comment, session, or commit).
