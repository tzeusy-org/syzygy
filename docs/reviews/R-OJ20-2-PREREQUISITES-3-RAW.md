# Independent Trajectory prerequisites corrective review

Reviewed head: 13a464ff244f6307f2d7da03606769461ca51c47
Reviewed tree: c03aecbc8000a5e625ca43df620ccde6e8043eae
Semantic source merge: 564862dbda9e809abacae7bc0ce315d0c306e35b
Protected comparison: 5c361c8b091f4c5ffed7d5c35d34c18916015a7e
Verdict: REVISE

## Findings

1. [Observed] The CAP1 current RFC collateral guard accepts a reviewed passage in a different Markdown section. `scripts/check_spec_reconciliation.py:9238–9253` takes a byte interval between fixed opening and closing markers. It checks visibility and uniqueness separately, without recognizing a heading or clause boundary inside the interval. In-memory tests inserting a new level-two heading between RFC 0001's §4 heading and the exact violation case, and a new level-three heading between RFC3-4 and the exact reviewed bullets, returned `True` for each installed RFC and its candidate mirror. The reviewed block then belongs to the inserted section. The existing wrong-scope fixtures at `scripts/check_spec_reconciliation.py:24245–24256` move it past the named closing marker and pass. The same permissive predicate is used for worktree, authored and protected checks. Bound the search to the actual governing Markdown heading or RFC clause, then verify each placement within the original marker interval as a failing counterexample. The exact source snapshots and reviewed passage literals do match.
2. [Observed] The specification impact packet names the author/adoption actor for this corrective change and links `syzygy-oj20.4` and `syzygy-oj20.6`. It supplies no accountable actor for either lagging specification amendment. At review, both follow-ups were `open` with `assignee: null` in the read-only tracker. CC-IMPACT-5 says “Each affected specification's amendment is owned by a named actor before the change lands” and assigns the non-owner classes to agents. The follow-up links and visible gaps satisfy that portion of CC-IMPACT-6. Name an accountable agent for the Three-Surface POC and Polaris generator amendments. See `SPEC-IMPACT-CORRECTION.md:149–170`.

## Verified scope

- [Observed] A-394 and A-400 through A-404 identify the six original charter/remediation decisions separately. A-405 identifies the independent collateral-binding decision. The protected ledger rows A-394 through A-398 are byte-exact. A reverse application of the semantic merge's first-parent patch to the reviewed head in an isolated index yielded tree `3435b30d852866cbf078bb24f317564fd3d01bbd`, the independently computed protected tree plus the candidate's six appended ledger rows. The common command is correctly formed for the two-parent semantic source. Its scope is the correction. The already-protected status-mapping, default-grouping and fleet-day predicates from A-395/A-396 survive this inverse. Their historical shared inverse remains recorded.
- [Observed] The exact-heading scan independently counts 269 requirement blocks across 108 OpenSpec `spec.md` paths at the original base, protected comparison and reviewed head. The effective census SHA-256 is `caf1e30f84852e42a15725f53f3110370a688e695ba1e2530b512ad8993a5de2`, matching the packet. The impact partition accounts for 132 effective identities. The packet distinguishes the 12 affected, 119 explicitly unaffected and one undecidable identity, with the latter's settling action. POC-REQ-014 counts served, rendered and outside governing-intent Unknown work. POC-REQ-042 controls the board view. POC-REQ-044 selects a tracker-revision window and does not itself establish a fleet-day account. The packet carries the ordinary hidden-count and fleet-day pinning obligations separately, retains the orphaned-work adjudication route, and traces effective generator REQ-033 to the A-390 overlay. Polaris REQ-029's RFC8-23 reliance is named, with the REQ-027 consumer scope kept Unknown. The .4 and .6 issues exist. The .4 description still classifies POC-REQ-064 as a reference while the impact packet calls for a bound amendment or exact replacement. The .6 issue carries the seven affected generator requirements and its packet carries the REQ-027 applicability check. The POC and Polaris lag is visible in `PROJECT-STATUS.md`; the administered launch verdict remains `NOT READY`.
- [Observed] The RFC3-24 change delegates the physical definitions of only plan items, queue records, commission records and compaction records to the adopted Trajectory specification. Both RFC 0008 §7 passages bind the exact adopted target version. RFC3-22's snapshot stamps, RFC3-23's identity and link preservation, RFC3-24's explicit attributed atomic revertable act and independent review, and RFC3-25's read-only Unknown behavior for newer schemas remain in force. The unconditional “An accepted contract must define the target schema” immediately before the specific exception could be made expressly conditional for clarity. The scoped amendment leaves RFC3-16(a), existing owner-class boundaries and consent unchanged.
- [Observed] RFC1-28 names the queued work fact within the existing approved Proposal. RFC1-29 still pins the exact warranted intent, uses the written record as the constitutive act and preserves scheduler authority sequencing. RFC1-25(d)'s typed identifier keeps the relation independent of its spelling. Both RFC 0001 and RFC 0003 copies use the commission terminology. The obsolete RFC 0008 spelling note is removed. Across 39 active candidate modules, Git grep and a Python sweep found four legacy stem hits, each part of the preserved published module locator. All 30 installed/candidate counterpart files matched byte-for-byte. The maintained index reports 368 clause identities, the mirrored source identity inventory is unchanged since the protected comparison, and the acceptance-wave manifest checks passed.
- [Observed] A-331 and its annotated `cap1-root-adjudication-v1.0` tag still bind `62791aa4454f2e8fef50fc1341e72c8aa29c3226`. The current and protected CAP1 specification, coverage and prospective projection match the bytes at that source. At the reviewed head the exact `proposed-rfc1` and `proposed-rfc3` passages from the historical CAP1 semantic delta are still in their correct scopes. Only the rule that would protect their scope on a later edit failed the focused counterexamples. The checker still binds the historical RFC source digests. OpenSpec text and tags, runtime, doctrine and performed manifests are outside the corrective edits. The first raw review stays at its existing path and the correction retains the canonical predecessor raw report with SHA-256 `6faa3c73c88a1f2752c8cfb3d52582d5c7068bdc50f16d7ed19188b2b59fd7b3`. The originally reviewed head and protected PR #1139 merge share tree `bfb7bb3bfe6e250b0117fa16933eeff49f7ce0c2`.

## Test output

```text
check_spec_reconciliation.py --check
  R3: 132 examined, 0 findings. CAP1 root adjudication: effective.
  R4: 10826 examined, 0 findings.
  R6: 2 examined, 2 warning findings. Existing Polaris behavior pins remain Unknown.
  8 of 8 predicates without FAIL; PASS
cap1_root_binding_cases, exercised independently in a disposable Git fixture
  35 witnesses, 0 failures
Additional CAP1 passage scope controls, same pattern for each of the four paths
  baseline True
  removed False
  after named close False
  intervening same-level RFC1 / enclosing RFC3 heading True (required False)
build_contract_index.py --check
  39 of 39 modules carry a front-matter id, 368 clauses
build_active_manifest.py --check
  5 current manifests regenerated over 39 modules, 2 performed wave manifests preserved, 6 wave path sets checked
build_budget_report.py --check
  fixture anchors and the generated report match regeneration
git diff --check 5c361c8b091f4c5ffed7d5c35d34c18916015a7e 13a464ff244f6307f2d7da03606769461ca51c47
  pass
```

[Observed] The named candidate worktree was clean. Verification used the exact source diff, Git object reads, read-only tracker queries, a disposable index and Git fixture, and in-memory passage mutations. The full canonical battery is a separate activity. This review takes no tracker, GitHub, owner, specification tag, runtime, or launch action.
