import { describe, expect, it } from 'vitest';
import { ratingRecordRefusals, scoreRatings, scoreRecall, words } from './first-screen-rating.js';

// Pursuit 2026-11-21b R17 slice 1 (syzygy-5dhm.76): the rating record's refusals, recall by set overlap against the thesis and the Pole
// list, and the score per subject with each reader kind apart. Expected values are literals (CC-TEST-3), never computed by the module.
// Tier: unit (unlisted in vitest.tiers.ts). It reads no file and starts no process.

const A = 'a'.repeat(64), B = 'b'.repeat(64), C = 'c'.repeat(64);
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const KEY = {
  id: 'syzygy',
  thesis: ['specification', 'evidence', 'control plane'],
  poles: [
    { name: 'daemon', aliases: ['server'] },
    { name: 'dossier', aliases: ['polaris'] },
    { name: 'governance', aliases: ['doctrine'] },
    { name: 'surfaces', aliases: [] },
  ],
};
const response = (session: string, reader: 'model' | 'human', trust: number, clarity: number, recall: Json | null, calibration = { ownerSpecimen: 'not-run', humanPanel: 'not-run' }): Json => ({
  session: { id: session, reader, model: reader === 'model' ? 'claude-opus-5-5' : null },
  subject: 'dossier-1',
  recall,
  ratings: { trust: { score: trust, reason: 'It cites its sources.' }, clarity: { score: clarity, reason: 'The first screen says what it is.' } },
  calibration,
});
const MODEL_RECALL = { exposure: { kind: 'single-view' }, whatIsIt: 'A control plane comparing a specification with evidence.', parts: ['the daemon', 'Polaris pages', 'a garden'] };
const HUMAN_RECALL = { exposure: { kind: 'timed', milliseconds: 10000 }, whatIsIt: 'Some kind of evidence tool', parts: ['Governance docs'] };

const record = (responses: Json[]): Json => ({
  format: 'polaris-first-screen-ratings/1',
  protocol: 'polaris-first-screen-protocol/1',
  subjects: [
    { id: 'dossier-1', arm: 'dossier', firstScreen: A, fullPage: B, answerKey: 'syzygy', tokenSet: null, mechanismVersion: null },
    { id: 'reference-1', arm: 'reference', firstScreen: C, fullPage: null, answerKey: 'syzygy', tokenSet: null, mechanismVersion: null },
  ],
  answerKeys: [KEY],
  responses,
});
const copy = (value: Json): Json => JSON.parse(JSON.stringify(value)) as Json;

describe('first-screen recall: set overlap', () => {
  it('folds case and splits at every non-letter, non-digit character', () => {
    expect([...words('Control-Plane, ÉTAT 2!')]).toEqual(['control', 'plane', 'état', '2']);
  });

  it('counts a thesis term only when every one of its words is in the answer', () => {
    expect(scoreRecall(MODEL_RECALL as never, KEY).thesis).toEqual({ recalled: 3, of: 3 });
    expect(scoreRecall({ ...MODEL_RECALL, whatIsIt: 'A plane for specs and control' } as never, KEY).thesis).toEqual({ recalled: 1, of: 3 });
    expect(scoreRecall({ ...MODEL_RECALL, whatIsIt: 'A plane for specs' } as never, KEY).thesis).toEqual({ recalled: 0, of: 3 });
  });

  it('names a Pole by its name or any alias, and counts the parts that name one', () => {
    const score = scoreRecall(MODEL_RECALL as never, KEY);
    expect(score.poles).toEqual({ recalled: 2, of: 4 });
    expect(score.partsOnKey).toEqual({ matched: 2, of: 3 });
  });

  it('reads a Pole part by part: words split across two parts name no Pole', () => {
    const key = { ...KEY, poles: [{ name: 'control plane', aliases: [] }] };
    expect(scoreRecall({ ...MODEL_RECALL, parts: ['control', 'plane'] } as never, key).poles).toEqual({ recalled: 0, of: 1 });
    expect(scoreRecall({ ...MODEL_RECALL, parts: ['the plane of control'] } as never, key).poles).toEqual({ recalled: 1, of: 1 });
  });

  it('gives 0 of 0 parts on the key when the reader gave no part', () => {
    expect(scoreRecall({ ...MODEL_RECALL, parts: [] } as never, KEY).partsOnKey).toEqual({ matched: 0, of: 0 });
  });
});

