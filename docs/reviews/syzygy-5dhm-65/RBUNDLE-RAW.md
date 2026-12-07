# Fresh-Context Specification Review — `openspec/changes/dossier-bundle/` (`REQ-polaris-generation-034` v2.121)

## Subject & Digest Binding

- **Worktree:** `/home/orca/orca/projects/syzygy/.worktrees/parallel-agents/syzygy-5dhm.65`
- **Artifact under review:** `openspec/changes/dossier-bundle/` (`proposed/polaris-generation/spec.md`, `SEMANTIC-DELTA.md`, `GOVERNING-DEPENDENCIES.json`, `proposal.md`, `design.md`, `tasks.md`, `README.md`, `.openspec.yaml`)
- **Candidate spec SHA-256 (`[Observed]`):** `e01e188d93c42309583a130a3ebf2b30764b9d46943f1d72acdb797b46c6386c` (`1,435,005` bytes, `4,584` lines, `648` scenarios)
- **Predecessor spec SHA-256 (`[Observed]`):** `openspec/changes/dossier-doc-commands-and-drift/proposed/polaris-generation/spec.md` = `6da398e847c2c0f1e8892a612cf22a5cdb4b52e8b429c0ba615accf430d7aaa1` (`1,424,600` bytes, `4,551` lines, `643` scenarios)
- **Governing references checked (`[Observed]`):** `.syzygy/governance/doctrine/vision.md` (VIS-1–VIS-7), `.syzygy/governance/doctrine/security.md` (SEC-1–SEC-5), `.syzygy/governance/contracts/candidates/policy-candidates/SPECIFICATION-ACCEPTANCE-POLICY-CANDIDATE.md` (CC-SPEC-1–11).

## Verdict

**`CONFIRM`**

## Verification Summary

1. **Exact diff & predecessor preservation (`[Observed]`):** Programmatic line-level diff (`difflib.SequenceMatcher`) between predecessor v2.118 and candidate v2.121 shows exactly three diff hunks:
   - Header replacement at lines `1–3` (title and candidate v2.121 preamble).
   - Insertion of 3 normative paragraphs at lines `769–774` (+6 lines including blank separators).
   - Insertion of 5 scenarios at lines `4558–4584` (+27 lines including blank separators).
   - Every requirement line from line 4 onward and all 643 predecessor scenarios are carried byte-identically and in order (`643 -> 648` scenarios in `REQ-polaris-generation-034`). The portfolio-wide total (`1024 -> 1029` across 41 requirements) is `[Inferred]` from `SEMANTIC-DELTA.md` plus the observed `+5` delta (other 40 requirements were not read per fresh-context scope).
