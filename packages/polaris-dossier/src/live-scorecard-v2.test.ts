import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { readQuestions, scoreLiveCorpus, type Questions } from './live-scorecard.js';
import { readQuestionsFile, scoreFiles } from './live-scorecard-read.js';

// syzygy-9xau: instrument version 2 of the live scorecard admits the declared-source policies 2.0.0, 3.0.0, 5.0.0 and 6.0.0 and scores
// each apart; version 1 stays frozen and readable. Every expected value is a literal.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'live-scorecard-fixtures');
const V1_FILE = path.resolve(HERE, '../../../scripts/dossier_live_scorecard.json');
const V2_FILE = path.resolve(HERE, '../../../scripts/dossier_live_scorecard-v2.json');
const V1_SHA256 = 'c48232561be257f564a7821c8b94ab4a77132f50e86c502815f2fa9f18bf6b95';
const V2_SHA256 = '6e9b118e419e5ef74e4a3c2b65e0fbb4bc111297baa5d75951d58def8727ca68';
const POLICY = {
  v1: { path: '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v1.json', policyVersion: 'dossier-declared-source/1.0.0', sha256: '516cb1f2dba9ceb3e55166077c0800be6022012406b9b9b5f0df25bcb73aa499' },
  v2: { path: '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json', policyVersion: 'dossier-declared-source/2.0.0', sha256: '8c10531f57d129ad5d402e53d7d9fdc741387f6eaab701bbdb46419181b11967' },
  v3: { path: '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json', policyVersion: 'dossier-declared-source/3.0.0', sha256: '1b9726884376922805fc8ebd973bdb4dc25ff54464264cdb995662806117a16e' },
  v4: { path: '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json', policyVersion: 'dossier-declared-source/4.0.0', sha256: 'd3abcb31c98bfd303c2bf477cc461787cacf26811cb640d925da1de347246da9' },
  v5: { path: '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json', policyVersion: 'dossier-declared-source/5.0.0', sha256: '0f52bfba629662a9d996fb996219c0a56ecca24c2d146a903a5f4509e8d3ad90' },
  v6: { path: '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json', policyVersion: 'dossier-declared-source/6.0.0', sha256: '2a8cf2214fe30a6989ad8cb7e7067f5c64773595e58b0cc63ba5dede31794acb' },
} as const;
const RIPGREP = { url: 'https://github.com/BurntSushi/ripgrep', commit: '4e588dd8b27693797984a71ee62aea1a9013c23b' };
const FLASK = { url: 'https://github.com/pallets/flask', commit: '49943b5a94413a530761350f04e896f76e8d620e' };
const EXCALIDRAW = { url: 'https://github.com/excalidraw/excalidraw', commit: '2c3dcc06ec807e81ab9437eceb1a8f7a3c590743' };
const TERRAFORM = { url: 'https://github.com/terraform-aws-modules/terraform-aws-vpc', commit: '577ad620abe00da27a3a0f1e5acee041959fb3be' };
const run = (character: string) => `run-${character.repeat(32)}`;
const json = (file: string): any => JSON.parse(fs.readFileSync(file, 'utf8'));
const hex = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const clone = <T>(value: T): any => JSON.parse(JSON.stringify(value));

function questionsOf(file: string): Questions {
  const bytes = fs.readFileSync(file);
  const read = readQuestions(bytes, JSON.parse(bytes.toString('utf8')));
  if (!read.ok) throw new Error(read.faults.join('; '));
  return read.questions;
}

const unknownShare = (why: string) => ({ answeredShare: { label: 'Unknown', why } });
const noScoredEntry = (entry: string, shape: string, otherPinRuns = 0) =>
  ({ entry, shape, scoredRuns: 0, gradedRuns: 0, otherPinRuns, ...unknownShare('no-scored-run') });
const noKind = (kind: string) => ({ kind, gradedRuns: 0, ...unknownShare('no-graded-question-of-this-kind') });
const SHAPES = [['L1', 'command-line-tool'], ['L2', 'library'], ['L3', 'front-end-monorepo'], ['L4', 'infrastructure-module'], ['L5', 'notebooks-and-data']] as const;
const KINDS = ['using', 'working', 'when', 'extending'];