describe('first-screen score', () => {
  it('is Unknown, never zero, with no response at all', () => {
    const score = scoreRatings(record([])) as Json;
    expect(score.state).toBe('unknown');
    expect(score.reason).toBe('the record holds no response');
    expect(score.subjects[0].model).toEqual({ state: 'unknown', reason: 'no model reader has rated this subject' });
    expect(score.subjects[0].human).toEqual({ state: 'unknown', reason: 'no human reader has rated this subject' });
  });

  it('labels model ratings Inferred and uncalibrated, and keeps them apart from human ratings', () => {
    const score = scoreRatings(record([
      response('m1', 'model', 4, 5, MODEL_RECALL),
      response('m2', 'model', 2, 3, MODEL_RECALL, { ownerSpecimen: 'agrees', humanPanel: 'not-run' }),
      response('m3', 'model', 5, 3, null),
      response('h1', 'human', 3, 2, HUMAN_RECALL),
    ])) as Json;
    expect(score.state).toBe('measured');
    const [dossier, reference] = score.subjects as Json[];
    expect(dossier!.model).toEqual({
      state: 'measured', epistemic: 'Inferred', responses: 3, sessions: ['m1', 'm2', 'm3'], calibration: 'uncalibrated',
      checks: { ownerSpecimen: { agrees: 1, disagrees: 0, notRun: 2 }, humanPanel: { agrees: 0, disagrees: 0, notRun: 3 } },
      trust: { counts: [0, 1, 0, 1, 1], median: 4, mean: 3.667 },
      clarity: { counts: [0, 0, 2, 0, 1], median: 3, mean: 3.667 },
      recall: { answered: 2, thesis: 1, poles: 0.5, partsOnKey: 0.667 },
    });
    expect(dossier!.human).toEqual({
      state: 'measured', epistemic: 'Observed', responses: 1, sessions: ['h1'], calibration: 'not-applicable',
      checks: { ownerSpecimen: { agrees: 0, disagrees: 0, notRun: 1 }, humanPanel: { agrees: 0, disagrees: 0, notRun: 1 } },
      trust: { counts: [0, 0, 1, 0, 0], median: 3, mean: 3 },
      clarity: { counts: [0, 1, 0, 0, 0], median: 2, mean: 2 },
      recall: { answered: 1, thesis: 0.333, poles: 0.25, partsOnKey: 1 },
    });
    expect(reference!.model.state).toBe('unknown');
  });

  it('calls a model group calibrated only when every response has both checks run', () => {
    const both = { ownerSpecimen: 'agrees', humanPanel: 'disagrees' };
    const score = scoreRatings(record([response('m1', 'model', 4, 4, null, both), response('m2', 'model', 4, 4, null, both)])) as Json;
    expect(score.subjects[0].model.calibration).toBe('calibrated');
    expect(score.subjects[0].model.checks).toEqual({ ownerSpecimen: { agrees: 2, disagrees: 0, notRun: 0 }, humanPanel: { agrees: 0, disagrees: 2, notRun: 0 } });
    expect(score.subjects[0].model.recall).toEqual({ state: 'unknown', reason: 'no model reader answered the recall questions' });
  });

  it('calls a model group uncalibrated while either check is not run on any response', () => {
    const one = { ownerSpecimen: 'agrees', humanPanel: 'not-run' };
    const score = scoreRatings(record([response('m1', 'model', 4, 4, null, one), response('m2', 'model', 4, 4, null, one)])) as Json;
    expect(score.subjects[0].model.calibration).toBe('uncalibrated');
  });

  it('gives parts on the key as null, not zero, when no reader named a part', () => {
    const score = scoreRatings(record([response('m1', 'model', 4, 4, { ...MODEL_RECALL, parts: [] })])) as Json;
    expect(score.subjects[0].model.recall).toEqual({ answered: 1, thesis: 1, poles: 0, partsOnKey: null });
  });

  it('takes the median of an even count as the mean of the middle two', () => {
    const score = scoreRatings(record([response('m1', 'model', 1, 2, null), response('m2', 'model', 4, 2, null)])) as Json;
    expect(score.subjects[0].model.trust).toEqual({ counts: [1, 0, 0, 1, 0], median: 2.5, mean: 2.5 });
  });

  it('is byte-stable over one record', () => {
    const input = record([response('m1', 'model', 4, 5, MODEL_RECALL), response('h1', 'human', 3, 2, HUMAN_RECALL)]);
    expect(JSON.stringify(scoreRatings(copy(input)))).toBe(JSON.stringify(scoreRatings(copy(input))));
  });
});

