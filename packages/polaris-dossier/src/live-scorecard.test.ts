import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readGrade, readQuestions, readRunFacts, scoreLiveCorpus, shareOf, type Questions } from './live-scorecard.js';
import { scoreFiles } from './live-scorecard-read.js';

// syzygy-3efd.57: the live scorecard over committed fixture run records. Every expected value is a literal.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'live-scorecard-fixtures');
const QUESTIONS_FILE = path.resolve(HERE, '../../../scripts/dossier_live_scorecard.json');
const QUESTIONS_SHA256 = 'd70f348f31fa9d80816185e0bee18b59ad27e38a43033233f03fad2327bd10a3';
const run = (character: string) => `run-${character.repeat(32)}`;
const recordFile = (character: string) => path.join(FIXTURES, 'runs', run(character), 'record.json');
const gradeFile = (character: string) => path.join(FIXTURES, 'grades', `${run(character)}.json`);
const ALL_RECORDS = ['a', 'b', 'c', 'd', 'e', 'f'].map(recordFile);
const ALL_GRADES = ['a', 'b', 'f'].map(gradeFile);
const json = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));

function questions(): Questions {
  const bytes = fs.readFileSync(QUESTIONS_FILE);
  const read = readQuestions(bytes, JSON.parse(bytes.toString('utf8')));
  if (!read.ok) throw new Error(read.faults.join('; '));
  return read.questions;
}

const unknownLedger = { label: 'Unknown', why: 'step-measures-not-recorded' };

describe('the frozen questions file', () => {
  it('is bound by the digest of its exact bytes, with five corpus entries, five shapes and four questions each', () => {
    const q = questions();
    expect(q.sha256).toBe(QUESTIONS_SHA256);
    expect(q.version).toBe(1);
    expect(q.kinds).toEqual(['using', 'working', 'when', 'extending']);
    expect(q.corpus.map((entry) => [entry.id, entry.repository, entry.shape])).toEqual([
      ['L1', 'github.com/burntsushi/ripgrep', 'command-line-tool'],
      ['L2', 'github.com/pallets/flask', 'library'],
      ['L3', 'github.com/excalidraw/excalidraw', 'front-end-monorepo'],
      ['L4', 'github.com/terraform-aws-modules/terraform-aws-vpc', 'infrastructure-module'],
      ['L5', 'github.com/ageron/handson-ml3', 'notebooks-and-data'],
    ]);
    expect([...q.shapes].map(([shape, list]) => [shape, list.length, list.map((question) => question.kind).join(',')])).toEqual([
      ['command-line-tool', 4, 'using,working,when,extending'],
      ['library', 4, 'using,working,when,extending'],
      ['front-end-monorepo', 4, 'using,working,when,extending'],
      ['infrastructure-module', 4, 'using,working,when,extending'],
      ['notebooks-and-data', 4, 'using,working,when,extending'],
    ]);
    expect(q.admitted.map((policy) => policy.policyVersion)).toEqual(['dossier-declared-source/2.0.0', 'dossier-declared-source/3.0.0', 'dossier-declared-source/4.0.0']);
  });

  it('admits each successor policy at the digest of its committed bytes', () => {
    for (const policy of questions().admitted) {
      const bytes = fs.readFileSync(path.resolve(HERE, '../../..', policy.path));
      expect(createHashHex(bytes)).toBe(policy.sha256);
    }
  });

  it('refuses each malformed member by name', () => {
    const bytes = fs.readFileSync(QUESTIONS_FILE);
    const base = (): Record<string, any> => JSON.parse(bytes.toString('utf8'));
    const faults = (mutate: (doc: Record<string, any>) => void): string[] => {
      const doc = base();
      mutate(doc);
      const read = readQuestions(bytes, doc);
      return read.ok ? [] : read.faults;
    };
    expect(faults((doc) => { doc['format'] = 'other/1'; })).toEqual(['format must be polaris-live-scorecard-questions/1']);
    expect(faults((doc) => { doc['version'] = 0; })).toEqual(['version must be a positive integer']);
    expect(faults((doc) => { doc['marks'] = ['answered', 'missed']; })).toEqual(['marks must be exactly answered, partial, missed']);
    expect(faults((doc) => { doc['kinds'] = ['using', 'using']; })).toEqual(['kinds must be a non-empty list of distinct slugs']);
    expect(faults((doc) => { doc['policy']['admitted'] = []; })).toEqual(['policy.admitted must list at least one policy']);
    expect(faults((doc) => { doc['policy']['admitted'][1]['sha256'] = 'x'; })).toEqual(['policy.admitted[1] must carry exactly a path, policyVersion and SHA-256']);
    expect(faults((doc) => { doc['shapes']['library'][2]['kind'] = 'limits'; })).toEqual(['shapes.library[2] must carry exactly an id slug, one of the kinds and its text']);
    expect(faults((doc) => { doc['shapes']['library'][0]['id'] = 'cli-using'; })).toEqual(['question id cli-using appears twice']);
    expect(faults((doc) => { doc['shapes']['library'] = []; })).toEqual(['shape library has no questions', 'corpus.entries[1] must carry an id, a repository URL, a 40-hex commit and a shape this file defines']);
    expect(faults((doc) => { doc['corpus']['entries'][3]['shape'] = 'firmware'; })).toEqual(['corpus.entries[3] must carry an id, a repository URL, a 40-hex commit and a shape this file defines']);
    expect(faults((doc) => { doc['corpus']['entries'][4]['commit'] = 'abc'; })).toEqual(['corpus.entries[4] must carry an id, a repository URL, a 40-hex commit and a shape this file defines']);
    expect(faults((doc) => { doc['corpus']['entries'][4]['repository'] = 'https://github.com/BurntSushi/ripgrep'; })).toEqual(['corpus.entries[4] repeats an id or a repository']);
    expect(faults(() => undefined)).toEqual([]);
  });
});

