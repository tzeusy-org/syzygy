# Review: syzygy-3efd.102 policy 5.0.0 against D11 and SEC-5
Verdict: CONFIRM WITH EXCEPTIONS
Reviewed commit: bae4140b3
Reviewer: fresh-context general-purpose agent, 2026-12-07

## Subject (sha256 computed by this reviewer at bae4140b3)

- .syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json  0f52bfba629662a9d996fb996219c0a56ecca24c2d146a903a5f4509e8d3ad90
- .syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json  d3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9
- .syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json  1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e
- docs/evidence/syzygy-3efd-102/build_policy_v5.py  3c6d01287d27af215c47e6738b511f526ff8f71eaad7eadc9afcd4761aa67d08
- openspec/changes/dossier-decision-records/proposed/polaris-generation/spec.md  84998f384d1d00df2619ffde7faa823e52dec9d3fb669dc4c15a8862a47571a7
- openspec/changes/dossier-decision-records/design.md  8db22ecb75ab120272dccfcb897dc9003f7e986185fb0fb75c20eb43c297095b
- packages/polaris-dossier/src/policy-snapshot.ts  56b2357ad23329a2175b460f21204b745cdd5f06089c0c9481736de5249d712a
- packages/polaris-dossier/src/screen.ts  b63e93ecbb553288e7532517528ea1ffa9af07c6f4fdadeb83ccb9018d61b4d8
- packages/polaris-generation-core/src/public-source-classification.ts  098d10c2776e7cf4b4269c9718cfb930f6949841da0e4a24ee8c87824117651f
- packages/polaris-dossier/src/screen-decision-records-v5.test.ts  f547099d7b8934a65f71fd4c78ab52f683e6b1876a3cbf673d96e071bfbb1db3

Governing references read: .syzygy/governance/doctrine/security.md lines 55-95 (SEC-2, D11 exception) and 170-190 (SEC-5); predecessor spec openspec/changes/dossier-raw-read-disclosure/proposed/polaris-generation/spec.md (2.17).

## Method

