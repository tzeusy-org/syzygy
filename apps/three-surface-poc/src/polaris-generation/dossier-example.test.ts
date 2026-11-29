import { describe, expect, it } from 'vitest';
import { exampleInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// The running example's ribbon and the analogy (REQ-polaris-generation-034 version 2.66, schema v22, syzygy-3efd.54) over the renderer's
// own input. Every expected string and rule is a literal written from the requirement's scenarios and the fixture (dossier-reading.testkit.ts,
// `exampleInput`) before the renderer ran, never imported from the module under test. The fixture's markings are those the render gives
// once a counted review has judged every block supported; check and the adapter are pinned in running-example.test.ts.

const SAVING = { title: 'Saving one note', steps: [{ block: 'e1', page: 'index.html' }, { block: 'e2', page: 'poles/1.html' }, { block: 'e3', page: 'poles/1.html' }], passedBy: [] };
const RIBBON_INDEX = '<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running example:</span> Saving one note</p><ol>'
  + '<li class="example-here"><a href="#block-e1">Step 1<span class="visually-hidden"> (on this page)</span></a></li><li><a href="poles/1.html#block-e2">Step 2</a></li>'
  + '<li><a href="poles/1.html#block-e3">Step 3</a></li></ol></nav>';
const RIBBON_POLE = '<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running example:</span> Saving one note</p><ol>'
  + '<li><a href="../index.html#block-e1">Step 1</a></li><li class="example-here"><a href="#block-e2">Step 2<span class="visually-hidden"> (on this page)</span></a></li>'
  + '<li class="example-here"><a href="#block-e3">Step 3<span class="visually-hidden"> (on this page)</span></a></li></ol></nav>';
const RULES = '.example-ribbon a{text-decoration:none}.example-ribbon .example-here a{font-weight:600;text-decoration:underline}';
const ANALOGY_RULE = '.analogy{border:1px solid var(--line);';
/** The `length` bytes that follow a narrative page's reading legend. */
const afterLegend = (page: string, length: number): string => {
  const end = page.indexOf('</ul></aside>', page.indexOf('<aside class="reading-legend"')) + '</ul></aside>'.length;
  return page.slice(end, end + length);
};
const withoutRibbon = (page: string): string => page.replace(/<nav class="example-ribbon"[^]*?<\/nav>/u, '').replace(/\.example-ribbon\{[^]*?\.example-passes-by\{[^}]*\}/u, '');
const pagesOf = (files: ReadonlyMap<string, string>): [string, string][] => [...files].filter(([file]) => file.endsWith('.html') && file !== 'size-report.html');

describe('the running example\'s ribbon (version 2.66)', () => {
  const files = renderLocalDossier(exampleInput({ example: SAVING })).files;
  const plain = renderLocalDossier(exampleInput()).files;

  it('links the steps across the two pages, immediately after each page\'s reading legend', () => {
    expect(afterLegend(files.get('index.html')!, RIBBON_INDEX.length)).toBe(RIBBON_INDEX);
    expect(afterLegend(files.get('poles/1.html')!, RIBBON_POLE.length)).toBe(RIBBON_POLE);
  });

  it('draws no ribbon and carries no ribbon rule on any other page, and the two pages carry the rules', () => {
    for (const [file, bytes] of files) {
      if (file === 'index.html' || file === 'poles/1.html') { expect(bytes, file).toContain(RULES); continue; }
      expect(bytes, file).not.toContain('example-ribbon');
    }
    for (const [file, bytes] of plain) expect(bytes, file).not.toContain('example-ribbon');
  });

  it('moves no other byte of any page: each step renders as it does without the example', () => {
    expect(pagesOf(files).map(([file]) => file)).toEqual(pagesOf(plain).map(([file]) => file));
    for (const [file, bytes] of pagesOf(files)) expect(withoutRibbon(bytes), file).toBe(plain.get(file));
    for (const id of ['e1', 'e2', 'e3']) expect(files.get(id === 'e1' ? 'index.html' : 'poles/1.html')).toContain(`data-claim-id="${id}" data-epistemic="inferred" id="block-${id}"`);
  });

  it('puts neither the ribbon nor a block it links inside a collapsible section, and adds no script', () => {
    for (const [file, bytes] of files) {
      expect(bytes, file).not.toContain('<script');
      for (const details of bytes.match(/<details[^]*?<\/details>/gu) ?? []) {
        expect(details, file).not.toContain('example-ribbon');
        for (const id of ['e1', 'e2', 'e3']) expect(details, file).not.toContain(`id="block-${id}"`);
      }
    }
  });

  it('keeps a withheld step\'s item, its link landing on the withheld block', () => {
    const withheld = renderLocalDossier(exampleInput({ example: SAVING, withheld: true })).files;
    expect(afterLegend(withheld.get('index.html')!, RIBBON_INDEX.length)).toBe(RIBBON_INDEX);
    expect(afterLegend(withheld.get('poles/1.html')!, RIBBON_POLE.length)).toBe(RIBBON_POLE);
    expect(withheld.get('poles/1.html')).toMatch(/<p data-unknown-reason="excluded-content"[^>]* data-withheld-sources="1"[^>]* data-epistemic="unknown" id="block-e2">/u);
  });

  it('keeps a step lifted into its page\'s worth-knowing callout: its link lands there, and the ribbon is unchanged', () => {
    const input = exampleInput({ example: SAVING });
    const lifted = renderLocalDossier({ ...input, local: { ...input.local, worthKnowing: { blockIds: ['e2'], nonePoles: [] } } }).files;
    const pole = lifted.get('poles/1.html')!;
    expect(afterLegend(pole, RIBBON_POLE.length)).toBe(RIBBON_POLE);
    expect(pole.match(/id="block-e2"/gu)).toHaveLength(1);
    const callout = /<aside class="callout callout-important worth-knowing"[^]*?<\/aside>/u.exec(pole)?.[0] ?? '';
    expect(callout).toContain('id="block-e2"');
  });

  it('renders nowhere where the draft layer is Unknown', () => {
    const input = exampleInput({ example: SAVING });
    const unknown = renderLocalDossier({ ...input, local: { ...input.local, draftLayer: { state: 'unknown', reason: 'missing-declaration', why: ['fixture'] } } }).files;
    for (const [file, bytes] of unknown) expect(bytes, file).not.toContain('example-ribbon');
  });

  it('renders nowhere, moving no byte, where a step\'s paragraph is drawn on a page other than its own', () => {
    const elsewhere = renderLocalDossier(exampleInput({ example: { ...SAVING, steps: [SAVING.steps[0]!, SAVING.steps[1]!, { block: 'e3', page: 'index.html' }] } })).files;
    for (const [file, bytes] of pagesOf(elsewhere)) expect(bytes, file).toBe(plain.get(file));
    const nowhere = renderLocalDossier(exampleInput({ example: { ...SAVING, steps: [...SAVING.steps, { block: 'gone', page: 'poles/1.html' }] } })).files;
    for (const [file, bytes] of pagesOf(nowhere)) expect(bytes, file).toBe(plain.get(file));
  });

  it('writes the passed-by sentence on a page passed by, with no item of its own, and links relative to that page', () => {
    const passed = renderLocalDossier(exampleInput({ extra: true, example: { title: 'Saving one note', steps: SAVING.steps.slice(0, 2), passedBy: ['poles/3.html'] } })).files;
    const ribbon = '<nav class="example-ribbon" aria-label="Running example"><p><span class="example-ribbon-label">Running example:</span> Saving one note</p><ol>'
      + '<li><a href="../index.html#block-e1">Step 1</a></li><li><a href="1.html#block-e2">Step 2</a></li></ol>'
      + '<p class="example-passes-by">The running example does not pass through this page, by the authoring session\'s report.</p></nav>';
    expect(afterLegend(passed.get('poles/3.html')!, ribbon.length)).toBe(ribbon);
    expect(passed.get('index.html')).not.toContain('class="example-passes-by"');
    expect(passed.get('poles/1.html')).not.toContain('class="example-passes-by"');
  });

  it('escapes the title as HTML text', () => {
    const escaped = renderLocalDossier(exampleInput({ example: { ...SAVING, title: 'Save <b> & "load"' } })).files;
    expect(escaped.get('index.html')).toContain('<span class="example-ribbon-label">Running example:</span> Save &lt;b&gt; &amp; &quot;load&quot;</p>');
  });
});

describe('the analogy (version 2.66)', () => {
  const files = renderLocalDossier(exampleInput({ analogy: true })).files;
  const pole = files.get('poles/1.html')!;
  const aside = /<aside class="analogy"[^]*?<\/aside>/u.exec(pole)?.[0] ?? '';

  it('is framed in Syzygy\'s words, its likeness a framing block and its limit an Inferred claim with its source', () => {
    expect(aside.startsWith('<aside class="analogy" id="element-a1" data-element="analogy" aria-label="Analogy"><p class="analogy-frame">Analogy: a comparison to help explain, not a description of this project.</p><p class="non-normative" data-non-normative="l1"')).toBe(true);
    expect(aside).toMatch(/^[^]*<span class="framing-mark">framing<\/span>[^]*<\/p><p class="analogy-limit-head">Where the comparison stops holding<\/p><p [^>]*data-epistemic="inferred" id="block-m1">[^]*<a class="cite" [^>]*>\[1\][^]*<\/p><\/aside>$/u);
    expect(aside).not.toContain('data-epistemic="observed"');
  });

  it('carries its rules on its page alone, and counts the limit among the page\'s claims and the likeness not', () => {
    expect(pole).toContain(ANALOGY_RULE);
    for (const [file, bytes] of files) if (file !== 'poles/1.html') expect(bytes, file).not.toContain(ANALOGY_RULE);
    const claims = (JSON.parse(files.get('machine.json')!) as { claims: { page: string; id: string }[] }).claims;
    expect(claims.filter((claim) => claim.id === 'm1' || claim.id === 'l1')).toEqual([{ page: 'poles/1.html', id: 'm1', epistemic: 'inferred', unknownReason: null }]);
  });

  it('renders under reading depth as one block at its place\'s depth, promoted to 30 seconds by an Unknown limit', () => {
    expect(pole).toContain('<div class="depth" data-depth="2"><aside class="analogy" id="element-a1"');
    const unknown = renderLocalDossier(exampleInput({ analogy: true, unknownLimit: true })).files.get('poles/1.html')!;
    expect(unknown).toContain('<div class="depth" data-depth="1"><aside class="analogy" id="element-a1"');
  });
});
