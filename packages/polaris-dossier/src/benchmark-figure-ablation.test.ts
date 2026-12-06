import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tempDir } from '@syzygy/test-kit';
import { describe, expect, it } from 'vitest';
import {
  ABLATION_FIGURE_KINDS,
  FIGURE_ABLATION_HTML_ATTR,
  FIGURE_ABLATION_HTML_META_NAME,
  FIGURE_ABLATION_INPUT_FORMAT,
  FIGURE_ABLATION_MARKER_FILE,
  FIGURE_ABLATION_MARKER_FORMAT,
  FIGURE_ABLATION_MARKER_MAX_BYTES,
  FIGURE_ABLATION_REPORT_FORMAT,
  FIGURE_ABLATION_STORE_FORMAT,
  ablationMarkerRefusals,
  buildCorpusFigureAblationStore,
  buildNoFiguresVariant,
  checkFigureAblationCloseGuard,
  evaluateFigureAblation,
  figureAblationInputRefusals,
  isAblationFigureKind,
  isNoFiguresVariantHtml,
  replaceFiguresWithTextAlternatives,
  type FigureAblationInput,
  type FigureAblationSubject,
  type FigureAblationVariantMarker,
} from './benchmark-figure-ablation.js';
import type { Corpus } from './corpus.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const CORPUS_V2 = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'docs/polaris-generation/dossier-corpus-v2.json'), 'utf8'),
) as Corpus;

const QUESTION_FILE_SHA = 'b'.repeat(64);

const C01_SUBJECT: FigureAblationSubject = {
  corpusId: 'C01',
  repository: 'https://github.com/redis/redis',
  commit: '498ecd0d6d007db11ddb3aea9428552598a78622',
};

const C02_SUBJECT: FigureAblationSubject = {
  corpusId: 'C02',
  repository: 'https://github.com/psf/requests',
  commit: '6e83187b8feb273ed4c6cdab5efd8d54901dfab3',
};

const SAMPLE_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Overview</title></head>
<body>
<main>
  <h1>Overview</h1>
  <p>Core request flow.</p>
  <figure id="fig-1" data-figure-kind="sequence">
    <svg role="img" aria-label="Request flow">
      <title>Request Flow</title>
      <text>Client</text>
      <text>Router</text>
      <text>Client</text>
    </svg>
    <figcaption>How a request reaches the router</figcaption>
  </figure>
  <figure id="fig-2" data-figure-kind="matrix">
    <table><tr><th>Layer</th><th>Role</th></tr><tr><td>API</td><td>Dispatch</td></tr></table>
    <figcaption>Layer roles</figcaption>
  </figure>
  <figure id="fig-3"><img src="x.png" alt="Architecture &amp; <script>alert(1)</script>"></figure>
  <figure id="fig-4"></figure>
