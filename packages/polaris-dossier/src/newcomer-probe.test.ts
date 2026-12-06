import { describe, expect, it } from 'vitest';
import { NEWCOMER_STATUS_ID, QUESTION_FILE_SHA256, reviewPageOnly } from '@syzygy/polaris-generation-core/live';
import {
  NEWCOMER_ANSWERS_SCHEMA, answersOfRecord, buildNewcomerPacket, newcomerAnswerItems, newcomerBlocking, newcomerQuestions, newcomerStatusItem,
  validateNewcomerAnswers, type NewcomerProbeState,
} from './newcomer-probe.js';

// syzygy-fnry.7, REQ-polaris-generation-035 version 2.82: the newcomer reader probe's pure parts. Pages are literals written here; the
// stand-in run goes through the ordinary steps in newcomer-probe-run.test.ts.

const OPEN = '<aside class="review-status" data-review-status-region="review-status" aria-label="Review status">';
const page = (body: string, region = `${OPEN}<ul><li>Fidelity review: none counts.</li></ul></aside>`): string =>
  `<!doctype html><html><body><main>${body}${region}</main></body></html>`;
const machine = (reviewStatus: unknown): string => `${JSON.stringify({ format: 'polaris-dossier-local-machine-view/1', title: 'Kestrel', reviewStatus, pages: ['index.html'] }, null, 2)}\n`;
const site = (region?: string, overview = 'Kestrel moves files.'): Map<string, string> => new Map([
  ['index.html', page(`<section id="overview"><p>${overview}</p></section><section id="limits"><p>No Windows.</p></section>`, region)],
  ['sources/a.html', page('<section id="source-a"><p>A.</p></section>', region)],
  ...['understanding.html', 'discovery.html', 'clarifications.html', 'executions.html', 'review.html', 'how-this-dossier-was-made.html', 'appendix.html', 'size-report.html']
    .map((name): [string, string] => [name, page(`<section id="account"><p>The author's account in ${name}.</p></section>`, region)]),
  ['dossier.json', '{"pages":[]}\n'],
  ['machine.json', machine([{ id: 'review-status/design', text: 'none' }])],
]);
const input = (files: ReadonlyMap<string, string>) => ({ run: '/state/run-x', runId: 'run-x', pinnedRevision: 'a'.repeat(40), files });
const built = (files = site()) => {
  const out = buildNewcomerPacket(input(files));
  if (!out.ok) throw new Error(`packet refused: ${out.reason}`);
  return out;
};
const IDS = ['purpose', 'beneficiary', 'central-thesis', 'important-capabilities', 'architectural-choice', 'limit', 'uncertainty'];
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const answered = (questionId: string): Doc => ({ questionId, kind: 'answered', text: `About ${questionId}.`, citations: [{ page: 'index.html', sectionId: 'overview' }], attemptedPaths: ['index.html'] });
const answers = (packetSha256: string, edit: (list: Doc[]) => Doc[] = (list) => list): Doc => ({
  schema: NEWCOMER_ANSWERS_SCHEMA, packetSha256, sessionId: 'newcomer-1', answers: edit(IDS.map(answered)),
});
const kinds = (problems: readonly { kind: string; at: string }[]): string[] => problems.map((problem) => `${problem.kind} ${problem.at}`);

