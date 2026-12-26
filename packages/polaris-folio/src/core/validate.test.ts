import { describe, expect, it } from 'vitest';
import {
  isSafeAtlasSlug,
  isSafeRelativeHref,
  parseSourceRef,
  quoteMatchesLines,
  validateAtlasInput,
  validateEdition,
} from './validate.js';
import {
  makeSampleSources,
  makeValidEdition,
  PASS_THROUGH_SCREENER,
  SYNTHETIC_SECRET_SCREENER,
} from './fixtures.testkit.js';

describe('edition validator (PFOL-REQ-001, PFOL-REQ-002, PFOL-REQ-003)', () => {
  it('accepts a valid coordinate-free edition with verified anchors and quotes', () => {
    const res = validateEdition(makeValidEdition(), makeSampleSources(), {
      screenText: SYNTHETIC_SECRET_SCREENER,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.stats.scenes).toBe(2);
    expect(res.stats.anchorsChecked).toBeGreaterThanOrEqual(10);
    expect(res.stats.quotationsChecked).toBe(1);
    expect(res.stats.stringsScreened).toBeGreaterThan(20);
  });

  it('fails closed when SEC-5 text screener is omitted', () => {
    const res = validateEdition(makeValidEdition(), makeSampleSources());
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.diagnostics.map((d) => d.code)).toContain('screener-missing');
  });

  it('rejects wrong version and missing required fields', () => {
    const broken = structuredClone(makeValidEdition()) as unknown as Record<string, unknown>;
    broken['version'] = 2;
    (broken['subject'] as Record<string, unknown>)['commit'] = '';
    const res = validateEdition(broken, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has('schema-invalid')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.version')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.subject.commit')).toBe(true);
  });

  it('catches dangling node, edge, group, scene, and tension references plus invalid check choices', () => {
    const broken = structuredClone(makeValidEdition());
    (broken.scenes[0] as { group: string }).group = 'no-such-group';
    (broken.scenes[0] as { tensionRef: string }).tensionRef = 'no-such-tension';
    const diag = broken.scenes[0]!.diagram;
    if (diag && diag.kind !== 'sequence') {
      (diag.edges as { id: string; from: string; to: string }[]).push({ id: 'bad', from: 'idle', to: 'ghost' });
    }
    (broken.scenes[0]!.scenarios![0] as { activeEdges?: readonly string[] }).activeEdges = ['missing-edge'];
    (broken.checks![0]!.choices[1] as { correct?: boolean }).correct = false;
    (broken.tensions![0] as { scene: string }).scene = 'missing-scene';

    const res = validateEdition(broken, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has('dangling-group-ref')).toBe(true);
    expect(codes.has('dangling-tension-ref')).toBe(true);
    expect(codes.has('dangling-node-ref')).toBe(true);
    expect(codes.has('dangling-edge-ref')).toBe(true);
    expect(codes.has('dangling-scene-ref')).toBe(true);
    expect(codes.has('invalid-check-choices')).toBe(true);
  });

  it('catches missing source files, out-of-bounds line anchors, malformed refs, and quotation mismatches', () => {
    const broken = structuredClone(makeValidEdition());
    (broken.subject.facts as { label: string; value: string; ref: string }[])[0]!.ref = 'not-a-ref';
    (broken.scenes[0]!.anchor as { lines: readonly [number, number] }).lines = [1, 999];
    (broken.scenes[0]!.compare as { file: string }).file = 'src/does-not-exist.py';
    (broken.scenes[1]!.anchor as { quote?: string }).quote = 'def completely_fabricated_code():';

    const res = validateEdition(broken, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    const codes = new Set(res.diagnostics.map((d) => d.code));
    expect(codes.has('malformed-ref')).toBe(true);
    expect(codes.has('anchor-out-of-bounds')).toBe(true);
    expect(codes.has('source-missing')).toBe(true);
    expect(codes.has('quotation-mismatch')).toBe(true);
  });

  it('refuses any anchor overlapping a SEC-5 redacted line', () => {
    const broken = structuredClone(makeValidEdition());
    (broken.scenes[0]!.compare as { lines: readonly [number, number] }).lines = [1, 3]; // line 2 is redacted in src/config.py
    const res = validateEdition(broken, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.diagnostics.some((d) => d.code === 'redacted-line-citation' && d.path === '$.scenes[0].compare.lines')).toBe(true);
  });

  it('refuses secret-shaped strings in authored prose without echoing the matched secret', () => {
    const broken = structuredClone(makeValidEdition());
    const planted = 'SYNTH_SECRET_TOKEN_99999';
    (broken.scenes[0]!.prose as string[])[0] = `Leaked token ${planted} in prose`;
    const res = validateEdition(broken, makeSampleSources(), { screenText: SYNTHETIC_SECRET_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.diagnostics.some((d) => d.code === 'secret-detected' && d.path === '$.scenes[0].prose[0]')).toBe(true);
    expect(JSON.stringify(res.diagnostics)).not.toContain(planted);
  });

  it('parses refs and matches quotes with whitespace normalization and […] omissions', () => {
    expect(parseSourceRef('pkg/a.go:10-20')).toEqual({ file: 'pkg/a.go', lines: [10, 20] });
    expect(parseSourceRef('pkg/a.go:7')).toEqual({ file: 'pkg/a.go', lines: [7, 7] });
    expect(parseSourceRef('pkg/a.go:20-10')).toBeNull();
    expect(parseSourceRef('pkg/a.go:0')).toBeNull();
    expect(quoteMatchesLines('if self.can_start_now(): […] return "queued"', ['  if   self.can_start_now():', '    self.running += 1', '  return "queued"'])).toBe(true);
    expect(quoteMatchesLines('[…]', ['anything'])).toBe(false);
  });

  it('refuses XSS payloads in node.tone, edge.curve, and collectionHref (F1)', () => {
    const broken = structuredClone(makeValidEdition()) as unknown as Record<string, unknown>;
    broken['collectionHref'] = 'javascript:alert(1)';
    const scenes = broken['scenes'] as Record<string, unknown>[];
    const diag = scenes[0]!['diagram'] as { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[] };
    diag.nodes[0]!['tone'] = '"><img src=x onerror=alert(1)>';
    diag.edges[0]!['curve'] = '0"/><img src=x onerror=alert(2)>';

    const res = validateEdition(broken, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.diagnostics.some((d) => d.path === '$.collectionHref')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.scenes[0].diagram.nodes[0].tone')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.scenes[0].diagram.edges[0].curve')).toBe(true);
    expect(isSafeRelativeHref('../index.html')).toBe(true);
    expect(isSafeRelativeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeRelativeHref('//evil.example/x')).toBe(false);
  });

  it('screens object keys and short-circuits before diagnostics can echo secrets in refs/groups (F2)', () => {
    const planted = 'AKIAIOSFODNN7EXAMPLE';

    // Secret in object key (symbols + scenario.state)
    const keyLeak = structuredClone(makeValidEdition()) as unknown as Record<string, unknown>;
    (keyLeak['symbols'] as Record<string, unknown>)[planted] = {
      kind: 'const',
      summary: 'leaked key name',
      ref: 'src/config.py:1',
    };
    const rKey = validateEdition(keyLeak, makeSampleSources(), { screenText: SYNTHETIC_SECRET_SCREENER });
    expect(rKey.ok).toBe(false);
    if (!rKey.ok) {
      expect(rKey.diagnostics.some((d) => d.code === 'secret-detected')).toBe(true);
      expect(JSON.stringify(rKey.diagnostics)).not.toContain(planted);
    }

    // Secret in invalid group & malformed ref must NOT be echoed in diagnostics
    const fieldLeak = structuredClone(makeValidEdition());
    (fieldLeak.scenes[0] as { group: string }).group = planted;
    (fieldLeak.subject.facts as { label: string; value: string; ref: string }[])[0]!.ref = planted;
    const rField = validateEdition(fieldLeak, makeSampleSources(), { screenText: SYNTHETIC_SECRET_SCREENER });
    expect(rField.ok).toBe(false);
    if (!rField.ok) {
      expect(rField.diagnostics.every((d) => d.code === 'secret-detected')).toBe(true);
      expect(JSON.stringify(rField.diagnostics)).not.toContain(planted);
    }
  });

  it('rejects non-string sub, huge rank DoS, non-array callStack, and groups[0].start > 0 (F7, N4)', () => {
    const broken = structuredClone(makeValidEdition()) as unknown as Record<string, unknown>;
    const scenes = broken['scenes'] as Record<string, unknown>[];
    scenes[0]!['callStack'] = 'not-an-array';
    const diag = scenes[0]!['diagram'] as { nodes: Record<string, unknown>[] };
    diag.nodes[0]!['sub'] = 12345;
    diag.nodes[1]!['rank'] = 100_000_000;
    ((broken['groups'] as Record<string, unknown>[])[0]!)['start'] = 1;

    const res = validateEdition(broken, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.diagnostics.some((d) => d.path === '$.scenes[0].callStack')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.scenes[0].diagram.nodes[0].sub')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.scenes[0].diagram.nodes[1].rank')).toBe(true);
    expect(res.diagnostics.some((d) => d.path === '$.groups[0].start')).toBe(true);

    // N2 & N3: non-boolean choice.correct and malformed viewBox rejected
    const n23 = structuredClone(makeValidEdition()) as unknown as Record<string, unknown>;
    ((n23['checks'] as { choices: Record<string, unknown>[] }[])[0]!.choices[0]!)['correct'] = 'nope';
    ((n23['scenes'] as { diagram: Record<string, unknown> }[])[0]!.diagram)['viewBox'] = 'not a viewBox';
    const rN23 = validateEdition(n23, makeSampleSources(), { screenText: PASS_THROUGH_SCREENER });
    expect(rN23.ok).toBe(false);
    if (!rN23.ok) {
      expect(rN23.diagnostics.some((d) => d.path === '$.checks[0].choices[0].correct')).toBe(true);
      expect(rN23.diagnostics.some((d) => d.path === '$.scenes[0].diagram.viewBox')).toBe(true);
    }
  });

  it('validates and screens Atlas inputs against slug traversal and planted secrets (F2, N4)', () => {
    expect(isSafeAtlasSlug('chi')).toBe(true);
    expect(isSafeAtlasSlug('..')).toBe(false);
    expect(isSafeAtlasSlug('../etc')).toBe(false);

    const badSlug = validateAtlasInput(
      [{ slug: '..', name: 'x', commit: 'abc', tagline: 't', scenes: 1, anchors: 1, language: 'go' }],
      { screenText: SYNTHETIC_SECRET_SCREENER },
    );
    expect(badSlug.ok).toBe(false);

    const secretTitle = validateAtlasInput([], {
      title: 'Atlas AKIAIOSFODNN7EXAMPLE',
      screenText: SYNTHETIC_SECRET_SCREENER,
    });
    expect(secretTitle.ok).toBe(false);
    if (!secretTitle.ok) {
      expect(secretTitle.diagnostics[0]?.code).toBe('secret-detected');
      expect(JSON.stringify(secretTitle.diagnostics)).not.toContain('AKIAIOSFODNN7EXAMPLE');
    }
  });
});
