// The layout capture (A-453, `layout-capture.ts`): the text the coach reads in place of an image of a view. Read from a DOM
// snapshot in the shape `DOMSnapshot.captureSnapshot` returns, built here by the checker as input; every expected capture is a
// literal. Observable: the capture's JSON, and the refusal of a snapshot it cannot read.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LAYOUT_ENTRY_LIMIT, LAYOUT_STYLES, layoutCapture } from './layout-capture.js';

interface Node {
  readonly parent: number;
  readonly type: 1 | 3 | 9;
  readonly name: string;
  readonly id?: string;
  /** Its other attributes, as name and value pairs. */
  readonly attributes?: readonly (readonly [string, string])[];
  /** Laid out: its box in the page and its styles in `LAYOUT_STYLES` order, and its text when it is a text node. */
  readonly layout?: { readonly box: readonly number[]; readonly styles: readonly string[]; readonly text?: string };
}

/** A snapshot of one document holding `nodes`, scrolled to `scroll`, with every string interned as the browser interns them. */
function snapshotOf(nodes: readonly Node[], scroll: readonly [number, number] = [0, 0]): Record<string, unknown> {
  const strings: string[] = [];
  const at = (text: string): number => {
    const found = strings.indexOf(text);
    if (found >= 0) return found;
    strings.push(text);
    return strings.length - 1;
  };
  const laidOut = nodes.map((node, index) => ({ node, index })).filter(({ node }) => node.layout !== undefined);
  return {
    strings,
    documents: [{
      nodes: {
        parentIndex: nodes.map((node) => node.parent),
        nodeType: nodes.map((node) => node.type),
        nodeName: nodes.map((node) => at(node.name)),
        attributes: nodes.map((node) => [...(node.id === undefined ? [] : [at('id'), at(node.id)]), ...(node.attributes ?? []).flatMap(([name, value]) => [at(name), at(value)])]),
      },
      layout: {
        nodeIndex: laidOut.map(({ index }) => index),
        bounds: laidOut.map(({ node }) => [...node.layout!.box]),
        styles: laidOut.map(({ node }) => node.layout!.styles.map(at)),
        text: laidOut.map(({ node }) => (node.layout!.text === undefined ? -1 : at(node.layout!.text))),
      },
      scrollOffsetX: scroll[0],
      scrollOffsetY: scroll[1],
    }],
  };
}

const INK = ['16px', 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0)', 'rgb(0, 0, 0)', 'none', 'visible', '1'];
const style = (changes: Partial<Record<(typeof LAYOUT_STYLES)[number], string>>): string[] => LAYOUT_STYLES.map((name, index) => changes[name] ?? INK[index]!);

const PAGE: Node[] = [
  { parent: -1, type: 9, name: '#document', layout: { box: [0, 0, 1280, 800], styles: [] } },
  { parent: 0, type: 1, name: 'HTML', layout: { box: [0, 0, 1280, 2000], styles: style({}) } },
  { parent: 1, type: 1, name: 'HEAD' },
  { parent: 1, type: 1, name: 'BODY', layout: { box: [0, 0, 1280, 2000], styles: style({ 'background-color': 'rgb(255, 255, 255)' }) } },
  { parent: 3, type: 1, name: 'H1', id: 'title', layout: { box: [8, 108.4, 600, 37.6], styles: style({ 'font-size': '32px', color: 'rgb(0, 51, 102)' }) } },
  { parent: 4, type: 3, name: '#text', layout: { box: [8, 108.4, 200, 37.6], styles: style({ 'font-size': '32px', color: 'rgb(0, 51, 102)' }), text: '  What   it\nis for ' } },
  { parent: 3, type: 1, name: 'P', layout: { box: [8, 160, 600, 20], styles: style({ visibility: 'hidden' }) } },
  { parent: 3, type: 1, name: 'P', layout: { box: [8, 190, 600, 20], styles: style({ opacity: '0' }) } },
  { parent: 3, type: 1, name: 'DIV', layout: { box: [8, 1000, 600, 20], styles: style({}) } },
  { parent: 3, type: 1, name: 'svg', layout: { box: [8, 220, 200, 100], styles: style({ fill: 'rgb(0, 0, 0)' }) } },
  { parent: 9, type: 1, name: 'line', layout: { box: [8, 220, 200, 0], styles: style({ stroke: 'rgb(9, 9, 9)' }) } },
  { parent: 9, type: 1, name: 'rect', layout: { box: [8, 220, 100, 50], styles: style({ fill: 'rgb(238, 238, 238)', stroke: 'rgb(51, 51, 51)' }) } },
  { parent: 3, type: 3, name: '#text', layout: { box: [8, 330, 0, 0], styles: style({}), text: ' ' } },
];

