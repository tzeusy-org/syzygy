// Shared visual shell, stylesheet, and HTML escaping for all four pages of a Syzygy site.
// Zero external network requests; WCAG 2.2 AA contrast (>= 4.5:1); responsive down to 320px.
import { companionHref, type SiteCompanions } from './companions.js';
import type { CaptureRecord, SurfaceName } from './contract.js';

type PageKind = 'front' | SurfaceName;

interface PageShellOptions {
  readonly capture: CaptureRecord;
  readonly page: PageKind;
  readonly title: string;
  readonly assetPrefix: '.' | '..';
  readonly bodyHtml: string;
  readonly extraHeadHtml?: string;
  readonly extraScriptsHtml?: string;
  readonly companions?: SiteCompanions;
}

/** Escape arbitrary project or tracker text before inserting it into HTML content or attributes. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const SITE_STYLE_CSS = `/* Syzygy Site Shared Stylesheet — local-only, zero network loads, WCAG 2.2 AA (>= 4.5:1) */
:root {
  --bg-page: #f8f9fa;
  --bg-surface: #ffffff;
  --bg-subtle: #f1f5f9;
  --text-primary: #14191f;
  --text-secondary: #475569;
  --link-color: #0b4f8c;
  --link-hover: #083966;
  --border-color: #cbd5e1;
  --border-strong: #94a3b8;
  --focus-color: #0b4f8c;
  --observed-bg: #e6f4ea;
  --observed-fg: #13522b;
  --observed-border: #1e7a41;
  --inferred-bg: #e8f1fb;
  --inferred-fg: #10457a;
  --inferred-border: #1b65ad;
  --unknown-bg: #fef3c7;
  --unknown-fg: #78350f;
  --unknown-border: #92400e;
  --stale-bg: #fff4e5;
  --stale-fg: #7c2d12;
  --stale-border: #b45309;
  --font-sans: ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  font-size: 100%;
  background: var(--bg-page);
  color: var(--text-primary);
}

[id] {
  scroll-margin-top: 5.5rem;
}

body {
  margin: 0;
  font-family: var(--font-sans);
  line-height: 1.55;
  background: var(--bg-page);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}

a {
  color: var(--link-color);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 2px;
}

a:hover {
  color: var(--link-hover);
}

a:focus-visible,
button:focus-visible,
summary:focus-visible {
  outline: 3px solid var(--focus-color);
  outline-offset: 2px;
  border-radius: 3px;
}

.skip-link {
  position: absolute;
  left: -9999px;
  top: 0.5rem;
  background: var(--link-color);
  color: #ffffff;
  padding: 0.5rem 0.75rem;
  z-index: 100;
  text-decoration: none;
  font-weight: 600;
}

.skip-link:focus {
  left: 0.5rem;
}

.site-nav {
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--bg-surface);
  border-bottom: 1px solid var(--border-color);
  padding: 0.65rem 1rem;
}

.site-nav-inner {
  max-width: 72rem;
  margin: 0 auto;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
}

.site-brand {
  font-weight: 700;
  font-size: 1.05rem;
  color: var(--text-primary);
}

.site-nav-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.site-nav-list a {
  display: inline-block;
  padding: 0.3rem 0.65rem;
  border-radius: 4px;
  text-decoration: none;
  font-weight: 600;
  color: var(--link-color);
}

.site-nav-list a:hover {
  background: var(--bg-subtle);
}

.site-nav-list a[aria-current="page"] {
  background: var(--link-color);
  color: #ffffff;
}

.site-nav-companions {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.5rem;
  padding-top: 0.4rem;
  border-top: 1px solid var(--border-color);
  max-width: 100%;
}

.site-nav-companions-label {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--text-secondary);
}

.site-nav-companions a {
  display: inline-block;
  padding: 0.2rem 0.55rem;
  border-radius: 4px;
  border: 1px solid var(--inferred-border);
  background: var(--inferred-bg);
  color: var(--link-color);
  font-size: 0.84rem;
  font-weight: 600;
  text-decoration: none;
  max-width: 100%;
}

.site-nav-companions a:hover {
  background: var(--link-color);
  color: #ffffff;
  border-color: var(--link-color);
}

.companion-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.25rem;
  background: var(--inferred-bg);
  border: 1px solid var(--inferred-border);
  border-left: 4px solid var(--link-color);
  border-radius: 6px;
  padding: 0.9rem 1.1rem;
  margin: 1rem 0 1.25rem;
}

