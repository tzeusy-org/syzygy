import { describe, expect, it } from 'vitest';
import { depthInput } from './dossier-reading.testkit.js';
import { renderLocalDossier } from './dossier-site.js';

// Reading depth (REQ-polaris-generation-034 version 2.65, schema v21, syzygy-3efd.51). Every expected depth, string and rule is a literal
// written from the requirement's text and the fixture (dossier-reading.testkit.ts, `depthInput`) before the renderer ran, never imported
// from the module under test. The fixture gives the render the markings a counted fidelity review and screening leave: the second scenario's
// `p5`, which that review does not judge supported, arrives Unknown, and its withheld `p4` arrives as a withheld item, as render.ts marks them.

const SWITCH = '<span id="evidence-view"></span><p class="depth-switch">Read for: <a href="#depth-1">30 seconds</a> · <a href="#depth-2">5 minutes</a> · '
  + '<a href="#content">everything</a>. Following any link shows everything.</p><span id="depth-1"></span><span id="depth-2"></span>';
const state = (b1: string, f1: string, b2: string, f2: string): string => `<p class="depth-state" data-depth-state="1">Showing the 30-second read. Hidden at this depth: ${b1}, ${f1}. Choose everything to show them.</p>`
  + `<p class="depth-state" data-depth-state="2">Showing the 5-minute read. Hidden at this depth: ${b2}, ${f2}. Choose everything to show them.</p><ul>`;
const RULES = '.depth-state{display:none}main:has(#depth-1:target) [data-depth-state="1"],main:has(#depth-2:target) [data-depth-state="2"]{display:block}'
  + 'main:has(#depth-1:target) [data-depth="2"],main:has(#depth-1:target) [data-depth="3"],main:has(#depth-2:target) [data-depth="3"]{display:none}'
  + 'main:has(#depth-1:target) .depth-switch a[href="#depth-1"],main:has(#depth-2:target) .depth-switch a[href="#depth-2"]{outline:2px solid currentColor;outline-offset:2px}'
  + '@media print{.depth{display:block!important}.depth-state{display:none!important}}';
const OPEN = /<div class="depth" data-depth="(\d)">/gu;

/** Each depth wrapper of a page, in page order: its depth, where it starts and ends, and its inner bytes. */
function wrappers(html: string): { depth: string; start: number; end: number; inner: string }[] {
  const out: { depth: string; start: number; end: number; inner: string }[] = [];
  for (const match of html.matchAll(OPEN)) {
    const from = match.index + match[0].length;
    let level = 1, at = from;
    while (level > 0) {
      const open = html.indexOf('<div', at), close = html.indexOf('</div>', at);
      if (close < 0) throw new Error('an unclosed depth wrapper');
      if (open >= 0 && open < close) { level += 1; at = open + 4; } else { level -= 1; at = close + 6; }
    }
    out.push({ depth: match[1]!, start: match.index, end: at, inner: html.slice(from, at - 6) });
  }
  return out;
}
/** A wrapper as the scenarios name it: its depth and the identity its first element carries, or `notice:<id>` for a figure's notice. */
const named = (html: string): string[] => wrappers(html).map(({ depth, inner }) => {
  const notice = /^<aside class="unresolved-asset"[^>]*><strong>([^<]+)<\/strong>/u.exec(inner);
  return `${depth} ${notice !== null ? `notice:${notice[1]}` : /^<[a-z]+[^>]*? id="([^"]+)"/u.exec(inner)![1]}`;
});
/** A page with its depth wrappers, the switch, its state sentences and its rules taken out. */
const withoutDepth = (html: string): string => {
  let out = html;
  for (const { start, end, inner } of wrappers(html).reverse()) out = `${out.slice(0, start)}${inner}${out.slice(end)}`;
  return out.replace(/<p class="depth-switch">.*?<\/p><span id="depth-1"><\/span><span id="depth-2"><\/span><p class="depth-state"[^]*?<\/p><p class="depth-state"[^]*?<\/p>/u, '').replace(RULES, '');
};

