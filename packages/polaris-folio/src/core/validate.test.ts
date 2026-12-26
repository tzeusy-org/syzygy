import { describe, expect, it } from 'vitest';
import { parseSourceRef, quoteMatchesLines, validateEdition } from './validate.js';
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
});
