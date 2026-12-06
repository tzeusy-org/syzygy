import { describe, expect, it } from 'vitest';
import type { LocalAtlas, LocalAtlasCard, LocalDerivedStructure, LocalSalience, LocalSizeMap } from '@syzygy/polaris-generation-core/live';
import { readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-3efd.48 (REQ-polaris-generation-034 version 2.73): the atlas pages, the size and coverage page's atlas line and the machine
// member. Inputs are built here; every expected string is a literal written from the requirement's words and scenarios before the
// renderer ran.

const REV = 'c'.repeat(40);
const WORDS = 'atlas: the size tier is atlas or at least atlas; or more than 300 top-level units; or more than 300 manifest units';
const RULES = [{ rule: 'atlas-trigger', ruleVersion: 1 }, { rule: 'atlas-cards', ruleVersion: 1 }];
const SPLIT = '<p class="atlas-split" data-epistemic="unknown" data-unknown-reason="missing-evidence">Read in depth: Unknown, since the draft holds no readable discovery account, so every unit is carded.</p>';

const derived: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-30T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
const SIZE_MAP: LocalSizeMap = { format: 'polaris-dossier-size-map/1', state: 'unknown', why: 'w' };
// A derived size map, for the note the size and coverage page writes in that form alone.
const DERIVED_SIZE_MAP: LocalSizeMap = {
  format: 'polaris-dossier-size-map/1', state: 'derived',
  rules: [{ rule: 'first-party-bytes', ruleVersion: 1 }, { rule: 'size-tier', ruleVersion: 1 }, { rule: 'size-partition', ruleVersion: 1 }],
  label: 'inferred', visibility: 'public', tierBounds: 'b', files: 1, setApart: { vendored: 0, generated: 0, links: 0, submodules: 0 },
  total: { bytes: 10, state: 'complete' },
  bands: { 'deep-read': { files: 1, bytes: 10, state: 'complete' }, 'derived-only': { files: 0, bytes: 0, state: 'complete' }, withheld: { files: 0, bytes: 0, state: 'complete' } },
  tier: { tier: 'whole', floor: false, units: 1 }, partBound: 1000000, parts: [], partsNotListed: 0,
};
const SALIENCE: LocalSalience = { format: 'polaris-dossier-salience/1', state: 'unknown', why: 'w' };
const site = (atlas: LocalAtlas | undefined, sizeMap: LocalSizeMap = SIZE_MAP) => {
  const input = readingInput();
  return renderLocalDossier({ ...input, local: { ...input.local, derivedStructure: derived, salience: SALIENCE, sizeMap, ...(atlas === undefined ? {} : { atlas }) } }).files;
};

const pad = (n: number): string => String(n).padStart(3, '0');
/** The three-hundred-and-twenty-package scenario's member: `p001` read in depth, `p002` to `p320` carded, names past `p250` Unknown. */
const CARDS: LocalAtlasCard[] = Array.from({ length: 319 }, (_, i) => {
  const n = i + 2;
  return { id: `_atlas-${i + 1}`, domain: 'libs/', page: `atlas/1-${Math.floor(i / 50) + 1}.html`, path: `libs/p${pad(n)}/package.json`, rule: 'npm-package-manifest',
    name: n <= 250 ? `p${pad(n)}` : null, nameState: n <= 250 ? 'declared' : 'unknown', dependents: n === 4 ? 2 : null };
});
const PAGES = Array.from({ length: 7 }, (_, i) => `atlas/1-${i + 1}.html`);
const MEMBER: LocalAtlas = {
  format: 'polaris-dossier-atlas/1', state: 'derived', rules: RULES, label: 'inferred',
  trigger: { words: WORDS, conditions: { tier: 'false', units: 'false', manifest: 'holds' } }, split: 'derived',
  counts: { units: 320, leftOut: 0, readInDepth: 1, cards: 319, namesUnknown: 70, namesWithheld: 0 },
  domains: [{ domain: 'libs/', cards: 319, cardsNotListed: 0, pages: PAGES }], cards: CARDS, cardsNotListed: 0,
  readInDepth: [{ path: 'libs/p001/package.json', rule: 'npm-package-manifest', name: 'p001', nameState: 'declared' }], readInDepthNotListed: 0,
  pages: ['atlas/index.html', ...PAGES],
};

describe('the atlas pages (version 2.73)', () => {
  const files = site(MEMBER);

  it('puts every card on exactly one domain page, 50 to a page (Scenario: Three hundred and twenty packages take atlas pages)', () => {
    const seen = new Map<string, string>();
    for (const [k, page] of PAGES.entries()) {
      const html = files.get(page)!;
      expect(html).toContain(`<section id="atlas-domain" data-reading-level="1" data-topics=""><h1>Atlas: libs/, page ${k + 1} of 7</h1>`);
      for (const [, id] of html.matchAll(/data-atlas-id="([^"]+)"/gu)) {
        expect(seen.has(id!)).toBe(false);
        seen.set(id!, page);
      }
    }
    expect(seen.size).toBe(319);
    expect(PAGES.map((p) => (files.get(p)!.match(/class="atlas-card"/gu) ?? []).length)).toEqual([50, 50, 50, 50, 50, 50, 19]);
    expect(files.get('atlas/index.html')).toContain('<h2>Read in depth</h2><ul class="atlas-read"><li data-provenance="derived" data-epistemic="inferred"><code>libs/p001/package.json</code> p001</li></ul>');
    for (const p of PAGES) expect(files.get(p)).not.toContain('libs/p001/');
  });

  it('marks every card and each of its elements derived', () => {
    const page = files.get('atlas/1-1.html')!;
    expect(page).toContain('<li class="atlas-card" data-atlas-id="_atlas-1" data-provenance="derived" data-epistemic="inferred"><code class="atlas-path" data-provenance="derived">libs/p002/package.json</code> '
      + '<span class="atlas-name" data-provenance="derived" data-epistemic="inferred">p002</span> <span class="atlas-rule" data-provenance="derived">Declared by rule npm-package-manifest version 1.</span> '
      + '<span class="atlas-dependents" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="missing-evidence">Dependents: Unknown.</span></li>');
    expect(page).toContain('<span class="atlas-dependents" data-provenance="derived" data-epistemic="inferred">Dependents: at least 2.</span>');
    for (const p of PAGES) {
      const html = files.get(p)!;
      const cards = html.match(/<li class="atlas-card"[^>]*>/gu) ?? [];
      expect(cards.every((tag) => tag.includes('data-provenance="derived"'))).toBe(true);
      for (const cls of ['atlas-path', 'atlas-name', 'atlas-rule', 'atlas-dependents']) {
        expect((html.match(new RegExp(`class="${cls}" data-provenance="derived"`, 'gu')) ?? []).length).toBe(cards.length);
      }
      expect(html).not.toContain('<script');
      expect(html).not.toContain('<figure');
    }
  });

  it('shows a name past the files read as Unknown, never a guess', () => {
    expect(files.get('atlas/1-5.html')).toContain('<code class="atlas-path" data-provenance="derived">libs/p251/package.json</code> <span class="atlas-name" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="missing-evidence">Name: Unknown.</span>');
  });

  it('writes the index: its note, trigger, coverage line and domains table', () => {
    const index = files.get('atlas/index.html')!;
    expect(index).toContain('<section id="atlas" data-reading-level="1" data-topics=""><h1>Atlas</h1>');
    expect(index).toContain(`at revision ${REV}, by rules atlas-trigger version 1 and atlas-cards version 1`);
    expect(index).toContain(`<p class="atlas-trigger">Trigger: <code>${WORDS}</code> Held by the manifest condition.</p>`);
    expect(index).toContain('<p class="atlas-coverage" data-epistemic="inferred">Manifest units: 320. Read in depth, as the authoring session reports: 1. Carded: 319, 0 of them counted and not listed; names Unknown on 70 cards and withheld on 0. Left out and not named, because a secret detector matches their path: 0.</p>');
    expect(index).toContain('<tr><th scope="col">Domain</th><th scope="col">Cards</th><th scope="col">Not listed</th><th scope="col">Pages</th></tr>');
    expect(index).toContain('<tr><th scope="row">libs/</th><td>319</td><td>0</td><td><a href="1-1.html">1</a> <a href="1-2.html">2</a> <a href="1-3.html">3</a>');
    expect(index).not.toContain('<script');
  });

  it('links pages to their neighbours and the index', () => {
    expect(files.get('atlas/1-1.html')).toContain('<p class="atlas-pager"><a href="index.html">Atlas</a> · <a href="1-2.html">Next page</a></p>');
    expect(files.get('atlas/1-4.html')).toContain('<p class="atlas-pager"><a href="index.html">Atlas</a> · <a href="1-3.html">Previous page</a> · <a href="1-5.html">Next page</a></p>');
    expect(files.get('atlas/1-7.html')).toContain('<p class="atlas-pager"><a href="index.html">Atlas</a> · <a href="1-6.html">Previous page</a></p>');
  });

  it('links the index after the size and coverage page in the persistent navigation, and states the atlas on that page', () => {
    expect(files.get('index.html')).toContain('<li><a href="reference/coverage.html">Size and coverage</a></li><li><a href="atlas/index.html">Atlas</a></li>');
    expect(files.get('reference/coverage.html')).toContain('<p class="atlas-state">Atlas: published, by the manifest condition of rule atlas-trigger version 1.</p>');
    const derivedPage = site(MEMBER, DERIVED_SIZE_MAP).get('reference/coverage.html')!;
    expect(derivedPage).toContain('The tier chooses nothing but whether atlas pages are published: no session, scout or brief depends on it.');
    expect(derivedPage).not.toContain('The tier chooses nothing yet');
    expect(derivedPage).toMatch(/<p class="size-bounds">.*?<\/p><p class="atlas-state">Atlas: published, by the manifest condition of rule atlas-trigger version 1.<\/p>/u);
  });

  it('carries the member exactly in machine.json and the pages in its pages list', () => {
    const machine = JSON.parse(files.get('machine.json')!) as Record<string, unknown>;
    expect(machine['atlas']).toEqual(MEMBER);
    const pages = JSON.stringify(machine['pages']);
    for (const p of ['atlas/index.html', ...PAGES]) expect(pages).toContain(p);
  });

  it('carries the split sentence on the index and every domain page, with no read-in-depth list (Scenario: With no discovery account)', () => {
    const files2 = site({ ...MEMBER, split: 'unknown', counts: { ...MEMBER.counts, readInDepth: null, cards: 320 }, readInDepth: [] });
    expect(files2.get('atlas/index.html')).toContain(SPLIT);
    expect(files2.get('atlas/index.html')).not.toContain('Read in depth, as the authoring session reports');
    expect(files2.get('atlas/index.html')).not.toContain('<h2>Read in depth</h2>');
    for (const p of PAGES) expect(files2.get(p)).toContain(SPLIT);
  });

  it('keeps a domain the bound empties, with None for its pages, and shows a withheld name (Scenario: Past two thousand cards)', () => {
    const member: LocalAtlas = { ...MEMBER, domains: [...MEMBER.domains, { domain: 'tools/', cards: 5, cardsNotListed: 5, pages: [] }], cardsNotListed: 5,
      cards: [{ ...CARDS[0]!, name: null, nameState: 'withheld' }, ...CARDS.slice(1)] };
    const files2 = site(member);
    expect(files2.get('atlas/index.html')).toContain('<tr><th scope="row">tools/</th><td>5</td><td>5</td><td>None</td></tr>');
    expect(files2.get('atlas/1-1.html')).toContain('<span class="atlas-name" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="missing-evidence">Name: withheld.</span>');
    expect(files2.get('atlas/2-1.html')).toBeUndefined();
  });

  it('counts the units read in depth that the bound leaves unlisted (mutation round 1)', () => {
    expect(site({ ...MEMBER, readInDepthNotListed: 3 }).get('atlas/index.html')).toContain('<code>libs/p001/package.json</code> p001</li><li>3 more are counted and not listed.</li></ul>');
  });
});