describe('instrument version 2', () => {
  it('is bound by the digest of its exact bytes and scores per policy', () => {
    const q = questionsOf(V2_FILE);
    expect(q.sha256).toBe(V2_SHA256);
    expect(hex(fs.readFileSync(V2_FILE))).toBe(V2_SHA256);
    expect(q.version).toBe(2);
    expect(q.partitioned).toBe(true);
    expect(q.admitted.map((policy) => policy.policyVersion)).toEqual([
      'dossier-declared-source/2.0.0', 'dossier-declared-source/3.0.0', 'dossier-declared-source/5.0.0', 'dossier-declared-source/6.0.0',
    ]);
    expect(q.admitted).toEqual([POLICY.v2, POLICY.v3, POLICY.v5, POLICY.v6]);
  });

  it('admits each policy at the digest of its committed bytes', () => {
    for (const policy of questionsOf(V2_FILE).admitted) {
      expect(hex(fs.readFileSync(path.resolve(HERE, '../../..', policy.path)))).toBe(policy.sha256);
    }
  });

  it('leaves version 1 byte-identical, pooled and readable', () => {
    expect(hex(fs.readFileSync(V1_FILE))).toBe(V1_SHA256);
    const q = questionsOf(V1_FILE);
    expect(q.partitioned).toBe(false);
    expect(q.admitted).toEqual([POLICY.v2, POLICY.v3, POLICY.v4]);
  });

  it('keeps version 1\'s protocol, marks, kinds, corpus and questions word for word', () => {
    const one = json(V1_FILE);
    const two = json(V2_FILE);
    for (const member of ['protocol', 'marks', 'kinds', 'kindsBasis', 'corpus', 'shapes']) expect(two[member]).toEqual(one[member]);
    expect(Object.keys(two)).toEqual(['format', 'version', 'bead', 'status', 'protocol', 'policy', 'corpus', 'marks', 'kinds', 'kindsBasis', 'shapes']);
    expect(Object.keys(two.policy)).toEqual(['rule', 'comparability', 'admitted']);
  });

  it('says why policies are kept apart: the decision-record lists and the delivered D11 disclosure', () => {
    const comparability: string = json(V2_FILE).policy.comparability;
    for (const phrase of ['partitioned by policy', 'decision and decisions', 'docs/decisions/', 'a Nygard ADR whose name carries decision or decisions', 'Inferred, not measured',
      'raw clone unscreened', 'delivered raw-read disclosure', 'member for member', 'This tool prints no figure across policies']) {
      expect(comparability.includes(phrase)).toBe(true);
    }
    expect(json(V2_FILE).policy.rule.includes('4.0.0 is one no init wrote')).toBe(true);
    expect(fs.readFileSync(V2_FILE, 'utf8').includes('packages/polaris-generation-core/src/question-file.ts')).toBe(true);
  });

  it('is the script\'s default questions file, with version 1 still named for --questions', () => {
    const script = fs.readFileSync(path.resolve(HERE, '../../../scripts/dossier_live_scorecard.mjs'), 'utf8');
    expect(script.includes("const DEFAULT_QUESTIONS = path.join(ROOT, 'scripts/dossier_live_scorecard-v2.json');")).toBe(true);
    expect(script.includes('scripts/dossier_live_scorecard.json, stays frozen and readable with --questions')).toBe(true);
  });

  it('refuses a version 2 file whose admitted policies repeat a path or a version, or which says nothing of comparability', () => {
    const bytes = fs.readFileSync(V2_FILE);
    const faults = (mutate: (doc: any) => void): string[] => {
      const doc = JSON.parse(bytes.toString('utf8'));
      mutate(doc);
      const read = readQuestions(bytes, doc);
      return read.ok ? [] : read.faults;
    };
    expect(faults(() => undefined)).toEqual([]);
    expect(faults((doc) => { doc.policy.admitted[3].policyVersion = 'dossier-declared-source/5.0.0'; })).toEqual(['policy.admitted[3] repeats a path or a policyVersion']);
    expect(faults((doc) => { doc.policy.admitted[2].path = POLICY.v3.path; })).toEqual(['policy.admitted[2] repeats a path or a policyVersion']);
    expect(faults((doc) => { delete doc.policy.comparability; })).toEqual(['policy.comparability must say why figures are kept apart']);
    expect(faults((doc) => { doc.policy.comparability = ' '; })).toEqual(['policy.comparability must say why figures are kept apart']);
    expect(faults((doc) => { doc.policy.comparability = 'x'.repeat(8193); })).toEqual(['policy.comparability must say why figures are kept apart']);
    expect(faults((doc) => { doc.policy.comparability = 'x'.repeat(8192); })).toEqual([]);
    // Version 1 pools, so neither rule binds it: a repeated version and no comparability text stay readable there.
    const v1 = fs.readFileSync(V1_FILE);
    const doc = JSON.parse(v1.toString('utf8'));
    doc.policy.admitted[2].policyVersion = 'dossier-declared-source/3.0.0';
    expect(readQuestions(v1, doc).ok).toBe(true);
  });
});

