import type { LocalDocsAndCode } from '@syzygy/polaris-generation-core/live';
import { stripTokens, type PoleGlossaryTerm } from './dossier-pole-test-strip.js';
import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';
import { escapeHtml as escape } from './draft-preview.js';

/** Pole "Where docs and code disagree" callout (syzygy-5dhm.121, pursuit move R24 slice 3):
 * rule `pole-disagreements` version 1.
 *
 * Deterministic, non-suppressible surfacing of `disagrees` rows (configuration defaults from `doc-default` v1 and CLI flag defaults
 * from `doc-command-flag` v1) on every Pole page that covers them:
 * - Match tiers (highest wins):
 *   3: exact path match — `code.path` or `doc.document` is cited on this Pole page;
 *   2: unit match — `code.path`'s top-level unit (`path.slice(0, path.indexOf('/'))`) matches a top-level unit cited on this Pole page;
 *   1: glossary match — `stripTokens(name)` shares a complete glossary-term token form with a Pole glossary term.
 * - Ranking: matchTier desc, sourceKind (`config-default` before `command-flag`), name asc, code.path asc, code.line asc,
 *   doc.document asc, doc.line asc, id asc (UTF-16 code units).
 * - Cap: `POLE_DISAGREEMENTS_LIMIT = 8` items per Pole, with any remainder disclosed and linked to `reference/docs-and-code.html`.
 * - Non-suppressible: derived solely from `docsAndCode` + cited paths/glossary, never opt-outable by any author draft field.
 * - No `<script>`, every dynamic string HTML-escaped, no fragment target inside `<details>`, page-local CSS only when rendered. */

export const POLE_DISAGREEMENTS_RULE = 'pole-disagreements' as const;
export const POLE_DISAGREEMENTS_RULE_VERSION = 1 as const;
export const POLE_DISAGREEMENTS_LIMIT = 8;

export const POLE_DISAGREEMENTS_CSS = `.pole-disagreements{margin:${tokens.spacing.section} ${tokens.spacing.none};padding:${tokens.spacing.cardInset} ${tokens.spacing.standard};background:var(--d-warn-tint);border:${tokens.line.hairline} solid var(--line);border-left:${tokens.line.emphasis} solid var(--amber);border-radius:${tokens.radius.panel}}`
  + `.pole-disagreements h2{margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.labelGap};font-size:${tokens.type.poleHeading}}.pole-disagreements-note{margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.mediumSmall};font-size:${tokens.type.compact};color:var(--muted)}`
  + `.pole-disagreements-list{margin:${tokens.spacing.none};padding-left:${tokens.spacing.listInset};display:grid;gap:${tokens.spacing.labelGap};overflow-wrap:anywhere}.pole-disagreements-more{margin:${tokens.spacing.mediumSmall} ${tokens.spacing.none} ${tokens.spacing.none};font-size:${tokens.type.compact}}`;

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const unitOf = (path: string): string | null => {
  const slash = path.indexOf('/');
  return slash < 0 ? null : path.slice(0, slash);
};

export type PoleDisagreementSource = 'config-default' | 'command-flag';
export type PoleDisagreementMatch = 'exact-path' | 'unit' | 'glossary';

export interface PoleDisagreementItem {
  readonly id: string;
  readonly source: PoleDisagreementSource;
  readonly name: string;
  readonly docPath: string;
  readonly docLine: number;
  readonly docValue: string;
  readonly docQuote: string;
  readonly codePath: string;
  readonly codeLine: number;
  readonly codeValue: string;
  readonly codeQuote: string;
  readonly codeBlob: string;
  readonly ruleWords: string;
  readonly matchedBy: PoleDisagreementMatch;
  readonly matchTier: 1 | 2 | 3;
}

export interface PoleDisagreementsSelection {
  readonly items: readonly PoleDisagreementItem[];
  readonly moreCount: number;
  readonly totalMatches: number;
}

