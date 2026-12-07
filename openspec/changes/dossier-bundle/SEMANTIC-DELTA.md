# Semantic Delta — Dossier portable single-directory bundle (REQ-polaris-generation-034 v2.121)

## Summary

[Inferred] Extends `REQ-polaris-generation-034` (from v2.118 CLI commands and flags, Pole disagreement callouts, and R1 planted-drift scoring) with pursuit 2026-11-21b move R13 slice 3 (`syzygy-5dhm.65`, A-384 `keep`): adds a local, read-only single-directory bundle command (`syzygy dossier bundle <run> --out <dir> [--site <n>]`, `packages/polaris-dossier/src/bundle.ts`) and standalone verifier (`verifyDossierBundle`). The bundle contains byte-identical copies of admitted `.html` and `.json` files from `site/<n>/` under `dossier/`, a self-contained static provenance first page `index.html` (strict CSP first in `<head>`, zero `<script>`, dark/light/print/reduced-motion CSS) naming the pinned commit, deterministic UTC ISO-8601 date from the run/render record, honest review state (`reviewed`, `partially-reviewed`, `unreviewed`, or `fast-draft-unreviewed`), operator-declared provider (`[Inferred]`, never secrets), source screening policy identity/version/SHA-256 digest (`[Inferred]`), and non-circular `contentDigest`, plus `bundle-manifest.json` (`polaris-dossier-bundle-manifest/1`) carrying sorted `{ path, bytes, sha256 }` entries, `contentDigest`, and non-circular `manifestDigest`. Fast-draft bundles carry the exact `FAST_MODE_BANNER` into `index.html` and 100% of bundled HTML pages with fail-closed metadata checks across `run.json`, `brief.json`, `machine.json`, and every HTML page; `auditBundleLinks` and `verifyDossierBundle` verify 100% of links and `#fragment` targets are strictly relative and resolve from any directory with explicit denominators; symlinks, path traversal, existing/overlapping `--out`, SEC-5 secret matches, and tampering fail closed; nothing is written into `<run>`; no command or flag offers exposure beyond the tailnet; and existing `render` outputs, all five frozen protocol manifests, and provider-mode golden bytes (`dossier-render-provider-golden.test.ts`) remain byte-identical.

## Composition

[Observed] The version-chain predecessor is `openspec/changes/dossier-rationale-scout/proposed/polaris-generation/spec.md` (version 2.120, row A-440, commit `5d23c964d50ed00dc89722d1addd55f45cb705ea`, tag `polaris-dossier-rationale-scout-v2.120`). The predecessor text of `REQ-polaris-generation-034` is in `openspec/changes/dossier-doc-commands-and-drift/proposed/polaris-generation/spec.md` (version 2.118, row A-438, commit `d25be6439f7c77268ccaefb19a36590a2ea7a884`, tag `polaris-dossier-doc-commands-and-drift-v2.118`; sha256 `6da398e847c2c0f1e8892a612cf22a5cdb4b52e8b429c0ba615accf430d7aaa1`). [Inferred] Once adopted, this version's complete MODIFIED REQ-polaris-generation-034 (`openspec/changes/dossier-bundle/proposed/polaris-generation/spec.md`, sha256 `e681c81ba4f9f0b6ab646e6b34dbf19af4acebd4879d4a3e83a7d1c8a7311681`) replaces REQ-polaris-generation-034, composed after version 2.120. Its ID, Source line, Scope line, name and warrants block are unchanged, so `GOVERNING-DEPENDENCIES.json` is REQ-polaris-generation-034's warrant union, byte for byte.

## Carried unchanged

[Observed] Of the predecessor REQ-polaris-generation-034's 4,551 lines and 643 scenarios, all predecessor requirement lines and all 643 scenarios are carried unchanged and in order; 3 normative paragraphs and 5 scenarios are inserted (`643 -> 648` in REQ-polaris-generation-034, `1024 -> 1029` total effective scenarios across 41 requirements).

## Added

[Observed] 3 normative paragraphs and 5 scenarios are inserted:
- "Single-directory bundle opens from any directory with all relative links and fragments resolving and non-circular digests recomputed"
- "Provenance first page presents commit, deterministic date, honest review state, declared provider, source policy version and digest, and content manifest digest"
- "Fast-draft bundle carries the unreviewed banner into the provenance first page and every bundled HTML page and fails closed on metadata tampering"
- "Bundle builder and verifier refuse symlinks, path traversal, SEC-5 secret matches, and post-export tampering fail-closed"
- "No command offers exposure beyond the tailnet and existing render, frozen manifests, and provider-mode golden bytes remain unchanged"

## Removed

[Observed] 0 lines are removed.

## Effect on bytes

[Observed] Adds `packages/polaris-dossier/src/bundle.ts`, `packages/polaris-dossier/src/bundle.test.ts` (unit), and `packages/polaris-dossier/src/bundle-flow.test.ts` (integration, registered in `vitest.tiers.ts`), and updates `packages/polaris-dossier/src/cli.ts`, `packages/polaris-dossier/src/cli.test.ts`, `packages/polaris-dossier/src/cli-table.test.ts`, and `packages/polaris-dossier/src/agent-texts.test.ts`. Existing `syzygy dossier render` outputs, all 5 frozen protocol manifests, and every provider-mode golden byte (`dossier-render-provider-golden.test.ts`) are unchanged.
