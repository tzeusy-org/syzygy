import { describe, expect, it } from 'vitest';
import {
  findEdgeNodeCollisions,
  findNodeOverlaps,
  layoutDiagram,
  layoutModuleMap,
  measureNodeBox,
  sampleEdgeGeometry,
  sampleSvgPathPoints,
  svgPathIntersectsBox,
} from './layout.js';
import type {
  GraphDiagramInput,
  LayoutedGraphDiagram,
  ModuleMapInput,
  SequenceDiagramSpec,
} from './edition.js';

function assertCleanEdgeGeometry(laid: LayoutedGraphDiagram): void {
  const parts = laid.viewBox.split(/\s+/u).map(Number);
  expect(parts).toHaveLength(4);
  const [vx, vy, vw, vh] = parts as [number, number, number, number];

  expect(findEdgeNodeCollisions(laid, 0)).toEqual([]);

  for (const edge of laid.edges) {
    expect(edge.path.length).toBeGreaterThan(4);
    const geom = sampleEdgeGeometry(edge);
    expect(geom.points.length).toBeGreaterThan(0);

    // Independent dense 200-step sampling over the rendered edge.path (catches t=0.01..0.04 intersections too).
    const densePts = sampleSvgPathPoints(edge.path, 199);
    for (const { x: px, y: py } of densePts) {
      for (const n of laid.nodes) {
        if (n.id === edge.from || n.id === edge.to) continue;
        const hitsBox = px > n.x - 1 && px < n.x + n.w + 1 && py > n.y - 1 && py < n.y + n.h + 1;
        expect(
          hitsBox,
          `edge ${edge.id} sampled point (${px.toFixed(1)}, ${py.toFixed(1)}) intersected box ${n.id} [${n.x}..${n.x + n.w}, ${n.y}..${n.y + n.h}]`,
        ).toBe(false);
      }
    }

    // Edge label bounding box must remain inside viewBox both horizontally and vertically.
    if (edge.label) {
      const halfW = edge.label.length * 3.3;
      const minX = geom.labelAnchor === 'start' ? geom.labelX : geom.labelAnchor === 'end' ? geom.labelX - halfW * 2 : geom.labelX - halfW;
      const maxX = geom.labelAnchor === 'start' ? geom.labelX + halfW * 2 : geom.labelAnchor === 'end' ? geom.labelX : geom.labelX + halfW;
      expect(minX, `edge "${edge.label}" left bound clipped`).toBeGreaterThanOrEqual(vx - 1);
      expect(maxX, `edge "${edge.label}" right bound clipped`).toBeLessThanOrEqual(vx + vw + 1);
      expect(geom.labelY - 11, `edge "${edge.label}" top bound clipped (ly=${geom.labelY}, vy=${vy})`).toBeGreaterThanOrEqual(vy - 1);
      expect(geom.labelY + 4, `edge "${edge.label}" bottom bound clipped (ly=${geom.labelY}, vh=${vh})`).toBeLessThanOrEqual(vy + vh + 1);
    }
  }
}