.companion-banner-copy {
  flex: 1 1 16rem;
  min-width: 0;
}

.companion-banner-title {
  margin: 0 0 0.25rem;
  color: var(--text-primary);
}

.companion-banner-copy .muted {
  margin: 0;
}

.companion-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  padding: 0.45rem 0.9rem;
  border-radius: 5px;
  background: #0b4f8c;
  color: #ffffff;
  font-weight: 600;
  font-size: 0.92rem;
  text-decoration: none;
  white-space: normal;
  text-align: center;
  max-width: 100%;
}

.companion-cta:hover {
  background: var(--link-hover);
  color: #ffffff;
}

.surface-card-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.85rem;
  margin: 0.75rem 0 0;
}

.site-header-meta {
  max-width: 72rem;
  margin: 0 auto;
  padding: 0.75rem 1rem 0;
}

.meta-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  font-size: 0.9rem;
  color: var(--text-secondary);
  margin: 0 0 0.75rem;
}

.meta-bar code {
  font-family: var(--font-mono);
  font-size: 0.85em;
  background: var(--bg-subtle);
  color: var(--text-primary);
  padding: 0.1rem 0.35rem;
  border-radius: 3px;
}

.stale-banner {
  background: var(--stale-bg);
  color: var(--stale-fg);
  border: 1px solid var(--stale-border);
  border-left: 4px solid var(--stale-border);
  border-radius: 4px;
  padding: 0.65rem 0.9rem;
  margin: 0 0 0.75rem;
  font-size: 0.92rem;
}

.label-key {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
  padding: 0.55rem 0.8rem;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 0.88rem;
  color: var(--text-secondary);
  margin: 0 0 0.5rem;
}

.label-key-title {
  font-weight: 700;
  color: var(--text-primary);
}

.label-key-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.label {
  display: inline-block;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  padding: 0.12rem 0.45rem;
  border-radius: 3px;
  line-height: 1.3;
  vertical-align: middle;
}

.label.observed {
  background: var(--observed-bg);
  color: var(--observed-fg);
  border: 1px solid var(--observed-border);
}

.label.inferred {
  background: var(--inferred-bg);
  color: var(--inferred-fg);
  border: 1px dashed var(--inferred-border);
}

.label.unknown {
  background: var(--unknown-bg);
  color: var(--unknown-fg);
  border: 1px dotted var(--unknown-border);
}

.badge {
  display: inline-block;
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.1rem 0.45rem;
  border-radius: 3px;
  border: 1px solid var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
}

.badge-limit {
  background: #fdf2f2;
  color: #7f1d1d;
  border-color: #b91c1c;
}

.badge-retired {
  background: #f1f5f9;
  color: #475569;
  border-style: dashed;
}

main {
  max-width: 72rem;
  margin: 0 auto;
  padding: 1rem 1rem 3rem;
}

h1, h2, h3 {
  line-height: 1.25;
  color: var(--text-primary);
}

h1 {
  font-size: 1.75rem;
  margin: 0.25rem 0 0.75rem;
}

h2 {
  font-size: 1.3rem;
  margin: 2rem 0 0.75rem;
  padding-bottom: 0.25rem;
  border-bottom: 1px solid var(--border-color);
}

h3 {
  font-size: 1.05rem;
  margin: 1rem 0 0.5rem;
}

.headline-panel {
  background: var(--bg-surface);
  border: 1px solid var(--border-strong);
  border-left: 4px solid var(--link-color);
  border-radius: 6px;
  padding: 1rem 1.2rem;
  margin: 0.75rem 0 1.5rem;
}

.headline-question {
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-secondary);
  margin: 0 0 0.35rem;
}

.headline-answer {
  font-size: 1.2rem;
  font-weight: 600;
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: 1rem;
  margin: 1rem 0;
}

.surface-card,
.gap-card,
.entity,
.disclosure-box {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 1rem;
}

.surface-card h3,
.gap-card h3 {
  margin-top: 0;
}

.gap-stat {
  font-size: 1.45rem;
  font-weight: 700;
  margin: 0.35rem 0;
  color: var(--text-primary);
}

.gap-share {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.muted {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.entity {
  margin-bottom: 1rem;
}

.entity-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
  margin-bottom: 0.5rem;
}

.entity-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 0.65rem;
  margin-bottom: 0.5rem;
}

.entity-id {
  font-family: var(--font-mono);
  font-size: 0.84rem;
  color: var(--text-secondary);
}