describe('the scorecard over the fixture runs', () => {
  const result = scoreFiles(QUESTIONS_FILE, ALL_RECORDS, ALL_GRADES);
  const card = result.ok ? result.scorecard as Record<string, any> : undefined;

  it('scores successor-policy corpus runs and lists the others as not scored', () => {
    expect(result.ok).toBe(true);
    expect(card!['format']).toBe('polaris-live-scorecard/1');
    expect(card!['questions']).toEqual({ version: 1, sha256: QUESTIONS_SHA256 });
    expect(card!['supplied']).toEqual({ records: 6, grades: 3 });
    expect(card!['notScored']).toEqual([
      { runId: run('d'), why: 'policy-not-admitted' },
      { runId: run('e'), why: 'repository-not-in-corpus' },
    ]);
  });

  it('gives each scored run its ledger figures and reader marks, or Unknown with the reason', () => {
    expect(card!['runs']).toEqual([
      {
        runId: run('a'), entry: 'L1', shape: 'command-line-tool', pinMatchesCorpus: true, policyVersion: 'dossier-declared-source/3.0.0',
        elapsedMs: { label: 'Inferred', value: 6500 }, tokens: { label: 'Inferred', value: 24 },
        pairedReviewRounds: { fidelity: { label: 'Inferred', value: 2 }, design: { label: 'Inferred', value: 1 } },
        reader: { state: 'graded', grader: 'model-session', questions: 4, answered: 2, partial: 1, missed: 1 },
      },
      {
        runId: run('b'), entry: 'L1', shape: 'command-line-tool', pinMatchesCorpus: false, policyVersion: 'dossier-declared-source/2.0.0',
        elapsedMs: unknownLedger, tokens: { label: 'Unknown', why: 'session-usage-not-recorded' },
        pairedReviewRounds: { fidelity: unknownLedger, design: unknownLedger },
        reader: { state: 'graded', grader: 'person', questions: 4, answered: 4, partial: 0, missed: 0 },
      },
      {
        runId: run('c'), entry: 'L2', shape: 'library', pinMatchesCorpus: true, policyVersion: 'dossier-declared-source/4.0.0',
        elapsedMs: unknownLedger, tokens: { label: 'Unknown', why: 'session-usage-not-recorded' },
        pairedReviewRounds: { fidelity: unknownLedger, design: unknownLedger },
        reader: { state: 'unknown', why: 'no-grade-record' },
      },
      {
        runId: run('f'), entry: 'L3', shape: 'front-end-monorepo', pinMatchesCorpus: true, policyVersion: 'dossier-declared-source/3.0.0',
        elapsedMs: unknownLedger, tokens: { label: 'Unknown', why: 'session-usage-not-recorded' },
        pairedReviewRounds: { fidelity: unknownLedger, design: unknownLedger },
        reader: { state: 'unknown', why: 'grade-bound-to-other-questions' },
      },
    ]);
  });

  it('totals per entry, kind and corpus, and never reads an unrun or ungraded entry as zero', () => {
    expect(card!['entries']).toEqual([
      { entry: 'L1', shape: 'command-line-tool', scoredRuns: 2, gradedRuns: 2, pinMatchingRuns: 1, questions: 8, answered: 6, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.75 } },
      { entry: 'L2', shape: 'library', scoredRuns: 1, gradedRuns: 0, pinMatchingRuns: 1, questions: 0, answered: 0, partial: 0, missed: 0, answeredShare: { label: 'Unknown', why: 'no-graded-run' } },
      { entry: 'L3', shape: 'front-end-monorepo', scoredRuns: 1, gradedRuns: 0, pinMatchingRuns: 1, questions: 0, answered: 0, partial: 0, missed: 0, answeredShare: { label: 'Unknown', why: 'no-graded-run' } },
      { entry: 'L4', shape: 'infrastructure-module', scoredRuns: 0, gradedRuns: 0, pinMatchingRuns: 0, questions: 0, answered: 0, partial: 0, missed: 0, answeredShare: { label: 'Unknown', why: 'no-scored-run' } },
      { entry: 'L5', shape: 'notebooks-and-data', scoredRuns: 0, gradedRuns: 0, pinMatchingRuns: 0, questions: 0, answered: 0, partial: 0, missed: 0, answeredShare: { label: 'Unknown', why: 'no-scored-run' } },
    ]);
    expect(card!['byKind']).toEqual([
      { kind: 'using', questions: 2, answered: 2, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
      { kind: 'working', questions: 2, answered: 2, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
      { kind: 'when', questions: 2, answered: 1, partial: 1, missed: 0, answeredShare: { label: 'Inferred', value: 0.5 } },
      { kind: 'extending', questions: 2, answered: 1, partial: 0, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 } },
    ]);
    expect(card!['corpus']).toEqual({ entries: 5, entriesScored: 3, entriesGraded: 1, questions: 8, answered: 6, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.75 } });
  });

  it('writes no record text: no clone path, reported command or question text reaches the output', () => {
    const out = JSON.stringify(card);
    expect(out.includes('CANARY-CLONE-PATH')).toBe(false);
    expect(out.includes('CANARY-COMMAND-TEXT')).toBe(false);
    expect(out.includes('What command do I type')).toBe(false);
    expect(out.includes('github.com')).toBe(false);
  });

  it('gives the same scorecard whatever order the records and grades are supplied in', () => {
    const reversed = scoreFiles(QUESTIONS_FILE, [...ALL_RECORDS].reverse(), [...ALL_GRADES].reverse());
    expect(reversed.ok && reversed.scorecard).toEqual(card);
  });

  it('reads every entry as Unknown when no run is supplied', () => {
    const empty = scoreFiles(QUESTIONS_FILE, [], []);
    expect(empty.ok && (empty.scorecard as Record<string, any>)['corpus']).toEqual({
      entries: 5, entriesScored: 0, entriesGraded: 0, questions: 0, answered: 0, partial: 0, missed: 0, answeredShare: { label: 'Unknown', why: 'no-graded-run' },
    });
  });
});

