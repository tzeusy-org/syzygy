# Review: syzygy-3efd.104 adoption-row pin check (R8)
Verdict: REVISE
Reviewed commit: 19aa22dc45a9e32f386065c331e0dcb854f8f030
Reviewer: fresh-context general-purpose agent, 2026-12-01

Base: `git merge-base origin/main 19aa22dc4` = a88d38c3262c1e98a6bd539bfac922ab1021a92a (origin/main at review time). Diff: 3 files, +227/-2 (`scripts/check_spec_reconciliation.py`, `AGENT-ADOPTIONS.md` row A-377, `docs/evidence/syzygy-3efd-104/r8-selftest-cost-and-mutants-2026-12-01.json`).

## Runs (all at 19aa22dc4, detached worktrees of the full clone)

- `python3 scripts/check_spec_reconciliation.py --check`: exit 0, "8 of 8 predicates without FAIL; PASS". R8: "45 examined, 0 findings; 45 reviewed-version bindings; 45 ledger rows pin a commit, 45 (row, subject) pairs". [Observed]
- `--selftest` (TMPDIR on disk, `timeout 1200`): "940 of 940 mutants killed by their expected predicate; 336 of 336 controls held (commit 19aa22dc45a9)". Exit 0, user 1601.38 s, sys 434.63 s, wall 7:14.92, max RSS 276,900 KB. Part of this run overlapped `npm ci` and `npm run check`. [Observed]
- `python3 scripts/check_governance.py`: "22 OK, 17 WARN, 0 FAIL (39 checks)". [Observed]
- `npm ci && npm run check`: exit 0, 275 test files passed, 6531 tests passed, 1 skipped. [Observed]
- All 46 pinned commits (the 45 binding rows plus A-331) are ancestors of origin/main (`git merge-base --is-ancestor`, 0 unreachable). [Observed]

## Findings

1. **blocking.** The population is not "every call of `_reviewed_version_binding`". See scripts/check_spec_reconciliation.py:12550-12553 (`_reviewed_bindings`) and :12529-12531 (`_REVIEWED_CALL`).
   - Problem: both the site count and the parse regex only match the form `^    return _reviewed_version_binding(`.
   - The file has 46 call sites; 47 occurrences minus the `def` gives 46. [Observed] The 46th is `vbase_screening_binding` at :4299: `text, records, subjects = _reviewed_version_binding(`. That is the Derived-base screening binding, row A-333, which pins `b7d33249…` and has two subjects. R8 neither counts nor checks it. [Observed]
   - A-333's two subjects do match at its commit today, so nothing is failing now. [Observed by direct `_pinned_blob` probe]
   - Simulation:
     - A new call site of the `return` form was picked up: 46 examined, PASS. [Observed]
     - An unparseable `return` site (an f-string label) failed: "45 examined, 1 findings". [Observed]
     - A new call site written as `out = _reviewed_version_binding(...)` was silently left out: 45 examined, exit 0. [Observed]
   - So the claim "refused if one does not parse, so a new binding cannot fall out of the population unseen" is false for the non-`return` form. The same false claim appears in the module docstring (:109-111), in the `_REVIEWED_CALL` comment (:12526-12529) and in row A-377.
   - Repair: count sites with `\b_reviewed_version_binding\(` excluding the `def` line, or better, enumerate them with `ast`. Parse every site, including assignment forms, into the population. Bring A-333 into R8; that gives 46 bindings and 47 pairs. Restate the figure in A-377.

2. **note.** A binding that is silently skipped is not detected (rule 6). See scripts/check_spec_reconciliation.py:12606.
   - My mutant changed `for … in found:` to `for … in found[1:]:`. I also re-pinned A-307, the first binding's row, to its first parent `bb064295c…`.
     - HEAD code: R8 FAIL. [Observed]
     - Mutated code: PASS with "44 examined … population: the 45 reviewed-version bindings". [Observed]
   - The branch's predecessor mutant re-pins only the newest reviewed row. A skip of any other binding therefore survives the selftest. [Inferred]
   - The note prints 45 bindings beside 44 examined, but nothing compares the two.
   - Repair: require every binding whose `rows(root)` is non-empty to give exactly one pinned row. Fail when `pinned` differs from the number of adopted bindings, or `pairs` from the sum of their subjects. Alternatively, add a second repin mutant on the oldest reviewed row.