.facts-dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: 0.45rem 1rem;
  margin: 0.5rem 0 0.75rem;
  padding: 0.6rem 0.75rem;
  background: var(--bg-subtle);
  border: 1px solid var(--border-color);
  border-radius: 4px;
  font-size: 0.88rem;
}

.facts-dl div {
  margin: 0;
}

.facts-dl dt {
  font-weight: 700;
  color: var(--text-secondary);
  font-size: 0.8rem;
}

.facts-dl dd {
  margin: 0.1rem 0 0;
}

.links-group {
  margin-top: 0.6rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--border-color);
}

.links-group h4 {
  font-size: 0.9rem;
  margin: 0 0 0.25rem;
  color: var(--text-secondary);
}

.apart-section {
  background: #f8fafc;
  border: 1px dashed var(--border-strong);
  border-radius: 6px;
  padding: 1rem;
  margin: 1.5rem 0;
}

.apart-section > h2 {
  margin-top: 0;
}

.quote-block {
  margin: 0.5rem 0;
  padding: 0.45rem 0.75rem;
  border-left: 3px solid var(--border-strong);
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-style: italic;
}

.disagreement-list,
.unknown-list {
  margin: 0.5rem 0;
  padding-left: 1.25rem;
}

.disagreement-list li,
.unknown-list li {
  margin: 0.4rem 0;
}

.link-list {
  margin: 0.5rem 0 0;
  padding-left: 1.25rem;
}

.link-list li {
  margin: 0.3rem 0;
}

.folded-links {
  margin-top: 0.5rem;
  border-top: 1px solid var(--border-color);
  padding-top: 0.5rem;
}

.folded-links summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--link-color);
}

.figure-wrap {
  overflow-x: auto;
  max-width: 100%;
}

.figure-svg {
  display: block;
  width: 100%;
  min-width: 36rem;
  height: auto;
  margin: 0 auto;
}

.figure-svg-empty {
  display: block;
  width: 100%;
  min-width: 0;
  height: auto;
}

.table-wrap {
  overflow-x: auto;
  max-width: 100%;
  margin: 0.75rem 0;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
}

.figure-wrap:focus-visible,
.table-wrap:focus-visible {
  outline: 3px solid var(--focus-color);
  outline-offset: 2px;
  border-radius: 4px;
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
  text-align: left;
}

th,
td {
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid var(--border-color);
  vertical-align: top;
}

thead th {
  background: var(--bg-subtle);
  color: var(--text-primary);
  font-weight: 700;
}

tbody tr:last-child td {
  border-bottom: none;
}

figure {
  margin: 1rem 0;
  padding: 1rem;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
}

figcaption {
  margin-top: 0.5rem;
  font-size: 0.88rem;
  color: var(--text-secondary);
}

.site-footer {
  max-width: 72rem;
  margin: 0 auto;
  padding: 1rem;
  border-top: 1px solid var(--border-color);
  font-size: 0.86rem;
  color: var(--text-secondary);
}