</main>
</body>
</html>`;

function makeMarker(subject: FigureAblationSubject = C01_SUBJECT): FigureAblationVariantMarker {
  const built = buildNoFiguresVariant({
    subject,
    pages: { 'index.html': SAMPLE_HTML, 'machine.json': '{"ok":true}\n' },
    corpus: CORPUS_V2,
  });
  if (!built.ok) throw new Error(`fixture variant refused: ${built.refusals.join('; ')}`);
  return built.marker;
}

function makeInput(overrides: Partial<FigureAblationInput> = {}): FigureAblationInput {
  const subject = overrides.subject ?? C01_SUBJECT;
  return {
    format: FIGURE_ABLATION_INPUT_FORMAT,
    subject,
    questionFileSha256: QUESTION_FILE_SHA,
    variantMarker: overrides.variantMarker ?? makeMarker(subject),
    questionTags: [
      { questionId: 'Q1', figureKinds: ['sequence'], figureIds: ['fig-1'] },
      { questionId: 'Q2', figureKinds: ['sequence', 'flow'], figureIds: ['fig-1', 'fig-flow'] },
      { questionId: 'Q3', figureKinds: ['matrix'], figureIds: ['fig-2'] },
      { questionId: 'Q4', figureKinds: ['bar'], figureIds: ['chart-1'] },
    ],
    withFigures: [
      { questionId: 'Q1', score: { awarded: 3, possible: 4 } },
      { questionId: 'Q2', score: { awarded: 4, possible: 4 } },
      { questionId: 'Q3', score: { awarded: 2, possible: 4 } },
      { questionId: 'Q4', score: { awarded: 1, possible: 4 } },
    ],
    withoutFigures: [
      { questionId: 'Q1', score: { awarded: 1, possible: 4 } },
      { questionId: 'Q2', score: { awarded: 3, possible: 4 } },
      { questionId: 'Q3', score: { awarded: 2, possible: 4 } },
      { questionId: 'Q4', score: { awarded: 2, possible: 4 } },
    ],
    ...overrides,
  };
}

describe('benchmark-figure-ablation: taxonomy and variant builder', () => {
  it('uses the exact closed set of 17 repository figure kinds and refuses unknown kinds', () => {
    expect(ABLATION_FIGURE_KINDS).toEqual([
      'flow', 'lifecycle', 'state-machine', 'boundary', 'dependency', 'placement',
      'sequence', 'swimlane',
      'containment',
      'record', 'stack', 'timeline', 'matrix',
      'state',
      'bar', 'stacked-bar', 'line',
    ]);
    expect(new Set(ABLATION_FIGURE_KINDS).size).toBe(ABLATION_FIGURE_KINDS.length);
    for (const kind of ABLATION_FIGURE_KINDS) expect(isAblationFigureKind(kind)).toBe(true);
    for (const bad of ['pie', 'flowchart', 'diagram', '', null, 42]) {
      expect(isAblationFigureKind(bad)).toBe(false);
    }
  });

  it('replaces figures with inert text alternatives, stamps markers, and emits no script tags', () => {
    expect(isNoFiguresVariantHtml(SAMPLE_HTML)).toBe(false);
    const { html, figuresReplaced } = replaceFiguresWithTextAlternatives(SAMPLE_HTML);
    expect(figuresReplaced).toBe(4);
    expect(isNoFiguresVariantHtml(html)).toBe(true);
    expect(html).toContain(`name="${FIGURE_ABLATION_HTML_META_NAME}"`);
    expect(html).toContain(FIGURE_ABLATION_HTML_ATTR);
    expect(html).toContain('Not a shareable dossier');
    expect(html).not.toMatch(/<figure\b/iu);
    expect(html).not.toMatch(/<svg\b/iu);
    expect(html).not.toMatch(/<img\b/iu);
    expect(html).not.toMatch(/<script\b/iu);
    expect(html).toContain('Caption: How a request reaches the router');
    expect(html).toContain('Figure text: Request Flow; Client; Router');
    expect(html).toContain('Caption: Layer roles');
    expect(html).toContain('Figure text: Layer Role API Dispatch');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('text alternative unavailable');
  });

  it('builds a deterministic machine-marked no-figures variant and validates against the sealed corpus', () => {
    const first = buildNoFiguresVariant({
      subject: C01_SUBJECT,
      pages: { 'index.html': SAMPLE_HTML, 'machine.json': '{"a":1}\n' },
      corpus: CORPUS_V2,
    });
    const second = buildNoFiguresVariant({
      subject: C01_SUBJECT,
      pages: { 'machine.json': '{"a":1}\n', 'index.html': SAMPLE_HTML },
      corpus: CORPUS_V2,
    });
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.marker).toEqual(second.marker);
    expect(first.marker.format).toBe(FIGURE_ABLATION_MARKER_FORMAT);
    expect(first.marker.variant).toBe('no-figures');
    expect(first.marker.shareable).toBe(false);
    expect(first.marker.closable).toBe(false);
    expect(first.marker.figuresReplaced).toBe(4);
    expect(first.marker.pagesProcessed).toBe(1);
    expect(first.files.has(FIGURE_ABLATION_MARKER_FILE)).toBe(true);
    expect(ablationMarkerRefusals(JSON.parse(first.files.get(FIGURE_ABLATION_MARKER_FILE)!), CORPUS_V2)).toEqual([]);
  });

  it('refuses invalid subjects, empty pages, reserved marker file names, or corpus mismatches', () => {
    const wrongCommit = buildNoFiguresVariant({
      subject: { ...C01_SUBJECT, commit: '0'.repeat(40) },
      pages: { 'index.html': SAMPLE_HTML },
      corpus: CORPUS_V2,
    });
    expect(wrongCommit.ok).toBe(false);
    if (!wrongCommit.ok) expect(wrongCommit.refusals.join(' ')).toContain('commit');

    const emptyPages = buildNoFiguresVariant({ subject: C01_SUBJECT, pages: {} });
    expect(emptyPages.ok).toBe(false);

    const reserved = buildNoFiguresVariant({
      subject: C01_SUBJECT,
      pages: { [FIGURE_ABLATION_MARKER_FILE]: '{}' },
    });
    expect(reserved.ok).toBe(false);
  });
});

describe('benchmark-figure-ablation: per-repository evaluation and R22 listing', () => {
  it('computes exact per-figure-kind gains, marks unmeasured kinds Unknown, and lists gain <= 0 for R22', () => {
    const result = evaluateFigureAblation(makeInput(), CORPUS_V2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { report } = result;
    expect(report.format).toBe(FIGURE_ABLATION_REPORT_FORMAT);
    expect(report.label).toBe('Inferred');

    // sequence: Q1 (3/4 vs 1/4) + Q2 (4/4 vs 3/4) => 7/8 (0.875) vs 4/8 (0.5) => gain +0.375
    expect(report.byFigureKind.sequence).toEqual({
      kind: 'sequence',
      state: 'measured',
      label: 'Inferred',
      taggedQuestions: 2,
      scoredQuestions: 2,
      unscoredQuestions: 0,
      withFigures: { awarded: 7, possible: 8, rate: 0.875 },
      withoutFigures: { awarded: 4, possible: 8, rate: 0.5 },
      gain: 0.375,
      awardedDelta: 3,
      noGainForR22: false,
    });

    // flow: Q2 (4/4 vs 3/4) => gain +0.25
    expect(report.byFigureKind.flow).toMatchObject({
      state: 'measured',
      withFigures: { awarded: 4, possible: 4, rate: 1 },
      withoutFigures: { awarded: 3, possible: 4, rate: 0.75 },
      gain: 0.25,
      noGainForR22: false,
    });

    // matrix: Q3 (2/4 vs 2/4) => gain 0 => listed for R22
    expect(report.byFigureKind.matrix).toMatchObject({
      state: 'measured',
      gain: 0,
      awardedDelta: 0,
      noGainForR22: true,
    });

    // bar: Q4 (1/4 vs 2/4) => gain -0.25 => listed for R22
    expect(report.byFigureKind.bar).toMatchObject({
      state: 'measured',
      gain: -0.25,
      awardedDelta: -1,
      noGainForR22: true,
    });

    // Unmeasured kinds stay Unknown (never 0, never listed as noGainForR22)
    expect(report.byFigureKind.containment).toEqual({
      kind: 'containment',
      state: 'unknown',
      label: 'Unknown',
      reason: 'no-tagged-questions',
      taggedQuestions: 0,
      scoredQuestions: 0,
      unscoredQuestions: 0,
      withFigures: null,
      withoutFigures: null,
      gain: null,
      awardedDelta: null,
      noGainForR22: false,
    });

    expect(report.measuredKinds).toEqual(['bar', 'flow', 'matrix', 'sequence']);
    expect(report.positiveGainKinds).toEqual(['flow', 'sequence']);
    expect(report.noGainKindsForR22).toEqual(['bar', 'matrix']);
    expect(report.unknownKinds).toHaveLength(ABLATION_FIGURE_KINDS.length - 4);
    expect(report.unknownKinds).toContain('containment');
  });

  it('records Unknown (never zero) when tagged questions are unscored in both arms', () => {
    const input = makeInput({
      questionTags: [
        { questionId: 'Q1', figureKinds: ['sequence'] },
        { questionId: 'Q2', figureKinds: ['sequence'] },
        { questionId: 'Q3', figureKinds: ['state'] },
      ],
      withFigures: [
        { questionId: 'Q1', score: { awarded: 3, possible: 4 } },
        { questionId: 'Q2', score: null },
        { questionId: 'Q3', score: null },
      ],
      withoutFigures: [
        { questionId: 'Q1', score: { awarded: 2, possible: 4 } },
        { questionId: 'Q2', score: null },
        { questionId: 'Q3', score: null },
      ],
    });
    const result = evaluateFigureAblation(input, CORPUS_V2);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // sequence has 1 scored and 1 unscored question -> incomplete sample -> Unknown (VIS-2)
    expect(result.report.byFigureKind.sequence).toEqual({
      kind: 'sequence',
      state: 'unknown',
      label: 'Unknown',
      reason: 'unscored-questions',
      taggedQuestions: 2,
      scoredQuestions: 1,
      unscoredQuestions: 1,
      withFigures: null,
      withoutFigures: null,
      gain: null,
      awardedDelta: null,
      noGainForR22: false,
    });
    expect(result.report.byFigureKind.state).toMatchObject({
      state: 'unknown',
      label: 'Unknown',
      reason: 'unscored-questions',
      gain: null,
      noGainForR22: false,
    });
    expect(result.report.measuredKinds).toEqual([]);
    expect(result.report.noGainKindsForR22).toEqual([]);
    expect(result.report.label).toBe('Unknown');
  });

  it('refuses unknown figure kinds, missing repo identity, unpaired scores, out-of-range/NaN scores, and mixed repositories', () => {
    // Unknown figure kind
    const unknownKind = figureAblationInputRefusals({
      ...makeInput(),
      questionTags: [{ questionId: 'Q1', figureKinds: ['pie-chart'] }],
    });
    expect(unknownKind.some((msg) => msg.includes('unknown figure kind'))).toBe(true);

    // Missing corpus repo identity
    const missingRepo = figureAblationInputRefusals({
      ...makeInput(),
      subject: { corpusId: 'BAD', repository: '', commit: 'not-a-commit' },
    });
    expect(missingRepo.length).toBeGreaterThanOrEqual(3);

    // Unpaired: missing from withoutFigures
    const missingArm = figureAblationInputRefusals({
      ...makeInput(),
      withoutFigures: makeInput().withoutFigures.slice(0, 3),
    });
    expect(missingArm.some((msg) => msg.includes('missing paired score'))).toBe(true);

    // Unpaired: numeric in one arm, null in the other
    const halfNull = figureAblationInputRefusals({
      ...makeInput(),
      withoutFigures: makeInput().withoutFigures.map((row) =>
        row.questionId === 'Q1' ? { questionId: 'Q1', score: null } : row,
      ),
    });
    expect(halfNull.some((msg) => msg.includes('unpaired scores'))).toBe(true);

    // Mismatched denominators
    const badDenom = figureAblationInputRefusals({
      ...makeInput(),
      withoutFigures: makeInput().withoutFigures.map((row) =>
        row.questionId === 'Q1' ? { questionId: 'Q1', score: { awarded: 1, possible: 5 } } : row,
      ),
    });
    expect(badDenom.some((msg) => msg.includes('mismatched possible denominator'))).toBe(true);

    // Negative, NaN, out-of-range scores
    for (const badScore of [
      { awarded: -1, possible: 4 },
      { awarded: Number.NaN, possible: 4 },
      { awarded: Number.POSITIVE_INFINITY, possible: 4 },
      { awarded: 5, possible: 4 },
      { awarded: 0, possible: 0 },
      { awarded: 1, possible: 2.5 },
    ]) {
      const bad = figureAblationInputRefusals({
        ...makeInput(),
        withFigures: makeInput().withFigures.map((row) =>
          row.questionId === 'Q1' ? { questionId: 'Q1', score: badScore } : row,
        ),
      });
      expect(bad.length).toBeGreaterThan(0);
    }

    // Mixing repositories (variantMarker belongs to C02 while subject is C01)
    const mixed = figureAblationInputRefusals(
      makeInput({ subject: C01_SUBJECT, variantMarker: makeMarker(C02_SUBJECT) }),
      CORPUS_V2,
    );
    expect(mixed.some((msg) => msg.includes('repositories must not be mixed'))).toBe(true);
  });
});

describe('benchmark-figure-ablation: multi-repository corpus store', () => {
  it('stores per-repository gains across corpus repos and computes pooled/mean corpus summaries and R22 list', () => {
    const r1 = evaluateFigureAblation(makeInput({ subject: C01_SUBJECT }), CORPUS_V2);
    const r2 = evaluateFigureAblation(
      makeInput({
        subject: C02_SUBJECT,
        questionTags: [
          { questionId: 'Q1', figureKinds: ['sequence'] },
          { questionId: 'Q2', figureKinds: ['matrix'] },
        ],
        withFigures: [
          { questionId: 'Q1', score: { awarded: 3, possible: 4 } },
          { questionId: 'Q2', score: { awarded: 1, possible: 4 } },
        ],
        withoutFigures: [
          { questionId: 'Q1', score: { awarded: 2, possible: 4 } },
          { questionId: 'Q2', score: { awarded: 2, possible: 4 } },
        ],
      }),
      CORPUS_V2,
    );
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;

    const built = buildCorpusFigureAblationStore([r2.report, r1.report], CORPUS_V2);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.store.format).toBe(FIGURE_ABLATION_STORE_FORMAT);
    expect(built.store.repositories.map((repo) => repo.subject.corpusId)).toEqual(['C01', 'C02']);
    expect(built.store.corpus?.sealSha256).toBe(CORPUS_V2.seal.sha256);

    // sequence: C01 (7/8 vs 4/8, gain 0.375) + C02 (3/4 vs 2/4, gain 0.25) => pooled 10/12 vs 6/12 => gain 4/12
    expect(built.store.summaryByFigureKind.sequence).toMatchObject({
      state: 'measured',
      measuredRepositories: ['C01', 'C02'],
      unknownRepositories: [],
      noGainRepositories: [],
      pooledWithFigures: { awarded: 10, possible: 12 },
      pooledWithoutFigures: { awarded: 6, possible: 12 },
      noGainForR22: false,
    });
    if (built.store.summaryByFigureKind.sequence.state === 'measured') {
      expect(built.store.summaryByFigureKind.sequence.pooledGain).toBeCloseTo(4 / 12, 10);
      expect(built.store.summaryByFigureKind.sequence.meanGain).toBeCloseTo((0.375 + 0.25) / 2, 10);
    }

    // matrix: C01 (2/4 vs 2/4, gain 0) + C02 (1/4 vs 2/4, gain -0.25) => pooled 3/8 vs 4/8 => gain -0.125 => R22
    expect(built.store.summaryByFigureKind.matrix).toMatchObject({
      state: 'measured',
      measuredRepositories: ['C01', 'C02'],
      noGainRepositories: ['C01', 'C02'],
      pooledGain: -0.125,
      noGainForR22: true,
    });

    // Unmeasured kind across corpus stays Unknown
    expect(built.store.summaryByFigureKind.swimlane).toMatchObject({
      state: 'unknown',
      label: 'Unknown',
      reason: 'no-measured-repositories',
      unknownRepositories: ['C01', 'C02'],
      pooledGain: null,
      meanGain: null,
      noGainForR22: false,
    });

    expect(built.store.noGainKindsForR22).toEqual(['bar', 'matrix']);
  });

  it('refuses duplicate corpus repositories in one store', () => {
    const r1 = evaluateFigureAblation(makeInput({ subject: C01_SUBJECT }), CORPUS_V2);
    if (!r1.ok) throw new Error('expected valid report');
    const dup = buildCorpusFigureAblationStore([r1.report, r1.report], CORPUS_V2);
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.refusals.some((msg) => msg.includes('duplicate'))).toBe(true);
  });
});

describe('benchmark-figure-ablation: fail-closed close guard (unit)', () => {
  it('allows a normal directory with no ablation marker', () => {
    const dir = tempDir('ablation-guard-clean-');
    expect(checkFigureAblationCloseGuard(dir)).toEqual({ allowed: true });
  });

  it('refuses a run directory carrying figure-ablation-variant.json at root or under site/<n>/', () => {
    const rootDir = tempDir('ablation-guard-root-');
    const marker = makeMarker(C01_SUBJECT);
    fs.writeFileSync(path.join(rootDir, FIGURE_ABLATION_MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`);
    const rootCheck = checkFigureAblationCloseGuard(rootDir);
    expect(rootCheck.allowed).toBe(false);
    if (!rootCheck.allowed) expect(rootCheck.reason).toContain('cannot be closed or shared as a dossier');

    const siteRunDir = tempDir('ablation-guard-site-');
    fs.mkdirSync(path.join(siteRunDir, 'site', '1'), { recursive: true });
    fs.writeFileSync(path.join(siteRunDir, 'site', '1', FIGURE_ABLATION_MARKER_FILE), `${JSON.stringify(marker, null, 2)}\n`);
    const siteCheck = checkFigureAblationCloseGuard(siteRunDir);
    expect(siteCheck.allowed).toBe(false);
    if (!siteCheck.allowed) expect(siteCheck.reason).toContain('site/1/figure-ablation-variant.json');
  });

  it('fails closed on symlink, directory, malformed, or oversized ablation markers', () => {
    const symDir = tempDir('ablation-guard-sym-');
    const target = path.join(symDir, 'other.json');
    fs.writeFileSync(target, '{}');
    fs.symlinkSync(target, path.join(symDir, FIGURE_ABLATION_MARKER_FILE));
    const symCheck = checkFigureAblationCloseGuard(symDir);
    expect(symCheck.allowed).toBe(false);
    if (!symCheck.allowed) expect(symCheck.reason).toContain('symbolic link');

    const danglingDir = tempDir('ablation-guard-dangling-');
    fs.symlinkSync(path.join(danglingDir, 'missing.json'), path.join(danglingDir, FIGURE_ABLATION_MARKER_FILE));
    const danglingCheck = checkFigureAblationCloseGuard(danglingDir);
    expect(danglingCheck.allowed).toBe(false);
    if (!danglingCheck.allowed) expect(danglingCheck.reason).toContain('symbolic link');

    const dirMarker = tempDir('ablation-guard-dir-');
    fs.mkdirSync(path.join(dirMarker, FIGURE_ABLATION_MARKER_FILE));
    const dirCheck = checkFigureAblationCloseGuard(dirMarker);
    expect(dirCheck.allowed).toBe(false);
    if (!dirCheck.allowed) expect(dirCheck.reason).toContain('not a regular file');

    const badJsonDir = tempDir('ablation-guard-malformed-');
    fs.writeFileSync(path.join(badJsonDir, FIGURE_ABLATION_MARKER_FILE), '{not-json');
    const badJsonCheck = checkFigureAblationCloseGuard(badJsonDir);
    expect(badJsonCheck.allowed).toBe(false);
    if (!badJsonCheck.allowed) expect(badJsonCheck.reason).toContain('failing closed');

    const bigDir = tempDir('ablation-guard-big-');
    fs.writeFileSync(path.join(bigDir, FIGURE_ABLATION_MARKER_FILE), ' '.repeat(FIGURE_ABLATION_MARKER_MAX_BYTES + 1));
    const bigCheck = checkFigureAblationCloseGuard(bigDir);
    expect(bigCheck.allowed).toBe(false);
    if (!bigCheck.allowed) expect(bigCheck.reason).toContain('cannot be read');
  });
});
