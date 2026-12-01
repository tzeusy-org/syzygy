import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderLocalDossier } from './dossier-site.js';
import { decodeRenderInput, encodeRenderInput, figureClipExpression, figureModelRecord, figurePage, figureShapes } from './figure-snapshot.js';
import { RUST_CLI, shapeInput } from './synthetic-shapes.testkit.js';

// syzygy-3efd.65: the figure snapshot helpers and the committed render input the PNG script reads. Expected values are literals.
const FIXTURE = new URL('../../../../scripts/fixtures/figure-readability/rust-cli-render-input.json', import.meta.url);

describe('the committed render input', () => {
  it('is the rust-cli synthetic shape, stored byte for byte', () => {
    expect(readFileSync(FIXTURE, 'utf8')).toBe(encodeRenderInput(shapeInput(RUST_CLI)));
  });

  it('renders the same site as the shape it stores', () => {
    const stored = renderLocalDossier(decodeRenderInput(readFileSync(FIXTURE, 'utf8')) as ReturnType<typeof shapeInput>).files;
    const direct = renderLocalDossier(shapeInput(RUST_CLI)).files;
    expect([...stored.keys()]).toEqual([...direct.keys()]);
    for (const [path, body] of direct) expect(stored.get(path), path).toBe(body);
  });

  it('refuses another format and a malformed map', () => {
    expect(() => decodeRenderInput('{"format":"x","input":{}}')).toThrow('figure render input: format is not polaris-figure-render-input/1');
    expect(() => decodeRenderInput('{"format":"polaris-figure-render-input/1","input":{"a":{"$map":[[1]]}}}')).toThrow('figure render input: a $map is not a list of pairs');
  });

  it('round-trips nested maps and leaves a two-key object with $map an object', () => {
    const value = { m: new Map([['k', new Map([['j', [1, 2]]])]]), o: { $map: [], other: 1 } };
    expect(decodeRenderInput(encodeRenderInput(value))).toEqual(value);
  });
});

describe('figure shapes and pages', () => {
  it('reads the stored figure as its boxes and arrows', () => {
    expect(figureShapes(shapeInput(RUST_CLI).local.draft)).toEqual([{
      figure: 'main',
      boxes: [{ id: 'node-0', label: 'Arguments' }, { id: 'node-1', label: 'Directory walk' }, { id: 'node-2', label: 'Matcher' }, { id: 'node-3', label: 'Printer' }],
      arrows: [
        { id: 'edge-0', from: 'node-0', to: 'node-1', label: 'hands the pattern to' },
        { id: 'edge-1', from: 'node-1', to: 'node-2', label: 'feeds each file to' },
        { id: 'edge-2', from: 'node-2', to: 'node-3', label: 'sends matches to' },
        { id: 'edge-skip', from: 'node-0', to: 'node-2', label: 'skips ignored paths for' },
      ],
    }]);
  });

  it('leaves out a diagram that is not produced', () => {
    const draft = shapeInput(RUST_CLI).local.draft;
    const unresolved = { ...draft.diagrams[0]!, disposition: { kind: 'unresolved' as const, reason: 'r', references: [] } };
    expect(figureShapes({ diagrams: [unresolved] })).toEqual([]);
  });

  it('finds the first page in path order that holds the figure', () => {
    const files = new Map<string, string>([['b.html', '<figure id="figure-main">'], ['a.html', '<figure id="figure-main">'], ['c.json', 'id="figure-main"'], ['d.html', 'figure-main']]);
    expect(figurePage(files, 'main')).toBe('a.html');
    expect(figurePage(files, 'other')).toBeUndefined();
    // A non-page file sorting first, and a page naming the figure without its element id, are both passed over.
    const decoys = new Map<string, string>([['0.json', 'id="figure-main"'], ['a.html', '<a href="#figure-main">'], ['b.html', '<figure id="figure-main">']]);
    expect(figurePage(decoys, 'main')).toBe('b.html');
    expect(figurePage(renderLocalDossier(shapeInput(RUST_CLI)).files, 'main')).toBe('index.html');
  });

  it('names the model by the image digest', () => {
    expect(figureModelRecord({ figure: 'f', boxes: [], arrows: [] }, new TextEncoder().encode('abc'))).toEqual({
      format: 'polaris-figure-model/1', figure: 'f', boxes: [], arrows: [], image: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    });
  });

  it('asks the page for the drawn SVG of the figure by its element id, widened by the margin', () => {
    const script = figureClipExpression('main', 16);
    expect(script).toContain('document.getElementById("figure-main")');
    expect(script).toContain("querySelector('.diagram-scroll svg')");
    expect(script).toContain('width: box.width + 32 - (x - left)');
  });

  it('cuts the clip at the document edge rather than shifting it (R65-CODE note 10)', () => {
    const at = (left: number, top: number) => new Function('document', 'getComputedStyle', 'scrollX', 'scrollY', `return ${figureClipExpression('main', 16)};`)(
      { getElementById: () => ({ querySelector: () => ({ closest: () => ({}), getBoundingClientRect: () => ({ left, top, width: 100, height: 50 }) }) }) },
      () => ({ display: 'block' }), 0, 0);
    expect(at(40, 40)).toEqual({ x: 24, y: 24, width: 132, height: 82 });
    expect(at(10, 4)).toEqual({ x: 0, y: 0, width: 126, height: 70 });
  });
});
