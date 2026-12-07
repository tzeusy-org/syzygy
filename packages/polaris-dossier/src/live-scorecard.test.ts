import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readGrade, readQuestions, readRunFacts, scoreLiveCorpus, shareOf, type Questions } from './live-scorecard.js';
import { guardedPath, readQuestionsFile, scoreFiles } from './live-scorecard-read.js';

// syzygy-3efd.57: the live scorecard over committed fixture run records. Every expected value is a literal.
const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, 'live-scorecard-fixtures');
const QUESTIONS_FILE = path.resolve(HERE, '../../../scripts/dossier_live_scorecard.json');
const QUESTIONS_SHA256 = 'c48232561be257f564a7821c8b94ab4a77132f50e86c502815f2fa9f18bf6b95';
const run = (character: string) => `run-${character.repeat(32)}`;
const recordFile = (character: string) => path.join(FIXTURES, 'runs', run(character), 'record.json');
const gradeFile = (character: string) => path.join(FIXTURES, 'grades', `${run(character)}.json`);
const ALL_RECORDS = ['a', 'b', 'c', 'd', 'e', 'f'].map(recordFile);
const ALL_GRADES = ['a', 'b', 'd', 'f'].map(gradeFile);
const json = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
const createHashHex = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

function questions(): Questions {
  const bytes = fs.readFileSync(QUESTIONS_FILE);
  const read = readQuestions(bytes, JSON.parse(bytes.toString('utf8')));
  if (!read.ok) throw new Error(read.faults.join('; '));
  return read.questions;
}

const unknownLedger = { label: 'Unknown', why: 'step-measures-not-recorded' };
const noUsage = { label: 'Unknown', why: 'session-usage-not-recorded' };

describe('the frozen questions file', () => {
  it('is bound by the digest of its exact bytes, with five corpus entries, five shapes and four questions each', () => {
    const q = questions();
    expect(q.sha256).toBe(QUESTIONS_SHA256);
    expect(createHashHex(fs.readFileSync(QUESTIONS_FILE))).toBe(QUESTIONS_SHA256);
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
      expect(createHashHex(fs.readFileSync(path.resolve(HERE, '../../..', policy.path)))).toBe(policy.sha256);
    }
  });

  it('names each relation to the question file of syzygy-5dhm.21 in both places', () => {
    const own = fs.readFileSync(QUESTIONS_FILE, 'utf8');
    const other = fs.readFileSync(path.resolve(HERE, '../../polaris-generation-core/src/question-file.ts'), 'utf8');
    expect(own.includes('packages/polaris-generation-core/src/question-file.ts')).toBe(true);
    expect(other.includes('scripts/dossier_live_scorecard.json')).toBe(true);
  });

  it('refuses each malformed member by position, never echoing its text', () => {
    const bytes = fs.readFileSync(QUESTIONS_FILE);
    const base = (): Record<string, any> => JSON.parse(bytes.toString('utf8'));
    const faults = (mutate: (doc: Record<string, any>) => void): string[] => {
      const doc = base();
      mutate(doc);
      const read = readQuestions(bytes, doc);
      return read.ok ? [] : read.faults;
    };
    expect(faults((doc) => { doc['format'] = 'other/1'; })).toEqual(['format must be polaris-live-scorecard-questions/1 or polaris-live-scorecard-questions/2']);
    expect(faults((doc) => { doc['version'] = 0; })).toEqual(['version must be a positive integer']);
    expect(faults((doc) => { doc['marks'] = ['answered', 'missed']; })).toEqual(['marks must be exactly answered, partial, missed']);
    expect(faults((doc) => { doc['kinds'] = ['using', 'using']; })).toEqual(['kinds must be a non-empty list of distinct slugs']);
    expect(faults((doc) => { doc['policy']['admitted'] = []; })).toEqual(['policy.admitted must list at least one policy']);
    expect(faults((doc) => { doc['policy']['admitted'][1]['sha256'] = 'x'; })).toEqual(['policy.admitted[1] must carry exactly a path, policyVersion and SHA-256']);
    expect(faults((doc) => { doc['shapes']['library'][2]['kind'] = 'limits'; })).toEqual(['shapes[1][2] must carry exactly an id slug, one of the kinds and its text']);
    expect(faults((doc) => { doc['shapes']['library'][0]['id'] = 'cli-using'; })).toEqual(['shapes[1][0] repeats a question id']);
    expect(faults((doc) => { doc['shapes']['library'] = []; })).toEqual(['shapes[1] has no questions', 'corpus.entries[1] must carry an id, a repository URL, a 40-hex commit and a shape this file defines']);
    expect(faults((doc) => { doc['shapes']['CANARY SECRET text'] = [{ id: 'x-using', kind: 'using', text: 'q' }]; })).toEqual(['shapes key 5 is not a slug']);
    expect(faults((doc) => { doc['corpus']['entries'][3]['shape'] = 'firmware'; })).toEqual(['corpus.entries[3] must carry an id, a repository URL, a 40-hex commit and a shape this file defines']);
    expect(faults((doc) => { doc['corpus']['entries'][4]['commit'] = 'abc'; })).toEqual(['corpus.entries[4] must carry an id, a repository URL, a 40-hex commit and a shape this file defines']);
    expect(faults((doc) => { doc['corpus']['entries'][4]['repository'] = 'https://github.com/BurntSushi/ripgrep'; })).toEqual(['corpus.entries[4] repeats an id or a repository']);
    expect(faults(() => undefined)).toEqual([]);
  });
});

