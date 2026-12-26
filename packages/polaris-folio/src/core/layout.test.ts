import { describe, expect, it } from 'vitest';
import { findNodeOverlaps, layoutDiagram, layoutModuleMap, measureNodeBox } from './layout.js';
import type { GraphDiagramInput, ModuleMapInput, SequenceDiagramSpec } from './edition.js';

describe('auto-layout engine (PFOL-REQ-004)', () => {
  it('lays out a cyclic 6-node state machine with zero overlaps and deterministic geometry', () => {
    const stateDiagram: GraphDiagramInput = {
      kind: 'state',
      caption: 'Cyclic scheduler state machine',
      nodes: [
        { id: 'idle', label: 'Idle', sub: 'pending == 0' },
        { id: 'admit', label: 'AdmitCheck', sub: 'concurrency + interval' },
        { id: 'running', label: 'Running', sub: 'pending > 0', tone: 'ok' },
        { id: 'paused', label: 'Paused', sub: 'manual pause()', tone: 'warn' },
        { id: 'capped', label: 'IntervalCap', sub: 'cap reached', tone: 'warn' },
        { id: 'drain', label: 'Draining', sub: 'onIdle() resolves' },
      ],
      edges: [
        { id: 'e1', from: 'idle', to: 'admit', label: 'add(fn)' },
        { id: 'e2', from: 'admit', to: 'running', label: 'allowed' },
        { id: 'e3', from: 'admit', to: 'capped', label: 'interval cap', dashed: true },
        { id: 'e4', from: 'running', to: 'paused', label: 'pause()' },
        { id: 'e5', from: 'paused', to: 'admit', label: 'start()' },
        { id: 'e6', from: 'capped', to: 'admit', label: 'interval ticks' },
        { id: 'e7', from: 'running', to: 'drain', label: 'last settles' },
        { id: 'e8', from: 'drain', to: 'idle', label: 'queue empty' },
        { id: 'e9', from: 'running', to: 'running', label: 'next task' },
        { id: 'e10', from: 'admit', to: 'idle', label: 'aborted', dashed: true },
      ],
    };

    const run1 = layoutDiagram(stateDiagram);
    const run2 = layoutDiagram(stateDiagram);
    expect(run1).toEqual(run2);
    expect(run1.kind).toBe('state');
    if (run1.kind === 'sequence') throw new Error('expected graph diagram');

    expect(run1.nodes).toHaveLength(6);
    expect(findNodeOverlaps(run1.nodes, 1)).toEqual([]);
    for (const node of run1.nodes) {
      const expected = measureNodeBox(node);
      expect(node.w).toBeGreaterThanOrEqual(expected.w);
      expect(node.h).toBeGreaterThanOrEqual(expected.h);
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeGreaterThanOrEqual(0);
    }
    expect(run1.edges.some((e) => e.backEdge === true && typeof e.curve === 'number')).toBe(true);
  });

  it('lays out vertical tree diagrams with zero overlaps and top-to-bottom rank order', () => {
    const tree: GraphDiagramInput = {
      kind: 'tree',
      caption: 'Radix route tree',
      nodes: [
        { id: 'root', label: '/' },
        { id: 'users', label: 'users/', sub: 'ntStatic' },
        { id: 'health', label: 'health', sub: 'ntStatic' },
        { id: 'uid', label: '{id}', sub: 'ntParam' },
        { id: 'posts', label: 'posts', sub: 'ntStatic' },
      ],
      edges: [
        { id: 't1', from: 'root', to: 'users' },
        { id: 't2', from: 'root', to: 'health' },
        { id: 't3', from: 'users', to: 'uid' },
        { id: 't4', from: 'uid', to: 'posts' },
      ],
    };

    const out = layoutDiagram(tree);
    if (out.kind === 'sequence') throw new Error('expected graph diagram');
    expect(findNodeOverlaps(out.nodes, 1)).toEqual([]);
    const byId = new Map(out.nodes.map((n) => [n.id, n]));
    expect(byId.get('root')!.y).toBeLessThan(byId.get('users')!.y);
    expect(byId.get('users')!.y).toBeLessThan(byId.get('uid')!.y);
    expect(byId.get('uid')!.y).toBeLessThan(byId.get('posts')!.y);
  });

  it('computes generous widths for sequence diagrams and module maps', () => {
    const seq: SequenceDiagramSpec = {
      kind: 'sequence',
      caption: 'Timeout race',
      participants: [
        { id: 'caller', label: 'CallerPromise', sub: 'await queue.add()' },
        { id: 'queue', label: 'PQueueScheduler', sub: '#tryToStartAnother' },
        { id: 'timer', label: 'AbortTimer', sub: 'setTimeout(ms)' },
      ],
      messages: [
        { id: 'm1', from: 'caller', to: 'queue', label: 'add(fn, { timeout })' },
        { id: 'm2', from: 'queue', to: 'timer', label: 'arm deadline' },
        { id: 'm3', from: 'timer', to: 'timer', label: 'deadline fires -> TimeoutError' },
      ],
    };
    const laidSeq = layoutDiagram(seq);
    expect(laidSeq.kind).toBe('sequence');
    if (laidSeq.kind !== 'sequence') throw new Error('expected sequence');
    expect(laidSeq.width).toBeGreaterThanOrEqual(540);

    const map: ModuleMapInput = {
      caption: 'Module dependencies',
      nodes: [
        { id: 'a', label: 'mux.go', sub: 'entry + inline' },
        { id: 'b', label: 'tree.go', sub: 'radix trie' },
        { id: 'c', label: 'context.go', sub: 'sync.Pool' },
      ],
      edges: [
        { from: 'a', to: 'b', label: 'FindRoute' },
        { from: 'a', to: 'c', label: 'pool.Get' },
        { from: 'b', to: 'c', label: 'addParam' },
      ],
    };
    const laidMap = layoutModuleMap(map);
    expect(findNodeOverlaps(laidMap.nodes, 1)).toEqual([]);
  });

  it('preserves explicit coordinates when every node provides full geometry', () => {
    const explicit: GraphDiagramInput = {
      kind: 'flow',
      caption: 'Explicit',
      viewBox: '0 0 400 100',
      nodes: [
        { id: 'a', label: 'A', x: 10, y: 20, w: 100, h: 40 },
        { id: 'b', label: 'B', x: 200, y: 20, w: 100, h: 40 },
      ],
      edges: [{ id: 'e1', from: 'a', to: 'b' }],
    };
    const out = layoutDiagram(explicit);
    if (out.kind === 'sequence') throw new Error('expected graph');
    expect(out.viewBox).toBe('0 0 400 100');
    expect(out.nodes[0]!.x).toBe(10);
    expect(out.nodes[1]!.x).toBe(200);
  });

  it('detects intersecting rectangles in findNodeOverlaps (mutation falsifier)', () => {
    const overlaps = findNodeOverlaps([
      { id: 'a', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', x: 50, y: 20, w: 100, h: 40 },
      { id: 'c', x: 200, y: 0, w: 100, h: 40 },
    ]);
    expect(overlaps).toEqual([{ a: 'a', b: 'b' }]);
  });
});