describe('the layout capture of a view', () => {
  it('names each visible element and text run in document order, its box in the viewport, its font size and colours', () => {
    const text = layoutCapture({ page: 'pages/index.html', fragment: 'title', viewport: 'desktop' }, snapshotOf(PAGE, [0, 100]));
    expect(text).toBe(`${JSON.stringify({
      format: 'polaris-explanation/layout-capture/1',
      view: 'pages/index.html#title',
      viewport: { name: 'desktop', width: 1280, height: 800 },
      scroll: { x: 0, y: 100 },
      elements: [
        { element: 'body', depth: 0, box: [0, -100, 1280, 2000], fontSize: '16px', color: 'rgb(0, 0, 0)', background: 'rgb(255, 255, 255)' },
        { element: 'h1', id: 'title', depth: 1, box: [8, 8, 600, 38], fontSize: '32px', color: 'rgb(0, 51, 102)' },
        { text: ' What it is for ', depth: 2, box: [8, 8, 200, 38], fontSize: '32px', color: 'rgb(0, 51, 102)' },
        { element: 'svg', depth: 1, box: [8, 120, 200, 100], fontSize: '16px', color: 'rgb(0, 0, 0)', fill: 'rgb(0, 0, 0)' },
        { element: 'rect', depth: 2, box: [8, 120, 100, 50], fontSize: '16px', color: 'rgb(0, 0, 0)', fill: 'rgb(238, 238, 238)', stroke: 'rgb(51, 51, 51)' },
      ],
    }, null, 1)}\n`);
  });

  it('marks an element the shell reads as a figure, one carrying data-pex-figure, and no other (syzygy-x0j4.34, #1236 N1)', () => {
    const page: Node[] = [
      ...PAGE.slice(0, 4),
      { parent: 3, type: 1, name: 'FIGURE', id: 'flow', attributes: [['data-pex-figure', '']], layout: { box: [8, 10, 400, 300], styles: style({}) } },
      { parent: 4, type: 1, name: 'svg', attributes: [['data-pex-figure', '']], layout: { box: [8, 10, 200, 100], styles: style({}) } },
      { parent: 3, type: 1, name: 'FIGURE', attributes: [['data-pex-framing', '']], layout: { box: [8, 320, 400, 100], styles: style({}) } },
    ];
    const capture = JSON.parse(layoutCapture({ page: 'pages/journey.html', fragment: 'pex-figure-1', viewport: 'desktop' }, snapshotOf(page))) as { elements: Record<string, unknown>[] };
    expect(capture.elements.map((entry) => [entry['element'], entry['markedFigure'] ?? null])).toEqual([
      ['body', null], ['figure', true], ['svg', null], ['figure', null],
    ]);
  });

  it('says how many visible entries it left out past its limit, and holds no more than the limit', () => {
    const many: Node[] = [...PAGE.slice(0, 4)];
    for (let n = 0; n < LAYOUT_ENTRY_LIMIT + 2; n += 1) many.push({ parent: 3, type: 1, name: 'SPAN', layout: { box: [0, 0, 10, 10], styles: style({}) } });
    const capture = JSON.parse(layoutCapture({ page: 'pages/index.html', fragment: null, viewport: 'narrow' }, snapshotOf(many))) as { elements: unknown[]; leftOut: string };
    expect(LAYOUT_ENTRY_LIMIT).toBe(2000);
    expect(capture.elements).toHaveLength(2000);
    expect(capture.leftOut).toBe('3 further visible entries, past the limit of 2000');
  });

  it('is described member by member in the coach instructions: every member a capture or an entry can carry (syzygy-x0j4.38)', () => {
    // The coach reads a capture only through coach.md's account of it, so a member the capture writes and the account does not
    // name is a member the coach is not told how to read (markedFigure was one until recipe version 10).
    const figure: Node[] = [
      ...PAGE,
      { parent: 3, type: 1, name: 'FIGURE', id: 'flow', attributes: [['data-pex-figure', '']], layout: { box: [8, 400, 400, 300], styles: style({}) } },
    ];
    const many: Node[] = [...PAGE.slice(0, 4)];
    for (let n = 0; n < LAYOUT_ENTRY_LIMIT + 1; n += 1) many.push({ parent: 3, type: 1, name: 'SPAN', layout: { box: [0, 0, 10, 10], styles: style({}) } });
    const captures = [
      JSON.parse(layoutCapture({ page: 'pages/index.html', fragment: 'title', viewport: 'desktop' }, snapshotOf(figure))) as Record<string, unknown>,
      JSON.parse(layoutCapture({ page: 'pages/index.html', fragment: null, viewport: 'narrow' }, snapshotOf(many))) as Record<string, unknown>,
    ];
    const members = new Set<string>();
    for (const capture of captures) {
      for (const key of Object.keys(capture)) members.add(key);
      for (const entry of capture['elements'] as Record<string, unknown>[]) for (const key of Object.keys(entry)) members.add(key);
    }
    expect([...members].sort()).toEqual([
      'background', 'box', 'color', 'depth', 'element', 'elements', 'fill', 'fontSize', 'format', 'id', 'leftOut', 'markedFigure',
      'scroll', 'stroke', 'text', 'view', 'viewport',
    ]);
    const coach = readFileSync(new URL('../../../../packages/polaris-explanation/recipe/coach.md', import.meta.url), 'utf8');
    const section = coach.slice(coach.indexOf('## Layout captures'), coach.indexOf('## Required relationships'));
    expect([...members].filter((member) => !section.includes(`\`${member}\``))).toEqual([]);
  });

  it.each([
    ['no strings', { documents: [] }, 'the browser returned no snapshot of the page'],
    ['no document', { strings: [], documents: [] }, 'the browser returned a snapshot of the page in a shape the command does not read'],
    ['no layout', { strings: [], documents: [{ nodes: { parentIndex: [], nodeType: [], nodeName: [], attributes: [] } }] }, 'the browser returned a snapshot of the page in a shape the command does not read'],
  ])('refuses a snapshot with %s, saying so', (_name, snapshot, why) => {
    expect(() => layoutCapture({ page: 'pages/index.html', fragment: null, viewport: 'desktop' }, snapshot)).toThrow(why);
  });
});