describe('the scorecard over the fixture runs', () => {
  // Built in beforeAll, never at describe time: a throw there would report zero tests and score a mutant as survived.
  let result: ReturnType<typeof scoreFiles>;
  let card: Record<string, any> | undefined;
  beforeAll(() => {
    result = scoreFiles(QUESTIONS_FILE, ALL_RECORDS, ALL_GRADES);
    card = result.ok ? result.scorecard as Record<string, any> : undefined;
  });

  it('scores successor-policy runs at the corpus pin, and lists the others apart with their reasons', () => {
    expect(result.ok).toBe(true);
    // Version 1's scorecard keeps its members and their order (syzygy-9xau changed the code beside it, not this output).
    expect(Object.keys(card!)).toEqual(['format', 'label', 'basis', 'questions', 'supplied', 'runs', 'otherPin', 'notScored', 'gradesUnused', 'entries', 'byKind', 'corpus']);
    expect(card!['format']).toBe('polaris-live-scorecard/1');
    expect(card!['questions']).toEqual({ version: 1, sha256: QUESTIONS_SHA256 });
    expect(card!['supplied']).toEqual({ records: 6, grades: 4 });
    expect(card!['otherPin']).toEqual([{ runId: run('b'), entry: 'L1' }]);
    expect(card!['notScored']).toEqual([
      { runId: run('d'), why: 'policy-not-admitted' },
      { runId: run('e'), why: 'repository-not-in-corpus' },
    ]);
    expect(card!['gradesUnused']).toEqual({ count: 2, runIds: [run('b'), run('d')] });
  });

  it('gives each scored run its ledger figures and reader marks, or Unknown with the reason', () => {
    expect(card!['runs']).toEqual([
      {
        runId: run('a'), entry: 'L1', shape: 'command-line-tool', policyVersion: 'dossier-declared-source/3.0.0',
        elapsedMs: { label: 'Inferred', value: 6500 }, tokens: { label: 'Inferred', value: 24 },
        pairedReviewRounds: { fidelity: { label: 'Inferred', value: 2 }, design: { label: 'Inferred', value: 1 } },
        reader: { state: 'graded', grader: 'model-session', questions: 4, answered: 2, partial: 1, missed: 1 },
      },
      {
        runId: run('c'), entry: 'L2', shape: 'library', policyVersion: 'dossier-declared-source/4.0.0',
        elapsedMs: unknownLedger, tokens: noUsage, pairedReviewRounds: { fidelity: unknownLedger, design: unknownLedger },
        reader: { state: 'unknown', why: 'no-grade-record' },
      },
      {
        runId: run('f'), entry: 'L3', shape: 'front-end-monorepo', policyVersion: 'dossier-declared-source/3.0.0',
        elapsedMs: unknownLedger, tokens: noUsage, pairedReviewRounds: { fidelity: unknownLedger, design: unknownLedger },
        reader: { state: 'unknown', why: 'grade-bound-to-other-questions' },
      },
    ]);
  });

  it('totals per entry, kind and corpus, with no count beside an Unknown share', () => {
    expect(card!['entries']).toEqual([
      { entry: 'L1', shape: 'command-line-tool', scoredRuns: 1, gradedRuns: 1, otherPinRuns: 1, questions: 4, answered: 2, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 } },
      { entry: 'L2', shape: 'library', scoredRuns: 1, gradedRuns: 0, otherPinRuns: 0, answeredShare: { label: 'Unknown', why: 'no-graded-run' } },
      { entry: 'L3', shape: 'front-end-monorepo', scoredRuns: 1, gradedRuns: 0, otherPinRuns: 0, answeredShare: { label: 'Unknown', why: 'no-graded-run' } },
      { entry: 'L4', shape: 'infrastructure-module', scoredRuns: 0, gradedRuns: 0, otherPinRuns: 0, answeredShare: { label: 'Unknown', why: 'no-scored-run' } },
      { entry: 'L5', shape: 'notebooks-and-data', scoredRuns: 0, gradedRuns: 0, otherPinRuns: 0, answeredShare: { label: 'Unknown', why: 'no-scored-run' } },
    ]);
    expect(card!['byKind']).toEqual([
      { kind: 'using', gradedRuns: 1, questions: 1, answered: 1, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
      { kind: 'working', gradedRuns: 1, questions: 1, answered: 1, partial: 0, missed: 0, answeredShare: { label: 'Inferred', value: 1 } },
      { kind: 'when', gradedRuns: 1, questions: 1, answered: 0, partial: 1, missed: 0, answeredShare: { label: 'Inferred', value: 0 } },
      { kind: 'extending', gradedRuns: 1, questions: 1, answered: 0, partial: 0, missed: 1, answeredShare: { label: 'Inferred', value: 0 } },
    ]);
    expect(card!['corpus']).toEqual({
      entries: 5, entriesScored: 3, entriesGraded: 1, scoredRuns: 3, gradedRuns: 1, otherPinRuns: 1,
      questions: 4, answered: 2, partial: 1, missed: 1, answeredShare: { label: 'Inferred', value: 0.5 },
    });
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

  it('reads every entry and kind as Unknown, with no count, when no run is supplied', () => {
    const empty = scoreFiles(QUESTIONS_FILE, [], []);
    const scorecard = empty.ok ? empty.scorecard as Record<string, any> : undefined;
    expect(scorecard!['corpus']).toEqual({
      entries: 5, entriesScored: 0, entriesGraded: 0, scoredRuns: 0, gradedRuns: 0, otherPinRuns: 0, answeredShare: { label: 'Unknown', why: 'no-graded-run' },
    });
    expect(scorecard!['byKind'][0]).toEqual({ kind: 'using', gradedRuns: 0, answeredShare: { label: 'Unknown', why: 'no-graded-question-of-this-kind' } });
    expect(scorecard!['gradesUnused']).toEqual({ count: 0, runIds: [] });
  });
});

describe('refusals of the committed fixtures', () => {
  const refusals = (records: string[], grades: string[]): string[] => {
    const result = scoreFiles(QUESTIONS_FILE, records, grades);
    return result.ok ? [] : result.refusals;
  };

  it('refuses a file that is not a run directory\'s record.json, one in another run\'s directory, or a missing directory', () => {
    expect(refusals([gradeFile('a')], [])).toEqual(['record 1: not-a-record-json']);
    expect(refusals([path.join(FIXTURES, 'runs-mismatch', run('1'), 'record.json')], [])).toEqual(['record 1: run-directory-differs-from-record']);
    expect(refusals([path.join(FIXTURES, 'runs', run('9'), 'record.json')], [])).toEqual(['record 1: directory-unresolvable']);
  });

  it('refuses a run supplied twice, a grade naming no supplied run and a run graded twice, by position alone', () => {
    expect(refusals([recordFile('a'), recordFile('a')], [])).toEqual(['record 2: the same run as record 1']);
    expect(refusals([recordFile('b')], [gradeFile('a')])).toEqual(['grade 1: names no supplied record']);
    expect(refusals([recordFile('a')], [gradeFile('a'), gradeFile('a')])).toEqual(['grade 2: grades the same run as grade 1']);
  });
});

describe('the path guard and the read refusals, over a scratch tree', () => {
  let root = '';
  const grade = () => fs.readFileSync(gradeFile('a'));
  const record = () => fs.readFileSync(recordFile('a'));
  const at = (...parts: string[]) => path.join(root, ...parts);
  const refusals = (questionsFile: string, records: string[], grades: string[]): string[] => {
    const result = scoreFiles(questionsFile, records, grades);
    return result.ok ? [] : result.refusals;
  };

  beforeAll(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'live-scorecard-')));
    fs.mkdirSync(at('run-x.agents', run('a')), { recursive: true });
    fs.mkdirSync(at('run-x.agents', 'sub'), { recursive: true });
    fs.mkdirSync(at('run-y.sessions'), { recursive: true });
    fs.mkdirSync(at('plain', run('a')), { recursive: true });
    fs.mkdirSync(at('d4'), { recursive: true });
    fs.mkdirSync(at('l3'), { recursive: true });
    fs.mkdirSync(at('grades'), { recursive: true });
    fs.writeFileSync(at('run-x.agents', run('a'), 'record.json'), record());
    fs.writeFileSync(at('run-x.agents', 'q.json'), fs.readFileSync(QUESTIONS_FILE));
    fs.writeFileSync(at('run-x.agents', 'g.json'), grade());
    fs.writeFileSync(at('run-y.sessions', 'g.json'), grade());
    fs.writeFileSync(at('plain', run('a'), 'record.json'), record());
    // A directory link into the private directory, and a link followed by `..` that lands in it.
    fs.symlinkSync(at('run-x.agents', run('a')), at('l3', run('a')));
    fs.symlinkSync(at('run-x.agents', 'sub'), at('d4', 'l'));
    // A directory link named for another run, pointing at an ordinary run directory: the real directory names the run.
    fs.mkdirSync(at('l5'), { recursive: true });
    fs.symlinkSync(at('plain', run('a')), at('l5', run('1')));
    // A leaf link, a non-UTF-8 grade, an over-bound grade and an over-bound record.
    fs.symlinkSync(gradeFile('a'), at('grades', 'link.json'));
    fs.writeFileSync(at('grades', 'latin1.json'), Buffer.concat([Buffer.from('{"format":"'), Buffer.from([0xff]), Buffer.from('"}')]));
    fs.writeFileSync(at('grades', 'big.json'), `{"pad":"${'x'.repeat(65_600)}"}`);
    fs.writeFileSync(at('grades', 'broken.json'), '{"format":');
  });
  afterAll(() => { if (root !== '') fs.rmSync(root, { recursive: true, force: true }); });

  it('refuses a path written through a private directory, for records, grades and questions alike', () => {
    expect(refusals(QUESTIONS_FILE, [at('run-x.agents', run('a'), 'record.json')], [])).toEqual(['record 1: path-through-private-directory']);
    expect(refusals(QUESTIONS_FILE, [at('plain', run('a'), 'record.json')], [at('run-x.agents', 'g.json')])).toEqual(['grade 1: path-through-private-directory']);
    expect(refusals(QUESTIONS_FILE, [at('plain', run('a'), 'record.json')], [at('run-y.sessions', 'g.json')])).toEqual(['grade 1: path-through-private-directory']);
    expect(refusals(at('run-x.agents', 'q.json'), [at('plain', run('a'), 'record.json')], [])).toEqual(['questions: path-through-private-directory']);
    expect(readQuestionsFile(at('run-x.agents', 'q.json'))).toEqual({ ok: false, refusals: ['questions: path-through-private-directory'] });
    // Refused as written, before the directory is resolved: this one does not exist.
    expect(refusals(QUESTIONS_FILE, [at('run-z.agents', run('a'), 'record.json')], [])).toEqual(['record 1: path-through-private-directory']);
  });

  it('refuses a directory link into a private directory by its real path', () => {
    expect(() => guardedPath(at('l3', run('a'), 'record.json'))).toThrow('path-through-private-directory');
    expect(refusals(QUESTIONS_FILE, [at('l3', run('a'), 'record.json')], [])).toEqual(['record 1: path-through-private-directory']);
  });

  it('refuses every `..` segment, plain or after a link, before resolving anything (the paths are written raw: path.join would fold them)', () => {
    expect(refusals(QUESTIONS_FILE, [`${at('d4', 'l')}/../${run('a')}/record.json`], [])).toEqual(['record 1: path-has-dot-dot-segment']);
    expect(refusals(QUESTIONS_FILE, [`${FIXTURES}/grades/../runs/${run('a')}/record.json`], [])).toEqual(['record 1: path-has-dot-dot-segment']);
    expect(refusals(QUESTIONS_FILE, [recordFile('a')], [`${FIXTURES}/grades/../grades/${run('a')}.json`])).toEqual(['grade 1: path-has-dot-dot-segment']);
    expect(refusals(`${path.dirname(QUESTIONS_FILE)}/../scripts/dossier_live_scorecard.json`, [], [])).toEqual(['questions: path-has-dot-dot-segment']);
  });

  it('judges a record\'s run directory by its real path, not by the name of a link', () => {
    expect(guardedPath(at('l5', run('1'), 'record.json'))).toBe(at('plain', run('a'), 'record.json'));
    const result = scoreFiles(QUESTIONS_FILE, [at('l5', run('1'), 'record.json')], []);
    expect(result.ok && (result.scorecard as Record<string, any>)['corpus']['scoredRuns']).toBe(1);
  });

  it('reads an ordinary scratch record as the committed one', () => {
    const result = scoreFiles(QUESTIONS_FILE, [at('plain', run('a'), 'record.json')], [gradeFile('a')]);
    expect(result.ok && (result.scorecard as Record<string, any>)['corpus']['answeredShare']).toEqual({ label: 'Inferred', value: 0.5 });
  });

  it('refuses a leaf link, non-UTF-8 bytes, an over-bound file and malformed JSON, each by its own reason', () => {
    const one = (file: string) => refusals(QUESTIONS_FILE, [recordFile('a')], [file]);
    expect(one(at('grades', 'link.json'))).toEqual(['grade 1: not-a-regular-file']);
    expect(one(at('grades', 'latin1.json'))).toEqual(['grade 1: not-strict-utf8']);
    expect(one(at('grades', 'big.json'))).toEqual(['grade 1: over-byte-bound']);
    expect(one(at('grades', 'broken.json'))).toEqual(['grade 1: json-malformed-or-over-bound']);
  });

  it('prints no path in any refusal', () => {
    const all = [
      ...refusals(QUESTIONS_FILE, [at('l3', run('a'), 'record.json')], [at('grades', 'link.json')]),
      ...refusals(at('run-x.agents', 'q.json'), [], []),
    ];
    expect(all.length).toBe(3);
    expect(all.some((line) => line.includes(root) || line.includes('/'))).toBe(false);
  });
});