@media (max-width: 480px) {
  [id] {
    scroll-margin-top: 8.5rem;
  }
  .site-nav {
    padding: 0.5rem 0.65rem;
  }
  main {
    padding: 0.75rem 0.65rem 2rem;
  }
  .headline-answer {
    font-size: 1.05rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
`;

function pageHref(assetPrefix: '.' | '..', target: PageKind): string {
  const rel = target === 'front' ? 'index.html' : `${target}/index.html`;
  return assetPrefix === '.' ? rel : `../${rel}`;
}

function renderStaleBanner(capture: CaptureRecord): string {
  const banners: string[] = [];
  if (capture.project.kind === 'folder') {
    banners.push(
      '<p class="stale-banner" role="status"><strong>Plain folder capture:</strong> No Git repository was pinned; revision, uncommitted counts, and remote drift are unavailable.</p>',
    );
  } else if (typeof capture.behindRemote === 'number' && capture.behindRemote > 0) {
    const noun = capture.behindRemote === 1 ? 'commit' : 'commits';
    banners.push(
      `<p class="stale-banner" role="status"><strong>Behind remote:</strong> Pinned revision is ${capture.behindRemote} ${noun} behind the remote default branch. Code facts may be older than live tracker items.</p>`,
    );
  } else if (capture.behindRemote === 'unknown') {
    banners.push(
      '<p class="stale-banner" role="status"><strong>Remote drift unknown:</strong> Pinned revision could not be compared against the remote default branch without fetching.</p>',
    );
  }
  return banners.join('\n    ');
}

/** Render a complete HTML document using the shared Syzygy site shell. */
export function renderPageShell(options: PageShellOptions): string {
  const { capture, page, title, assetPrefix, bodyHtml, extraHeadHtml = '', extraScriptsHtml = '', companions } = options;
  const cssHref = assetPrefix === '.' ? 'assets/style.css' : '../assets/style.css';
  const navItems: readonly { readonly kind: PageKind; readonly label: string }[] = [
    { kind: 'front', label: 'Overview' },
    { kind: 'polaris', label: 'Polaris' },
    { kind: 'trajectory', label: 'Trajectory' },
    { kind: 'orrery', label: 'Orrery' },
  ];
  const navHtml = navItems
    .map((item) => {
      const current = item.kind === page ? ' aria-current="page"' : '';
      return `<li><a href="${pageHref(assetPrefix, item.kind)}"${current}>${item.label}</a></li>`;
    })
    .join('\n        ');
  const companionsNavHtml =
    companions !== undefined && companions.all.length > 0
      ? `\n      <div class="site-nav-companions" aria-label="Interactive companion views">\n        <span class="site-nav-companions-label">Interactive:</span>\n        ${companions.all
          .map(
            (c) =>
              `<a href="${escapeHtml(companionHref(assetPrefix, page, c))}">${escapeHtml(c.shortLabel)}</a>`,
          )
          .join('\n        ')}\n      </div>`
      : '';

  const revisionDisplay = capture.revision === null
    ? 'none (plain folder)'
    : `<code title="${escapeHtml(capture.revision)}">${escapeHtml(capture.revision.slice(0, 12))}</code>`;
  const captureIdDisplay = `<span>Capture ID: <code>${escapeHtml(capture.captureId)}</code></span>`;
  const uncommittedDisplay =
    capture.project.kind === 'folder'
      ? ''
      : capture.uncommitted === null
        ? '<span title="One or more tracked credential-bearing files matched index size and were not opened under SEC-5">Uncommitted excluded: <span class="label unknown">unknown</span></span>'
        : `<span>Uncommitted excluded: <strong>${capture.uncommitted}</strong></span>`;
  const staleHtml = renderStaleBanner(capture);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <link rel="stylesheet" href="${cssHref}">
  ${extraHeadHtml}
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <nav class="site-nav" aria-label="Site navigation">
    <div class="site-nav-inner">
      <span class="site-brand">${escapeHtml(capture.project.name)}</span>
      <ul class="site-nav-list">
        ${navHtml}
      </ul>${companionsNavHtml}
    </div>
  </nav>
  <header class="site-header-meta">
    <div class="meta-bar">
      <span>Revision: ${revisionDisplay}</span>
      <span>Captured: <time datetime="${escapeHtml(capture.capturedAt)}">${escapeHtml(capture.capturedAt)}</time></span>
      ${captureIdDisplay}
      ${uncommittedDisplay}
    </div>
    ${staleHtml}
    <aside class="label-key" aria-label="Epistemic label key">
      <span class="label-key-title">Label key:</span>
      <span class="label-key-item"><span class="label observed">observed</span> stated or shown by a source read in this run</span>
      <span class="label-key-item"><span class="label inferred">inferred</span> judgment drawn from sources</span>
      <span class="label-key-item"><span class="label unknown">unknown</span> evidence does not settle it</span>
    </aside>
  </header>
  <main id="main-content">
${bodyHtml}
  </main>
  <footer class="site-footer">
    <span>Syzygy local site for <strong>${escapeHtml(capture.project.name)}</strong> · revision ${revisionDisplay} · captured ${escapeHtml(capture.capturedAt)}</span>
  </footer>
  ${extraScriptsHtml}
</body>
</html>
`;
}

/** Render `<out>/assets/shell.html`, the reusable page skeleton copied by surface specialists. */
export function renderShellTemplate(capture: CaptureRecord): string {
  return renderPageShell({
    capture,
    page: 'polaris',
    title: `${capture.project.name} — Surface Page`,
    assetPrefix: '..',
    bodyHtml: `    <!-- Replace aria-current="page" on the nav link matching this surface and insert surface content below. -->
    <section class="headline-panel">
      <p class="headline-question"><!-- Surface question --></p>
      <p class="headline-answer" data-headline><!-- Headline text --> <span class="label unknown">unknown</span></p>
    </section>
    <!-- Entities (each with id="goal:...", id="part:...", or id="work:...", never inside a closed <details>) -->`,
  });
}