describe('the newcomer packet', () => {
  it('holds the reading pages outside the region and the seven questions, and none of the run\'s account and report pages', () => {
    const one = built();
    expect(one.pages).toEqual(['index.html', 'sources/a.html']);
    const packet = JSON.parse(one.bytes);
    expect(packet).toMatchObject({ format: 'polaris-dossier-newcomer-packet/2', kind: 'newcomer', runId: 'run-x', pinnedRevision: 'a'.repeat(40), questionFile: { sha256: QUESTION_FILE_SHA256 } });
    expect(packet.files.map((file: { path: string }) => file.path)).toEqual(['index.html', 'sources/a.html']);
    expect(one.bytes).not.toContain('Fidelity review: none counts.');
    expect(one.bytes).not.toContain('polaris-dossier-local-machine-view/1');
    expect(one.bytes).not.toContain('The author\'s account in');
    expect(packet.questions.map((question: { id: string }) => question.id)).toEqual(IDS);
    for (const question of packet.questions) expect(question.text).toMatch(/\?$|\.$/u);
    expect([...one.sections.get('index.html')!]).toEqual(['overview', 'limits']);
  });

  it('is the same for two renders that differ only in the region, and changes with any page outside it', () => {
    expect(built(site(`${OPEN}<ul><li>one counts, at length</li></ul></aside>`)).sha256).toBe(built().sha256);
    expect(built(site(undefined, 'Kestrel moves folders.')).sha256).not.toBe(built().sha256);
    // A file that is not a page is not in the packet, so it does not move it.
    const other = site(); other.set('dossier.json', '{"pages":[1]}\n');
    expect(built(other).sha256).toBe(built().sha256);
  });

  it('refuses a page without its region', () => {
    const files = site(); files.set('index.html', page('<section id="overview"></section>', ''));
    expect(buildNewcomerPacket(input(files)).ok).toBe(false);
  });

  it('asks every question of the question file, in its order, each as a whole question', () => {
    expect(newcomerQuestions().map((question) => question.id)).toEqual(IDS);
  });
});

describe('validateNewcomerAnswers', () => {
  const one = built();
  const SEEN = new Map([['authoring-session-1', 'the authoring session'], ['inventory-session-1', 'the inventory session'], ['fidelity-session-1', 'a fidelity review session'], ['design-session-1', 'a rendered-design review session']]);
  const check = (doc: Doc) => kinds(validateNewcomerAnswers(doc, one, SEEN));

  it('admits seven answers, each citing a section of a packet page, and a "cannot answer" with its reason', () => {
    expect(check(answers(one.sha256))).toEqual([]);
    expect(check(answers(one.sha256, (list) => [...list.slice(0, 6), { questionId: 'uncertainty', kind: 'cannot-answer', reason: 'The pages state none.', attemptedPaths: ['index.html', 'sources/a.html'] }]))).toEqual([]);
  });

  it('refuses answers bound to another packet, or declaring a session that has seen the project', () => {
    expect(check(answers('b'.repeat(64)))).toEqual(['stale-packet $.packetSha256']);
    for (const [id, role] of SEEN) {
      const problems = validateNewcomerAnswers({ ...answers(one.sha256), sessionId: id }, one, SEEN);
      expect(kinds(problems)).toEqual(['session-identity $.sessionId']);
      expect(problems[0]!.detail).toContain(role);
    }
  });

  it('names each question with no answer, and each question answered twice', () => {
    expect(check(answers(one.sha256, (list) => list.slice(1)))).toEqual(['answer-incomplete $.answers']);
    expect(check(answers(one.sha256, (list) => [...list, answered('limit')]))).toEqual(['duplicate-entry $.answers[7].questionId']);
  });

  it('refuses a location that is not a section of a packet page, and an attempted path that is not a page', () => {
    const cite = (citation: Doc) => answers(one.sha256, (list) => [{ ...list[0], citations: [citation] }, ...list.slice(1)]);
    expect(check(cite({ page: 'machine.json', sectionId: 'overview' }))).toEqual(['unresolved-reference $.answers[0].citations[0].page']);
    expect(check(cite({ page: 'index.html', sectionId: 'source-a' }))).toEqual(['unresolved-reference $.answers[0].citations[0].sectionId']);
    expect(check(cite({ page: 'index.html' }))).toEqual(['schema $.answers[0].citations[0]']);
    expect(check(answers(one.sha256, (list) => [{ ...list[0], attemptedPaths: ['README.md'] }, ...list.slice(1)]))).toEqual(['unresolved-reference $.answers[0].attemptedPaths[0]']);
  });

  it('refuses an answer with no location, blank text, an unknown question or kind, and an extra member', () => {
    const first = (edit: Doc) => answers(one.sha256, (list) => [{ ...list[0], ...edit }, ...list.slice(1)]);
    expect(check(first({ citations: [] }))).toEqual(['schema $.answers[0].citations']);
    expect(check(first({ text: '   ' }))).toEqual(['schema $.answers[0].text']);
    expect(check(first({ extra: 1 }))).toEqual(['schema $.answers[0]']);
    expect(check(first({ kind: 'guessed' }))).toEqual(['schema $.answers[0].kind']);
    expect(check(first({ questionId: 'audience' }))).toEqual(['schema $.answers[0].questionId', 'answer-incomplete $.answers']);
    expect(check({ ...answers(one.sha256), grade: 'A' })).toEqual(['schema $']);
    expect(check({ ...answers(one.sha256), schema: 'x' })).toEqual(['schema $.schema']);
  });

  it('never blocks', () => {
    expect(newcomerBlocking()).toBe(false);
  });
});