describe('record and grade forms', () => {
  const record = json(recordFile('a')) as Record<string, any>;
  const grade = json(gradeFile('a')) as Record<string, any>;
  const clone = <T>(value: T): any => JSON.parse(JSON.stringify(value));

  it('places a record by its subject, or names why it cannot', () => {
    const facts = readRunFacts(record);
    expect('runId' in facts ? [facts.runId, facts.repository, facts.commit, facts.policy.policyVersion] : facts)
      .toEqual([run('a'), 'github.com/burntsushi/ripgrep', '4e588dd8b27693797984a71ee62aea1a9013c23b', 'dossier-declared-source/3.0.0']);
    const historical = clone(record);
    historical.format = 'polaris-dossier-execution-record/1';
    expect('runId' in readRunFacts(historical)).toBe(true);
    const future = clone(record);
    future.format = 'polaris-dossier-execution-record/3';
    expect(readRunFacts(future)).toEqual({ unread: run('a'), why: 'record-format-not-read' });
    const cases: [(doc: any) => void, string][] = [
      [(doc) => { delete doc.format; }, 'not-an-execution-record'],
      [(doc) => { doc.runId = 'run-short'; }, 'run-id-malformed'],
      [(doc) => { doc.format = 'polaris-dossier-execution-record/3'; doc.runId = 'run-short'; }, 'run-id-malformed'],
      [(doc) => { delete doc.closedAt; }, 'close-instant-malformed'],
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

  it('lists a record of an unread format as not scored, and its grade as unused, instead of refusing the score', () => {
    const future = clone(record);
    future.format = 'polaris-dossier-execution-record/3';
    const result = scoreLiveCorpus(questions(), [future], [grade]);
    const scorecard = result.ok ? result.scorecard as Record<string, any> : undefined;
    expect(scorecard!['notScored']).toEqual([{ runId: run('a'), why: 'record-format-not-read' }]);
    expect(scorecard!['gradesUnused']).toEqual({ count: 1, runIds: [run('a')] });
    expect(scorecard!['runs']).toEqual([]);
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

  it('lists a run pinned elsewhere apart and leaves it out of every share', () => {
    const elsewhere = clone(record);
    elsewhere.subject.pinnedRevision.commit = '2'.repeat(40);
    const result = scoreLiveCorpus(questions(), [elsewhere], [grade]);
    const scorecard = result.ok ? result.scorecard as Record<string, any> : undefined;
    expect(scorecard!['otherPin']).toEqual([{ runId: run('a'), entry: 'L1' }]);
    expect(scorecard!['runs']).toEqual([]);
    expect(scorecard!['corpus']['answeredShare']).toEqual({ label: 'Unknown', why: 'no-graded-run' });
    expect(scorecard!['byKind'][0]['answeredShare']).toEqual({ label: 'Unknown', why: 'no-graded-question-of-this-kind' });
  });

  it('scores a run only at an admitted policy\'s exact path, version and digest', () => {
    const q = questions();
    const cases: ((doc: any) => void)[] = [
      (doc) => { doc.subject.screeningPolicy.sha256 = '0'.repeat(64); },
      (doc) => { doc.subject.screeningPolicy.policyVersion = 'dossier-declared-source/2.0.0'; },
      (doc) => { doc.subject.screeningPolicy.path = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json'; },
    ];
    for (const mutate of cases) {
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
