import { describe, expect, it } from 'vitest';
import type { LocalAtlas, LocalBlock, LocalDerivedStructure, LocalSalience, LocalSizeMap, LocalSubsystemCards, LocalSubsystemPartition } from '@syzygy/polaris-generation-core/live';
import { READING_SOURCE, readingInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// syzygy-fnry.10 with syzygy-3efd.49 (REQ-polaris-generation-034 version 2.100): the subsystems page, its link order and the machine member.
// Inputs are built here; every expected string is a literal written from the requirement's words and its scenario "The subsystems page
// lists every subsystem with its card or deferral" before the renderer ran.

const REV = 'c'.repeat(40);
const WORDS = 'manifest: 2 to 500 outer unit directories; top-level: otherwise, more than 2000 blobs and 2 to 500 top-level directories; whole: otherwise';
const RULES = [{ rule: 'subsystem-partition', ruleVersion: 1 }, { rule: 'subsystem-centrality', ruleVersion: 1 }];
const derived: LocalDerivedStructure = {
  state: 'derived', revision: REV, recordRevision: REV, capturedAt: '2026-11-30T09:30:00.000Z', recordText: '{}\n', sha256: 'd'.repeat(64), currencyPolicy: null, unitsNotListed: 0,
  facts: [{ id: '_tree-root', fact: 'tree-root', rule: 'top-level-unit', ruleVersion: 1, epistemic: 'observed', unknownReason: null, path: '.', count: 1, to: null }],
  tree: { files: 1, rootFiles: 1, unitsListed: 0, unitFiles: 0, unitsNotListed: 0, secretPathsLeftOut: 0, submodules: 0 }, countsMatch: true,
};
const SIZE_MAP: LocalSizeMap = { format: 'polaris-dossier-size-map/1', state: 'unknown', why: 'w' };
const SALIENCE: LocalSalience = { format: 'polaris-dossier-salience/1', state: 'unknown', why: 'w' };

/** The specification's ranked monorepo: core 2, cli 1, `.` 0 and web 0. */
const RANKED: LocalSubsystemPartition = {
  format: 'polaris-dossier-subsystem-partition/1', state: 'derived', rules: RULES, label: 'inferred', basis: 'manifest', words: WORDS, leftOut: 0, ranking: 'derived',
  subsystems: [
    { id: 'subsystem-1', path: '.', rules: [], centrality: 0, rank: 3 },
    { id: 'subsystem-2', path: 'libs/cli', rules: ['npm-package-manifest'], centrality: 1, rank: 2 },
    { id: 'subsystem-3', path: 'libs/core', rules: ['npm-package-manifest'], centrality: 2, rank: 1 },
    { id: 'subsystem-4', path: 'libs/<web>', rules: ['npm-package-manifest'], centrality: 0, rank: 4 },
  ],
};
const UNRANKED: LocalSubsystemPartition = { ...RANKED, ranking: 'unknown', subsystems: RANKED.subsystems.map((s) => ({ ...s, centrality: null, rank: null })) };
const p = (id: string) => ({ id, text: 'x', sourceIds: [READING_SOURCE.sourceId] });
const CARDS: LocalSubsystemCards = {
  cards: new Map([
    ['subsystem-3', { summary: p('core-summary'), responsibilities: [p('core-r1'), p('core-r2')] }],
    ['subsystem-2', { summary: p('cli-summary'), responsibilities: [p('cli-r1')] }],
  ]),
  deferred: new Set(['subsystem-1', 'subsystem-4']),
};
const claim = (text: string): LocalBlock => ({ marking: 'inferred', unknownReason: null, basis: 'fixture', executions: [], segments: [{ kind: 'prose', text }] });
const CARD_TEXT: Record<string, string> = {
  'core-summary': 'Core holds the shared model.', 'core-r1': 'Parses the input.', 'core-r2': 'Validates the model.',
  'cli-summary': 'The command line wraps core.', 'cli-r1': 'Reads the arguments.',
};

const site = (partition: LocalSubsystemPartition | undefined, options: { atlas?: LocalAtlas; cards?: LocalSubsystemCards | undefined; coverage?: boolean } = {}) => {
  const input = readingInput();
  const blocks = new Map(input.local.blocks);
  for (const [id, text] of Object.entries(CARD_TEXT)) blocks.set(id, claim(text));
  const cards = 'cards' in options ? options.cards : CARDS;
  const coverage = options.coverage === false ? {} : { derivedStructure: derived, sizeMap: SIZE_MAP };
  return renderLocalDossier({ ...input, local: { ...input.local, blocks, ...coverage, salience: SALIENCE,
    ...(options.atlas === undefined ? {} : { atlas: options.atlas }),
    ...(cards === undefined ? {} : { subsystemCards: cards }), ...(partition === undefined ? {} : { subsystemPartition: partition }) } }).files;
};
const main = (html: string): string => html.slice(html.indexOf('<section id="subsystems"'), html.indexOf('</section>', html.indexOf('<section id="subsystems"')) + 10);

describe('the subsystems page (version 2.100)', () => {
  const files = site(RANKED);
  const page = files.get('atlas/subsystems.html')!;

  it('publishes the page at reading depth 1 with no script', () => {
    expect(page).toContain('<section id="subsystems" data-reading-level="1" data-topics=""><h1>Subsystems</h1>');
    expect(page).not.toContain('<script');
    expect(main(page)).not.toContain('<details');
  });

  it('writes the note, the partition words, the coverage line, and no ranking line where the ranking is derived', () => {
    expect(page).toContain('<p class="map-note">Derived by syzygy dossier check from the tree at revision cccccccccccccccccccccccccccccccccccccccc, by rules subsystem-partition version 1 and subsystem-centrality version 1, on the manifest basis, with no model and nothing fetched, and read back from its check record. The partition rests on paths and import facts alone. Each card is the authoring session&#39;s cited account of its subsystem, rendered as its claims are. A subsystem deferred by budget is one no reading in this run covered.</p>');
    expect(page).toContain(`<p class="subsystem-partition">Partition: <code>${WORDS}</code></p>`);
    expect(page).toContain('<p class="subsystem-coverage" data-epistemic="inferred">Subsystems: 4. Carded: 2. Deferred by budget: 2.</p>');
    expect(page).not.toContain('Ranking: Unknown');
  });

  it('lists the subsystems in rank order, each with its path, its floor of dependents and its card or deferral', () => {
    const ids = [...main(page).matchAll(/<li class="subsystem" id="([^"]+)" data-provenance="derived">/gu)].map((m) => m[1]);
    expect(ids).toEqual(['subsystem-3', 'subsystem-2', 'subsystem-1', 'subsystem-4']);
    expect(page).toContain('<li class="subsystem" id="subsystem-3" data-provenance="derived"><code class="subsystem-path" data-provenance="derived">libs/core</code> <span class="subsystem-centrality" data-provenance="derived" data-epistemic="inferred">Depended on by at least 2 other subsystems.</span><p ');
    expect(page).toContain('<li class="subsystem" id="subsystem-4" data-provenance="derived"><code class="subsystem-path" data-provenance="derived">libs/&lt;web&gt;</code> <span class="subsystem-centrality" data-provenance="derived" data-epistemic="inferred">Depended on by at least 0 other subsystems.</span><p class="subsystem-deferred">Deferred by budget: no reading in this run covered this subsystem.</p></li>');
    const core = main(page).slice(main(page).indexOf('id="subsystem-3"'), main(page).indexOf('id="subsystem-2"'));
    expect(core).toContain('Core holds the shared model.');
    expect(core).toContain('<ul class="subsystem-responsibilities"><li ');
    expect(core.indexOf('Parses the input.')).toBeLessThan(core.indexOf('Validates the model.'));
    expect(core).toContain('id="block-core-r2"');
    expect(main(page).match(/class="subsystem-deferred"/gu)).toHaveLength(2);
  });

  it('marks the ranking and every centrality Unknown and keeps partition order where no import fact was read', () => {
    const unranked = main(site(UNRANKED).get('atlas/subsystems.html')!);
    expect(unranked).toContain('<p class="subsystem-ranking" data-epistemic="unknown" data-unknown-reason="missing-evidence">Ranking: Unknown, since no import facts were read, so subsystems are listed by path.</p>');
    expect([...unranked.matchAll(/<li class="subsystem" id="([^"]+)"/gu)].map((m) => m[1])).toEqual(['subsystem-1', 'subsystem-2', 'subsystem-3', 'subsystem-4']);
    expect(unranked.match(/<span class="subsystem-centrality" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="missing-evidence">Dependents: Unknown.<\/span>/gu)).toHaveLength(4);
  });

  it('links the page immediately after the size and coverage page in the persistent navigation where no atlas is published', () => {
    expect(files.has('contents.html')).toBe(false);
    expect(files.get('index.html')).toContain('<li><a href="reference/coverage.html">Size and coverage</a></li><li><a href="atlas/subsystems.html">Subsystems</a></li>');
  });

  it('links the page immediately after the size and coverage page on a page other than the index, in both navigation elements', () => {
    const other = files.get('find-by-task.html')!;
    expect(other.split('<li><a href="reference/coverage.html">Size and coverage</a></li><li><a href="atlas/subsystems.html">Subsystems</a></li>')).toHaveLength(3);
  });

  it('neither links nor writes the page where the partition and cards are held but no size and coverage page is published', () => {
    const bare = site(RANKED, { coverage: false });
    expect(bare.has('reference/coverage.html')).toBe(false);
    expect(bare.has('atlas/subsystems.html')).toBe(false);
    for (const [path, body] of bare) expect(body, path).not.toContain('subsystems.html');
    expect(JSON.parse(bare.get('machine.json')!)).not.toHaveProperty('subsystemPartition');
  });

  it('links the page immediately after the atlas index in the persistent navigation where the atlas pages are published', () => {
    const atlas: LocalAtlas = {
      format: 'polaris-dossier-atlas/1', state: 'derived', rules: [{ rule: 'atlas-trigger', ruleVersion: 1 }, { rule: 'atlas-cards', ruleVersion: 1 }], label: 'inferred',
      trigger: { words: 'atlas: the size tier is atlas or at least atlas; or more than 300 top-level units; or more than 300 manifest units', conditions: { tier: 'false', units: 'false', manifest: 'holds' } },
      split: 'derived', counts: { units: 2, leftOut: 0, readInDepth: 0, cards: 1, namesUnknown: 0, namesWithheld: 0 },
      domains: [{ domain: 'libs/', cards: 1, cardsNotListed: 0, pages: ['atlas/1-1.html'] }],
      cards: [{ id: '_atlas-1', domain: 'libs/', page: 'atlas/1-1.html', path: 'libs/a/package.json', rule: 'npm-package-manifest', name: 'a', nameState: 'declared', dependents: null }],
      cardsNotListed: 0, readInDepth: [], readInDepthNotListed: 0, pages: ['atlas/index.html', 'atlas/1-1.html'],
    };
    const nav = site(RANKED, { atlas }).get('index.html')!;
    expect(nav).toContain('<li><a href="atlas/index.html">Atlas</a></li><li><a href="atlas/subsystems.html">Subsystems</a></li>');
  });

  it('carries the partition exactly in machine.json and the page in its pages list', () => {
    const machine = JSON.parse(files.get('machine.json')!) as Record<string, unknown>;
    expect(machine['subsystemPartition']).toEqual(RANKED);
    expect(JSON.stringify(machine['pages'])).toContain('atlas/subsystems.html');
  });

  it('still publishes the page where the render\'s partition is Unknown, every card under its identity with its path Unknown', () => {
    const unknown: LocalSubsystemPartition = { format: 'polaris-dossier-subsystem-partition/1', state: 'unknown', rules: RULES, why: 'the check record holds no subsystem partition' };
    const held = site(unknown);
    const section = main(held.get('atlas/subsystems.html')!);
    expect(section).toContain('<p class="map-note">Derived by syzygy dossier check from the tree at revision cccccccccccccccccccccccccccccccccccccccc, by rules subsystem-partition version 1 and subsystem-centrality version 1, with no model and nothing fetched, and read back from its check record. ');
    expect(section).toContain('<p class="subsystem-partition" data-epistemic="unknown" data-unknown-reason="missing-evidence">Partition: Unknown, since the check record holds no subsystem partition.</p>');
    expect(section).toContain('<p class="subsystem-coverage" data-epistemic="unknown" data-unknown-reason="missing-evidence">Coverage: Unknown. Cards: 2. Deferred by budget: 2.</p>');
    expect(section).not.toContain('Subsystems: ');
    expect(section).not.toContain('class="subsystem-path" data-provenance');
    // Cards first, then deferrals, each in the draft's order.
    expect([...section.matchAll(/<li class="subsystem" id="([^"]+)">/gu)].map((m) => m[1])).toEqual(['subsystem-3', 'subsystem-2', 'subsystem-1', 'subsystem-4']);
    expect(section).toContain('<li class="subsystem" id="subsystem-1"><span class="subsystem-path" data-epistemic="unknown" data-unknown-reason="missing-evidence">Path: Unknown.</span><p class="subsystem-deferred">Deferred by budget: no reading in this run covered this subsystem.</p></li>');
    for (const text of Object.values(CARD_TEXT)) expect(section).toContain(text);
    expect(held.get('index.html')).toContain('<li><a href="atlas/subsystems.html">Subsystems</a></li>');
    expect(JSON.parse(held.get('machine.json')!)['subsystemPartition']).toEqual(unknown);
  });

  it('keeps every byte of a render without the members (an earlier schema)', () => {
    const before = site(undefined, { cards: undefined });
    expect(before.has('atlas/subsystems.html')).toBe(false);
    expect(before.get('machine.json')).not.toContain('subsystemPartition');
    expect([...before.keys()].sort()).toEqual([...site(undefined, { cards: undefined }).keys()].sort());
  });
});