describe('a version 2 scorecard', () => {
  const recordA = json(path.join(FIXTURES, 'runs', run('a'), 'record.json'));
  const gradeA = json(path.join(FIXTURES, 'grades', `${run('a')}.json`));
  const record = (id: string, repository: { url: string; commit: string }, policy: { path: string; policyVersion: string; sha256: string }, commit = repository.commit) => {
    const doc = clone(recordA);
    doc.runId = run(id);
    doc.subject.repository.url = repository.url;
    doc.subject.pinnedRevision.commit = commit;
    doc.subject.screeningPolicy.path = policy.path;
    doc.subject.screeningPolicy.policyVersion = policy.policyVersion;
    doc.subject.screeningPolicy.sha256 = policy.sha256;
    return doc;
  };
  const grade = (id: string, marks: Record<string, string>, sha = V2_SHA256) => ({ ...clone(gradeA), runId: run(id), questionsSha256: sha, marks });
  const records = [
    record('1', RIPGREP, POLICY.v3),
    record('2', RIPGREP, POLICY.v6),
    record('3', FLASK, POLICY.v6),
    record('4', EXCALIDRAW, POLICY.v5),
    record('5', RIPGREP, POLICY.v5, '2'.repeat(40)),
    record('6', FLASK, POLICY.v4),
    record('7', TERRAFORM, POLICY.v1),
    record('8', RIPGREP, POLICY.v6),
  ];
  const grades = [
    grade('1', { 'cli-using': 'answered', 'cli-working': 'answered', 'cli-when': 'partial', 'cli-extending': 'missed' }),
    grade('2', { 'cli-using': 'answered', 'cli-working': 'answered', 'cli-when': 'answered', 'cli-extending': 'answered' }),
    grade('3', { 'lib-using': 'answered', 'lib-working': 'missed', 'lib-when': 'answered', 'lib-extending': 'partial' }),
    grade('5', { 'cli-using': 'answered', 'cli-working': 'answered', 'cli-when': 'answered', 'cli-extending': 'answered' }),
    grade('8', { 'cli-using': 'answered', 'cli-working': 'answered', 'cli-when': 'answered', 'cli-extending': 'answered' }, V1_SHA256),
  ];
  // Built in beforeAll, never at describe time: a throw there would report zero tests and score a mutant as survived.
  let card: Record<string, any> | undefined;
  beforeAll(() => {
    const result = scoreLiveCorpus(questionsOf(V2_FILE), records, grades);
    card = result.ok ? result.scorecard as Record<string, any> : undefined;
  });

  it('carries one set of figures per admitted policy and none pooled across them', () => {
    expect(card!['format']).toBe('polaris-live-scorecard/2');
    expect(Object.keys(card!)).toEqual(['format', 'label', 'basis', 'questions', 'supplied', 'runs', 'otherPin', 'notScored', 'gradesUnused', 'partitions']);
    expect(card!['questions']).toEqual({ version: 2, sha256: V2_SHA256 });
    expect(card!['supplied']).toEqual({ records: 8, grades: 5 });
    expect(card!['partitions'].map((partition: any) => partition.policyVersion)).toEqual([
      'dossier-declared-source/2.0.0', 'dossier-declared-source/3.0.0', 'dossier-declared-source/5.0.0', 'dossier-declared-source/6.0.0',
    ]);
  });

  it('lists every run with its policy, and the runs it cannot score apart with their reasons', () => {
    expect(card!['runs'].map((row: any) => [row.runId, row.entry, row.policyVersion, row.reader])).toEqual([
      [run('1'), 'L1', 'dossier-declared-source/3.0.0', { state: 'graded', grader: 'model-session', questions: 4, answered: 2, partial: 1, missed: 1 }],
      [run('2'), 'L1', 'dossier-declared-source/6.0.0', { state: 'graded', grader: 'model-session', questions: 4, answered: 4, partial: 0, missed: 0 }],
      [run('8'), 'L1', 'dossier-declared-source/6.0.0', { state: 'unknown', why: 'grade-bound-to-other-questions' }],
      [run('3'), 'L2', 'dossier-declared-source/6.0.0', { state: 'graded', grader: 'model-session', questions: 4, answered: 2, partial: 1, missed: 1 }],
      [run('4'), 'L3', 'dossier-declared-source/5.0.0', { state: 'unknown', why: 'no-grade-record' }],
    ]);
    expect(card!['otherPin']).toEqual([{ runId: run('5'), entry: 'L1', policyVersion: 'dossier-declared-source/5.0.0' }]);
    expect(card!['notScored']).toEqual([
      { runId: run('6'), why: 'policy-not-admitted' },
      { runId: run('7'), why: 'policy-not-admitted' },
    ]);
    expect(card!['gradesUnused']).toEqual({ count: 1, runIds: [run('5')] });
  });

  it('gives a policy with no run Unknown everywhere, with no count beside it', () => {
    expect(card!['partitions'][0]).toEqual({
      policyVersion: 'dossier-declared-source/2.0.0',
      entries: SHAPES.map(([entry, shape]) => noScoredEntry(entry, shape)),
      byKind: KINDS.map(noKind),
      corpus: { entries: 5, entriesScored: 0, entriesGraded: 0, scoredRuns: 0, gradedRuns: 0, otherPinRuns: 0, ...unknownShare('no-graded-run') },
    });
  });

  it('scores the 3.0.0 run alone in its partition', () => {
    expect(card!['partitions'][1]).toEqual({
      policyVersion: 'dossier-declared-source/3.0.0',
      entries: [
        { entry: 'L1', shape: 'command-line-tool', scoredRuns: 1, gradedRuns: 1, otherPinRuns: 0, questions: 4, answered: 2, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 } },
        noScoredEntry('L2', 'library'), noScoredEntry('L3', 'front-end-monorepo'), noScoredEntry('L4', 'infrastructure-module'), noScoredEntry('L5', 'notebooks-and-data'),
      ],
      byKind: [
        { kind: 'using', gradedRuns: 1, questions: 1, answered: 1, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
        { kind: 'working', gradedRuns: 1, questions: 1, answered: 1, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
        { kind: 'when', gradedRuns: 1, questions: 1, answered: 0, partial: 1, missed: 0, answeredShare: { label: 'Inferred', value: 0 } },
        { kind: 'extending', gradedRuns: 1, questions: 1, answered: 0, partial: 0, missed: 1, answeredShare: { label: 'Inferred', value: 0 } },
      ],
      corpus: { entries: 5, entriesScored: 1, entriesGraded: 1, scoredRuns: 1, gradedRuns: 1, otherPinRuns: 0, questions: 4, answered: 2, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 } },
    });
  });

  it('counts a 5.0.0 run at another pin in its own partition, and an ungraded one as Unknown', () => {
    expect(card!['partitions'][2]).toEqual({
      policyVersion: 'dossier-declared-source/5.0.0',
      entries: [
        noScoredEntry('L1', 'command-line-tool', 1),
        noScoredEntry('L2', 'library'),
        { entry: 'L3', shape: 'front-end-monorepo', scoredRuns: 1, gradedRuns: 0, otherPinRuns: 0, ...unknownShare('no-graded-run') },
        noScoredEntry('L4', 'infrastructure-module'), noScoredEntry('L5', 'notebooks-and-data'),
      ],
      byKind: KINDS.map(noKind),
      corpus: { entries: 5, entriesScored: 1, entriesGraded: 0, scoredRuns: 1, gradedRuns: 0, otherPinRuns: 1, ...unknownShare('no-graded-run') },
    });
  });

  it('pools only the 6.0.0 runs in the 6.0.0 partition', () => {
    expect(card!['partitions'][3]).toEqual({
      policyVersion: 'dossier-declared-source/6.0.0',
      entries: [
        { entry: 'L1', shape: 'command-line-tool', scoredRuns: 2, gradedRuns: 1, otherPinRuns: 0, questions: 4, answered: 4, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
        { entry: 'L2', shape: 'library', scoredRuns: 1, gradedRuns: 1, otherPinRuns: 0, questions: 4, answered: 2, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 } },
        noScoredEntry('L3', 'front-end-monorepo'), noScoredEntry('L4', 'infrastructure-module'), noScoredEntry('L5', 'notebooks-and-data'),
      ],
      byKind: [
        { kind: 'using', gradedRuns: 2, questions: 2, answered: 2, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
        { kind: 'working', gradedRuns: 2, questions: 2, answered: 1, partial: 0, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 } },
        { kind: 'when', gradedRuns: 2, questions: 2, answered: 2, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
        { kind: 'extending', gradedRuns: 2, questions: 2, answered: 1, partial: 1, missed: 0, answeredShare: { label: 'Inferred', value: 0.5 } },
      ],
      corpus: { entries: 5, entriesScored: 2, entriesGraded: 2, scoredRuns: 3, gradedRuns: 2, otherPinRuns: 0, questions: 8, answered: 6, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.75 } },
    });
  });

  it('under version 1 the same runs bound to 5.0.0 and 6.0.0 are not scored, and the 4.0.0 run is', () => {
    const result = scoreLiveCorpus(questionsOf(V1_FILE), records, []);
    const v1 = result.ok ? result.scorecard as Record<string, any> : undefined;
    expect(v1!['format']).toBe('polaris-live-scorecard/1');
    expect(v1!['notScored']).toEqual([
      { runId: run('2'), why: 'policy-not-admitted' },
      { runId: run('3'), why: 'policy-not-admitted' },
      { runId: run('4'), why: 'policy-not-admitted' },
      { runId: run('5'), why: 'policy-not-admitted' },
      { runId: run('7'), why: 'policy-not-admitted' },
      { runId: run('8'), why: 'policy-not-admitted' },
    ]);
    expect(v1!['runs'].map((row: any) => [row.runId, row.policyVersion])).toEqual([[run('1'), 'dossier-declared-source/3.0.0'], [run('6'), 'dossier-declared-source/4.0.0']]);
    expect(v1!['otherPin']).toEqual([]);
  });

  it('gives the same scorecard whatever order the records and grades are supplied in', () => {
    const reversed = scoreLiveCorpus(questionsOf(V2_FILE), [...records].reverse(), [...grades].reverse());
    expect(reversed.ok && reversed.scorecard).toEqual(card);
  });
});

