import { describe, expect, it } from 'vitest';
import { figureToMermaid } from '@syzygy/polaris-generation-core/live';
import { layoutState, renderStateSvg } from './diagram-layout.js';
import { FIGURE_KINDS_CSS, figureKindsCss, stateFigureCss } from './dossier-site.js';

// The state figure (REQ-polaris-generation-034 version 2.67, syzygy-3efd.63). Every expected coordinate is worked by hand from the
// requirement's constants: state i at (24, 24 + 104 i), 176 x 56; a step at x = 112 from 80 + 104 i to 128 + 104 i, its badge at
// (112, 104 + 104 i); lane j at x = 224 + 20 j, leaving at 44 + 104 a and entering at 60 + 104 b, its badge midway; the key at
// K = 224 + 20 L, row k's badge at (K + 9, 34 + 40 k), its label from K + 26; W = 464 + 20 L, H = max(104 n, 40 t + 40).
const escape = (value: string): string => value.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;');
const state = (id: string, label: string) => ({ id, label, epistemic: 'inferred' as const });
const move = (id: string, from: string, to: string, label = id, epistemic: 'inferred' | 'unknown' = 'inferred') => ({ id, from, to, label, epistemic });
const RUN = [state('idle', 'Idle'), state('running', 'Running'), state('done', 'Done')];
const RUN_MOVES = [move('t1', 'idle', 'running', 'Start pressed'), move('t2', 'running', 'running', 'Tick'), move('t3', 'running', 'idle', 'Reset'),
  move('t4', 'running', 'done', 'Finished')];

describe('state layout', () => {
  it('gives the self-loop and the back edge lanes of their own (spec scenario 1)', () => {
    expect(layoutState(RUN, RUN_MOVES)).toEqual({
      width: 504, height: 312, lanes: 2,
      states: [{ id: 'idle', x: 24, y: 24 }, { id: 'running', x: 24, y: 128 }, { id: 'done', x: 24, y: 232 }],
      transitions: [
        { id: 't1', lane: null, d: 'M 112 80 L 112 128', badge: { x: 112, y: 104 } },
        { id: 't2', lane: 0, d: 'M 200 148 L 224 148 L 224 164 L 200 164', badge: { x: 224, y: 156 } },
        { id: 't3', lane: 1, d: 'M 200 148 L 244 148 L 244 60 L 200 60', badge: { x: 244, y: 104 } },
        { id: 't4', lane: null, d: 'M 112 184 L 112 232', badge: { x: 112, y: 208 } },
      ],
      key: { x: 264, rows: [
        { id: 't1', badge: { x: 273, y: 34 }, labelX: 290, top: 24 },
        { id: 't2', badge: { x: 273, y: 74 }, labelX: 290, top: 64 },
        { id: 't3', badge: { x: 273, y: 114 }, labelX: 290, top: 104 },
        { id: 't4', badge: { x: 273, y: 154 }, labelX: 290, top: 144 },
      ] },
    });
  });

  it('numbers lanes in draft order, and a second step between the same two states takes one (spec scenario 4)', () => {
    const layout = layoutState(['a', 'b', 'c', 'd'].map(id => state(id, id)),
      [move('u1', 'a', 'b'), move('u2', 'a', 'c'), move('u3', 'a', 'b'), move('u4', 'd', 'a'), move('u5', 'c', 'd')]);
    expect([layout.width, layout.height, layout.lanes, layout.key.x]).toEqual([524, 416, 3, 284]);
    expect(layout.transitions.map(t => [t.id, t.lane, t.badge.x, t.badge.y])).toEqual([
      ['u1', null, 112, 104], ['u2', 0, 224, 156], ['u3', 1, 244, 104], ['u4', 2, 264, 208], ['u5', null, 112, 312]]);
    expect(layout.transitions[3]!.d).toBe('M 200 356 L 264 356 L 264 60 L 200 60');
  });

  it('gives a skip from a state that has not yet stepped a lane, and leaves that state its step (R63 note 1)', () => {
    const layout = layoutState([state('a', 'A'), state('b', 'B'), state('c', 'C')], [move('v1', 'a', 'c'), move('v2', 'a', 'b'), move('v3', 'b', 'c')]);
    expect([layout.width, layout.height, layout.lanes, layout.key.x]).toEqual([484, 312, 1, 244]);
    expect(layout.transitions).toEqual([
      { id: 'v1', lane: 0, d: 'M 200 44 L 224 44 L 224 268 L 200 268', badge: { x: 224, y: 156 } },
      { id: 'v2', lane: null, d: 'M 112 80 L 112 128', badge: { x: 112, y: 104 } },
      { id: 'v3', lane: null, d: 'M 112 184 L 112 232', badge: { x: 112, y: 208 } },
    ]);
  });

  it('is as tall as its key where the key is the taller, and as wide as 464 with no lane', () => {
    const moves = Array.from({ length: 6 }, (_, k) => move(`m${k}`, k % 2 === 0 ? 'a' : 'b', k % 2 === 0 ? 'b' : 'a'));
    const layout = layoutState([state('a', 'A'), state('b', 'B')], moves.slice(0, 1));
    expect([layout.width, layout.height, layout.lanes]).toEqual([464, 208, 0]);
    expect([layoutState([state('a', 'A'), state('b', 'B')], moves).height, layoutState([state('a', 'A'), state('b', 'B')], moves).width]).toEqual([280, 564]);
  });

  it('throws on a count outside its bounds, a repeated identity, an unresolved reference and an unused state', () => {
    const two = [state('a', 'A'), state('b', 'B')];
    expect(() => layoutState([state('a', 'A')], [move('t', 'a', 'a')])).toThrow('figure-count');
    expect(() => layoutState(Array.from({ length: 13 }, (_, i) => state(`s${i}`, 'S')), [move('t', 's0', 's1')])).toThrow('figure-count');
    expect(() => layoutState(two, [])).toThrow('figure-count');
    expect(() => layoutState(two, Array.from({ length: 31 }, (_, k) => move(`t${k}`, 'a', 'b')))).toThrow('figure-count');
    expect(() => layoutState([state('a', 'A'), state('a', 'B')], [move('t', 'a', 'a')])).toThrow('duplicate-node');
    expect(() => layoutState(two, [move('t', 'a', 'gone')])).toThrow('unknown-node');
    expect(() => layoutState([...two, state('c', 'C')], [move('t', 'a', 'b')])).toThrow('figure-unused');
  });
});

