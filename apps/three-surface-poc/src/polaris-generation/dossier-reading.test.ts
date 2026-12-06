import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { generationAnchorId, gitBlobObjectId, pageSinkCspFinding, type GenerationSource } from '@syzygy/polaris-generation-core';
import { READING_QUOTE, READING_SOURCE, heroPolesInput, navigationInput, poleHueInput, readingInput } from './dossier-reading.testkit.js';
import { DOSSIER_THEME_CSS, figureLegend, renderLocalDossier } from './dossier-site.js';

// syzygy-pdja.1: the owner's review of the Redis dossier. Expected values are literals, never read from the renderer.
const render = () => renderLocalDossier(readingInput()).files;
const main = (html: string): string => html.slice(html.indexOf('<main'));
const ID = READING_SOURCE.sourceId;

it('links screened exact evidence through Sources from an Unknown GitHub draft', () => {
  const input = readingInput();
  const draftLayer = { state: 'unknown', reason: 'missing-declaration', why: ['The fixture lacks a declaration.'] } as const;
  const site = (sourceLocator: string) => renderLocalDossier({ ...input, local: { ...input.local, draftLayer, sourceLocator } }).files;
  const hosted = site('github.com/example/fixture');
  const ordinary = site('git.example/example/fixture');
  const banner = (files: ReadonlyMap<string, string>) => files.get('index.html')!.match(/<aside class="policy-state"[^>]*>.*?<\/aside>/u)?.[0];
  expect(banner(hosted)).toContain('The <a href="sources/index.html">sources index</a> records what Syzygy read and screened. GitHub access is unverified.');
  expect(banner(ordinary)).toContain('The source pages Syzygy read and screened, and how this run was made, remain readable.');
  const sourceLeaf = 'sources/6e042a3d943e7663eb4d591e.html';
  const sourcePages = (files: ReadonlyMap<string, string>) => [...files.keys()].filter(file => file.startsWith('sources/'));
  expect(sourcePages(ordinary)).toEqual(['sources/index.html', sourceLeaf]);
  expect(sourcePages(hosted)).toEqual(sourcePages(ordinary));
  expect(hosted.get('sources/index.html')).toContain('Access to the pinned files is unverified.');
  expect(hosted.get('sources/index.html')).toContain(`href="../${sourceLeaf}#exact-text">Read screened local source</a>`);
  expect(hosted.get(sourceLeaf)).toContain('<section id="exact-text"');
  expect(hosted.get(sourceLeaf)).toContain(`id="L1" data-line="1">${READING_QUOTE}`);
  expect(hosted.get('index.html')).not.toContain('data-claim-id="forms"');
});