describe('the committed fixtures under version 2', () => {
  it('reads version 2 from its file, and grades written against version 1 score nothing under it', () => {
    const read = readQuestionsFile(V2_FILE);
    expect(read.ok && [read.questions.version, read.questions.sha256]).toEqual([2, V2_SHA256]);
    const result = scoreFiles(V2_FILE, ['a', 'b', 'c', 'd', 'e', 'f'].map((c) => path.join(FIXTURES, 'runs', run(c), 'record.json')),
      ['a', 'b', 'd', 'f'].map((c) => path.join(FIXTURES, 'grades', `${run(c)}.json`)));
    const scorecard = result.ok ? result.scorecard as Record<string, any> : undefined;
    expect(scorecard!['format']).toBe('polaris-live-scorecard/2');
    expect(scorecard!['runs'].map((row: any) => [row.runId, row.entry, row.policyVersion, row.reader])).toEqual([
      [run('a'), 'L1', 'dossier-declared-source/3.0.0', { state: 'unknown', why: 'grade-bound-to-other-questions' }],
      [run('f'), 'L3', 'dossier-declared-source/3.0.0', { state: 'unknown', why: 'grade-bound-to-other-questions' }],
    ]);
    expect(scorecard!['otherPin']).toEqual([{ runId: run('b'), entry: 'L1', policyVersion: 'dossier-declared-source/2.0.0' }]);
    expect(scorecard!['notScored']).toEqual([
      { runId: run('c'), why: 'policy-not-admitted' },
      { runId: run('d'), why: 'policy-not-admitted' },
      { runId: run('e'), why: 'repository-not-in-corpus' },
    ]);
    expect(scorecard!['partitions'].map((partition: any) => [partition.policyVersion, partition.corpus])).toEqual([
      ['dossier-declared-source/2.0.0', { entries: 5, entriesScored: 0, entriesGraded: 0, scoredRuns: 0, gradedRuns: 0, otherPinRuns: 1, ...unknownShare('no-graded-run') }],
      ['dossier-declared-source/3.0.0', { entries: 5, entriesScored: 2, entriesGraded: 0, scoredRuns: 2, gradedRuns: 0, otherPinRuns: 0, ...unknownShare('no-graded-run') }],
      ['dossier-declared-source/5.0.0', { entries: 5, entriesScored: 0, entriesGraded: 0, scoredRuns: 0, gradedRuns: 0, otherPinRuns: 0, ...unknownShare('no-graded-run') }],
      ['dossier-declared-source/6.0.0', { entries: 5, entriesScored: 0, entriesGraded: 0, scoredRuns: 0, gradedRuns: 0, otherPinRuns: 0, ...unknownShare('no-graded-run') }],
    ]);
  });
});