describe('refusals', () => {
  const refusals = (records: string[], grades: string[]): string[] => {
    const result = scoreFiles(QUESTIONS_FILE, records, grades);
    return result.ok ? [] : result.refusals;
  };

  it('refuses a path through a private session directory before opening it', () => {
    expect(refusals([path.join(FIXTURES, 'run-aaaa.agents', 'record.json')], [])).toEqual(['record 1: path-through-private-directory']);
    expect(refusals([path.join(FIXTURES, 'x', 'run-aaaa.sessions', run('a'), 'record.json')], [])).toEqual(['record 1: path-through-private-directory']);
  });

  it('refuses a file that is not a run directory\'s record.json, or one in another run\'s directory', () => {
    expect(refusals([gradeFile('a')], [])).toEqual(['record 1: not-a-record-json']);
    expect(refusals([path.join(FIXTURES, 'runs-mismatch', run('1'), 'record.json')], [])).toEqual(['record 1: run-directory-differs-from-record']);
    expect(refusals([path.join(FIXTURES, 'runs', run('9'), 'record.json')], [])).toEqual(['record 1: Error']);
  });

  it('refuses a run supplied twice, a grade naming no supplied run and a run graded twice', () => {
    expect(refusals([recordFile('a'), recordFile('a')], [])).toEqual([`record 2: ${run('a')} is supplied twice`]);
    expect(refusals([recordFile('b')], [gradeFile('a')])).toEqual([`grade 1: ${run('a')} names no supplied record`]);
    expect(refusals([recordFile('a')], [gradeFile('a'), gradeFile('a')])).toEqual([`grade 2: ${run('a')} is graded twice`]);
  });
});