3. **note.** The other two of my mutants behaved as intended. [Observed]
   - Missing commit treated as pass: I replaced the `absent-commit` append with `pass` and re-pinned A-307 to `f`×40. HEAD code FAILs; the mutant PASSes. The branch mutant `adoption-row-pin-unfetched` should kill it, because it expects "R8:a commit this clone does not hold". [Inferred]
   - Wrong path: I compared `CAP1_ROOT_SPEC` instead of `rel`. On a clean ledger it FAILs `--check` with 45 findings. [Observed]
   - Extra mutant, reading working-tree bytes instead of the commit blob: it PASSes on the A-307 parent re-pin, so `--check` alone misses it. The branch predecessor mutant would kill it. [Inferred]
   - These were run as a script against a scratch worktree at 19aa22dc4. The fragments are in the driver at `/home/orca/.tmp/rv104t/mut.py`, which is deleted after the review. Each mutation is a single unique-substring replacement:
     - `found:` → `found[1:]:` on the loop line;
     - the `absent-commit` append → `pass`;
     - `_pinned_blob(git_root, oid, rel)` → `_pinned_blob(git_root, oid, CAP1_ROOT_SPEC)`;
     - the same call → `("blob", sha(read_bytes(root, rel)))`.

4. **note.** The docstring overclaims an exemption sweep that does not exist. See scripts/check_spec_reconciliation.py:115-118 and :12534-12538.
   - The text says rows outside the population "whose pin differs from a subject digest are exempted only by exact name".
   - No code reads any ledger row outside the 45 bindings. 119 ledger rows pin a full commit, and R8 reads 45 of them. [Observed] So `ROW_PIN_EXEMPTIONS` exempts A-331 from nothing. It is a recorded explanation with a staleness check, not an exemption.
   - The staleness check itself is exact. It is keyed on (row id, full 40-hex commit equal to the cell, path), and the blob digest must equal 493c6a8c…. A renamed row fails, which is the branch mutant. A different commit fails, and so do different bytes. [Observed by reading; the renamed-row case is Observed in the selftest]
   - Repair: reword the text to "A-331 is recorded as outside the population, with its reason". Alternatively, add the sweep that would make the exemption meaningful: any row whose pinned commit holds a path from some subjects map with differing bytes.

5. **note.** Commit-pinning and digest semantics are correct. See scripts/check_spec_reconciliation.py:12561-12575. [Observed by reading]
   - `git cat-file blob <oid>:<rel>` returns raw blob bytes, and `sha` is a plain sha256 over them.
   - The repo has no `.gitattributes` and no `core.autocrlf`, so blob bytes equal checkout bytes.
   - `GIT_NO_REPLACE_OBJECTS` and `GIT_NO_LAZY_FETCH` are set; git is 2.53, which honours both.
   - Minor: in a partial (blobless) clone, a missing blob reports "holds no `<rel>`" rather than Unknown. It still FAILs, but the message is wrong.
   - Repair: distinguish a missing object from a missing path with `cat-file -e <oid>:<rel>` followed by `ls-tree`.

6. **note.** Fail-closed behaviour and the fallback are sound. [Inferred unless marked]
   - Shallow or unfetched commit: `cat-file -e <oid>^{commit}` fails, which gives `absent-commit`, which FAILs. Confirmed with the `f`×40 input. [Observed]
   - `_CHECKER_CLONE` cannot produce a false pass for a scratch tree. R8 compares the pinned commit's blob with the module's constant subject digest, never with the scratch tree's file. Since a commit id names immutable bytes, any clone holding it gives the same answer, and the scratch subject bytes are R2's concern.
   - The fallback is reached only when `root/.git` is absent:
     - In practice that means the selftest's scratch trees.
     - A git worktree has a `.git` file, which counts as present.
     - An export with no `.git` makes git search parent directories and fails closed unless a parent repository holds the commits, in which case the answer is still correct.
   - `_pin_git_root` has one caller, `check_row_pins`. [Observed]