- [Observed] `build_policy_v5.py --check` prints "v5 matches its build: sha256 0f52bfba...".
- [Observed] Own recursive JSON differ (not the test's restore-and-compare) over v3 -> v5 and v3 -> v4, every member of the whole document.
- [Observed] Own vitest harness (outside the repo, TMPDIR=/home/orca/.tmp/policy102-review) loading `buildDossierScreen` from the worktree with the v3 and v5 bytes, public and private visibility: 34 paths classified under both; and five fake bodies (three secret-shaped forms assembled from pieces, one active-content form, one clean) screened at a newly placed v5 path versus a same-class path v3 already admits.
- [Observed] Repo test `screen-decision-records-v5.test.ts`: 42 of 42 passed.
- [Observed] Owner ruling on bead syzygy-3efd.102, comment by coordinator 2026-12-07 00:34: "Owner ruling 2026-12-07, chosen in a question in session 3d4cd646: 'Stop withholding them'. Drop the decision/decisions tokens from the withheld lists, so ADR folders are read as governance text. An agent adopts it as a new policy version, and secret detection is unchanged."

## Answers

### Q1. Does any SEC-5 rule differ between v5 and v3?

No. [Observed] The whole-document diff v3 -> v5 reports exactly these members and nothing else:
- /policyVersion (3.0.0 -> 5.0.0)
- /successor/predecessor (path, sha256, policyVersion, relation now name v4)
- /successor/decisionRecords (added)
- /publicSourceScope/contentClassification/rules[5] (governance-text-by-name) governanceTextTokens: 14 -> 16 entries, "decision", "decisions" inserted after "adrs"
- /publicSourceScope/contentClassification/withheldTokens: 11 -> 9, "decision", "decisions" removed
- /publicSourceScope/contentClassification/withheldStems: 9 -> 8, "decision" removed
- /publicSourceScope/contentClassification/indeterminate: descriptive word list loses "decision"

`detectors`, `activeContentClassification`, `matchAction`, `unclassifiableExclusion`, `redactionClasses`, `sourceAdmission` (denied paths), `accessBoundary`, `classificationOrder`, `classificationSuccess`, `rawBodyHandling`, `sourceVisibility`, every configuration and scope detector, `docExcludedTokens`, `evidenceWords`, `governanceStems`, `vendoredDirectoryNames` and the private-object rules are byte-identical as parsed JSON. [Observed] In runtime code, `withheldTokens` and `withheldStems` are read in one place only, the Stage-2 refusal `refusedByStemOrEvidence` (public-source-classification.ts:530-534; listed at :425, :437-439, :498-499, :512); a sweep of packages/, apps/ and scripts/ for "withheldTokens" (.ts/.mjs/.py, tests excluded) returns that one file. So the change cannot reach a detector, redaction or fail-closed path. [Observed] Own body differential: at docs/decisions/0001-x.md (v5) vs docs/adr/0001-x.md (v3), and config/decision.yaml (v5) vs config/app.yaml (v3), public and private, every secret-shaped body is `secret-detector-match`, the active-content body is `active-content`, and only the clean body is admitted: 20 of 20 pairs SAME.

### Q2. Does v5, the spec or the runtime contradict, narrow or retract D11?

No retraction; the carry-over is stated as a runtime necessity, v4's texts are kept as the specified successor, and the F-3 combination is stated. Evidence:
- [Observed] v5 successor.predecessor.relation: "It keeps version 3.0.0's agentSessions and rawBodyHandling texts only because the running screen implements them; this retracts nothing of D11. Version 4.0.0's agentSessions and rawBodyHandling texts remain the specified successor texts and await the F-3 delivery of the raw-read disclosure; the policy version that lands with F-3 combines version 4.0.0's D11 texts with version 5.0.0's decision-record lists. Where those texts differ SEC-2 and SEC-5 as amended by D11 govern ...".
- [Observed] spec.md:21 states the same three points ("only because the running screen implements those texts; this retracts nothing of D11", "remain the specified successor texts", "SHALL combine version 4.0.0's D11 texts with version 5.0.0's decision-record lists"). spec.md:19 and :21 keep REQ-polaris-generation-033's D11 disclosure applying whatever policy version a run binds. design.md:35-41 ("D11 is not retracted") says the same and labels the runtime gap.
- [Observed] Runtime necessity is real: packages/polaris-generation-core/src/source-visibility.ts:23-30 pins `sourceVisibility.agentSessions` (and the other visibility texts) by sha256 and refuses any other text (:62-64), so v4's D11 agentSessions text cannot load. My harness confirms `buildDossierScreen` throws on v4 bytes.
- [Observed] v4 is never bound: policy-snapshot.ts binds v5 for new runs (DOSSIER_POLICY_PATH, lines 17-18), lists v3, v2, v1 as earlier bindings (lines 29-33), and no non-test source under packages/ names the v4 file.
- [Inferred] The carried v3 agentSessions text ("Briefs require agents to preserve screening and exclusion rules in their own reads and sends") asks more of a session than D11 and does not narrow D11's acceptance or its disclosure condition; read alone it is factually stale against D11 (a session reads the raw clone unscreened), which is why finding 2 asks for it to be retired at F-3 as already stated.

### Q3. Is content newly admitted that a detector or fail-closed rule would have stopped?

No. [Observed] Own path differential (v3 -> v5, identical under public and private): newly placed are docs/decisions/0001-x.md, decisions/README.md, docs/DECISIONS.md, secrets/decisions.md (governance-text/2); config/decision.yaml, decisiontree.yaml, decisions/secret.yaml (code-content/2); indecision.md (project-documentation/2). Unchanged: every denied path tried (.env-style, private key and certificate names, credentials.json, terraform.tfstate, .npmrc, a .env under a decision directory), every notebook, HTML, SVG, binary, sqlite, .txt-under-decisions, vendored and other-withheld-word path (decisions/security.md, decisions/policy.md, decisions/report.md), and every Stage-1 outcome (decision.py, src/decision.ts, README.md, docs/adr/0001.md). [Observed] Newly placed bodies are screened exactly as the v3 same-class bodies are (Q1 body differential). [Observed] The path-level behaviour of secrets/decisions.md and decisions/secret.yaml matches v3's for secrets/adr.md (governance-text/2) and config/secret.yaml (code-content/2): path words like "secret" were never a refusal ground in v3, and body detectors decide. Decision-named governance text that passes every detector is the ruled change.

### Q4. Anything else needing the owner under SEC-5 or D11?

Nothing that this change creates. See finding 1 (scope traceability of the ruling) and finding 3 (pre-existing D11 disclosure gap).

## Findings

1. [Inferred] Scope beyond the comment's stated purpose rests on a paraphrased question. The bead comment's purpose clause is "so ADR folders are read as governance text", but v5 also places non-record paths: configuration and code paths carrying the word (config/decision.yaml, decisions/secret.yaml -> code-content/2) and run-on names holding the stem that are not decision records at all (indecision.md -> project-documentation/2, decisiontree.yaml -> code-content/2). spec.md:29 states these consequences openly, and v5's decisionRecords.recordedOn paraphrases the question as "whether paths whose names carry decision or decisions stay withheld", which covers them literally. Under spec.md:35 (RFC5-14) letting previously indeterminate content reach a provider is the owner's decision, so the ruling's exact scope is load-bearing. No detector is weakened (SEC-5 intact), so this is a traceability exception, not a SEC-5 weakening. Repair: quote the owner's question and answer verbatim (from session 3d4cd646) in the bead and in the A-428 row or decisionRecords, or, if the question named only decision-record documents, report to the owner that the stem removal also places code/config and run-on names and let the owner veto; no policy change is needed if the verbatim question covers "paths whose names carry" the words.

2. [Inferred] The carried v3 agentSessions/rawBodyHandling texts are stale against D11 for as long as v5 is the binding. They are correctly labelled and do not narrow D11, but a reader of v5 alone meets a session rule ("Briefs require agents to preserve screening ... in their own reads") that D11 says Syzygy cannot enforce. Repair: none required in this change; keep the F-3 obligation tracked as a bead dependency (F-3 delivery must ship a 6.0.0 = v4 D11 texts + v5 lists, with the source-visibility pins updated in source-visibility.ts), so the stale text cannot outlive F-3 as design.md:27 intends.

3. [Observed, pre-existing] The runtime does not yet emit D11's disclosure. A sweep of non-test packages/polaris-dossier/src/*.ts for "unscreened", "raw-read" and "rawReadDisclosure" finds no disclosure producer (one unrelated hit in profile-parse.ts); PROJECT-STATUS.md:197 says "The disclosure and policy binding require runtime delivery in F-3"; design.md:41 says the gap predates this version. spec.md scenario line 119 ("its record carries the D11 disclosure required by REQ-polaris-generation-033") is therefore unmet at this commit for new runs binding v5, as it was for 2.17. D11 makes "a dossier run without the raw-read disclosure" a violation (security.md:93-94). This change neither creates nor widens the gap (session raw reads do not depend on the screening policy), but it is the one D11 matter in view that is owner-relevant. Repair: outside this change; ensure the F-3 bead is open and visible to the owner, and that no dossier run is started under any policy version until the disclosure companion lands, or record the owner's acceptance of runs in the interim.

4. [Observed, nit] spec.md:19 writes "The D11 disclosure in033 applies regardless ..." (identifier prefix collapsed; the same collapsed form appears in the 2.17 predecessor, e.g. "predecessor033", "under048"). The full identifier is restated at spec.md:21, so meaning is recoverable. Repair: write "in REQ-polaris-generation-033" at :19 in the next amendment.

## Verdict basis

No SEC-5 detector, redaction, active-content rule, denied path, unclassifiable exclusion or fail-closed rule differs between v5 and v3 (own diff and own runtime differential). Nothing reads as retracting D11, and the three coordinator conditions are each stated in the policy, spec and design. Exceptions are a ruling-scope traceability gap (1), a tracked staleness (2), a pre-existing D11 runtime gap (3) and a nit (4).