describe('Poles: a landing page with the why section and a map, then one page per Pole (dossier spec v1.5)', () => {
  type Poles = NonNullable<ReturnType<typeof readingInput>['local']['poles']>;
  const withPoles = (poles: Poles) => { const input = readingInput(); return renderLocalDossier({ ...input, local: { ...input.local, poles } }).files; };
  const claims = (files: ReadonlyMap<string, string>) => (JSON.parse(files.get('machine.json')!) as { claims: { id: string; page: string }[] }).claims;
  const sectionsOn = (html: string) => [...html.matchAll(/<section id="section-([a-z]+)"/gu)].map(m => m[1]);
  const SPEC: Poles = { whySection: 'one', poles: [
    { label: 'Why it exists', sections: ['one'] },
    { label: 'Words', sections: ['two', 'three', 'four'] },
    { label: 'The rest', sections: ['five', 'six', 'seven', 'nine', 'eight'] },
  ] };

  it('draws the why section and the map on the landing page, each other Pole on its own page, and a why-only Pole on none', () => {
    const files = withPoles(SPEC);
    const order = (JSON.parse(files.get('dossier.json')!) as { pages: { path: string }[] }).pages.map(page => page.path);
    expect(order.slice(0, 5)).toEqual(['index.html', 'find-by-task.html', 'name-index.html', 'poles/2.html', 'poles/3.html']);
    expect(files.has('poles/1.html')).toBe(false);
    const index = files.get('index.html')!;
    expect(sectionsOn(index)).toEqual(['one']);
    // The reader's edition (syzygy-5dhm.136): the landing page leads with the thesis, then the map of the parts, then the why section.
    const landing = main(index);
    expect(landing.indexOf('</header>')).toBeGreaterThan(-1);
    expect(landing.indexOf('</header><nav class="pole-map"')).toBe(landing.indexOf('</header>'));
    expect(landing.indexOf('<nav class="pole-map"')).toBeLessThan(landing.indexOf('<section id="section-one"'));
    expect(sectionsOn(files.get('poles/2.html')!)).toEqual(['two', 'three', 'four']);
    expect(sectionsOn(files.get('poles/3.html')!)).toEqual(['five', 'six', 'seven', 'nine', 'eight']);
    expect(index).toContain('<nav class="pole-map" aria-label="The parts of this dossier"><h2>The parts of this dossier</h2><ol><li data-hue="1"><a href="index.html#section-one">Why it exists</a><ul><li><a href="index.html#section-one">One</a></li></ul></li><li data-hue="2"><a href="poles/2.html">Words</a><ul><li><a href="poles/2.html#section-two">Two</a></li>');
    // Every page's navigation reaches each Pole page with no status-like data-hue on nav items, and the overview pole map sends each section to its Pole's page.
    for (const [path, html] of files) {
      if (!path.endsWith('.html')) continue;
      const current = path === 'poles/3.html' ? ' aria-current="page"' : '';
      expect(html, path).toContain(`<li><a href="${path.includes('/') ? '../' : ''}poles/3.html"${current}>The rest</a></li>`);
    }
    expect(files.has('contents.html')).toBe(false);
    expect(index).toContain('<li><a href="poles/2.html#section-two">Two</a>');
    // A Pole page is a narrative page: it opens in the reading view with the legend.
    expect(files.get('poles/2.html')!.split('class="reading-legend"').length - 1).toBe(1);
  });

  it('omits contents.html and nav data-hue in operator-agent mode, and keeps every section and deep dive reachable from nav or overview (syzygy-ea4w.9)', () => {
    for (const [label, input] of [
      ['with Poles', navigationInput()],
      ['without Poles', (() => { const base = navigationInput(); const { poles: _poles, ...local } = base.local; return { sources: base.sources, local }; })()],
    ] as const) {
      const files = renderLocalDossier(input).files;
      expect(files.has('contents.html'), label).toBe(false);
      for (const [path, html] of files) {
        if (!path.endsWith('.html')) continue;
        expect(html, `${label}: ${path} must not link contents.html`).not.toContain('contents.html');
        const navMatches = [...html.matchAll(/<nav aria-label="Dossier(?: \(mobile\))?">([\s\S]*?)<\/nav>/gu)];
        expect(navMatches.length, `${label}: ${path}`).toBeGreaterThanOrEqual(1);
        for (const match of navMatches) {
          expect(match[1], `${label}: ${path} nav must carry no data-hue`).not.toContain('data-hue');
        }
      }
      expect(DOSSIER_THEME_CSS).not.toContain('.contents li[data-hue]');
      // Link sweep: every section and every produced deep dive is reachable from the nav or the overview.
      const index = files.get('index.html')!;
      const hrefs = new Set([...index.matchAll(/href="([^"]+)"/gu)].map(match => match[1]!));
      const overviewIds = new Set([...index.matchAll(/ id="([^"]+)"/gu)].map(match => match[1]!));
      for (const section of input.local.draft.sections) {
        const onOverview = overviewIds.has(`section-${section.id}`);
        const linkedFromOverviewOrNav = [...hrefs].some(target => target === `index.html#section-${section.id}` || target.endsWith(`#section-${section.id}`));
        expect(onOverview || linkedFromOverviewOrNav, `${label}: section ${section.id} reachable`).toBe(true);
      }
      for (const dive of input.local.draft.deepDives) {
        if (dive.disposition.kind !== 'produced') continue;
        const diveHref = `deep-dives/${dive.id}.html`;
        expect(hrefs.has(diveHref), `${label}: deep dive ${dive.id} reachable from nav or overview`).toBe(true);
        expect(files.has(diveHref), `${label}: deep dive ${dive.id} rendered`).toBe(true);
      }
    }
  });

  it('keeps deep dives reachable on drafts without Poles', () => {
    const { sources, local: { poles: _poles, ...local } } = navigationInput();
    const files = renderLocalDossier({ sources, local }).files;
    const html = files.get('deep-dives/why-detail.html')!;
    expect(html).not.toContain('<ol class="pole-dive-links">');
    expect(html).toContain('<li><a href="../deep-dives/why-detail.html" aria-current="page">Purpose detail</a></li>');
    expect(html).toContain('<a rel="prev" href="../name-index.html">Previous: Index</a>');
    expect(html).toContain('<a rel="next" href="../deep-dives/words-detail.html">Next: Words detail</a>');
  });

  it('colours a Pole page, and its why section on the landing page, by its Pole; a figure carries no hue of its own (syzygy-5dhm.56)', () => {
    const files = withPoles(SPEC);
    const pole = files.get('poles/2.html')!;
    expect(pole).toContain('<section id="pole" data-reading-level="1" data-pole="poles/2.html" data-hue="2">');
    expect(pole).toContain('<figure data-visual-provenance="curated" id="figure-loop"><figcaption id="diagram-title-1">Loop</figcaption>');
    expect(files.get('index.html')!).toMatch(/<section id="section-one" data-reading-level="1" data-topics="[^"]*" data-hue="1">/u);
    expect(files.get('index.html')!).toContain('<figure data-visual-provenance="curated" id="figure-flow"><figcaption id="diagram-title-0">Flow</figcaption>');
  });

  it('loses and repeats no claim against the page division with no Poles', () => {
    const flat = claims(renderLocalDossier(readingInput()).files);
    const poled = claims(withPoles(SPEC));
    expect(poled.map(claim => claim.id).sort()).toEqual(flat.map(claim => claim.id).sort());
    expect(new Set(poled.map(claim => claim.id)).size).toBe(poled.length);
    expect(poled.find(claim => claim.id === 'plural')!.page).toBe('poles/2.html');
    expect(poled.find(claim => claim.id === 'forms')!.page).toBe('index.html');
  });

  it('links a Pole page holding the why section back to it rather than repeating it', () => {
    const files = withPoles({ whySection: 'one', poles: [{ label: 'Start', sections: ['one', 'two'] }, { label: 'Rest', sections: ['three', 'four', 'five', 'six', 'seven', 'nine', 'eight'] }] });
    const start = files.get('poles/1.html')!;
    expect(sectionsOn(start)).toEqual(['two']);
    expect(start).toContain('<p class="pole-why"><a href="../index.html#section-one">One</a> is on the overview.</p>');
    expect(files.get('index.html')!).toContain('<li data-hue="1"><a href="poles/1.html">Start</a><ul><li><a href="index.html#section-one">One</a></li><li><a href="poles/1.html#section-two">Two</a></li></ul></li>');
  });

  it.each<[string, Poles]>([
    ['a section in no Pole', { whySection: 'one', poles: [{ label: 'A', sections: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'nine'] }] }],
    ['a section in two Poles', { whySection: 'one', poles: [{ label: 'A', sections: ['one', 'two', 'three', 'four'] }, { label: 'B', sections: ['four', 'five', 'six', 'seven', 'nine', 'eight'] }] }],
    ['an empty Pole', { whySection: 'one', poles: [...SPEC.poles, { label: 'Empty', sections: [] }] }],
    ['a why section that is no section', { ...SPEC, whySection: 'ten' }],
  ])('refuses to draw %s', (_name, poles) => {
    expect(() => withPoles(poles)).toThrow(expect.objectContaining({ code: 'invalid-poles' }));
  });
});

describe('the reading view clips what Syzygy adds to a block (dossier spec v1.5)', () => {
  // Visible text: every element of the renderer's visually-hidden class removed, with whatever it nests.
  const visible = (html: string): string => {
    const opener = '<span class="visually-hidden ev">';
    let out = html;
    for (let at = out.indexOf(opener); at !== -1; at = out.indexOf(opener)) {
      let depth = 0, end = at;
      for (const m of out.slice(at).matchAll(/<span\b|<\/span>/gu)) {
        depth += m[0] === '</span>' ? -1 : 1;
        if (depth === 0) { end = at + m.index! + m[0].length; break; }
      }
      out = out.slice(0, at) + out.slice(end);
    }
    return out.replace(/<[^>]+>/gu, '');
  };
  it('clips the self-reported aside and the reason code, keeps the commands and the reason in words', () => {
    const input = readingInput();
    const blocks = new Map(input.local.blocks);
    blocks.set('late', { ...blocks.get('late')!, executions: [{ id: 'run-1', command: 'make check-kestrel' }] });
    blocks.set('shown', { ...blocks.get('shown')!, marking: 'unknown', unknownReason: 'missing-evidence', basis: 'no file states the replica count' });
    const index = renderLocalDossier({ ...input, local: { ...input.local, blocks } }).files.get('index.html')!;
    const body = index.slice(index.indexOf('<main'), index.indexOf('</main>'));
    const shown = visible(body);
    expect(shown).toContain('make check-kestrel');
    expect(shown).toContain('Not established.');
    expect(shown).toContain('(no file states the replica count)');
    expect(shown).not.toContain('self-reported');
    expect(shown).not.toContain('missing-evidence');
    // Kept in DOM text, where plain-text extraction and the evidence view read them.
    expect(body).toContain('<span class="visually-hidden ev"> (Inferred, self-reported)</span>');
    expect(body).toContain('<span class="visually-hidden ev"> <span class="unknown-reason">(missing-evidence)</span></span>');
    expect(body).toMatch(/<span class="evidence-note">Evidence: label Unknown; claim-block kind anchored; reason missing-evidence; editorial draft\.<\/span>/u);
  });
});

describe('an operator-agent dossier page reads without its machinery', () => {
  // In beforeAll: a throw at describe time reports zero tests.
  let files: ReadonlyMap<string, string>, index: string, sourcePage: string;
  beforeAll(() => {
    files = render();
    index = files.get('index.html')!;
    sourcePage = [...files].find(([path]) => path.startsWith('sources/') && path !== 'sources/index.html')![1];
  });

  it('shows a source identifier only in the source page identity details and the machine view', () => {
    // Not in the text of the open questions, the sources list or the size report; the attribute that carries it is not reading text.
    const text = (html: string): string => main(html).replace(/<[^>]+>/gu, ' ');
    const reading = [...files.keys()].filter(path => path.endsWith('.html') && (!path.startsWith('sources/') || path === 'sources/index.html'));
    expect(reading).toEqual(['index.html', 'find-by-task.html', 'glossary.html', 'name-index.html', 'sources/index.html', 'understanding.html', 'appendix.html', 'size-report.html']);
    for (const page of reading) expect(text(files.get(page)!), page).not.toContain(ID);
    // The open questions sit in the appendix (dossier spec v1.5), their references numbered as any citation is.
    expect(main(files.get('appendix.html')!)).toContain(`<span class="asset-references">(<span class="sources"><a class="cite" href="sources/`);
    expect(sourcePage).toContain(`<details class="source-identity"><summary>Source identity</summary><p>${ID}</p><dl class="evidence-anchor"`);
    expect(sourcePage).toContain(`<p class="source-anchor">bytes 0–`);
    // Outside its identity details a source page's text does not name the identifier.
    expect(text(sourcePage.replace(/<details class="source-identity">.*?<\/details>/su, ''))).not.toContain(ID);
    expect(files.get('machine.json')!).toContain(ID);
  });

  it('names a size-report source page by its file, not its hashed route', () => {
    const row = /<tr><td><a href="(sources\/(?!index)[^"]+)"(?: style="overflow-wrap:anywhere")?>([^<]+)<\/a>/u.exec(files.get('size-report.html')!);
    expect(row?.slice(1)).toEqual(['sources/6e042a3d943e7663eb4d591e.html', 'docs/reading.md']);
  });

  it('folds the desktop navigation with no script, and the page stays under the policy CSP', () => {
    expect(index).toContain('<div class="layout"><details class="contents desktop-contents nav-panel" open><summary>Contents</summary><nav aria-label="Dossier">');
    expect(DOSSIER_THEME_CSS).toContain('.layout:has(>.nav-panel:not([open])){grid-template-columns:auto minmax(0,1fr)}');
    for (const [path, html] of files) {
      if (!path.endsWith('.html')) continue;
      expect(pageSinkCspFinding(html), path).toBeNull();
      expect(html, path).not.toContain('<script');
    }
  });

  it('uses a system sans stack and downloads no font', () => {
    expect(DOSSIER_THEME_CSS).toContain(':root{--font-serif:ui-sans-serif,system-ui,');
    expect(DOSSIER_THEME_CSS).toContain('--font-mono:ui-monospace,');
    expect(DOSSIER_THEME_CSS).not.toContain('@font-face');
    expect(DOSSIER_THEME_CSS).not.toContain('url(');
  });
});