describe('first-screen record: refusals', () => {
  const valid = record([response('m1', 'model', 4, 5, MODEL_RECALL), response('h1', 'human', 3, 2, HUMAN_RECALL)]);
  const refusals = (mutate: (value: Json) => void): string[] => { const value = copy(valid); mutate(value); return ratingRecordRefusals(value); };

  it('accepts the valid record', () => {
    expect(ratingRecordRefusals(valid)).toEqual([]);
  });

  it('refuses a record that is not this format or protocol, and scores nothing', () => {
    expect(refusals((v) => { v.format = 'polaris-first-screen-ratings/2'; })).toEqual(['format is polaris-first-screen-ratings/1']);
    expect(refusals((v) => { v.protocol = 'other'; })).toEqual(['protocol is polaris-first-screen-protocol/1']);
    expect(refusals((v) => { v.extra = 1; })).toEqual(['the record holds exactly format, protocol, subjects, answerKeys and responses']);
    const score = scoreRatings({ ...copy(valid), format: 'x' }) as Json;
    expect(score).toEqual({ format: 'polaris-first-screen-score/1', state: 'refused', refusals: ['format is polaris-first-screen-ratings/1'] });
  });

  it('names a screenshot only by a SHA-256, and each screenshot once', () => {
    expect(refusals((v) => { v.subjects[0].firstScreen = 'screens/dossier.png'; })).toEqual(["subject 1: firstScreen is the SHA-256 of the screenshot's bytes"]);
    expect(refusals((v) => { v.subjects[0].fullPage = 'B'.repeat(64); })).toEqual(["subject 1: fullPage is null or the SHA-256 of the screenshot's bytes"]);
    expect(refusals((v) => { v.subjects[1].firstScreen = A; })).toEqual([`subject 2: screenshot ${A} is already named by a subject`]);
    expect(refusals((v) => { v.subjects[1].label = 'Syzygy'; })).toEqual(['subject 2 is an object of id, arm, firstScreen, fullPage, answerKey, tokenSet and mechanismVersion']);
  });

  it('refuses an arm, an answer key or a subject it does not know', () => {
    expect(refusals((v) => { v.subjects[0].arm = 'mine'; })).toEqual(['subject 1: arm is one of dossier, plain, reference']);
    expect(refusals((v) => { v.subjects[0].answerKey = 'other'; })).toEqual(['subject 1: answerKey names an answer key']);
    expect(refusals((v) => { v.responses[0].subject = 'other'; })).toEqual(['response 1: subject names a subject']);
    expect(refusals((v) => { v.subjects[1].id = 'dossier-1'; })).toEqual(['subject 2: id dossier-1 is already used']);
  });

  it('refuses an answer key without thesis terms or Poles', () => {
    expect(refusals((v) => { v.answerKeys[0].thesis = []; })).toEqual(['answer key 1: thesis is a non-empty list of terms, each with a letter or digit']);
    expect(refusals((v) => { v.answerKeys[0].poles = []; })).toEqual(['answer key 1: poles is a non-empty list']);
    expect(refusals((v) => { v.answerKeys[0].poles[1].aliases = 'polaris'; })).toEqual(['answer key 1: pole 2 is an object of a name and a list of aliases, each with a letter or digit']);
    expect(refusals((v) => { v.answerKeys[0].poles[1].aliases = ['\u2014']; })).toEqual(['answer key 1: pole 2 is an object of a name and a list of aliases, each with a letter or digit']);
    expect(refusals((v) => { v.answerKeys[0].thesis = ['evidence', '--']; })).toEqual(['answer key 1: thesis is a non-empty list of terms, each with a letter or digit']);
    expect(refusals((v) => { v.answerKeys[0].poles[3].name = 'Daemon'; })).toEqual(['answer key 1: pole 4 repeats the Pole Daemon']);
  });

  it('needs a fresh session per subject', () => {
    expect(refusals((v) => { v.responses[1].session.id = 'm1'; }))
      .toEqual(['response 2: session m1 already rated a subject; each subject needs a fresh session']);
  });

  it('needs a model reader to name its model and a human reader to name none', () => {
    expect(refusals((v) => { v.responses[0].session.model = null; })).toEqual(['response 1: a model reader names its model and a human reader names none']);
    expect(refusals((v) => { v.responses[1].session.model = 'x'; })).toEqual(['response 2: a model reader names its model and a human reader names none']);
  });

  it('holds a rating to the five-point scale and one sentence on one line', () => {
    expect(refusals((v) => { v.responses[0].ratings.trust.score = 0; })).toEqual(['response 1: trust score is an integer from 1 to 5']);
    expect(refusals((v) => { v.responses[0].ratings.clarity.score = 6; })).toEqual(['response 1: clarity score is an integer from 1 to 5']);
    expect(refusals((v) => { v.responses[0].ratings.trust.score = 3.5; })).toEqual(['response 1: trust score is an integer from 1 to 5']);
    expect(refusals((v) => { v.responses[0].ratings.trust.reason = 'One.\nTwo.'; })).toEqual(['response 1: trust reason is one line of at most 300 characters']);
    expect(refusals((v) => { v.responses[0].ratings.trust.reason = 'x'.repeat(301); })).toEqual(['response 1: trust reason is one line of at most 300 characters']);
    expect(refusals((v) => { v.responses[0].ratings.trust.reason = ' '; })).toEqual(['response 1: trust reason is one line of at most 300 characters']);
  });

  it("holds a human reader's recall to ten seconds of the first screen and a model's to a single view", () => {
    expect(refusals((v) => { v.responses[1].recall.exposure.milliseconds = 30000; })).toEqual(["response 2: recall a human reader's exposure is timed at 10000 milliseconds"]);
    expect(refusals((v) => { v.responses[0].recall.exposure = { kind: 'timed', milliseconds: 10000 }; })).toEqual(["response 1: recall a model reader's exposure is a single view"]);
    expect(refusals((v) => { v.responses[0].recall.exposure = { kind: 'timed' }; })).toEqual(["response 1: recall a model reader's exposure is a single view"]);
    expect(refusals((v) => { v.responses[0].recall.parts = 'daemon'; })).toEqual(['response 1: recall parts is a list of text']);
  });

  it('holds both calibration checks to their three states', () => {
    expect(refusals((v) => { v.responses[0].calibration.humanPanel = 'yes'; }))
      .toEqual(['response 1: calibration holds ownerSpecimen and humanPanel, each one of not-run, agrees, disagrees']);
  });
});