describe('reading depth: each part of a section at its depth (version 2.65)', () => {
  const files = renderLocalDossier(depthInput('plain')).files;
  const index = files.get('index.html')!;

  it('wraps p1, p2 and p3 at 1, 2 and 3 and the figure f1 at 2, in their places', () => {
    expect(named(index)).toEqual(['2 figure-f1', '1 block-p1', '2 block-p2', '3 block-p3']);
  });

  it('wraps no heading, deep-dive link, subsection element, heading or answer, introduction or contents list', () => {
    const ranges = wrappers(index);
    for (const needle of ['<h2>Section one</h2>', '<ul class="deep-links">', '<section class="subsection" id="subsection-q1">', '<h3>What is the question?</h3>',
      '<div class="subsection-answer">', 'id="block-introduction"', '<nav class="page-contents"', '<span class="eyebrow">01</span>']) {
      const at = index.indexOf(needle);
      expect(at, needle).toBeGreaterThanOrEqual(0);
      expect(ranges.some(({ start, end }) => at > start && at < end), needle).toBe(false);
    }
    expect(index.match(/ data-depth="/gu)).toHaveLength(4);
  });

  it('carries the switch and its counted state sentences right after the evidence-view target, and the rules once', () => {
    expect(index).toContain(`${SWITCH}${state('2 blocks', '1 figure', '1 block', '0 figures')}`);
    expect(index.split(RULES)).toHaveLength(2);
  });

  it('puts no depth on the deep dive\'s page or any page that renders no section', () => {
    const others = [...files].filter(([file]) => file.endsWith('.html') && file !== 'index.html');
    expect(others.map(([file]) => file)).toContain('deep-dives/dd.html');
    for (const [file, html] of others) {
      expect(html, file).not.toContain('data-depth');
      expect(html, file).not.toContain('depth-switch');
      expect(html, file).not.toContain('#depth-1');
    }
  });
});

describe('reading depth: what renders Unknown is promoted to 30 seconds (version 2.65)', () => {
  it('promotes p2, p5, f3, f2\'s notice, p3 and t1 to 1, and keeps p4 and p6 at 3', () => {
    const index = renderLocalDossier(depthInput('promoted')).files.get('index.html')!;
    expect(named(index)).toEqual(['1 notice:f2', '1 figure-f3', '1 block-p1', '1 block-p2', '1 block-p5', '1 block-p3', '3 block-p4', '1 element-t1', '3 block-p6']);
    expect(index).toContain(state('2 blocks', '0 figures', '2 blocks', '0 figures'));
  });

  it('promotes p4 where it renders as a withheld item, and p6 stays at 3', () => {
    const index = renderLocalDossier(depthInput('withheld')).files.get('index.html')!;
    expect(named(index)).toEqual(['1 notice:f2', '1 figure-f3', '1 block-p1', '1 block-p2', '1 block-p5', '1 block-p3', '1 block-p4', '1 element-t1', '3 block-p6']);
    expect(wrappers(index)[6]!.inner).toContain('data-withheld-sources="1"');
    expect(index).toContain(state('1 block', '0 figures', '1 block', '0 figures'));
  });
});

describe('reading depth: the review repairs of #1083 (version 2.65)', () => {
  const inWrapper = (html: string, needle: string): boolean => {
    const at = html.indexOf(needle);
    expect(at, needle).toBeGreaterThanOrEqual(0);
    return wrappers(html).some(({ start, end }) => at > start && at < end);
  };

  it('never wraps a block the worth-knowing callout renders, and counts the section as before (N1)', () => {
    const index = renderLocalDossier(depthInput('callout')).files.get('index.html')!;
    expect(named(index)).toEqual(['2 figure-f1', '2 block-p2', '3 block-p3']);
    expect(inWrapper(index, 'id="block-p1"')).toBe(false);
    expect(index).toContain(state('2 blocks', '1 figure', '1 block', '0 figures'));
  });

  it('promotes an unresolved figure\'s notice to 1 and keeps a produced figure homed on a dive with no page at 2 (N2)', () => {
    const index = renderLocalDossier(depthInput('notices')).files.get('index.html')!;
    expect(named(index)).toEqual(['2 figure-f1', '1 notice:fu', '2 figure-fd', '1 block-p1', '2 block-p2', '3 block-p3']);
    expect(index).toContain(state('2 blocks', '2 figures', '1 block', '0 figures'));
  });

  it('promotes a later figure that draws a shared Unknown element, whose list item there carries no marking (N3)', () => {
    const index = renderLocalDossier(depthInput('shared')).files.get('index.html')!;
    expect(named(index)).toEqual(['1 figure-f1', '1 figure-f4', '1 block-p1', '2 block-p2', '3 block-p3']);
    const later = wrappers(index)[1]!.inner;
    expect(later).not.toContain('data-epistemic="unknown"');
    expect(later).toContain('<g class="node unknown" data-element="m">');
  });

  it('promotes no block for a glossary term it uses: an Inferred entry\'s pop-up is no Unknown, and an Unknown entry links nothing (N4)', () => {
    const index = renderLocalDossier(depthInput('term')).files.get('index.html')!;
    expect(named(index)).toEqual(['2 figure-f1', '1 block-p1', '2 block-p2', '2 block-p7', '3 block-p3']);
    const [, , mystery, replica] = wrappers(index);
    expect(mystery!.inner).toContain('The mystery remains.');
    expect(mystery!.inner).not.toContain('term-pop');
    expect(replica!.inner).toContain('<span class="term-pop" data-glossary-entry="glossary/replica" data-epistemic="inferred">');
  });

  it('promotes a non-normative block a secret detector matched, which renders Syzygy\'s withheld words, and no other (N5)', () => {
    const index = renderLocalDossier(depthInput('framing')).files.get('index.html')!;
    expect(named(index)).toEqual(['2 figure-f1', '1 block-p1', '1 block-p2', '2 block-p8', '3 block-p3']);
    expect(wrappers(index)[2]!.inner).toContain('data-non-normative="p2"');
    expect(wrappers(index)[3]!.inner).toContain('data-non-normative="p8"');
    expect(index).toContain(state('2 blocks', '1 figure', '1 block', '0 figures'));
  });
});

describe('reading depth in an earlier schema (version 2.65)', () => {
  for (const variant of ['plain', 'promoted', 'withheld'] as const) {
    it(`renders the ${variant} draft as schema v20 with no depth, and the v21 pages are those bytes and the depth's own`, () => {
      const earlier = renderLocalDossier(depthInput(variant, false)).files;
      const later = renderLocalDossier(depthInput(variant)).files;
      expect([...later.keys()]).toEqual([...earlier.keys()]);
      // The size report, and its page, measure each page as they measure every page, so their byte counts follow the pages' and are not compared here.
      for (const [file, bytes] of [...earlier].filter(([name]) => !name.startsWith('size-report.'))) {
        expect(bytes, file).not.toContain('data-depth');
        expect(bytes, file).not.toContain('depth-switch');
        expect(bytes, file).not.toContain('#depth-1');
        expect(withoutDepth(later.get(file)!), file).toBe(bytes);
      }
      expect(later.get('machine.json')).toBe(earlier.get('machine.json'));
      expect(later.get('index.html')).not.toBe(earlier.get('index.html'));
    });
  }
});