/** Deterministic selection of `disagrees` rows covered by a Pole's cited paths, top-level units, or glossary terms. */
export function selectPoleDisagreements(
  docsAndCode: LocalDocsAndCode | undefined,
  citedPaths: ReadonlySet<string>,
  terms: readonly PoleGlossaryTerm[],
  limit = POLE_DISAGREEMENTS_LIMIT,
): PoleDisagreementsSelection {
  if (docsAndCode === undefined || docsAndCode.state !== 'derived') {
    return { items: [], moreCount: 0, totalMatches: 0 };
  }

  const citedUnits = new Set<string>();
  for (const p of citedPaths) {
    const u = unitOf(p);
    if (u !== null) citedUnits.add(u);
  }
  const compiledTerms = terms
    .map(term => term.forms.map(f => [...stripTokens(f)]).filter(toks => toks.length > 0))
    .filter(forms => forms.length > 0);

  if (citedPaths.size === 0 && citedUnits.size === 0 && compiledTerms.length === 0) {
    return { items: [], moreCount: 0, totalMatches: 0 };
  }

  const matchFor = (name: string, docPath: string, codePath: string): { readonly matchedBy: PoleDisagreementMatch; readonly matchTier: 1 | 2 | 3 } | null => {
    if (citedPaths.has(codePath) || citedPaths.has(docPath)) return { matchedBy: 'exact-path', matchTier: 3 };
    const codeUnit = unitOf(codePath);
    if (codeUnit !== null && citedUnits.has(codeUnit)) return { matchedBy: 'unit', matchTier: 2 };
    if (compiledTerms.length > 0) {
      const nameToks = stripTokens(name);
      if (nameToks.size > 0 && compiledTerms.some(forms => forms.some(form => form.every(tok => nameToks.has(tok))))) {
        return { matchedBy: 'glossary', matchTier: 1 };
      }
    }
    return null;
  };

  const matched: PoleDisagreementItem[] = [];

  const cfg = docsAndCode.configurationDefaults;
  if (cfg !== undefined && cfg.state === 'derived') {
    const ruleWords = `rules ${cfg.rule.rule} version ${cfg.rule.ruleVersion} and ${cfg.codeRule.rule} version ${cfg.codeRule.ruleVersion}`;
    for (const row of cfg.rows) {
      if (row.outcome !== 'disagrees' || row.doc === null || row.code === null) continue;
      const m = matchFor(row.key, row.doc.document, row.code.path);
      if (m === null) continue;
      matched.push({
        id: row.id,
        source: 'config-default',
        name: row.key,
        docPath: row.doc.document,
        docLine: row.doc.line,
        docValue: row.doc.value,
        docQuote: row.doc.quote,
        codePath: row.code.path,
        codeLine: row.code.line,
        codeValue: row.code.value ?? '',
        codeQuote: row.code.quote,
        codeBlob: row.code.blob,
        ruleWords,
        ...m,
      });
    }
  }

  const cmd = docsAndCode.commandsAndFlags;
  if (cmd !== undefined && cmd.state === 'derived') {
    const ruleWords = `rule ${cmd.rule.rule} version ${cmd.rule.ruleVersion}`;
    for (const row of cmd.rows) {
      if (row.outcome !== 'disagrees' || row.doc === null || row.code === null) continue;
      const m = matchFor(row.name, row.doc.document, row.code.path);
      if (m === null) continue;
      matched.push({
        id: row.id,
        source: 'command-flag',
        name: row.name,
        docPath: row.doc.document,
        docLine: row.doc.line,
        docValue: row.doc.value ?? '',
        docQuote: row.doc.quote,
        codePath: row.code.path,
        codeLine: row.code.line,
        codeValue: row.code.value ?? '',
        codeQuote: row.code.quote,
        codeBlob: row.code.blob,
        ruleWords,
        ...m,
      });
    }
  }

  matched.sort((a, b) =>
    (b.matchTier - a.matchTier)
    || (a.source === b.source ? 0 : a.source === 'config-default' ? -1 : 1)
    || byCodeUnit(a.name, b.name)
    || byCodeUnit(a.codePath, b.codePath)
    || (a.codeLine - b.codeLine)
    || byCodeUnit(a.docPath, b.docPath)
    || (a.docLine - b.docLine)
    || byCodeUnit(a.id, b.id));

  const capped = matched.slice(0, limit);
  return { items: capped, moreCount: Math.max(0, matched.length - capped.length), totalMatches: matched.length };
}

/** Render the non-suppressible Pole disagreement callout, or empty string when zero disagreements match this Pole. */
export function renderPoleDisagreementsCallout(
  selection: PoleDisagreementsSelection,
  revision: string,
  docsAndCodeHref: string,
): string {
  if (selection.items.length === 0) return '';
  const items = selection.items.map(item => {
    const kindWords = item.source === 'config-default' ? 'Configuration default' : 'CLI flag default';
    return `<li data-disagreement-id="${escape(item.id)}" data-disagreement-source="${escape(item.source)}" data-disagreement-name="${escape(item.name)}" data-disagreement-match="${escape(item.matchedBy)}" data-doc-path="${escape(item.docPath)}" data-doc-line="${item.docLine}" data-code-path="${escape(item.codePath)}" data-code-line="${item.codeLine}" data-epistemic="observed">`
      + `${escape(kindWords)} <strong>${escape(item.name)}</strong>: `
      + `${escape(`document ${item.docPath} line ${item.docLine} states ${item.docValue}`)} (<q>${escape(item.docQuote)}</q>) `
      + `${escape(`while ${item.codePath} line ${item.codeLine} sets ${item.codeValue}`)} (<q>${escape(item.codeQuote)}</q>). `
      + `Disagrees. <span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Observed; document ${item.docPath} line ${item.docLine} states ${item.docValue} while ${item.codePath} line ${item.codeLine} (blob ${item.codeBlob}) sets ${item.codeValue}; read by Syzygy by ${item.ruleWords} at revision ${revision}.`)}</span></li>`;
  }).join('');
  const more = selection.moreCount === 0
    ? `<p class="pole-disagreements-more">Full reconciliation on <a href="${escape(docsAndCodeHref)}">Docs and code</a>.</p>`
    : `<p class="pole-disagreements-more">${escape(`${selection.moreCount} more matching ${selection.moreCount === 1 ? 'disagreement' : 'disagreements'} on `)}<a href="${escape(docsAndCodeHref)}">Docs and code</a>.</p>`;
  return `<aside class="pole-disagreements" id="docs-and-code-disagreements" aria-label="Where docs and code disagree" data-callout-rule="${POLE_DISAGREEMENTS_RULE}" data-callout-rule-version="${POLE_DISAGREEMENTS_RULE_VERSION}" data-epistemic="observed">`
    + `<h2>Where docs and code disagree</h2>`
    + `<p class="pole-disagreements-note">Observed disagreements between admitted documents and repository files covered by this Pole (rule ${POLE_DISAGREEMENTS_RULE} version ${POLE_DISAGREEMENTS_RULE_VERSION}; derived directly from repository files, never suppressible by the author).</p>`
    + `<ul class="pole-disagreements-list">${items}</ul>${more}</aside>`;
}