describe('the atlas when it is not published', () => {
  it('states a not-triggered atlas on the coverage page and publishes nothing else (Scenario: A small tree takes no atlas)', () => {
    const member: LocalAtlas = { format: 'polaris-dossier-atlas/1', state: 'not-triggered', rules: RULES, trigger: { words: WORDS, conditions: { tier: 'false', units: 'false', manifest: 'false' } } };
    const files = site(member);
    expect(files.get('reference/coverage.html')).toContain('<p class="atlas-state">Atlas: not published, since every condition of rule atlas-trigger version 1 is false.</p>');
    expect([...files.keys()].some((p) => p.startsWith('atlas/'))).toBe(false);
    expect(files.get('index.html')).not.toContain('atlas/');
    expect(JSON.parse(files.get('machine.json')!)['atlas']).toEqual(member);
  });

  it('states an Unknown atlas, marked, on the coverage page (Scenario: A private repository\'s atlas rests on its counts)', () => {
    const member: LocalAtlas = { format: 'polaris-dossier-atlas/1', state: 'unknown', rules: RULES, trigger: { words: WORDS, conditions: { tier: 'undecided', units: 'false', manifest: 'false' } }, why: 'the tier condition is undecided (the size tier is Unknown)' };
    const files = site(member);
    expect(files.get('reference/coverage.html')).toContain('<p class="atlas-state" data-epistemic="unknown" data-unknown-reason="missing-evidence">Atlas: Unknown, so not published: the tier condition is undecided (the size tier is Unknown).</p>');
    expect([...files.keys()].some((p) => p.startsWith('atlas/'))).toBe(false);
  });

  it('keeps the coverage page\'s 2.70 bytes for an input without the member', () => {
    const page = site(undefined).get('reference/coverage.html')!;
    expect(page).not.toContain('atlas-state');
    expect(site(undefined, DERIVED_SIZE_MAP).get('reference/coverage.html')).toContain('The tier chooses nothing yet: no session, scout, brief or page depends on it.');
    expect(JSON.parse(site(undefined).get('machine.json')!)).not.toHaveProperty('atlas');
  });
});
