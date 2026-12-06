# Independent Trajectory prerequisites R2 corrective review

Reviewed head: 6ed600af80f8aca9a079f8aa808cb0dbac740023
Reviewed tree: bd8ff96b479102d89ddb665538424710a22e1556
Semantic source merge: 5aaa9a643a33b8d1beef08c3701e39f76b6ac6d2
Protected comparison: 5c361c8b091f4c5ffed7d5c35d34c18916015a7e
Verdict: REVISE

## Finding

[Observed] The repaired CAP1 checker still accepts the reviewed passage after an intervening clause declared in a standard RFC format. `_CAP1_RFC_SCOPE_BREAK` at `scripts/check_spec_reconciliation.py:9238` recognizes only the bold clause identifier ending in `.**`. The same script's `RFC_CLAUSE_START` at line 522 recognizes a clause followed by a spaced dash, which appears in the governing RFC 0001 at lines 625, 633, 662 and 686. An in-memory counterexample adds `**RFC3-4(a) — Separate clause.**` immediately before the exact reviewed RFC3-4 bullets, within the two unchanged original markers. The repository clause recognizer reports `RFC3-4(a)` as a definition while the passage guard returns `True` in both installed and mirrored RFC3. The same gap reproduces in both copies of RFC1 and with a title inside the bold period form. The dot-only fixture reproduces the same intended relocation and returns `False`. Reuse the repository clause-start grammar for scope boundaries and require the existing clause declaration formats to fail the same misplaced-passage checks.

## Verified corrections

- [Observed] The original intervening ATX headings now fail in each current RFC copy. Setext headings, the dot form of a new clause, and a leading HTML container also fail. The unchanged reviewed passages pass.
- [Observed] The impact packet names `coordinator:codex-20261202-0e551d85` as the CC-IMPACT-5 amendment actor for `syzygy-oj20.4` and `syzygy-oj20.6`; both read-only tracker records agree through `metadata.spec_amendment_actor`. Their descriptions and acceptance criteria cover the POC successor for 064 and the Polaris 027 applicability evidence, respectively. Both remain open and unassigned for implementation.
- [Observed] The installed and mirrored RFC3-24 passages agree, state the four-class exception explicitly and still require each delegated migration to name the exact adopted target. The protected launch verdict remains `NOT READY`.
- [Observed] Reverse application of the exact semantic source's first-parent patch in a disposable index produced `536a62e58ebe2627dcb05d4ee9e95abc75bc3fdd`, equal to the independently built protected tree plus the candidate ledger. The campaign retains the first corrective `REVISE` verbatim. Its raw file has SHA-256 `5381d9199183eb30d98afb5618522887c46d1b2fee57748bf2c3fa6d866200fa`.

## Test output

```text
Independent cap1_root_binding_cases: 51 witnesses, 0 failures
Additional mutations, per installed and mirrored RFC1 and RFC3 path:
  untouched True
  ATX heading False
  Setext heading False
  dot-form clause False
  dash-form clause True (required False)
  dot-wide-bold clause True (required False)
  HTML prefix False
Repository clause recognizer on dash form: ['RFC3-4(a)']
git diff --check 5c361c8b091f4c5ffed7d5c35d34c18916015a7e 6ed600af80f8aca9a079f8aa808cb0dbac740023: pass
```

[Observed] The exact reviewed worktree was clean. This was a narrow independent confirmation with read-only tracker access; the canonical full gate has separate custody.
