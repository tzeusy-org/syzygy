import type { LocalPage, LocalPageItem } from '@syzygy/polaris-generation-core/live';
import { DOSSIER_STYLE as tokens } from './dossier-style-tokens.js';

type Escape = (value: string) => string;

export const ACCOUNT_REPORT = { path: 'how-this-dossier-was-made.html', title: 'How this dossier was made' } as const;
export const ACCOUNT_PART_PATHS: ReadonlySet<string> = new Set(['understanding.html', 'discovery.html', 'clarifications.html', 'executions.html']);

export const REPORT_CSS = `.dossier-report{overflow-wrap:anywhere}`
  + `.report-counts{display:flex;flex-wrap:wrap;gap:${tokens.spacing.small} ${tokens.spacing.large};margin-block:${tokens.spacing.standard}}`
  + `.report-counts div{display:flex;flex-direction:column-reverse}.report-counts dt{color:var(--muted);font-size:${tokens.type.bodySmall}}`
  + `.report-counts dd{margin:${tokens.spacing.none};font-weight:${tokens.type.strongWeight};font-variant-numeric:tabular-nums}`
  + `.dossier-report tbody th{text-align:left;vertical-align:top}.report-records{margin-block:${tokens.spacing.small}}`;

export function reportLead(answer: string, counts: NonNullable<LocalPage['report']>['counts'], escape: Escape): string {
  const identifiers = reportIdentifiers(escape);
  return `<div class="report-lead"><p>${escape(identifiers.text(answer))}</p><dl class="report-counts">${counts.map(({ label, value }) =>
    `<div><dt>${escape(label)}</dt><dd>${escape(identifiers.text(String(value)))}</dd></div>`).join('')}</dl>${identifiers.details()}</div>`;
}

export function reportList(rows: readonly string[], summary: string, escape: Escape): string {
  if (rows.length === 0) return '';
  const list = `<ul>${rows.join('')}</ul>`;
  return rows.length > 10 ? `<details><summary>${escape(summary)} (${rows.length})</summary>${list}</details>` : list;
}

/** Keep screened identifiers recoverable without giving them visual priority in the report. */
export function reportIdentifiers(escape: Escape, initial: readonly string[] = []) {
  const records = new Set(initial);
  return {
    text(value: string): string {
      return value.replace(/(?<![0-9a-f])[0-9a-f]{40}(?:[0-9a-f]{24})?(?![0-9a-f])/giu, digest => {
        records.add(digest);
        return '[record identifier]';
      });
    },
    details(): string {
      return records.size === 0 ? '' : `<details class="report-records"><summary>Record identifiers (${records.size})</summary><ul>${[...records].map(record =>
        `<li><code>${escape(record)}</code></li>`).join('')}</ul></details>`;
    },
  };
}

export function reportPartId(path: string): string {
  return `page-${path.slice(0, -'.html'.length)}`;
}

export function reportPart(
  part: LocalPage,
  level: 1 | 2,
  item: (entry: LocalPageItem, table: boolean) => string,
  escape: Escape,
): string {
  const heading = level === 1 ? 'h1' : 'h2';
  const subheading = level === 1 ? 'h2' : 'h3';
  const groups = part.groups.map(group => {
    const identifiers = reportIdentifiers(escape);
    const note = escape(identifiers.text(group.note));
    const rows = group.items.map(entry => item(entry, group.columns !== undefined));
    let body = `<p>${escape(group.empty)}</p>`;
    if (rows.length > 0) {
      body = group.columns === undefined
        ? reportList(rows, group.heading, escape)
        : `<table><thead><tr>${group.columns.map(column => `<th scope="col">${escape(column)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
    }
    return `<section id="${escape(group.id)}" data-reading-level="1" data-topics=""><${subheading}>${escape(group.heading)}</${subheading}>`
      + `<p class="group-note">${note}</p>${body}${identifiers.details()}</section>`;
  });
  const report = part.report;
  const lead = report === undefined ? '' : reportLead(report.answer, report.counts, escape);
  return `<section id="${escape(reportPartId(part.path))}" data-topics=""><${heading}>${escape(part.title)}</${heading}>`
    + `${lead}<p>${escape(part.intro)}</p>${groups.join('')}</section>`;
}
