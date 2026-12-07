import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';
import { ACCOUNT_REPORT, reportIdentifiers, reportList } from './dossier-report.js';
import { REVIEW_STATUS_REGION, reviewPageOnly, REVIEW_STATUS_REGION_OPEN, type EvidenceAnchor, type LocalDisclosureItem } from '@syzygy/polaris-generation-core/live';

/**
 * Markup the multi-page dossier renderer adds for an operator-agent run
 * (syzygy-qkea.10): the run disclosure, the named review-status region and
 * RFC7-10 anchors. Pure; every string passes through the renderer's escape.
 */

/** The machine view of an operator-agent render, written beside `dossier.json`; not a manifest page. */
export const LOCAL_MACHINE_VIEW = 'machine.json';

export { REVIEW_STATUS_REGION };

export const LOCAL_CSS = `.run-disclosure{border-block:${tokens.line.hairline} solid var(--line);padding:${tokens.spacing.small} ${tokens.spacing.standard};font-size:${tokens.type.bodySmall}}`
  + `.run-disclosure ul{margin:${tokens.spacing.small} ${tokens.spacing.none}}.review-status{border-top:${tokens.line.hairline} solid var(--line);margin-top:${tokens.spacing.section};`
  + `font-size:${tokens.type.bodySmall}}.review-status h2{margin-top:${tokens.spacing.none}}.verified-quote{font-style:normal}.anchor-link,.evidence-anchor{font:${tokens.type.sourceHint}/${tokens.type.bodyLeading} var(--font-mono);`
  + `overflow-wrap:anywhere}.evidence-anchor dt{font-weight:${tokens.type.strongWeight}}.non-normative{color:var(--muted)}`
  + `.quote-withheld,.unknown-reason,.executions,.group-note,.read-note{color:var(--muted);font-size:${tokens.type.bodySmall}}`;

/** Stylesheet for the fast-mode unreviewed-draft banner (R5 S4, syzygy-5dhm.34): emitted only on fast-mode pages so non-fast and provider pages stay byte-identical. */
export const FAST_MODE_BANNER_CSS = `.fast-draft-banner{background:var(--d-warn-tint);color:var(--ink);border:${tokens.line.hairline} solid var(--amber);`
  + `border-left:${tokens.line.section} solid var(--amber);padding:${tokens.spacing.small} ${tokens.spacing.standard};`
  + `margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.small};font-weight:${tokens.type.strongWeight};font-size:${tokens.type.bodySmall}}`
  + `@media print{.fast-draft-banner{border-radius:${tokens.radius.none};box-shadow:none}}`;

type Escape = (value: string) => string;

const labelled = (item: LocalDisclosureItem, escape: Escape): string =>
  `<li data-disclosure-id="${escape(item.id)}"${item.label === null ? '' : ` data-label="${escape(item.label)}"`}>${escape(item.text)}${item.label === null ? '' : ` <span class="marking ${escape(item.label.toLowerCase())}">[${escape(item.label)}]</span>`}</li>`;

/** The run disclosure as a list, for the appendix (dossier spec v1.5). */
export function disclosureList(items: readonly LocalDisclosureItem[], escape: Escape, report = false): string {
  if (!report) return `<ul>${items.map(item => labelled(item, escape)).join('')}</ul>`;
  const identifiers = reportIdentifiers(escape);
  const rows = items.map(item => labelled({ ...item, text: identifiers.text(item.text) }, escape));
  return `${reportList(rows, 'Run disclosure', escape)}${identifiers.details()}`;
}

/** The named review-status region. The review page shows packet identities in readable groups, and it alone shows the cost line
 * (REQ-polaris-generation-033 version 2.45) and the newcomer reader's answers (REQ-polaris-generation-035 version 2.82). */
export function regionMarkup(items: readonly LocalDisclosureItem[], escape: Escape, report = false): (path: string) => string {
  const markup = (showDigests: boolean, hideIdentifiers = false): string => {
    const identifiers = reportIdentifiers(escape);
    const lines = items.filter(item => showDigests || !reviewPageOnly(item.id)).map(item => {
      const text = showDigests || item.label === 'Unknown' ? item.text
        : item.text.replace(/bound to packet [0-9a-f]{64}(?![0-9a-f])/gi, 'bound to the packet shown on the review page');
      // Other status text can contain a long identifier, such as a path in a refusal. Keep its visible digits in order.
      return labelled({ ...item, text: hideIdentifiers ? identifiers.text(text) : text.replace(/[0-9a-f]{64,}/gi, digits => digits.replace(/.{8}(?=.)/g, '$& ')) }, escape);
    }).join('');
    return `${REVIEW_STATUS_REGION_OPEN}<h2>Review status</h2><ul style="overflow-wrap:anywhere">${lines}</ul>${identifiers.details()}</aside>`;
  };
  const review = markup(true, report);
  const other = markup(false);
  const otherReport = report ? markup(false, true) : other;
  return path => path === 'review.html' ? review : path === ACCOUNT_REPORT.path || path === 'appendix.html' || path === 'size-report.html' ? otherReport : other;
}

/** The anchor as data attributes, for the inline link beside a quotation. */
export function anchorAttributes(anchor: EvidenceAnchor, escape: Escape): string {
  return ` data-anchor-class="${escape(anchor.targetClass)}" data-anchor-identifier="${escape(anchor.identifier)}" data-anchor-algorithm="${escape(anchor.algorithm)}"`
    + `${anchor.fragment === null ? '' : ` data-anchor-fragment="${anchor.fragment.start}-${anchor.fragment.end}"`} data-anchor-target-state="${escape(anchor.targetState)}"`;
}

/** The anchor as the source page states it: its class, the recomputed identifier with its algorithm, the byte range, the revision, and
 * the path as a label. */
export function anchorDetails(anchor: EvidenceAnchor, escape: Escape): string {
  return `<dl class="evidence-anchor"${anchorAttributes(anchor, escape)}><dt>Anchor class</dt><dd>evidence artifact identifier with integrity digest (RFC7-10)</dd>`
    + `<dt>Identifier and integrity digest</dt><dd><code>${escape(anchor.algorithm)}:${escape(anchor.identifier)}</code>, the blob's object identifier, recomputed by Syzygy from the bytes it read</dd>`
    + `<dt>Byte range</dt><dd>${anchor.fragment === null ? 'the whole blob' : `${anchor.fragment.start}–${anchor.fragment.end}`}</dd>`
    + `<dt>Target state</dt><dd>revision <code>${escape(anchor.targetState)}</code></dd>`
    + `<dt>Path</dt><dd>${escape(anchor.pathLabel)} (a label, not the anchor's identity)</dd></dl>`;
}
