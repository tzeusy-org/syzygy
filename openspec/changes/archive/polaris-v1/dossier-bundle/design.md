# Design: Dossier portable single-directory bundle with provenance first page

## Invariants

1. **Non-circular cryptographic commitment (`bundle.ts`):**
   - Rendered site files live verbatim under `dossier/<path>`, keeping every internal link and rendered-design packet digest byte-for-byte intact.
   - `contentDigest = sha256(encodeCanonicalJson({ format: "polaris-dossier-bundle-content/1", files: dossierEntries }))` covers all `dossier/*` files sorted by code unit. Because it excludes `index.html` and `bundle-manifest.json`, `index.html` displays `contentDigest` with zero circularity.
   - `manifestDigest = sha256(encodeCanonicalJson({ format: "polaris-dossier-bundle-manifest/1", contentDigest, provenance, files: allEntries }))` covers `index.html` and all `dossier/*` files sorted by code unit (excluding `bundle-manifest.json` itself), stored in `bundle-manifest.json` and printed in the command report.
2. **Strict relative-link and fragment resolution (`auditBundleLinks`, `verifyDossierBundle`):**
   - Every `href`, `src`, `action`, `formaction`, `poster`, `xlink:href` attribute and CSS/SVG `url(...)` across `index.html` and all `dossier/**/*.html` must be relative (no `/...`, `//...`, `http:`, `https:`, `file:`, `data:`, `javascript:`, or other URI scheme), resolve within the bundle root to an existing file, and resolve every `#fragment` (including SVG `url(#...)`) to an `id` declared in the target HTML document.
   - `index.html` links only to `dossier/` pages that exist in the bundled site and `bundle-manifest.json`.
3. **Fail-closed security, SEC-5 screening, and local-only boundary:**
   - Zero symlinks allowed along `<run>`, source directories/files, `--out` ancestors/target, or verified bundle directories (`lstatSync` + `readBoundedFile(..., { followLink: false })`); zero `..` traversal or null bytes; atomic sibling staging rename into non-existing `--out` disjoint from `<run>` and the clone; nothing written into `<run>`.
   - Unchanged SEC-5 screening (`screen.screenBody`) screens every emitted provenance string fail-closed; every HTML page passes `pageSinkCspFinding === null` and `pageSinkScriptFinding === null` (zero `<script>`).
   - Fast-mode consistency is checked fail-closed across `run.json`, `brief.json`, `site/<n>/machine.json`, and 100% of rendered HTML files; fast bundles carry exact `FAST_MODE_BANNER` on `index.html` and every bundled HTML page.
   - `bundle.ts` imports zero network modules and `bundle` exposes only `--out` and `--site` (no serve, upload, share, or tailnet-external exposure flags).
   - Existing `render` outputs, all 5 frozen protocol manifests, and `dossier-render-provider-golden.test.ts` remain byte-identical.