describe('state drawing', () => {
  it('draws each transition with its badge in its own marking, then the boxes, then the key', () => {
    const svg = renderStateSvg({ states: RUN, transitions: RUN_MOVES }, 3, escape);
    expect(svg).toContain('viewBox="0 0 504 312" width="504" height="312"');
    expect(svg).toContain('<g class="edge inferred"><title>Tick (inferred)</title><path d="M 200 148 L 224 148 L 224 164 L 200 164" marker-end="url(#arrow-3)"/>'
      + '<circle class="badge" cx="224" cy="156" r="9"/><text class="badge-number" x="224" y="160" text-anchor="middle">2</text></g>');
    expect(svg).toContain('<g class="key-row inferred"><title>Start pressed (inferred)</title><circle class="badge" cx="273" cy="34" r="9"/>'
      + '<text class="badge-number" x="273" y="38" text-anchor="middle">1</text><text x="290" y="39"><tspan x="290" dy="0">Start pressed</tspan></text></g>');
    expect(svg.indexOf('<g class="node inferred"><title>Idle (inferred)</title>')).toBeGreaterThan(svg.lastIndexOf('<g class="edge '));
    expect(svg.indexOf('<g class="key-row ')).toBeGreaterThan(svg.lastIndexOf('<g class="node '));
    expect(svg).not.toMatch(/<script|on[a-z]+=/u);
  });

  it('keeps the ` ?` of a 22-character Unknown label on one key line (spec scenario 11)', () => {
    const moves = RUN_MOVES.map(m => (m.id === 't2' ? move('t2', 'running', 'running', 'Tick of the clock once', 'unknown') : m));
    const svg = renderStateSvg({ states: RUN, transitions: moves }, 0, escape);
    expect(svg).toContain('<g class="key-row unknown"><title>Tick of the clock once (unknown)</title><circle class="badge" cx="273" cy="74" r="9"/>'
      + '<text class="badge-number" x="273" y="78" text-anchor="middle">2</text><text x="290" y="79"><tspan x="290" dy="0">Tick of the clock once ?</tspan></text></g>');
    expect(svg).toContain('<g class="edge unknown"><title>Tick of the clock once (unknown)</title>');
  });

  it('wraps a longer key label to two lines, the second ending in an ellipsis and the mark', () => {
    const moves = [move('t', 'a', 'b', 'One two three four five six seven eight nine ten eleven twelve', 'unknown')];
    const svg = renderStateSvg({ states: [state('a', 'A'), state('b', 'B')], transitions: moves }, 0, escape);
    expect(svg).toContain('<text x="250" y="31"><tspan x="250" dy="0">One two three four</tspan><tspan x="250" dy="16">five six seven eight… ?</tspan></text>');
  });
});

