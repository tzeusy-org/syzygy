import type { LocalPageItem, LocalTestName, LocalTestNames } from '@syzygy/polaris-generation-core/live';
import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';
import { escapeHtml as escape } from './draft-preview.js';

/** Pole "What the tests pin down" strip (REQ-polaris-generation-034 version 2.110, syzygy-5dhm.48):
 * rule `pole-test-strip` version 1.
 *
 * Pure, deterministic selection of listed declared test names overlapping a Pole's linked glossary terms:
 * - Tokenization (`stripTokens`): NFKC-normalize, split camelCase and acronym boundaries, lowercase,
 *   split on non-alphanumeric runs (`[^\p{L}\p{N}]+`), drop empties, deduplicate.
 * - Overlap: a `LocalTestName` matches a Pole glossary term iff at least one of that term's surface forms
 *   has a non-empty token set that is a subset of `stripTokens(testName.name)`.
 * - Score: number of distinct Pole glossary terms matched (`overlapScore >= 1`).
 * - Ranking: `overlapScore` desc, `path` asc, `line` asc, `name` asc, `id` asc (UTF-16 code units).
 * - Cap: `POLE_TEST_STRIP_LIMIT = 8` items per Pole, with any remainder disclosed.
 * No `<script>`, every dynamic string HTML-escaped, page-local CSS only when rendered. */

export const POLE_TEST_STRIP_RULE = 'pole-test-strip' as const;
export const POLE_TEST_STRIP_RULE_VERSION = 1 as const;
export const POLE_TEST_STRIP_LIMIT = 8;

export const POLE_TEST_STRIP_CSS = `.pole-test-strip{margin:${tokens.spacing.section} ${tokens.spacing.none};padding:${tokens.spacing.cardInset} ${tokens.spacing.standard};background:var(--accent-tint);border:${tokens.line.hairline} solid var(--line);border-left:${tokens.line.emphasis} solid var(--accent);border-radius:${tokens.radius.panel}}`
  + `.pole-test-strip h2{margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.labelGap};font-size:${tokens.type.poleHeading}}.pole-test-strip-note{margin:${tokens.spacing.none} ${tokens.spacing.none} ${tokens.spacing.mediumSmall};font-size:${tokens.type.compact};color:var(--muted)}`
  + `.pole-test-strip-list{margin:${tokens.spacing.none};padding-left:${tokens.spacing.listInset};display:grid;gap:${tokens.spacing.labelGap}}.pole-test-strip-more{margin:${tokens.spacing.mediumSmall} ${tokens.spacing.none} ${tokens.spacing.none};font-size:${tokens.type.compact}}`;

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Rule `pole-test-strip` v1 tokenizer: NFKC, camelCase/acronym split, lowercase, non-alphanumeric split, deduplicated. */
export function stripTokens(text: string): ReadonlySet<string> {
  const split = text
    .normalize('NFKC')
    .replace(/(?<=[\p{Ll}\p{N}])(?=\p{Lu})/gu, ' ')
    .replace(/(?<=\p{Lu})(?=\p{Lu}\p{Ll})/gu, ' ')
    .toLowerCase();
  return new Set(split.split(/[^\p{L}\p{N}]+/u).filter(token => token.length > 0));
}

export interface PoleGlossaryTerm {
  readonly id: string;
  readonly forms: readonly string[];
}

export interface PoleTestStripItem {
  readonly test: LocalTestName;
  readonly matchedTermIds: readonly string[];
  readonly overlapScore: number;
}

export interface PoleTestStripSelection {
  readonly items: readonly PoleTestStripItem[];
  readonly moreCount: number;
  readonly totalMatches: number;
}

/** Extract surface forms for each glossary term linked on a Pole page (excluding Unknown terms). */
export function poleGlossaryTerms(
  glossary: readonly LocalPageItem[],
  linkedTermIds: ReadonlySet<string>,
): PoleGlossaryTerm[] {
  const out: PoleGlossaryTerm[] = [];
  for (const term of glossary) {
    if (term.marking === 'unknown' || !linkedTermIds.has(term.id)) continue;
    const forms = term.term !== undefined
      ? [...new Set([term.term, ...(term.aliases ?? [])])]
      : [term.title ?? term.id];
    out.push({ id: term.id, forms });
  }
  return out;
}

