import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderContainmentSvg, renderDiagramSvg, renderSequenceSvg, renderSwimlaneSvg, type ContainmentClaim } from './diagram-layout.js';
import { ELEMENT_SHAPES, SHAPES, outlineBounds, shapeLegend, shapeOfType, shapeOutline, type ShapeName } from './dossier-element-shapes.js';
import { escapeHtml as escape } from './draft-preview.js';
import { assertInertSvg } from './svg-inert.js';

// REQ-polaris-generation-034 version 2.108 (R11 S4): one table maps an element type to its shape; every emitter draws a box through it and
// each figure's shape legend is generated from it. Expected values are literals, never read from the table under test.

const SVG = (body: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 200" width="400" height="200">${body}</svg>`;
/** Every node group's drawing in a drawing, its whole content after its `<title>` less each `<text>` element (label, note, display
 * name): the outline, and a base element's inner border. Node groups never nest. */
const outlines = (svg: string): string[] => [...svg.matchAll(/<g class="node [a-z]+"[^>]*><title>[^<]*<\/title>(.*?)<\/g>/gu)]
  .map(match => match[1]!.replace(/<text [^>]*>.*?<\/text>/gu, ''));

describe('the shape vocabulary (version 2.108)', () => {
  it('maps each of the nine element types to its one literal shape', () => {
    expect(ELEMENT_SHAPES).toEqual({ system: 'cut-corner', directory: 'folder', package: 'banded', module: 'box', service: 'pill', job: 'hexagon',
      store: 'cylinder', external: 'frame', person: 'shouldered' });
    expect(new Set(Object.values(ELEMENT_SHAPES)).size).toBe(9);
    expect([shapeOfType('store'), shapeOfType('external'), shapeOfType('toString'), shapeOfType(undefined)]).toEqual(['cylinder', 'frame', undefined, undefined]);
  });

  it('keys the table by exactly the draft schema\'s element types, in their order', () => {
    const source = readFileSync(new URL('../../../../packages/polaris-dossier/src/draft-schema.ts', import.meta.url), 'utf8');
    const declared = /export const ELEMENT_TYPES = Object\.freeze\(\[([^\]]*)\] as const\);/u.exec(source)![1]!;
    expect(Object.keys(ELEMENT_SHAPES)).toEqual([...declared.matchAll(/'([a-z]+)'/gu)].map(match => match[1]));
  });

  it('draws the plain box byte for byte as every figure drew it before', () => {
    expect(shapeOutline(undefined, 24.04, 40, 176, 56)).toBe('<rect x="24" y="40" width="176" height="56" rx="6"/>');
    expect(shapeOutline('box', 24, 40, 176, 56)).toBe('<rect x="24" y="40" width="176" height="56" rx="6"/>');
  });

  it('draws each shape inside its box\'s own bounds, inertly, and names it by class', () => {
    for (const shape of SHAPES) {
      const outline = shapeOutline(shape, 24, 40, 176, 56);
      expect(outlineBounds(outline), shape).toEqual({ x: 24, y: 40, width: 176, height: 56 });
      expect(() => assertInertSvg(SVG(`<g class="node inferred"><title>t</title>${outline}</g>`)), shape).not.toThrow();
      if (shape !== 'box') expect(outline, shape).toContain(`class="shape-${shape}"`);
    }
    expect(shapeOutline('cylinder', 0, 0, 100, 60)).toBe('<path class="shape-cylinder" d="M 0 8 A 50 8 0 0 1 50 0 A 50 8 0 0 1 100 8 V 52 A 50 8 0 0 1 50 60 A 50 8 0 0 1 0 52 Z M 0 8 A 50 8 0 0 0 50 16 A 50 8 0 0 0 100 8"/>');
    expect(shapeOutline('frame', 0, 0, 100, 60)).toBe('<path class="shape-frame" d="M 0 0 H 100 V 60 H 0 Z"/><rect x="5" y="5" width="90" height="50" rx="4"/>');
  });

  it('legends exactly the shapes a figure draws, in table order, and nothing for the plain box alone', () => {
    const entries = (legend: string): string[] => [...legend.matchAll(/<li data-shape="([a-z-]+)">/gu)].map(match => match[1]!);
    expect(entries(shapeLegend(['cylinder', undefined, 'box', 'frame', 'cylinder']))).toEqual(['box', 'cylinder', 'frame']);
    expect(shapeLegend(['box', undefined, 'box'])).toBe('');
    expect(shapeLegend([])).toBe('');
    const one = shapeLegend(['cylinder']);
    expect(one).toBe('<ul class="diagram-legend shape-legend" aria-label="Shapes"><li data-shape="cylinder"><span class="shape-sample" aria-hidden="true">'
      + '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 22" width="36" height="22"><path class="shape-cylinder" d="M 1 4.3 A 17 3.3 0 0 1 18 1 A 17 3.3 0 0 1 35 4.3 V 17.7 A 17 3.3 0 0 1 18 21 A 17 3.3 0 0 1 1 17.7 Z M 1 4.3 A 17 3.3 0 0 0 18 7.7 A 17 3.3 0 0 0 35 4.3"/></svg></span>Cylinder: a store</li></ul>');
    for (const sample of one.matchAll(/<svg .*?<\/svg>/gu)) expect(() => assertInertSvg(sample[0])).not.toThrow();
  });
});