describe('auto-layout engine (PFOL-REQ-004)', () => {
  it('lays out a cyclic 6-node state machine with zero overlaps, deterministic geometry, and independent width bounds', () => {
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
      // Independent physical width check (not just calling measureNodeBox against itself)
      expect(node.w).toBeGreaterThanOrEqual(Math.max(126, node.label.length * 7 + 20));
      expect(node.h).toBeGreaterThanOrEqual(node.sub ? 54 : 42);
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeGreaterThanOrEqual(0);
    }
    expect(run1.edges.some((e) => e.backEdge === true && typeof e.curve === 'number')).toBe(true);
    assertCleanEdgeGeometry(run1);
  });

  it('sizes CJK/wide-glyph node labels generously to avoid horizontal clipping', () => {
    const cjkBox = measureNodeBox({ id: 'zh', label: '权限校验与请求分发处理器总入口模块节点' });
    // 19 CJK characters need >= 260px at ~13-14px per wide glyph plus padding
    expect(cjkBox.w).toBeGreaterThanOrEqual(260);
  });

  it('fans parallel edges distinctly, separates parallel self-loops, and routes skip-edges outside intermediate boxes', () => {
    // 1. Parallel edges and parallel self-loops
    const parallel: GraphDiagramInput = {
      kind: 'state',
      caption: 'Parallel transitions',
      nodes: [
        { id: 'a', label: 'StateA' },
        { id: 'b', label: 'StateB' },
      ],
      edges: [
        { id: 'p1', from: 'a', to: 'b', label: 'timeout' },
        { id: 'p2', from: 'a', to: 'b', label: 'cancel' },
        { id: 'l1', from: 'b', to: 'b', label: 'retry 1' },
        { id: 'l2', from: 'b', to: 'b', label: 'retry 2' },
      ],
    };
    const laidPar = layoutDiagram(parallel);
    if (laidPar.kind === 'sequence') throw new Error('expected graph');
    const [p1, p2, l1, l2] = laidPar.edges;
    expect(p1!.curve).not.toBe(p2!.curve);
    expect(typeof p1!.curve).toBe('number');
    expect(typeof p2!.curve).toBe('number');
    expect(l1!.selfLoopIndex).not.toBe(l2!.selfLoopIndex);

    // 2. Skip-edge A -> C over intermediate column containing B1, B2, B3
    const skipGraph: GraphDiagramInput = {
      kind: 'flow',
      caption: 'Skip edge over tall middle column',
      nodes: [
        { id: 'a', label: 'Entry' },
        { id: 'b1', label: 'MidTop' },
        { id: 'b2', label: 'MidCenter' },
        { id: 'b3', label: 'MidBottom' },
        { id: 'c', label: 'Exit' },
      ],
      edges: [
        { id: 'ab1', from: 'a', to: 'b1' },
        { id: 'ab2', from: 'a', to: 'b2' },
        { id: 'ab3', from: 'a', to: 'b3' },
        { id: 'b1c', from: 'b1', to: 'c' },
        { id: 'b2c', from: 'b2', to: 'c' },
        { id: 'b3c', from: 'b3', to: 'c' },
        { id: 'skip', from: 'a', to: 'c', label: 'fast path' },
      ],
    };
    const laidSkip = layoutDiagram(skipGraph);
    if (laidSkip.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidSkip.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidSkip);

    // 3. 6-node horizontal chain with long labels + shortcut n0 -> n5 (ASR R2 Codex E2 & Claude E5)
    const chain6: GraphDiagramInput = {
      kind: 'flow',
      caption: 'Six-node horizontal chain with long shortcut',
      nodes: [
        { id: 'n0', label: 'Ingress' },
        { id: 'n1', label: 'ValidatePayloadHeaders' },
        { id: 'n2', label: 'VerifySignatureWindow' },
        { id: 'n3', label: 'EvaluateCapacityQuota' },
        { id: 'n4', label: 'DispatchWorkerSlot' },
        { id: 'n5', label: 'Egress' },
      ],
      edges: [
        { id: 'c1', from: 'n0', to: 'n1' },
        { id: 'c2', from: 'n1', to: 'n2' },
        { id: 'c3', from: 'n2', to: 'n3' },
        { id: 'c4', from: 'n3', to: 'n4' },
        { id: 'c5', from: 'n4', to: 'n5' },
        { id: 'shortcut', from: 'n0', to: 'n5', label: 'bypass cache hit' },
      ],
    };
    const laidChain = layoutDiagram(chain6);
    if (laidChain.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidChain.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidChain);

    // 4. Vertical 3-node tree with A -> B -> C and shortcut A -> C (ASR R2 Codex E2 & Claude E5)
    const treeShortcut: GraphDiagramInput = {
      kind: 'tree',
      caption: 'Vertical tree with shortcut edge',
      nodes: [
        { id: 'a', label: 'RootNode' },
        { id: 'b', label: 'IntermediateNode' },
        { id: 'c', label: 'LeafNode' },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b', label: 'step 1' },
        { id: 'bc', from: 'b', to: 'c', label: 'step 2' },
        { id: 'ac', from: 'a', to: 'c', label: 'direct shortcut' },
      ],
    };
    const laidTreeShortcut = layoutDiagram(treeShortcut);
    if (laidTreeShortcut.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidTreeShortcut.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidTreeShortcut);

    // 5. Return-edge labels on 3-node cyclic state stay vertically inside viewBox (ASR R2 Claude E5)
    const returnLabels: GraphDiagramInput = {
      kind: 'state',
      caption: 'Return-edge vertical bounds',
      nodes: [
        { id: 'idle', label: 'Idle', sub: 'active == 0' },
        { id: 'busy', label: 'Running', sub: 'active > 0', tone: 'ok' },
        { id: 'full', label: 'At Cap', sub: 'deferred', tone: 'warn' },
      ],
      edges: [
        { id: 's1', from: 'idle', to: 'busy', label: 'admit' },
        { id: 's2', from: 'busy', to: 'full', label: 'reach cap' },
        { id: 's3', from: 'full', to: 'busy', label: 'settle' },
        { id: 's4', from: 'busy', to: 'idle', label: 'drain' },
      ],
    };
    const laidReturn = layoutDiagram(returnLabels);
    if (laidReturn.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidReturn.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidReturn);

    // 6. Wide 8-node tree with 6 intermediate nodes + root-to-sink shortcut (ASR R3 Codex E2)
    const wideTree8: GraphDiagramInput = {
      kind: 'tree',
      caption: 'Eight-node wide tree with direct shortcut',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 'm1', label: 'BranchOne' },
        { id: 'm2', label: 'BranchTwo' },
        { id: 'm3', label: 'BranchThree' },
        { id: 'm4', label: 'BranchFour' },
        { id: 'm5', label: 'BranchFive' },
        { id: 'm6', label: 'BranchSixWideLabel' },
        { id: 'sink', label: 'Sink' },
      ],
      edges: [
        { id: 'r1', from: 'root', to: 'm1' },
        { id: 'r2', from: 'root', to: 'm2' },
        { id: 'r3', from: 'root', to: 'm3' },
        { id: 'r4', from: 'root', to: 'm4' },
        { id: 'r5', from: 'root', to: 'm5' },
        { id: 'r6', from: 'root', to: 'm6' },
        { id: 's1', from: 'm1', to: 'sink' },
        { id: 's2', from: 'm2', to: 'sink' },
        { id: 's3', from: 'm3', to: 'sink' },
        { id: 's4', from: 'm4', to: 'sink' },
        { id: 's5', from: 'm5', to: 'sink' },
        { id: 's6', from: 'm6', to: 'sink' },
        { id: 'shortcut', from: 'root', to: 'sink', label: 'direct shortcut' },
      ],
    };
    const laidWideTree = layoutDiagram(wideTree8);
    if (laidWideTree.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidWideTree.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidWideTree);

    // 7. 5-node fan-out state machine with middle-column return edge stays compact & collision-free (ASR R3 Claude #2)
    const fanState5: GraphDiagramInput = {
      kind: 'state',
      caption: 'Five-node fan-out state machine',
      nodes: [
        { id: 'start', label: 'Start' },
        { id: 'idle', label: 'Idle' },
        { id: 'running', label: 'Running' },
        { id: 'paused', label: 'Paused' },
        { id: 'failed', label: 'Failed' },
      ],
      edges: [
        { id: 'e1', from: 'start', to: 'idle', label: 'init' },
        { id: 'e2', from: 'idle', to: 'running', label: 'run' },
        { id: 'e3', from: 'idle', to: 'paused', label: 'pause' },
        { id: 'e4', from: 'idle', to: 'failed', label: 'fail' },
        { id: 'r1', from: 'running', to: 'idle', label: 'done' },
        { id: 'r2', from: 'failed', to: 'idle', label: 'retry' },
        { id: 'r3', from: 'paused', to: 'idle', label: 'resume' },
      ],
    };
    const laidFanState = layoutDiagram(fanState5);
    if (laidFanState.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidFanState.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidFanState);
    const fanHeight = Number(laidFanState.viewBox.split(/\s+/u)[3]);
    expect(fanHeight).toBeLessThan(380);

    // 8. 9-node tree with early-t grazing trap + exact de Casteljau falsifier (ASR R4 Codex E2)
    expect(svgPathIntersectsBox('M 184 279 Q 1932 179, 494 79', { id: 'N4', x: 212, y: 258, w: 126, h: 42 }, 0)).toBe(true);
    const tree9: GraphDiagramInput = {
      kind: 'tree',
      caption: 'Nine-node tree with back-edge 2->0',
      nodes: Array.from({ length: 9 }, (_, i) => ({ id: String(i), label: `N${i}` })),
      edges: [
        { id: 'e0', from: '0', to: '1' },
        { id: 'e1', from: '1', to: '2' },
        { id: 'e2', from: '0', to: '3' },
        { id: 'e3', from: '3', to: '4' },
        { id: 'e4', from: '1', to: '5' },
        { id: 'e5', from: '1', to: '8' },
        { id: 'e6', from: '4', to: '7' },
        { id: 'e7', from: '2', to: '0', label: 'reset' },
        { id: 'e8', from: '3', to: '6' },
      ],
    };
    const laidTree9 = layoutDiagram(tree9);
    if (laidTree9.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidTree9.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidTree9);

    // 9. 5-node cyclic tree (0->1, 1->3, 1->4, 2->3, 3->1) (ASR R4 Codex E2)
    const tree5: GraphDiagramInput = {
      kind: 'tree',
      caption: 'Five-node cyclic tree',
      nodes: Array.from({ length: 5 }, (_, i) => ({ id: String(i), label: `T${i}` })),
      edges: [
        { id: 't0', from: '0', to: '1' },
        { id: 't1', from: '1', to: '3' },
        { id: 't2', from: '1', to: '4' },
        { id: 't3', from: '2', to: '3' },
        { id: 't4', from: '3', to: '1', label: 'retry' },
      ],
    };
    const laidTree5 = layoutDiagram(tree5);
    if (laidTree5.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(laidTree5.nodes, 1)).toEqual([]);
    assertCleanEdgeGeometry(laidTree5);

    // 10. Three parallel shortcuts root -> sink over 3 intermediate nodes MUST have 3 distinct paths (ASR R4 Codex E2)
    const parShortcuts: GraphDiagramInput = {
      kind: 'flow',
      caption: 'Three parallel shortcuts',
      nodes: [
        { id: 'root', label: 'Root' },
        { id: 'm1', label: 'Mid1' },
        { id: 'm2', label: 'Mid2' },
        { id: 'm3', label: 'Mid3' },
        { id: 'sink', label: 'Sink' },
      ],
      edges: [
        { id: 'a1', from: 'root', to: 'm1' },
        { id: 'a2', from: 'root', to: 'm2' },
        { id: 'a3', from: 'root', to: 'm3' },
        { id: 'b1', from: 'm1', to: 'sink' },
        { id: 'b2', from: 'm2', to: 'sink' },
        { id: 'b3', from: 'm3', to: 'sink' },
        { id: 'p1', from: 'root', to: 'sink', label: 'shortcut 1' },
        { id: 'p2', from: 'root', to: 'sink', label: 'shortcut 2' },
        { id: 'p3', from: 'root', to: 'sink', label: 'shortcut 3' },
      ],
    };
    const laidParShortcuts = layoutDiagram(parShortcuts);
    if (laidParShortcuts.kind === 'sequence') throw new Error('expected graph');
    assertCleanEdgeGeometry(laidParShortcuts);
    const shortcutPaths = laidParShortcuts.edges.filter((e) => e.id.startsWith('p')).map((e) => e.path);
    expect(new Set(shortcutPaths).size).toBe(3);

    // 11. Wide parent with 3 short children, middle child returning up (ASR R4 Claude #3) + wide return label gap (Claude #2)
    const wideParentTree: GraphDiagramInput = {
      kind: 'tree',
      caption: 'Wide parent with middle child return',
      nodes: [
        { id: 'p', label: 'VeryWideParentDispatcherModuleRoot' },
        { id: 'c1', label: 'C1' },
        { id: 'c2', label: 'C2' },
        { id: 'c3', label: 'C3' },
      ],
      edges: [
        { id: 'pc1', from: 'p', to: 'c1' },
        { id: 'pc2', from: 'p', to: 'c2' },
        { id: 'pc3', from: 'p', to: 'c3' },
        { id: 'up', from: 'c2', to: 'p', label: 'escalate' },
      ],
    };
    const laidWideParent = layoutDiagram(wideParentTree);
    if (laidWideParent.kind === 'sequence') throw new Error('expected graph');
    assertCleanEdgeGeometry(laidWideParent);

    const wideRetGap: GraphDiagramInput = {
      kind: 'state',
      caption: 'Wide adjacent return label widens column gap',
      nodes: [
        { id: 'a', label: 'Idle' },
        { id: 'b', label: 'Active' },
      ],
      edges: [
        { id: 'f', from: 'a', to: 'b', label: 'go' },
        { id: 'r', from: 'b', to: 'a', label: 'reset_all_pending_slots()' },
      ],
    };
    const laidWideRet = layoutDiagram(wideRetGap);
    if (laidWideRet.kind === 'sequence') throw new Error('expected graph');
    const gapPx = laidWideRet.nodes[1]!.x - (laidWideRet.nodes[0]!.x + laidWideRet.nodes[0]!.w);
    expect(gapPx).toBeGreaterThanOrEqual(160);
    assertCleanEdgeGeometry(laidWideRet);

    // 12. ASR R5 Codex E3 exact Liang-Barsky terminal segment check (no false positive on non-intersecting diagonal)
    expect(svgPathIntersectsBox('M 0 0 Q 5 5, 10 10', { id: 'box', x: 5.5, y: 0, w: 5, h: 5 }, 0)).toBe(false);

    // 13. ASR R5 Codex E2 8-node tree with disconnected N4 + 10-node horizontal flow MUST emit 0 edge collisions
    const eightNodeTreeR5: GraphDiagramInput = {
      kind: 'tree',
      caption: '8-node tree with disconnected N4',
      nodes: Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, label: `N${i}` })),
      edges: [
        { id: 'e01', from: 'n0', to: 'n1' },
        { id: 'e02', from: 'n0', to: 'n2' },
        { id: 'e03', from: 'n0', to: 'n3' },
        { id: 'e05', from: 'n0', to: 'n5' },
        { id: 'e26', from: 'n2', to: 'n6' },
        { id: 'e07', from: 'n0', to: 'n7' },
        { id: 'e17', from: 'n1', to: 'n7' },
      ],
    };
    const laid8R5 = layoutDiagram(eightNodeTreeR5);
    if (laid8R5.kind === 'sequence') throw new Error('expected graph');
    assertCleanEdgeGeometry(laid8R5);

    const tenNodeFlowR5: GraphDiagramInput = {
      kind: 'flow',
      caption: '10-node connected horizontal flow',
      nodes: Array.from({ length: 10 }, (_, i) => ({ id: `n${i}`, label: `N${i}` })),
      edges: [
        { id: 'e01', from: 'n0', to: 'n1' },
        { id: 'e12', from: 'n1', to: 'n2' },
        { id: 'e23', from: 'n2', to: 'n3' },
        { id: 'e04', from: 'n0', to: 'n4' },
        { id: 'e15', from: 'n1', to: 'n5' },
        { id: 'e46', from: 'n4', to: 'n6' },
        { id: 'e47', from: 'n4', to: 'n7' },
        { id: 'e48', from: 'n4', to: 'n8' },
        { id: 'e49', from: 'n4', to: 'n9' },
        { id: 'e65', from: 'n6', to: 'n5' },
      ],
    };
    const laid10R5 = layoutDiagram(tenNodeFlowR5);
    if (laid10R5.kind === 'sequence') throw new Error('expected graph');
    assertCleanEdgeGeometry(laid10R5);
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
        { id: 't1', from: 'root', to: 'users', label: 'exact match' },
        { id: 't2', from: 'root', to: 'health', label: 'health check' },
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

  it('computes canonical sequence geometry and overlap-free module maps', () => {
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
    expect(laidSeq.width).toBeGreaterThanOrEqual(620);
    expect(laidSeq.participantW).toBeGreaterThanOrEqual(112);
    expect(laidSeq.colSpacing).toBeGreaterThanOrEqual(168);

    // Long 160-character sequence message widens colSpacing & SVG width cleanly without clipping (ASR R5 Codex D2).
    const longSeq: SequenceDiagramSpec = {
      kind: 'sequence',
      caption: 'Long sequence message',
      participants: [
        { id: 'a', label: 'Client' },
        { id: 'b', label: 'Server' },
      ],
      messages: [{ id: 'm1', from: 'a', to: 'b', label: 'W'.repeat(160) }],
    };
    const laidLongSeq = layoutDiagram(longSeq);
    expect(laidLongSeq.kind).toBe('sequence');
    if (laidLongSeq.kind !== 'sequence') throw new Error('expected sequence');
    expect(laidLongSeq.colSpacing).toBeGreaterThanOrEqual(1150);
    expect(laidLongSeq.width).toBeGreaterThanOrEqual(1280);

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

  it('always computes fresh overlap-free auto-layout and ignores any legacy coordinate properties', () => {
    const legacy = {
      kind: 'flow',
      caption: 'Legacy coords ignored',
      viewBox: '0 0 10 10',
      nodes: [
        { id: 'a', label: 'NodeA', x: 0, y: 0, w: 500, h: 500 },
        { id: 'b', label: 'NodeB', x: 0, y: 0, w: 500, h: 500 },
      ],
      edges: [{ id: 'e1', from: 'a', to: 'b', curve: 9999 }],
    } as unknown as GraphDiagramInput;
    const out = layoutDiagram(legacy);
    if (out.kind === 'sequence') throw new Error('expected graph');
    expect(findNodeOverlaps(out.nodes, 1)).toEqual([]);
    expect(out.nodes[0]!.x).not.toBe(out.nodes[1]!.x);
    expect(out.viewBox).not.toBe('0 0 10 10');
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
