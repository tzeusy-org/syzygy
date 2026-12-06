# Operator-agent dossier page chrome amendment (v2.99)

The predecessors are REQ-polaris-generation-004 in the Lean dossier successor (v2.93), REQ-polaris-generation-034 in dossier review reports (v2.97), and REQ-polaris-generation-035 in dossier newcomer depth (v2.98). [Exact wording diff](REQUIREMENTS.diff). [Replacement requirements](proposed/polaris-generation/spec.md).

| Requirement | Change |
| --- | --- |
| REQ-polaris-generation-004 | Clarifies that in operator-agent mode the persistent navigation provides the contents without a separate `contents.html` page while provider mode retains `contents.html`. Adds 1 scenario. |
| REQ-polaris-generation-034 | Omits `contents.html` in operator-agent mode, places computed-map links on `index.html` below the overview figures / system map, removes `data-hue` and its coloured-dot rule from navigation items, and sets `.review-status` top margin to the section-break token (`1.5rem`, `h2` `margin-top: 0`). Adds 3 scenarios. |
| REQ-polaris-generation-035 | Adds design-review criterion flagging status-like colour on navigation items. Adds 1 scenario. |

Provider mode is unchanged; `dossier-render-provider-golden.test.ts` passes with no golden update. A revert restores `contents.html`, nav `data-hue`, the prior `.review-status` margin and prior design criteria.