describe('record and grade forms', () => {
  const record = json(recordFile('a')) as Record<string, any>;
  const grade = json(gradeFile('a')) as Record<string, any>;
  const clone = <T>(value: T): any => JSON.parse(JSON.stringify(value));

  it('places a record by its subject, or names why it cannot', () => {
    const facts = readRunFacts(record);
    expect('fault' in facts ? facts : [facts.runId, facts.repository, facts.commit, facts.policy.policyVersion])
      .toEqual([run('a'), 'github.com/burntsushi/ripgrep', '4e588dd8b27693797984a71ee62aea1a9013c23b', 'dossier-declared-source/3.0.0']);
    const historical = clone(record);
    historical.format = 'polaris-dossier-execution-record/1';
    expect('fault' in readRunFacts(historical)).toBe(false);
    const cases: [(doc: any) => void, string][] = [
      [(doc) => { doc.format = 'polaris-dossier-execution-record/3'; }, 'not-an-execution-record'],
      [(doc) => { doc.runId = 'run-short'; }, 'run-id-or-close-instant-malformed'],
      [(doc) => { delete doc.closedAt; }, 'run-id-or-close-instant-malformed'],
      [(doc) => { delete doc.subject; }, 'subject-unreadable'],
      [(doc) => { doc.subject.repository.url = 'not a url'; }, 'subject-unreadable'],
      [(doc) => { doc.subject.pinnedRevision.commit = 'abc'; }, 'subject-unreadable'],
      [(doc) => { delete doc.subject.screeningPolicy.sha256; }, 'subject-unreadable'],
    ];
    for (const [mutate, fault] of cases) {
      const doc = clone(record);
      mutate(doc);
      expect(readRunFacts(doc)).toEqual({ fault });
    }
  });

  it('reads a grade as marks only, refusing any other member or value', () => {
    const read = readGrade(grade);
    expect('fault' in read ? read : [read.runId, read.grader, [...read.marks]]).toEqual([run('a'), 'model-session', [
      ['cli-using', 'answered'], ['cli-working', 'answered'], ['cli-when', 'partial'], ['cli-extending', 'missed'],
    ]]);
    const cases: [(doc: any) => void, string][] = [
      [(doc) => { doc.format = 'other'; }, 'not-a-grade-record'],
      [(doc) => { doc.answers = 'free text'; }, 'grade-members'],
      [(doc) => { doc.runId = 'run-1'; }, 'grade-run-id'],
      [(doc) => { doc.questionsSha256 = 'abc'; }, 'grade-questions-digest'],
      [(doc) => { doc.grader.kind = 'committee'; }, 'grade-grader'],
      [(doc) => { doc.grader.session = 'has space'; }, 'grade-grader'],
      [(doc) => { doc.grader.note = 'x'; }, 'grade-grader'],
      [(doc) => { doc.marks = {}; }, 'grade-marks'],
      [(doc) => { doc.marks['cli-using'] = 'mostly'; }, 'grade-marks'],
      [(doc) => { doc.marks['Cli Using'] = 'answered'; }, 'grade-marks'],
    ];
    for (const [mutate, fault] of cases) {
      const doc = clone(grade);
      mutate(doc);
      expect(readGrade(doc)).toEqual({ fault });
    }
  });

  it('reads a grade whose questions differ from the run\'s shape as Unknown, never a partial score', () => {
    const q = questions();
    const fewer = clone(grade);
    delete fewer.marks['cli-extending'];
    const other = clone(grade);
    delete other.marks['cli-extending'];
    other.marks['lib-using'] = 'answered';
    const extra = clone(grade);
    extra.marks['lib-using'] = 'answered';
    for (const doc of [fewer, other, extra]) {
      const result = scoreLiveCorpus(q, [record], [doc]);
      expect(result.ok && (result.scorecard as Record<string, any>)['runs'][0]['reader']).toEqual({ state: 'unknown', why: 'grade-marks-differ-from-shape-questions' });
    }
  });

  it('orders runs by corpus entry first, then by run id', () => {
    const flask = clone(json(recordFile('c')));
    flask.runId = run('0');
    const result = scoreLiveCorpus(questions(), [flask, record], []);
    expect(result.ok && (result.scorecard as Record<string, any>)['runs'].map((row: any) => [row.entry, row.runId]))
      .toEqual([['L1', run('a')], ['L2', run('0')]]);
  });

  it('scores a run only at an admitted policy\'s exact path, version and digest', () => {
    const q = questions();
    const cases: [(doc: any) => void][] = [
      [(doc) => { doc.subject.screeningPolicy.sha256 = '0'.repeat(64); }],
      [(doc) => { doc.subject.screeningPolicy.policyVersion = 'dossier-declared-source/2.0.0'; }],
      [(doc) => { doc.subject.screeningPolicy.path = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json'; }],
    ];
    for (const [mutate] of cases) {
      const doc = clone(record);
      mutate(doc);
      const result = scoreLiveCorpus(q, [doc], []);
      expect(result.ok && (result.scorecard as Record<string, any>)['notScored']).toEqual([{ runId: run('a'), why: 'policy-not-admitted' }]);
    }
  });

  it('rounds a share to four places and never calls an empty tally zero', () => {
    expect(shareOf({ questions: 3, answered: 1, partial: 1, missed: 1 }, 'x')).toEqual({ label: 'Inferred', value: 0.3333 });
    expect(shareOf({ questions: 3, answered: 2, partial: 0, missed: 1 }, 'x')).toEqual({ label: 'Inferred', value: 0.6667 });
    expect(shareOf({ questions: 4, answered: 0, partial: 4, missed: 0 }, 'x')).toEqual({ label: 'Inferred', value: 0 });
    expect(shareOf({ questions: 0, answered: 0, partial: 0, missed: 0 }, 'why')).toEqual({ label: 'Unknown', why: 'why' });
  });
});

function createHashHex(bytes: Buffer): string {
  // An independent digest, not the module's own `sha256`.
  return createHash('sha256').update(bytes).digest('hex');
}
