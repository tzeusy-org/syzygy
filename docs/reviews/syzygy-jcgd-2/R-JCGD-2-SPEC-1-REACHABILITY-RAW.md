# Independent confirmation of the 2.91 capped test-name scenario

VERDICT: PASS

[Inferred] The corrected REQ-polaris-generation-034 scenario has a reachable witness in an ordinary operator-agent render. The pinned test-name projections account for the full candidate population while bounding the listed rows. The final scenario's identity protection is scoped to the test-name projections. If the packet's item about the “atomically written site and machine member” is meant as a whole-site pathname embargo, that stronger condition fails. Tighten the acceptance wording to name the test-name page and the `machine.json.testNames` member. The other references are inherited behavior at the delta predecessor.

## Frozen subject

[Observed] Packet SHA-256 `fa8c96dd6384b80c529840dd59b450bc98910d7d37183a64d005437d47312bb0`. Reviewed commit `12c6463257d88c06b4a7a71be4373f25a35fad16`, tree `5304f4a415f3c22463258613afac170e1bb438c5`, against `7a9f61ae504fc39234b8921f015d1b54575de17a`. Proposed 2.91, prior 2.91 and prospective 2.90 source SHA-256 values respectively:

- `13d593dffec042929878301a53094d86429f9648e9203f40bfac563bb3d9fded`
- `aa2d16697ab871888869afc7bb2045d21604ae01492a836b6fdd728f1290dbd4`
- `f579e6fca598757bc4c4bf52aed6f345751d77d24d0c263fdd61720804e9a1d9`

[Observed] Python `difflib.unified_diff(..., n=0)` reproduces the indexed `REQUIREMENTS.diff` byte for byte (SHA-256 `d938c92bb3cab284159fb5efd6b3c9f8e9883065f139e9c85ea67070d5938ac8`). Independently applying its four hunks by old line offsets in reverse order, first checking every removed line against 2.90, produces the exact proposed 2.91 source. The delta against prior 2.91 replaces only the final scenario's WHEN and THEN lines. The preceding 562 scenario sections, the rest of the preceding source including warrants, and the final AND line match byte for byte. Both coverage tables before and after list ten contract consequences and eleven capability obligations (nine covered, two lawfully out of scope, zero unresolved specification obligations). The updated verification note and coverage rows use the screened exclusion. The six-path delta passed `git diff --check` and comprises four OpenSpec package files and two test files. It changes no production source, governing warrant, version 2.90 source, provider projection or checked-in output bytes. This confirmation used only synthetic test execution and local Git inspection.

## Reachability and projection

[Observed] The shipped v3 policy SHA-256 is `1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e`. Its path screen denies a path with a directory segment named `.aws`, with no read. The ordinary class list in REQ-033 and `run-record.ts` requires code content, project documentation and governance text. `reverify.ts` returns that validated list and checks the bound policy bytes. REQ-034 inherits the manifest disposition cascade. Path denial precedes class eligibility. The corrected case uses the bound screen and preserves the ordinary class list. The restricted-class component control injects a narrower list at its own derivation seam.

[Observed] In a detached disposable clone with an offline `npm ci`, the exact ordinary `renderRun` fixture passed. The test commits 250 symlinks and one regular, path-denied file under `tests/`, loads the tracked v3 policy, and instruments both blob read APIs around the real pinned object reader. It observes an admitted source read and no path under `tests/` requested by either API. The renderer writes the site through its staging-and-rename entry point. The output has 251 candidates, 251 Unknowns, zero inferred files, zero extracted names, 250 listed symlink rows and one unlisted row. `machine.json.testNames` reports one `excluded-content` (one unlisted) and 250 `mapping-coverage-absent` (none unlisted). The test-name page and member omit the denied pathname, and the member's names array is empty. The class-restricted component control passed in the unit file (eight tests passed).

[Observed] The Chrome test passed at 390×844 across named, empty and capped fixtures. The capped lead is visible without scrolling, the appendix starts closed, and Enter opens it. The appendix retains 250 listed rows and two reason/action statements, with machine count parity:

- `mapping-coverage-absent — 250 files. Resolve the file or coverage limit before checking test names again.`
- `excluded-content — 1 file, 1 not listed. Accept the exclusion or use other admitted, screened evidence.`

[Observed] A supplementary census ran the same synthetic ordinary fixture at the candidate and at the delta predecessor, adding only assertions and logging in the disposable clone. In both 30-file sites, the committed denied file's object ID and declaration name occur in no output file. The denied pathname appears in exactly three files: `machine.json` outside `testNames`, at `$.roughEdges.recognizer.files[250].path` and `$.limitsAndDefaults.recognizer.files[253].path`; `reference/cliffs.html`; and `reference/rough-edges.html`. It appears in neither test-name projection. To reproduce, add a census after `readSite(result.report.site)` in the new render test. Iterate each `[file, body]` for the `omitted` and `withheldName` sentinels and `git('rev-parse', 'HEAD:' + omitted)`. Recursively walk the parsed machine member to print matching value paths. Run the same added test against both revisions, overlaying only the test function at the predecessor. The heading and count assertions also confirm a single final site directory, `site/0`.

[Inferred] The scoped result satisfies RFC2-24's “exactly one primary reason,” RFC6-17's “membership count and epistemic composition,” and RFC6-22's “same epistemic states” for the declared test-name population. RFC7-34 requires recovery “by label, text, or structure,” which the two keyboard-disclosed reason/action rows provide. VIS-2 keeps the unexamined candidate Unknown. SEC-5 requires that screened content “is excluded; a matching exclusion is rendered,” borne out by the denied object remaining unread and the exclusion count rendered. The unchanged path disclosures in the unrelated projections have no effect on the amended cap. CC-REV-2's “same logical change” is represented by consistent spec, diff, coverage and controls. CC-SPEC-8's per-consequence matrix and CC-SPEC-11's declared-scope coverage preserve their populations. This is a scoped review record under D13, with the candidate still unadopted.

## Repeatable checks

```sh
./node_modules/.bin/vitest run --project integration packages/polaris-dossier/src/render.test.ts -t 'reports the reason for a screened-out test candidate beyond the file list'
./node_modules/.bin/vitest run --project unit packages/polaris-dossier/src/test-names.test.ts
SYZYGY_POC_BROWSER=/home/orca/.cache/ms-playwright/chromium-1223/chrome-linux64/chrome ./node_modules/.bin/vitest run --project e2e apps/three-surface-poc/src/polaris-generation/dossier-test-names.browser.test.ts
```

[Observed] For the mutation, change the single loop line in `packages/polaris-dossier/src/test-names.ts` in the disposable clone and rerun the exact isolated integration command:

```diff
-    for (const [index, file] of files.entries()) {
+    for (const [index, file] of files.slice(0, TEST_NAMES_READ_LIMIT).entries()) {
```

[Observed] Mutant exit 1, one test failed (181 skipped). The exact ordinary render control fails on its machine count object at `render.test.ts:1082:18`. The runner's diagnostic excerpt follows verbatim:

```text
AssertionError: expected { rule: 'js-test-call', …(12) } to match object { candidates: 251, inferred: +0, …(4) }
(7 matching properties omitted from actual)

- Expected
+ Received

@@ -4,15 +4,10 @@
    "inferred": 0,
    "names": 0,
    "unknown": 251,
    "unknownByReason": [
      {
-       "files": 1,
-       "filesNotListed": 1,
-       "reason": "excluded-content",
-     },
-     {
        "files": 250,
        "filesNotListed": 0,
        "reason": "mapping-coverage-absent",
      },
    ],
```