/** Deterministic selection of listed test names overlapping the Pole's glossary terms (rule `pole-test-strip` v1). */
export function selectPoleTestStrip(
  testNames: LocalTestNames | undefined,
  terms: readonly PoleGlossaryTerm[],
  limit = POLE_TEST_STRIP_LIMIT,
): PoleTestStripSelection {
  if (testNames === undefined || testNames.state !== 'derived' || terms.length === 0 || testNames.names.length === 0) {
    return { items: [], moreCount: 0, totalMatches: 0 };
  }
  const compiledTerms = terms.map(term => ({
    id: term.id,
    formTokens: term.forms.map(f => [...stripTokens(f)]).filter(tokens => tokens.length > 0),
  })).filter(t => t.formTokens.length > 0);
  if (compiledTerms.length === 0) return { items: [], moreCount: 0, totalMatches: 0 };

  const matched: PoleTestStripItem[] = [];
  for (const test of testNames.names) {
    const tokens = stripTokens(test.name);
    if (tokens.size === 0) continue;
    const matchedTermIds: string[] = [];
    for (const term of compiledTerms) {
      if (term.formTokens.some(form => form.every(tok => tokens.has(tok)))) {
        matchedTermIds.push(term.id);
      }
    }
    if (matchedTermIds.length > 0) {
      matchedTermIds.sort(byCodeUnit);
      matched.push({ test, matchedTermIds, overlapScore: matchedTermIds.length });
    }
  }

  matched.sort((a, b) =>
    (b.overlapScore - a.overlapScore)
    || byCodeUnit(a.test.path, b.test.path)
    || (a.test.line - b.test.line)
    || byCodeUnit(a.test.name, b.test.name)
    || byCodeUnit(a.test.id, b.test.id));

  const capped = matched.slice(0, limit);
  return { items: capped, moreCount: Math.max(0, matched.length - capped.length), totalMatches: matched.length };
}

/** Render the Pole "What the tests pin down" strip, or empty string when zero tests match. */
export function renderPoleTestStrip(
  selection: PoleTestStripSelection,
  revision: string,
  linkFor: (test: LocalTestName) => string,
  testNamesHref: string,
): string {
  if (selection.items.length === 0) return '';
  const items = selection.items.map(({ test, matchedTermIds }) => {
    const target = linkFor(test);
    const termsAttr = matchedTermIds.join(',');
    const termsText = matchedTermIds.join(', ');
    return `<li data-test-name-id="${escape(test.id)}" data-test-name-path="${escape(test.path)}" data-test-name-line="${test.line}" data-matched-terms="${escape(termsAttr)}" data-epistemic="inferred">`
      + `<span>${escape(test.name)}</span> — <a href="${escape(target)}"><code>${escape(`${test.path}:${test.line}`)}</code></a> `
      + `<span class="derived-mark">Derived by Syzygy</span>`
      + `<span class="visually-hidden ev"> ${escape(`Evidence: label Inferred; declared in ${test.path}, line ${test.line}; matched Pole glossary terms ${termsText}; read by Syzygy by rule ${test.rule} version ${test.ruleVersion} at revision ${revision}. A declared name, never a claim that the test runs or passes.`)}</span></li>`;
  }).join('');
  const more = selection.moreCount === 0 ? ''
    : `<p class="pole-test-strip-more">${escape(`${selection.moreCount} more matching ${selection.moreCount === 1 ? 'test' : 'tests'} on `)}<a href="${escape(testNamesHref)}">the test names page</a>.</p>`;
  return `<aside class="pole-test-strip" id="what-the-tests-pin-down" aria-label="What the tests pin down" data-strip-rule="${POLE_TEST_STRIP_RULE}" data-strip-rule-version="${POLE_TEST_STRIP_RULE_VERSION}" data-epistemic="inferred">`
    + `<h2>What the tests pin down</h2>`
    + `<p class="pole-test-strip-note">Declared test names overlapping this Pole's glossary terms (rule ${POLE_TEST_STRIP_RULE} version ${POLE_TEST_STRIP_RULE_VERSION}; declared names only, never a claim that a test runs or passes).</p>`
    + `<ul class="pole-test-strip-list">${items}</ul>${more}</aside>`;
}
