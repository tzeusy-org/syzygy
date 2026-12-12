# Proposal: Dossier portable single-directory bundle with provenance first page (REQ-polaris-generation-034 v2.121)

## Motivation

Sharing a rendered Polaris dossier inside the tailnet currently requires pointing a reader at a state-directory path. Pursuit 2026-11-21b move R13 slice 3 (`syzygy-5dhm.65`, preserved under A-384 `keep`) calls for a self-contained single-directory bundle with relative links, a checkable manifest digest, and a provenance first page naming the commit, date, review state, declared provider, and source policy version and digest — carrying any unreviewed fast-draft banner into the bundle while offering no exposure beyond the tailnet.

## Proposed change

1. **Single-directory bundle export (`syzygy dossier bundle <run> --out <dir> [--site <n>]`, `packages/polaris-dossier/src/bundle.ts`):** Read `<run>` strictly read-only without following symlinks, copy admitted `.html` and `.json` files of `site/<n>/` byte-for-byte under `dossier/`, render a self-contained static provenance first page `index.html` (strict CSP, zero `<script>`, print/reduced-motion CSS), write `bundle-manifest.json` with non-circular `contentDigest` and `manifestDigest`, and rename atomically into `--out <dir>`.
2. **Provenance first page and fast-draft propagation:** Name the full pinned commit SHA, deterministic UTC ISO-8601 date from the run/render record, honest review state from `site/<n>/machine.json`, declared provider/tool/model (`[Inferred]`, never secrets), source policy identity/version/SHA-256 digest (`[Inferred]`), and `contentDigest`, with SEC-5 screening over all emitted provenance strings and fail-closed fast-draft banner enforcement across `index.html` and 100% of bundled HTML pages.
3. **Relative-link audit and standalone verifier (`auditBundleLinks`, `verifyDossierBundle`):** Verify every link and `#fragment` across every HTML page in the bundle is strictly relative and resolves within any directory location (explicit denominator asserted), verify every file's size and SHA-256 plus recomputed `contentDigest` and `manifestDigest`, and fail closed on symlinks, extra/missing files, tampering, or exposure flags.