describe('every emitter draws a box only in a shape of the table (version 2.108)', () => {
  const claim = (id: string, epistemic: 'inferred' | 'observed' | 'unknown' = 'inferred') => ({ id, label: id.toUpperCase(), epistemic });
  const ids = Object.keys(ELEMENT_SHAPES);
  const decorate = (id: string) => (id === 'base' ? { double: true, called: { text: 'called base', attributes: '' } }
    : Object.hasOwn(ELEMENT_SHAPES, id) ? { double: false, shape: ELEMENT_SHAPES[id]! } : undefined);
  // Drawn in `beforeAll`: a drawing that threw at describe time would report no test and pass a mutant.
  let graph = '', containment = '', sequence = '', swimlane = '', drawings: [string, string][] = [];
  beforeAll(() => {
    graph = renderDiagramSvg({ nodes: [...ids.map(id => claim(id)), claim('plain'), claim('base')], edges: [{ ...claim('e1'), from: 'store', to: 'service' }] }, 0, escape, undefined, () => '', decorate);
    const nest: ContainmentClaim[] = [{ ...claim('system'), children: ids.filter(id => id !== 'system').map(id => ({ ...claim(id), children: [] })) }];
    containment = renderContainmentSvg(nest, 1, escape, () => '', decorate);
    sequence = renderSequenceSvg({ participants: [claim('a'), claim('b')], messages: [{ ...claim('m'), from: 'a', to: 'b' }] }, 2, escape);
    swimlane = renderSwimlaneSvg({ lanes: [claim('l'), claim('k')], steps: [{ ...claim('s'), lane: 'l' }, { ...claim('t'), lane: 'k' }] }, 3, escape);
    drawings = [['graph', graph], ['containment', containment], ['sequence', sequence], ['swimlane', swimlane]];
  });

  it('each node outline is exactly the table\'s outline at its bounds, for a shape the table holds or the plain box', () => {
    let total = 0;
    for (const [kind, svg] of drawings) {
      const drawn = outlines(svg);
      expect(drawn.length, kind).toBeGreaterThan(0);
      for (const whole of drawn) {
        // A base element's inner border is the one other element a node draws, and only a base element draws it.
        const outline = whole.replace(/<rect class="double-inner" [^>]*\/>$/u, '');
        expect(outline !== whole, kind).toBe(whole.includes('double-inner') && /^<rect x=/u.test(whole));
        const at = outlineBounds(outline);
        const named = /^<(?:path|rect) class="shape-([a-z-]+)"/u.exec(outline)?.[1] as ShapeName | undefined;
        if (named !== undefined) expect(SHAPES, `${kind}: ${named}`).toContain(named);
        expect(outline, kind).toBe(shapeOutline(named, at.x, at.y, at.width, at.height));
        total += 1;
      }
    }
    // Nine typed boxes, one plain and one base in the graph, nine groups, two participants, two lanes and two steps.
    expect(total).toBe(11 + 9 + 2 + 4);
    expect(outlines(graph).filter(whole => whole.includes('double-inner'))).toHaveLength(1);
  });

  it('keeps every child of a hexagon or cut-corner group inside its parent\'s sides, at least 2 px clear (R-SHAPE-VOCABULARY-1 F1)', () => {
    for (const shape of ['hexagon', 'cut-corner'] as const) {
      const nestOf = (n: number): ContainmentClaim[] => [{ ...claim('p'), children: Array.from({ length: n }, (_, k) => ({ ...claim(`c${k}`), children: [] })) }];
      for (const n of [1, 2, 4, 8]) {
        const svg = renderContainmentSvg(nestOf(n), 9, escape, () => '', id => (id === 'p' ? { double: false, shape } : undefined));
        const [parent, ...children] = outlines(svg);
        const p = outlineBounds(parent!), d = /d="([^"]*)"/u.exec(parent!)![1]!;
        // The parent's inset at the left: the hexagon's first point, `M x+c y`; the cut corner's, `M x+c y` too.
        const c = Number(d.split(' ')[1]) - p.x;
        expect(c, `${shape} inset`).toBe(shape === 'hexagon' ? 8 : 10);
        const insetAt = (y: number): number => (shape === 'hexagon' ? c * Math.abs(y - (p.y + p.height / 2)) / (p.height / 2)
          : Math.max(0, c - (y - p.y), c - (p.y + p.height - y)));
        for (const child of children) {
          const b = outlineBounds(child);
          for (const y of [b.y, b.y + b.height]) expect(b.x - (p.x + insetAt(y)), `${shape}, ${n} children`).toBeGreaterThanOrEqual(2);
        }
      }
    }
  });

  it('draws each typed element in its type\'s shape in both figure kinds that draw a model, and an untyped box plain', () => {
    const byLabel = (svg: string): Map<string, string> =>
      new Map([...svg.matchAll(/<g class="node [a-z]+"[^>]*><title>([^ ]*) \([a-z]+\)<\/title>(<(?:path|rect)[^>]*>)/gu)].map(match => [match[1]!, match[2]!]));
    const expected: Record<string, string> = { SYSTEM: '<path class="shape-cut-corner"', DIRECTORY: '<path class="shape-folder"', PACKAGE: '<path class="shape-banded"',
      MODULE: '<rect x=', SERVICE: '<rect class="shape-pill"', JOB: '<path class="shape-hexagon"', STORE: '<path class="shape-cylinder"',
      EXTERNAL: '<path class="shape-frame"', PERSON: '<path class="shape-shouldered"' };
    for (const svg of [graph, containment]) {
      const drawn = byLabel(svg);
      for (const [label, start] of Object.entries(expected)) expect(drawn.get(label)?.startsWith(start), label).toBe(true);
    }
    expect(byLabel(graph).get('PLAIN')?.startsWith('<rect x=')).toBe(true);
    for (const svg of [sequence, swimlane]) expect(svg).not.toContain('shape-');
    for (const [kind, svg] of drawings) expect(() => assertInertSvg(svg), kind).not.toThrow();
  });
});