describe('state source and rules', () => {
  it('writes the declarative source by position, the header alone at level 0 (spec scenario 2)', () => {
    const cite = { sourceIds: ['s1'] };
    expect(figureToMermaid({ kind: 'state', states: RUN.map(st => ({ ...st, ...cite })), transitions: RUN_MOVES.map(t => ({ ...t, ...cite })) })).toBe([
      'stateDiagram-v2', '  state "Idle" as s0', '  state "Running" as s1', '  state "Done" as s2', '  s0 --> s1: Start pressed', '  s1 --> s1: Tick',
      '  s1 --> s0: Reset', '  s1 --> s2: Finished', '  class s0,s1,s2 inferred', '  classDef inferred stroke-dasharray:6 4',
      '  classDef unknown stroke-dasharray:2 4', ''].join('\n'));
  });

  it('marks an Unknown label in the source and refuses a reference that names no state', () => {
    const states = [{ id: 'a', label: 'A', sourceIds: [], epistemic: 'unknown' as const }, { id: 'b', label: 'B', sourceIds: [], epistemic: 'observed' as const }];
    expect(figureToMermaid({ kind: 'state', states, transitions: [{ id: 't', from: 'a', to: 'b', label: 'Go', sourceIds: [], epistemic: 'unknown' }] }))
      .toBe('stateDiagram-v2\n  state "A #40;unknown#41;" as s0\n  state "B" as s1\n  s0 --> s1: Go #40;unknown#41;\n  class s0 unknown\n  classDef inferred stroke-dasharray:6 4\n  classDef unknown stroke-dasharray:2 4\n');
    expect(() => figureToMermaid({ kind: 'state', states, transitions: [{ id: 't', from: 'a', to: 'gone', label: 'Go', sourceIds: [], epistemic: 'unknown' }] })).toThrow('unknown-state');
  });

  it('carries one width rule per drawn width after the stepper rules, in increasing order, only where a state figure renders', () => {
    const rule = (w: number) => `@container (width < ${w}px){.figure-forms[data-figure-width="${w}"]>.figure-drawing{display:none}.figure-forms[data-figure-width="${w}"]>.figure-stepper{display:block}}`;
    const css = figureKindsCss(true, false, [524, 504, 524]);
    expect(css.startsWith(FIGURE_KINDS_CSS)).toBe(true);
    expect(css.slice(FIGURE_KINDS_CSS.length).startsWith(`${rule(504)}${rule(524)}.figure-drawing circle.badge{`)).toBe(true);
    expect(css.split(rule(504)).length).toBe(2);
    expect(figureKindsCss(true, false)).toBe(FIGURE_KINDS_CSS);
    expect(figureKindsCss(true, true)).not.toContain('circle.badge');
    expect(FIGURE_KINDS_CSS).not.toContain('data-figure-width="504"');
    expect(stateFigureCss([504])).toBe(`${rule(504)}.figure-drawing circle.badge{fill:var(--panel);stroke:var(--muted);stroke-width:1.5}`
      + '.figure-drawing .inferred>circle.badge{stroke-dasharray:6 4}.figure-drawing .unknown>circle.badge{stroke-dasharray:2 4}.figure-drawing text.badge-number{fill:var(--muted)}');
  });
});