2. **`GOVERNING-DEPENDENCIES.json` & CC-SPEC-2/3 (`[Observed]`):** `GOVERNING-DEPENDENCIES.json` matches the exact sorted union of `REQ-polaris-generation-034`'s YAML `warrants` block (lines `2774–2783`) across all six closed classes (`doctrine: 8`, `contracts: 18`, `policies: 4`, `decisions: 9`, `topology: 0`, `parent_requirements: 11`). Requirement identity `REQ-polaris-generation-034` is amended in place (CC-SPEC-3).
3. **Acceptance Criteria & CC-SPEC-4 falsifiability (`[Observed]` / `[Inferred]`):**
   - **AC 1 (single-directory bundle, relative links, non-circular digest, provenance first page):** `[Observed]` Lines 769, 771, 773 and Scenarios 1–2 specify `dossier/<path>`, `index.html`, and `bundle-manifest.json`. Digest layering is mathematically non-circular (`[Inferred]`): `contentDigest` covers sorted `dossier/*` entries only (displayed in `index.html`), while `manifestDigest` covers `{ format, contentDigest, provenance, files }` over `index.html` + `dossier/*` (excluding `bundle-manifest.json` itself), independently recomputable by `verifyDossierBundle`. `index.html` specifies target commit SHA/label, deterministic UTC ISO-8601 date from `steps.jsonl` render step (or `pinnedAt` fallback with `dateBasis`), honest review state (`reviewed`, `partially-reviewed`, `unreviewed`, `fast-draft-unreviewed`), declared provider/tool/version/model (`[Inferred]`), and source policy identity/version/SHA-256 digest (`[Inferred]`).
   - **AC 2 (fast-draft banner propagation & tamper refusal):** `[Observed]` Line 771 and Scenario 3 require the exact `FAST_MODE_BANNER` literal (`class="fast-draft-banner"`, `role="note"`, `data-fast-mode="true"`) on `index.html` and 100% of bundled `dossier/**/*.html` pages, plus fail-closed consistency verification across `run.json`, `brief.json` (when present), `site/<n>/machine.json`, and every HTML page.
   - **AC 3 (relocatable zero-broken-links with denominator):** `[Observed]` Line 773 and Scenario 1 require `auditBundleLinks` and `verifyDossierBundle` to enforce strictly relative URLs (rejecting `/...`, `//...`, and all URI schemes) and `#fragment` resolution on every HTML page from any copied/moved directory, returning explicit denominators (`filesVerified`, `htmlFilesChecked`, `linksChecked > 0`, `fragmentsChecked`).
   - **AC 4 (local write-only-to-`--out`, read-only `<run>`, no exposure beyond tailnet):** `[Observed]` Line 769 and Scenarios 1, 4, 5 require atomic sibling staging into a new non-overlapping `--out`, zero writes into `<run>` (succeeding on read-only `<run>`), symlink/traversal/overlap refusal, zero network module imports or sockets, and exit-2 CLI refusal on unknown exposure flags (`--serve`, `--port`, `--host`, `--publish`, `--share`, `--upload`, `--public`, `--remote`).
   - **AC 5 (unchanged render, frozen manifests, provider golden):** `[Observed]` Line 773 and Scenario 5 explicitly bind byte-identity of `syzygy dossier render` outputs, all five frozen protocol manifests, and `dossier-render-provider-golden.test.ts`.
4. **Doctrine alignment (`[Observed]` / `[Inferred]`):**
   - **VIS-2:** Honest Unknown/Inferred labeling on review state, declared provider, and bound policy metadata; no green fabricated without evidence; `linksChecked > 0` prevents vacuous pass.
   - **VIS-4:** Falls outside all four owner-decision classes (`[Inferred]`): touches no doctrine, preserves SEC-5 fail-closed screening unchanged, writes only to operator-supplied `--out`, and offers zero exposure beyond the tailnet (explicitly preserving VIS-4 class 4). Lawfully agent-adoptable.
   - **SEC-2 / SEC-5:** Local-only export sends nothing to any provider; `dossier/` copies rendered disclosures verbatim; all provenance strings emitted to `index.html` or `bundle-manifest.json` pass the run's unchanged `screen.screenBody` fail-closed (`stage: "screen"`), with strict CSP and zero `<script>`.

## Blocking Findings

None.

## Non-Blocking Notes

1. **`brief.json` optionality wording (`[Observed]`):** Line 771 specifies checking `brief.json (when present)`, whereas Scenario 3 (line 4574) says "any missing/corrupt/symlinked metadata file, refuses fail-closed". In implementation tests, distinguish clearly between mandatory metadata files (`run.json`, `site/<n>/machine.json`, whose absence must refuse) and optional `brief.json` (which must refuse if symlinked, corrupt, or disagreeing when present).
2. **`reviewState.status` mapping table (`[Inferred]`):** Line 771 names the four output states (`reviewed`, `partially-reviewed`, `unreviewed`, `fast-draft-unreviewed`) derived fail-closed from `site/<n>/machine.json`'s `reviewStatus` and fast-mode state, without enumerating in prose the exact predicate distinguishing `reviewed` vs `partially-reviewed` vs `unreviewed`. Pin each case with literal fixture assertions in `bundle.test.ts` so no partial/missing review can ever map to `reviewed`.
3. **`steps.jsonl` malformed-line edge case (`[Inferred]`):** Line 771 explicitly requires failing closed if `steps.jsonl` is a symlink, non-regular file, or exceeds `RUN_TREE_BOUNDS.log`; ensure malformed JSONL lines in `steps.jsonl` also fail closed rather than silently falling back to `pinnedAt`.
4. **`SEMANTIC-DELTA.md` "## Removed" phrasing (`[Observed]`):** Line 26 records `0 lines are removed`, which is exact for requirement and scenario lines (`4..4551`), while lines `1–3` (candidate header/preamble) were replaced as standard for versioned REQ-034 deltas. No action required.