describe('the probe in the review-status region', () => {
  const one = built();
  const counted = (doc: Doc): NewcomerProbeState => ({ counts: true, number: 1, session: 1, packetSha256: one.sha256, answers: answersOfRecord(doc), depthMarked: true });
  const shown = (text: string): string => text;

  it('keeps an answer Inferred with its locations, a question not answered Unknown with the reader\'s reason, and every grade Unknown', () => {
    const doc = answers(one.sha256, (list) => [...list.slice(0, 6), { questionId: 'uncertainty', kind: 'cannot-answer', reason: 'The pages state none.', attemptedPaths: ['index.html'] }]);
    const record = answersOfRecord(doc);
    expect(record.map((answer) => answer.answer.label)).toEqual(['Inferred', 'Inferred', 'Inferred', 'Inferred', 'Inferred', 'Inferred', 'Unknown']);
    expect(record[6]!.answer).toEqual({ kind: 'unknown', reason: 'the reader could not answer: The pages state none', label: 'Unknown' });
    for (const answer of record) expect(answer.grade).toEqual({ value: 'unknown', reason: 'not-graded', label: 'Unknown' });
    const items = newcomerAnswerItems(counted(doc), shown);
    expect(items.map((item) => item.id)).toEqual(IDS.map((id) => `${NEWCOMER_STATUS_ID}/${id}`));
    expect(items[0]!.text).toBe('Newcomer answer, purpose (read for 30 seconds): About purpose. (from index.html#overview; grade Unknown (not-graded)).');
    expect(items[6]).toEqual({ id: `${NEWCOMER_STATUS_ID}/uncertainty`, text: 'Newcomer answer, an uncertainty (read for 30 seconds): Unknown, the reader could not answer: The pages state none; grade Unknown (not-graded).', label: 'Unknown' });
    expect(newcomerStatusItem(counted(doc)).text).toContain('the reader answered 6 of 7 questions');
  });

  it('shows every question Unknown while no answers count, and says the probe is advice', () => {
    for (const probe of [undefined, { counts: false as const, why: 'no newcomer answers have been checked' }]) {
      const items = newcomerAnswerItems(probe, shown);
      expect(items).toHaveLength(7);
      for (const item of items) expect(item).toMatchObject({ label: 'Unknown', text: expect.stringMatching(/: Unknown, .*; grade Unknown \(not-graded\)\.$/u) });
      expect(newcomerStatusItem(probe)).toMatchObject({ id: NEWCOMER_STATUS_ID, label: 'Unknown', text: expect.stringContaining('never blocks the run and never makes it ready') });
    }
  });

  it('passes the reader\'s own words through the screen before they are shown', () => {
    const items = newcomerAnswerItems(counted(answers(one.sha256)), () => '[withheld]');
    for (const item of items) expect(item.text).toContain(': [withheld] (from ');
  });

  it('puts the answers on the review page alone, and the summary on every page', () => {
    expect(reviewPageOnly(`${NEWCOMER_STATUS_ID}/purpose`)).toBe(true);
    expect(reviewPageOnly(NEWCOMER_STATUS_ID)).toBe(false);
    expect(reviewPageOnly('review-status/cost')).toBe(true);
    expect(reviewPageOnly('review-status/design')).toBe(false);
  });
});