describe('the sources list says why each file is there (syzygy-pdja.15)', () => {
  it('names the pages citing each source with a count, and says so of a source no page cites', () => {
    const input = readingInput();
    const body = 'Unused.\n';
    const base = { repositoryId: 'synthetic:reading', revision: READING_SOURCE.revision, path: 'docs/unused.md', objectId: gitBlobObjectId(body) };
    const unused: GenerationSource = { ...base, sourceId: 'src-fedcba9876543210fedcba98', evaluationId: 'synthetic-evaluation:reading',
      classificationBasis: 'body', exclusion: { excluded: false }, body,
      spans: [{ anchorId: generationAnchorId(base, 0, Buffer.byteLength(body)), start: 0, end: Buffer.byteLength(body), text: body }] };
    const anchor = { targetClass: 'evidence-artifact-identifier-with-integrity-digest' as const, identifier: unused.objectId!, algorithm: 'sha1' as const, fragment: null, targetState: unused.revision, pathLabel: unused.path };
    const local = { ...input.local, sourceAnchors: new Map([...input.local.sourceAnchors, [unused.sourceId, anchor]]) };
    const list = main(renderLocalDossier({ local, sources: [...input.sources, unused] }).files.get('sources/index.html')!);
    expect(list).toContain('<p>2 sources counted, 2 with admitted text. 1 cited by the dossier\'s pages; each says where.</p>');
    expect(list).toContain('>docs/reading.md</a> <span class="cited-on">Cited on <a href="../index.html">Overview</a> (36 times).</span></li>');
    expect(list).toContain('>docs/unused.md</a> <span class="cited-on">Not cited on the dossier\'s pages.</span></li>');
  });

  it('adds the agent\'s own reason for choosing a source where it reports one, marked Inferred', () => {
    const input = readingInput();
    const excluded: GenerationSource = { repositoryId: 'synthetic:reading', revision: READING_SOURCE.revision, path: 'docs/held.md', objectId: gitBlobObjectId('Held.\n'),
      sourceId: 's-aaaabbbbccccddddeeeeffff', evaluationId: 'synthetic-evaluation:reading', classificationBasis: 'body', exclusion: { excluded: true, reason: 'body-not-retained-for-generation' }, spans: [] };
    const local = { ...input.local, selectionReasons: new Map([['docs/reading.md', 'zq-reason: it explains the reading order.'], ['docs/held.md', 'zq-held-reason.']]) };
    const list = main(renderLocalDossier({ local, sources: [...input.sources, excluded] }).files.get('sources/index.html')!);
    // Never beside an excluded or withheld file: the agent's words there may derive from what screening kept out.
    expect(list).toContain('<li>docs/held.md — counted; exact text unavailable: body-not-retained-for-generation.</li>');
    expect(list).not.toContain('zq-held-reason');
    expect(list).toContain('(36 times).</span> <span class="selected-why">Why the agent chose it, as it reports: zq-reason: it explains the reading order. <span class="marking inferred">[Inferred]</span></span></li>');
    expect(main(renderLocalDossier(input).files.get('sources/index.html')!)).not.toContain('selected-why');
  });
});

