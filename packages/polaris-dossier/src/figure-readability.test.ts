import { describe, expect, it } from 'vitest';
import { fold, gradeTranscription, setScore } from './figure-readability.js';

// syzygy-3efd.65: the figure readability grader. Every expected value is a literal.
const IMAGE = 'a'.repeat(64);
const MODEL = {
  format: 'polaris-figure-model/1', figure: 'diagram-1', image: IMAGE,
  boxes: [{ id: 'n1', label: 'Web client' }, { id: 'n2', label: 'API gateway' }, { id: 'n3', label: 'Ledger store' }],
  arrows: [{ id: 'e1', from: 'n1', to: 'n2', label: 'calls' }, { id: 'e2', from: 'n2', to: 'n3', label: '' }],
};
const reading = (boxes: string[], arrows: { from: string; to: string }[], image = IMAGE) => ({
  format: 'polaris-figure-transcription/1', image, session: { id: 'reader-1', reader: 'model', model: 'example-model' }, boxes, arrows,
});
const ALL_BOXES = ['Web client', 'API gateway', 'Ledger store'];
const ALL_ARROWS = [{ from: 'Web client', to: 'API gateway' }, { from: 'API gateway', to: 'Ledger store' }];

describe('gradeTranscription', () => {
  it('scores an exact transcription 1 for both sets, folding case and white space', () => {
    const score = gradeTranscription(MODEL, reading(['web  client', ' API Gateway', 'LEDGER STORE'], ALL_ARROWS));
    expect(score).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'scored', figure: 'diagram-1', image: IMAGE, session: 'reader-1', epistemic: 'inferred',
      boxes: { precision: { value: 1, matched: 3, of: 3 }, recall: { value: 1, matched: 3, of: 3 }, extra: [], missing: [] },
      arrows: { precision: { value: 1, matched: 2, of: 2 }, recall: { value: 1, matched: 2, of: 2 }, extra: [], missing: [] },
    });
  });

  it('a missing arrow lowers arrow recall only', () => {
    const score = gradeTranscription(MODEL, reading(ALL_BOXES, [ALL_ARROWS[0]!]));
    expect(score.outcome === 'scored' && score.boxes.recall).toEqual({ value: 1, matched: 3, of: 3 });
    expect(score.outcome === 'scored' && score.arrows).toEqual({
      precision: { value: 1, matched: 1, of: 1 }, recall: { value: 0.5, matched: 1, of: 2 }, extra: [], missing: ['["api gateway","ledger store"]'],
    });
  });

  it('an extra box lowers box precision only', () => {
    const score = gradeTranscription(MODEL, reading([...ALL_BOXES, 'Cache'], ALL_ARROWS));
    expect(score.outcome === 'scored' && score.boxes).toEqual({
      precision: { value: 0.75, matched: 3, of: 4 }, recall: { value: 1, matched: 3, of: 3 }, extra: ['cache'], missing: [],
    });
    expect(score.outcome === 'scored' && score.arrows.precision).toEqual({ value: 1, matched: 2, of: 2 });
  });

  it('a reversed arrow is one extra and one missing: direction counts', () => {
    const score = gradeTranscription(MODEL, reading(ALL_BOXES, [{ from: 'API gateway', to: 'Web client' }, ALL_ARROWS[1]!]));
    expect(score.outcome === 'scored' && score.arrows).toEqual({
      precision: { value: 0.5, matched: 1, of: 2 }, recall: { value: 0.5, matched: 1, of: 2 },
      extra: ['["api gateway","web client"]'], missing: ['["web client","api gateway"]'],
    });
  });

  it('an empty transcription has Unknown precision and zero recall', () => {
    const score = gradeTranscription(MODEL, reading([], []));
    expect(score.outcome === 'scored' && score.boxes.precision).toEqual({ value: null, matched: 0, of: 0, unknown: 'nothing-transcribed' });
    expect(score.outcome === 'scored' && score.boxes.recall).toEqual({ value: 0, matched: 0, of: 3 });
  });

  it('refuses a transcription of another image', () => {
    expect(gradeTranscription(MODEL, reading(ALL_BOXES, ALL_ARROWS, 'b'.repeat(64)))).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: ['transcription: names another image than the model'],
    });
  });

  it('refuses a model whose two boxes fold to one label', () => {
    const model = { ...MODEL, boxes: [...MODEL.boxes, { id: 'n4', label: 'web CLIENT' }] };
    expect(gradeTranscription(model, reading(ALL_BOXES, ALL_ARROWS))).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused',
      refusals: ['model: two boxes share a label, so an arrow cannot be read back to one of them'],
    });
  });

  it('refuses a model arrow whose end is no box, and a malformed transcription, listing each', () => {
    const model = { ...MODEL, arrows: [{ id: 'e1', from: 'n1', to: 'n9', label: '' }] };
    const bad = { ...reading(['', 'x'], [{ from: 'a' }] as never), session: { id: 'h', reader: 'human', model: 'example-model' } };
    expect(gradeTranscription(model, bad)).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: [
        'model: arrows is not a list of at most 500 {id, from, to, label} whose ends are boxes',
        'transcription: session is not {id, reader, model}, with a model named exactly when the reader is one',
        'transcription: boxes is not a list of at most 500 labels',
        'transcription: arrows is not a list of at most 500 {from, to}',
      ],
    });
  });

  it('refuses a model with a wrong format, figure or image, and a non-object', () => {
    expect(gradeTranscription({ ...MODEL, format: 'x', figure: '', image: 'A'.repeat(64) }, null)).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: [
        'model: format is not polaris-figure-model/1', 'model: figure is not a label', 'model: image is not a SHA-256', 'transcription: not an object',
      ],
    });
  });

  it('refuses a model whose two boxes share an id', () => {
    const model = { ...MODEL, boxes: [...MODEL.boxes, { id: 'n1', label: 'Audit log' }] };
    expect(gradeTranscription(model, reading(ALL_BOXES, ALL_ARROWS))).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: ['model: two boxes share an id'],
    });
  });

  it('lists extra and missing items in code-unit order', () => {
    const score = gradeTranscription(MODEL, reading(['Zeta', 'Alpha', 'Web client'], []));
    expect(score.outcome === 'scored' && [score.boxes.extra, score.boxes.missing]).toEqual([['alpha', 'zeta'], ['api gateway', 'ledger store']]);
  });

  it('keys an arrow as a pair, so a label holding " -> " stays one end', () => {
    const model = { ...MODEL, boxes: [{ id: 'a', label: 'a' }, { id: 'bc', label: 'b -> c' }, { id: 'ab', label: 'a -> b' }, { id: 'c', label: 'c' }],
      arrows: [{ id: 'e1', from: 'a', to: 'bc', label: '' }, { id: 'e2', from: 'ab', to: 'c', label: '' }] };
    const score = gradeTranscription(model, reading(['a', 'b -> c', 'a -> b', 'c'], [{ from: 'a', to: 'b -> c' }]));
    expect(score.outcome === 'scored' && score.arrows).toEqual({
      precision: { value: 1, matched: 1, of: 1 }, recall: { value: 0.5, matched: 1, of: 2 }, extra: [], missing: ['["a -> b","c"]'],
    });
  });

  it('counts two parallel arrows of the figure once, and refuses two arrows sharing an id', () => {
    const parallel = { ...MODEL, arrows: [...MODEL.arrows, { id: 'e3', from: 'n1', to: 'n2', label: 'also calls' }] };
    const score = gradeTranscription(parallel, reading(ALL_BOXES, ALL_ARROWS));
    expect(score.outcome === 'scored' && score.arrows.recall).toEqual({ value: 1, matched: 2, of: 2 });
    const shared = { ...MODEL, arrows: [...MODEL.arrows, { id: 'e1', from: 'n2', to: 'n1', label: '' }] };
    expect(gradeTranscription(shared, reading(ALL_BOXES, ALL_ARROWS))).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: ['model: two arrows share an id'],
    });
  });

  it('counts a repeated or case-variant reading once', () => {
    const score = gradeTranscription(MODEL, reading(['Web client', 'WEB CLIENT', 'web client', 'Cache', 'cache'],
      [{ from: 'Web client', to: 'API gateway' }, { from: 'web client', to: 'api gateway' }]));
    expect(score.outcome === 'scored' && [score.boxes.precision, score.arrows.precision]).toEqual([
      { value: 0.5, matched: 1, of: 2 }, { value: 1, matched: 1, of: 1 },
    ]);
  });

  it('lower-cases, which is not full case folding: a sharp s (U+00DF) and SS differ', () => {
    const model = { ...MODEL, boxes: [{ id: 's', label: 'Stra\u00DFe' }], arrows: [] };
    const score = gradeTranscription(model, reading(['STRASSE'], []));
    expect(score.outcome === 'scored' && score.boxes.recall).toEqual({ value: 0, matched: 0, of: 1 });
  });

  it('admits a 300-character label and refuses a 301-character one', () => {
    expect(gradeTranscription(MODEL, reading(['x'.repeat(300)], [])).outcome).toBe('scored');
    expect(gradeTranscription(MODEL, reading(['x'.repeat(301)], []))).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: ['transcription: boxes is not a list of at most 500 labels'],
    });
    expect(gradeTranscription({ ...MODEL, figure: 'f'.repeat(301) }, reading([], [])).outcome).toBe('refused');
  });

  it('refuses more than 500 boxes', () => {
    const boxes = Array.from({ length: 501 }, (_, i) => `box ${i}`);
    expect(gradeTranscription(MODEL, reading(boxes, []))).toEqual({
      format: 'polaris-figure-readability-score/1', outcome: 'refused', refusals: ['transcription: boxes is not a list of at most 500 labels'],
    });
  });
});

describe('setScore and fold', () => {
  it('counts a repeated item once on either side', () => {
    expect(setScore(new Set(['a', 'a', 'b']), new Set(['a']))).toEqual({
      precision: { value: 0.5, matched: 1, of: 2 }, recall: { value: 1, matched: 1, of: 1 }, extra: ['b'], missing: [],
    });
  });
  it('an empty figure has Unknown recall', () => {
    expect(setScore(new Set(), new Set()).recall).toEqual({ value: null, matched: 0, of: 0, unknown: 'nothing-drawn' });
  });
  it('folds NFKC, case and white space', () => {
    expect(fold('  \u{FF21}PI\t\nGateway ')).toBe('api gateway');
  });
});