7. **note.** CI is fine. Both `governance-docs.yml` jobs that run the checker check out with `fetch-depth: 0`: the `governance` job (`--check`, line 421) and `reconciliation-selftest` (line 581). `node-ci.yml` checkouts are also depth 0. [Observed] Every current pin is reachable from main. A future pin to a branch commit stays fetchable only while it is reachable from a fetched ref; merge-commit landing keeps it reachable. [Inferred]

8. **note.** Cost is at the threshold. [Observed]
   - Isolated, `check_row_pins` costs 0.21 s of in-process CPU plus 0.32 s of git child CPU, about 0.53 s, measured twice. Against a `--check` of about 10 s CPU, that is roughly +5%.
   - Whole-run `--check` user+sys, five alternating runs each:
     - base (a88d38c3): 9.66, 10.51, 11.33, 11.50, 9.41 s, mean 10.48;
     - HEAD: 11.99, 11.33, 14.89, 9.80, 10.52 s, mean 11.71 (+12%).
   - The whole-run figures come from a shared host and are too noisy to rely on; the isolated measurement is the better figure.
   - About 0.2 s of the in-process cost is `_reviewed_bindings` re-reading the ~1 MB source and running a `re.S` lazy regex. The other 0.32 s is roughly 92 git spawns.
   - Repair: cache the parse with `functools.lru_cache`, which also helps `_is_reviewed_row`. Use one `git cat-file --batch-check` / `--batch` process for all pins instead of two spawns per pair.
   - The record's comparison is confounded:
     - The baseline commit 10759ec70 and the R8 commit c48c809e4 have different populations: 925 vs 934 mutants, after main merged in through d31390213.
     - The R8 run shows *less* CPU (2046.6 s vs 2078.2 s), which is noise.
     - A-377's "at user CPU 1557 s against the baseline's 1607 s" reads as "no cost". It should say the difference is within noise and give the predicate-level cost.
   - My HEAD selftest used 2036.0 s user+sys, also partly contended.

9. **note.** Row A-377 is mostly correct, with one wrong figure and a weak commit field in the evidence record. [Observed]
   - Commit `c48c809e4` is on the branch and is the commit that completes R8.
   - Revert dry-run: `git revert --no-commit c48c809e4 48ec36698` at 19aa22dc4 leaves `scripts/check_spec_reconciliation.py` byte-equal to both the merge base and origin/main (`git diff --stat` empty for both).
   - The landed-form instructions (`-m 1` on the merge, then restore the ledger) are coherent.
   - However, "45 at this commit" is wrong for the commit the row pins. At c48c809e4 the file has 44 `return` sites. The 45th, deployment view v2.77, came in with the main merge cacf743fd.
   - Repair: say 44 at c48c809e4 (45 at the branch head), or restate the figure after finding 1 (46 at head).
   - The evidence record stores old/new fragments and path per mutant, and names the commit once (`withR8.commit`), not per mutant. They are re-runnable at c48c809e4, which stays reachable after a merge-commit landing. At HEAD the "newest reviewed row" differs, so the fragments apply only at the named commit. Consider a per-mutant `commit` field (AGENTS.md guardrail on rule-6 records).

## Not verified

- I did not run the selftest once per code mutant. Selftest kill/survive for my mutants is Inferred from the branch mutants' expectations.
- No real shallow or blobless clone was built. Fail-closed behaviour there is reasoned, plus the `f`×40 probe.
- I did not run the selftest at the merge base, so I have no same-host baseline for selftest CPU.
- I did not run `npm run check:all` or the full PROJECT-STATUS battery.
- I did not run the branch's evidence-record mutants at c48c809e4.
- I did not do a ref sweep for review branches, so I did not check for a duplicate review.