describe('colour: a hue names a Pole and nothing else, never a position (syzygy-pdja.14, syzygy-5dhm.56)', () => {
  const luminance = (hex: string): number => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string): number => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => p - q); return (y! + 0.05) / (x! + 0.05); };
  const tokens = (css: string): Record<string, string> => Object.fromEntries([...css.matchAll(/--([a-z0-9-]+):(#[0-9a-f]{6})/gu)].map(match => [match[1]!, match[2]!]));
  // The hue each element inherits: the `data-hue` of its nearest ancestor (or itself), over the page's tags; style and pre bodies hold no tags.
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  const huesOf = (html: string, wanted: RegExp): { readonly tag: string; readonly hue: string | null }[] => {
    const found: { tag: string; hue: string | null }[] = [];
    const stack: { name: string; hue: string | null }[] = [];
    const body = html.replace(/<style>[\s\S]*?<\/style>/gu, '').replace(/<pre>[\s\S]*?<\/pre>/gu, '');
    for (const m of body.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:[^>"]|"[^"]*")*?)(\/?)>/gu)) {
      const [whole, close, name, attrs, selfClose] = m as unknown as [string, string, string, string, string];
      if (close === '/') {
        const at = stack.map(entry => entry.name).lastIndexOf(name);
        if (at >= 0) stack.length = at;
        continue;
      }
      const own = /\sdata-hue="(\d)"/u.exec(attrs)?.[1];
      const hue = own ?? stack.at(-1)?.hue ?? null;
      if (wanted.test(whole)) found.push({ tag: whole, hue });
      if (selfClose !== '/' && !VOID.has(name)) stack.push({ name, hue });
    }
    return found;
  };

  it('keeps every hue legible in both themes: as text on the page, a panel and its own tint, and the neutral accent outside every Pole', () => {
    // The light theme is what the light-scheme blocks set; the dark theme, the default, is everything outside them.
    const parts = DOSSIER_THEME_CSS.split('@media (prefers-color-scheme:light){');
    const inside = parts.slice(1).map(part => part.slice(0, part.indexOf('}}') + 1));
    const outside = [parts[0]!, ...parts.slice(1).map(part => part.slice(part.indexOf('}}') + 2))];
    const dark = tokens(outside.join(''));
    const light = { ...dark, ...tokens(inside.join('')) };
    for (const theme of [dark, light]) {
      for (let hue = 1; hue <= 6; hue++) {
        const line = theme[`h${hue}`], tint = theme[`h${hue}t`];
        expect(line, `h${hue}`).toMatch(/^#[0-9a-f]{6}$/u);
        expect(tint, `h${hue}t`).toMatch(/^#[0-9a-f]{6}$/u);
        for (const text of ['ink', 'muted', 'cyan']) expect(contrast(theme[text]!, tint!), `${text} on h${hue}t`).toBeGreaterThanOrEqual(4.5);
        // An eyebrow, a card label and a code language are written in the hue.
        for (const ground of [tint!, theme['void']!, theme['panel']!]) expect(contrast(line!, ground), `h${hue} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
      // Outside every Pole the accent is the muted ink on the inset panel.
      for (const ground of ['void', 'panel', 'd-surface-2']) expect(contrast(theme['muted']!, theme[ground]!), `muted on ${ground}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme['ink']!, theme['d-surface-2']!)).toBeGreaterThanOrEqual(4.5);
    }
    expect(light.h1).toBe('#3a64b8');
    expect(dark.h1).toBe('#8fb0f0');
    for (let hue = 1; hue <= 6; hue++) expect(DOSSIER_THEME_CSS).toContain(`[data-hue="${hue}"]{--accent:var(--h${hue});--accent-tint:var(--h${hue}t)}`);
    expect(DOSSIER_THEME_CSS).toContain('--accent:var(--muted);--accent-tint:var(--d-surface-2)}');
    expect(DOSSIER_THEME_CSS).toContain('.eyebrow{color:var(--accent)}');
    expect(DOSSIER_THEME_CSS).toContain('.card-label{');
    expect(DOSSIER_THEME_CSS).toMatch(/\.card-label\{[^}]*color:var\(--accent\)\}/u);
    // The theme names no decorative colour of its own: every accent it draws is the region's.
    expect(DOSSIER_THEME_CSS).not.toContain('var(--cyan)');
  });

  it('colours nothing by its position: no positional selector on any page sets a hue', () => {
    const files = renderLocalDossier(poleHueInput()).files;
    const rules = [...files].flatMap(([path, html]) => path.endsWith('.html')
      ? [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].flatMap(style => [...style[1]!.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(rule => ({ path, selector: rule[1]!, body: rule[2]! }))) : []);
    const positional = rules.filter(rule => /:nth-(?:last-)?(?:child|of-type)\(/u.test(rule.selector));
    // Denominator: every rule of every page's stylesheet, and the positional ones among them.
    expect(rules.length).toBeGreaterThan(1000);
    expect(positional.length).toBeGreaterThan(0);
    // A rule chooses a hue when it sets the accent, names a Pole hue or the old decorative accent, or writes a colour literal; reading the
    // region's `var(--accent)` chooses nothing.
    const hueBearing = /--accent(?:-tint)?:|var\(--h\d|var\(--cyan\)|#[0-9a-f]{3,8}\b/u;
    expect(positional.filter(rule => hueBearing.test(rule.body)).map(rule => `${rule.path}: ${rule.selector}{${rule.body}}`)).toEqual([]);
    // What remains positional: the table's neutral stripe, and a source page's cited-line range, which reads the region's accent.
    for (const rule of positional) expect(rule.selector === 'tbody tr:nth-child(even) td' || /\.cited-span:nth-child\(n\+\d+\):nth-child\(-n\+\d+\)$/u.test(rule.selector), rule.selector).toBe(true);
  });

  it('gives a card, a figure and an eyebrow their Pole\'s hue wherever they are drawn, and nothing in no Pole a hue', () => {
    const files = renderLocalDossier(poleHueInput()).files;
    const at = (path: string, wanted: RegExp) => huesOf(files.get(path)!, wanted).map(entry => entry.hue);
    // Cards: the why section's on the landing page (Pole 1), section two's on Pole 2's page, and its deep dive's.
    expect(at('index.html', /^<li class="card">$/u)).toEqual(['1', '1', '1']);
    expect(at('poles/2.html', /^<li class="card">$/u)).toEqual(['2', '2', '2']);
    expect(at('deep-dives/words-detail.html', /^<li class="card">$/u)).toEqual(['2', '2', '2']);
    // Figures: by the Pole of the page or section they sit in, never by their own place in the draft; an overview figure has no Pole.
    const figures = new Map([...files].flatMap(([path, html]) => path.endsWith('.html')
      ? huesOf(html, /^<figure [^>]*data-visual-provenance="curated"/u).map(entry => [/id="figure-([^"]+)"/u.exec(entry.tag)![1]!, entry.hue] as const) : []));
    expect(Object.fromEntries(figures)).toEqual({ 'overview-figure': null, flow: '1', loop: '2', pair: '2', 'dive-figure': '2' });
    for (const [path, html] of files) if (path.endsWith('.html')) expect(html, path).not.toMatch(/<figure[^>]* data-hue=/u);
    // Eyebrows: in the reading column, a Pole page's, a deep dive's and a figure kind's take the hue around them; the overview's and the
    // navigation's own (the dossier title) are in no Pole.
    const eyebrows = (path: string, column: boolean) => huesOf(column ? main(files.get(path)!) : files.get(path)!.slice(0, files.get(path)!.indexOf('<main')), /^<span class="eyebrow">$/u).map(entry => entry.hue);
    expect(eyebrows('poles/2.html', true)).toEqual(['2', '2', '2', '2', '2', '2']);
    expect(eyebrows('deep-dives/words-detail.html', true)).toEqual(['2', '2']);
    expect(eyebrows('deep-dives/why-detail.html', true)).toEqual(['1']);
    for (const path of ['poles/2.html', 'deep-dives/words-detail.html', 'deep-dives/why-detail.html']) expect(eyebrows(path, false), path).toEqual([null, null]);
  });

  // Every rule of every page's stylesheets, in cascade order, as selector parts and declarations.
  const stylesheetRules = (html: string) => [...html.matchAll(/<style>([\s\S]*?)<\/style>/gu)].flatMap(style => [...style[1]!.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .map(rule => ({ parts: rule[1]!.split(',').map(part => part.trim()), decls: rule[2]!.split(';').flatMap(decl => {
      const at = decl.indexOf(':');
      return at < 0 ? [] : [{ prop: decl.slice(0, at).trim(), value: decl.slice(at + 1).trim() }];
    }) })));
  // The declarations that read a token in `reads` on a selector part `allowed` does not match, and that no later rule on the same selector
  // part takes back (the same property, or its colour longhand, set without such a token).
  const standing = (html: string, reads: RegExp, allowed: RegExp | null): string[] => {
    const rules = stylesheetRules(html);
    return rules.flatMap((rule, index) => rule.decls.filter(decl => reads.test(decl.value)).flatMap(decl => rule.parts
      .filter(part => allowed === null || !allowed.test(part))
      .filter(part => !rules.slice(index + 1).some(later => later.parts.includes(part)
        && later.decls.some(d => (d.prop === decl.prop || d.prop === `${decl.prop}-color`) && !reads.test(d.value))))
      .map(part => `${part}{${decl.prop}:${decl.value}}`)));
  };

  it('draws an evidence-state colour only on an evidence-state element, and the decorative accent nowhere (R-POLE-HUE-1 F1, F2)', () => {
    const files = renderLocalDossier(poleHueInput()).files;
    const pages = [...files].filter(([path]) => path.endsWith('.html'));
    // Denominator: every page of the fixture, each with its full set of stylesheets.
    expect(pages.length).toBeGreaterThan(10);
    const evidence = /var\(--(?:observed|proposed|unknown|amber|d-ok-tint|d-info-tint|d-warn-tint)\)/u;
    const evidenceElement = /epistemic|claim-tuple|unknown|verified-quote|exact-source|not-established|unresolved-asset|withheld/u;
    for (const [path, html] of pages) {
      expect(standing(html, evidence, evidenceElement), path).toEqual([]);
      expect(standing(html, /var\(--cyan\)/u, null), path).toEqual([]);
    }
    // The predicate sees what it claims to: an evidence-state rule is read, and the base sheet's decorative rules are taken back.
    const index = files.get('index.html')!;
    expect(stylesheetRules(index).some(rule => rule.parts.includes('blockquote.exact-source') && rule.decls.some(d => evidence.test(d.value)))).toBe(true);
    expect(stylesheetRules(index).filter(rule => rule.decls.some(d => /var\(--cyan\)/u.test(d.value))).length).toBeGreaterThan(5);
  });

  it('gives six Poles six hues and a seventh none, and names every Pole in words (R-POLE-HUE-1 F3)', () => {
    const input = poleHueInput();
    const labels = ['Why it exists', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
    const sections = [['one'], ['two'], ['three'], ['four'], ['five'], ['six'], ['seven', 'nine', 'eight']];
    const files = renderLocalDossier({ ...input, local: { ...input.local, poles: { whySection: 'one', poles: labels.map((label, i) => ({ label, sections: sections[i]! })) } } }).files;
    const index = files.get('index.html')!;
    expect([...index.matchAll(/<li( data-hue="(\d)")?><a href="[^"]*">([^<]*)<\/a><ul>/gu)].map(m => [m[3], m[2] ?? null]))
      .toEqual(labels.map((label, i) => [label, i < 6 ? String(i + 1) : null]));
    for (let pole = 2; pole <= 7; pole++) {
      const html = files.get(`poles/${pole}.html`)!;
      expect(html, `pole ${pole}`).toContain(`<section id="pole" data-reading-level="1" data-pole="poles/${pole}.html"${pole < 7 ? ` data-hue="${pole}"` : ''}><span class="eyebrow">Part of <a href="../index.html">Reading dossier</a></span><h1>${labels[pole - 1]}</h1>`);
    }
    expect(huesOf(files.get('poles/7.html')!, /^<li class="card">$/u)).toEqual([]);
    expect(main(files.get('poles/7.html')!)).not.toMatch(/data-hue=/u);
  });

  it('writes no positional hue rule in any source module either (R-POLE-HUE-1 F4)', () => {
    const root = new URL('../../../../', import.meta.url);
    const walk = (dir: URL): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')
      ? [] : entry.isDirectory() ? walk(new URL(`${entry.name}/`, dir)) : /\.(?:ts|mts|mjs|js|css|html)$/u.test(entry.name) && !/\.(?:test|testkit)\.ts$/u.test(entry.name) ? [new URL(entry.name, dir).pathname] : []);
    const files = ['apps/', 'packages/', 'scripts/'].flatMap(dir => walk(new URL(dir, root)));
    // Denominator: every non-test source module under the three implementation trees.
    expect(files.length).toBeGreaterThan(300);
    const positional = /:nth-(?:last-)?(?:child|of-type)\(/gu;
    const hits = files.flatMap(file => {
      const text = readFileSync(file, 'utf8');
      return [...text.matchAll(positional)].map(m => {
        const open = text.indexOf('{', m.index), close = text.indexOf('}', open);
        return { file: file.slice(new URL(root).pathname.length), block: open < 0 || close < 0 ? '' : text.slice(open, close + 1) };
      });
    });
    expect([...new Set(hits.map(hit => hit.file))].sort()).toEqual([
      'apps/three-surface-poc/src/polaris-accessibility.ts',
      'apps/three-surface-poc/src/polaris-generation/dossier-site.ts',
      'apps/three-surface-poc/src/polaris-generation/dossier-source-lines.ts',
      // Version 2.58's pairing rules name a walk step's list position; they outline in the ink, never a hue.
      'apps/three-surface-poc/src/polaris-generation/dossier-walk.ts',
    ]);
    // The accessibility audit builds a selector to name an element, not a style; the stylesheet rules set no hue.
    const hueBearing = /--accent(?:-tint)?:|var\(--h\d|var\(--cyan\)|#[0-9a-f]{3,8}\b/u;
    for (const hit of hits.filter(hit => !hit.file.endsWith('polaris-accessibility.ts'))) expect(hueBearing.test(hit.block), `${hit.file} ${hit.block}`).toBe(false);
  });

  it('gives a worth-knowing block the landing page borrows from the why section its Pole\'s hue', () => {
    const input = poleHueInput();
    const marked = renderLocalDossier({ ...input, local: { ...input.local, worthKnowing: { blockIds: ['one-cards'], nonePoles: [] } } }).files.get('index.html')!;
    const items = huesOf(marked, /^<div class="worth-knowing-item"/u);
    expect(items.map(entry => entry.tag)).toEqual(['<div class="worth-knowing-item" data-hue="1">']);
    expect(huesOf(marked, /^<li class="card">$/u).map(entry => entry.hue)).toEqual(['1', '1', '1']);
  });
});

describe('glossary terms in agent prose', () => {
  let files: ReadonlyMap<string, string>, index: string;
  beforeAll(() => {
    files = render();
    index = main(files.get('index.html')!);
  });
  const links = (html: string): string[] => [...html.matchAll(/<a class="term" href="([^"]+)" aria-label="[^"]+">([^<]+)<span/gu)].map(match => `${match[2]} -> ${match[1]!.replace('glossary.html#term-glossary/', '')}`);
  const section = (id: string): string => {
    const start = index.indexOf(`<section id="section-${id}"`);
    return index.slice(start, index.indexOf('</section>', start));
  };

  it('links only the first use in a section, in a hyphen-free form', () => {
    expect(links(section('one'))).toEqual(['replica -> replica', 'event loop -> event-loop']);
  });

  it('links again in a new section, in plural, capitalised and upper-case forms', () => {
    expect(links(section('two'))).toEqual(['Replicas -> replica', 'AOF -> aof', 'event-loops -> event-loop']);
  });

  it('matches a term holding regex characters or an entity as written', () => {
    expect(links(section('three'))).toEqual(['C++ -> C++', 'R&amp;D -> R&amp;D']);
  });

  it('never links inline code, a longer word or a file name', () => {
    expect(links(section('four'))).toEqual([]);
    expect(section('four')).toContain('Only <code>replica</code> as code, then subreplica, replicated and replica.conf.');
  });

  it('never marks up a verified quotation, even as the only use of a term in its section', () => {
    expect(section('five')).toContain(`>${READING_QUOTE}</q>`);
    expect(links(section('five'))).toEqual([]);
  });

  it('links no term marked Unknown and nothing in a non-normative block', () => {
    expect(links(section('six'))).toEqual([]);
    expect(index).not.toContain('Unsettled.');
  });

  it('leaves a collapsed first use from using up the visible one', () => {
    expect(links(section('seven'))).toEqual(['replica -> replica', 'replica -> replica']);
  });

  it('links no term in a table, whose scrolling would clip the entry', () => {
    expect(links(section('eight'))).toEqual([]);
  });

  it('every link has its target on the glossary page, in no details', () => {
    const glossary = files.get('glossary.html')!;
    expect(glossary).toContain('<dt id="term-glossary/replica">');
    expect(glossary.slice(0, glossary.indexOf('<dt id="term-glossary/replica">'))).not.toContain('<details class="details"');
  });

  it('shows the entry as prose with its marking clipped in the reading view, its machine attributes, and lists it in the machine view', () => {
    expect(index).toContain('<span class="term-pop" data-glossary-entry="glossary/event-loop" data-epistemic="inferred">The loop that serves <code>clients</code>. <span class="visually-hidden ev"><span class="marking inferred">[Inferred]</span></span></span>');
    const machine = JSON.parse(files.get('machine.json')!) as { claims: { page: string; id: string }[]; glossaryShown: { page: string; id: string }[] };
    expect(machine.glossaryShown).toContainEqual({ page: 'index.html', id: 'glossary/replica' });
    expect(machine.claims.filter(claim => claim.id === 'glossary/replica').map(claim => claim.page)).toEqual(['glossary.html']);
  });

  it('adds no term to a source page or the glossary, and the size report does not count an entry', () => {
    for (const [path, html] of files) if (path.startsWith('sources/') || path === 'glossary.html') expect(html, path).not.toContain('class="term"');
    // The same page with every entry a hundred words longer measures the same: an entry shows only on hover or focus.
    const longer = readingInput();
    const glossary = longer.local.glossary.map(term => ({ ...term, text: `${term.text} ${'word '.repeat(100)}` }));
    const rendered = renderLocalDossier({ sources: longer.sources, local: { ...longer.local, glossary } }).files;
    const indexRow = (report: string) => (JSON.parse(report) as { pages: { path: string }[] }).pages.find(row => row.path === 'index.html');
    expect(indexRow(rendered.get('size-report.json')!)).toEqual(indexRow(files.get('size-report.json')!));
    expect(files.get('size-report.html')!).toContain('each page is measured without its review-status region and its glossary entries');
  });

  it('marks the diagram element under the pointer, and a label\'s line with it', () => {
    expect(DOSSIER_THEME_CSS).toContain('.diagram-scroll g.edge-text:hover rect.edge-label{stroke:var(--accent);stroke-width:1.5}');
    expect(DOSSIER_THEME_CSS).toContain('.diagram-scroll path.edge-leader{stroke-width:1;fill:none}');
    expect(DOSSIER_THEME_CSS).toContain('.diagram-scroll path.edge-echo{display:none;fill:none;stroke:var(--accent);stroke-width:3;pointer-events:none}.diagram-scroll g.edge-text:hover path.edge-echo{display:inline}');
  });

  it('fills an arrowhead and never strokes it, so it is drawn as the leader rule models it', () => {
    // `.diagram-scroll svg path` strokes every path; the marker's own rule outranks it (syzygy-pdja.16).
    expect(DOSSIER_THEME_CSS).toContain('.diagram-scroll svg path{stroke:var(--muted)}.diagram-scroll svg marker path{fill:var(--muted);stroke:none}');
  });

  it('opens an entry at once on hover and on focus, from its block, closes it a moment later, and dims a withheld marker', () => {
    expect(DOSSIER_THEME_CSS).toContain('a.term:hover>.term-pop,a.term:focus>.term-pop{visibility:visible;transition-delay:0s}');
    expect(DOSSIER_THEME_CSS).toContain('transition:visibility 0s .35s}');
    expect(DOSSIER_THEME_CSS).toContain('main [data-claim-id]{position:relative}');
    expect(DOSSIER_THEME_CSS).toContain('.term-pop::before{content:"";position:absolute;left:0;right:0;top:-.5rem;height:.5rem}');
    expect(DOSSIER_THEME_CSS).toContain('pre.redaction-note{margin:.25rem 0;padding:.1rem .75rem;border-left:4px solid var(--line);color:var(--muted);');
  });
});

// syzygy-3efd.17: a figure legends only the line styles it draws, and counts its boxes and arrows by marking.
describe('figure legend and tally (syzygy-3efd.17)', () => {
  const entry = (m: string, words: string) => `<li><span class="legend-line ${m}" aria-hidden="true"></span>${words}</li>`;

  it('a figure of inferred elements alone has no solid or dotted entry, and its tally counts every element', () => {
    expect(figureLegend(['inferred', 'inferred', 'inferred'], 2, 1)).toBe(
      `<ul class="diagram-legend" aria-label="Line styles">${entry('inferred', 'Dashed: inferred')}</ul><p class="diagram-tally">2 boxes and 1 arrow, as marked: 0 observed, 3 inferred, 0 unknown.</p>`);
  });

  it('a mixed figure lists each style it uses, in a fixed order, and the right counts', () => {
    expect(figureLegend(['unknown', 'inferred', 'unknown', 'observed', 'inferred'], 1, 4)).toBe(
      `<ul class="diagram-legend" aria-label="Line styles">${entry('observed', 'Solid: observed')}${entry('inferred', 'Dashed: inferred')}${entry('unknown', 'Dotted: unknown (label ends “?”)')}</ul><p class="diagram-tally">1 box and 4 arrows, as marked: 1 observed, 2 inferred, 2 unknown.</p>`);
  });

  it('every rendered figure says nothing of a style it does not draw, and its tally equals its drawn boxes and arrows', () => {
    const figures = [...render()].flatMap(([path, html]) => path.endsWith('.html') ? [...html.matchAll(/<figure[^>]*>[\s\S]*?<\/figure>/gu)].map(m => ({ path, html: m[0] })) : []);
    expect(figures.length).toBeGreaterThan(2);
    for (const { path, html } of figures) {
      const svg = html.slice(html.indexOf('<svg'), html.indexOf('</svg>'));
      const drawn = (kind: string, m: string): number => (svg.match(new RegExp(`<g class="${kind} ${m}[ "]`, 'gu')) ?? []).length;
      const boxes = ['observed', 'inferred', 'unknown'].reduce((n, m) => n + drawn('node', m), 0);
      const arrows = ['observed', 'inferred', 'unknown'].reduce((n, m) => n + drawn('edge', m), 0);
      const by = (m: string): number => drawn('node', m) + drawn('edge', m);
      const tally = /<p class="diagram-tally">(\d+) box(?:es)? and (\d+) arrows?, as marked: (\d+) observed, (\d+) inferred, (\d+) unknown\.<\/p>/u.exec(html);
      expect(tally?.slice(1).map(Number), path).toEqual([boxes, arrows, by('observed'), by('inferred'), by('unknown')]);
      for (const [m, words] of [['observed', 'Solid'], ['inferred', 'Dashed'], ['unknown', 'Dotted']] as const) expect(html.includes(`${words}: `), `${path} ${m}`).toBe(by(m) > 0);
    }
    // The pair figure: two inferred boxes and two inferred arrows.
    expect(figures.find(f => f.html.includes('<figcaption id="diagram-title-2">Pair</figcaption>'))!.html).toContain('<p class="diagram-tally">2 boxes and 2 arrows, as marked: 0 observed, 4 inferred, 0 unknown.</p>');
  });

  it('a figure with an unknown box and arrow draws them dotted, legends the dotted style and counts them', () => {
    const input = readingInput();
    const local = structuredClone(input.local) as unknown as { draft: { diagrams: { id: string; nodes: { epistemic: string }[]; edges: { epistemic: string }[] }[] } };
    const pair = local.draft.diagrams.find(d => d.id === 'pair')!;
    pair.nodes[1]!.epistemic = 'unknown';
    pair.edges[1]!.epistemic = 'unknown';
    const html = [...renderLocalDossier({ ...input, local: local as unknown as typeof input.local }).files.values()].find(h => h.includes('<figcaption id="diagram-title-2">Pair</figcaption>'))!;
    const figure = html.slice(html.indexOf('<figcaption id="diagram-title-2">Pair</figcaption>'), html.indexOf('</figure>', html.indexOf('<figcaption id="diagram-title-2">Pair</figcaption>')));
    expect(figure).toContain(`<ul class="diagram-legend" aria-label="Line styles">${entry('inferred', 'Dashed: inferred')}${entry('unknown', 'Dotted: unknown (label ends “?”)')}</ul><p class="diagram-tally">2 boxes and 2 arrows, as marked: 0 observed, 2 inferred, 2 unknown.</p>`);
    expect((figure.match(/<g class="(?:node|edge) unknown[ "]/gu) ?? []).length).toBe(2);
  });
});

// syzygy-3efd.61 (version 2.59): a region links the hero's box and list item alone. The same element drawn by a figure that is not the hero
// takes no Pole link, and a hero region renders on the landing page and on no other page.
describe('hero regions on the hero alone', () => {
  it('links only the hero, on the landing page', () => {
    const input = heroPolesInput();
    const regions = new Map(input.local.heroRegions);
    regions.set('dive-figure-p', 1);
    const files = renderLocalDossier({ ...input, local: { ...input.local, heroRegions: regions } }).files;
    const index = files.get('index.html')!;
    expect(index.match(/class="hero-pole"/gu)?.length).toBe(2);
    expect(index.match(/class="pole-text"/gu)?.length).toBe(2);
    for (const [path, body] of files) if (path !== 'index.html') expect(body, path).not.toMatch(/hero-pole|pole-text/u);
  });
});

