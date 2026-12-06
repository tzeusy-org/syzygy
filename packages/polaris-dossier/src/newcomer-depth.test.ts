import * as fs from 'node:fs';
import * as path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { sha256 } from '@syzygy/support';
import { NEWCOMER_STATUS_ID } from '@syzygy/polaris-generation-core/live';
import { NEWCOMER_QUESTION_DEPTH, depthView, marksDepth, newcomerReadResults, readResultWords } from './newcomer-depth.js';
import {
  NEWCOMER_ANSWERS_SCHEMA, answersOfRecord, buildNewcomerPacket, newcomerAnswerItems, newcomerQuestions, newcomerStatusItem, validateNewcomerAnswers,
  type NewcomerProbeState,
} from './newcomer-probe.js';
import { newcomerProbeLine } from './status.js';

// syzygy-3efd.53, REQ-polaris-generation-035 version 2.98: newcomer questions by reading depth. Every expected value is a literal written
// here; pages are controlled literals carrying the depth wrappers of REQ-polaris-generation-034 version 2.65.

const OPEN = '<aside class="review-status" data-review-status-region="review-status" aria-label="Review status">';
const REGION = `${OPEN}<ul><li>Fidelity review: none counts.</li></ul></aside>`;
const page = (body: string): string => `<!doctype html><html><body><main>${body}${REGION}</main></body></html>`;
const wrap = (depth: number, inner: string): string => `<div class="depth" data-depth="${depth}">${inner}</div>`;
const INDEX_BODY = `<section id="overview">${wrap(1, '<p>Kestrel moves files.</p>')}${wrap(2, '<p>It copies, then deletes.</p>')}`
  + `<section class="subsection" id="subsection-why"><h3>Why</h3><div class="subsection-answer"><p>Safety.</p></div>${wrap(3, '<p>Copy first keeps a file if the move fails.</p><section id="deep-choice"><p>Copy, then delete.</p></section>')}</section></section>`
  + `<section id="limits">${wrap(1, '<p>No Windows.</p>')}${wrap(2, '<section id="deep-limits"><p>Large trees are slow.</p></section>')}</section>`;
const SHORT_BODY = `<section id="source-a">${wrap(1, '<p>A.</p>')}</section>`;
const site = (index = INDEX_BODY, source = SHORT_BODY): Map<string, string> => new Map([
  ['index.html', page(index)],
  ['sources/a.html', page(source)],
  ['review.html', page('<section id="account"><p>The reviews.</p></section>')],
  ['machine.json', `${JSON.stringify({ format: 'polaris-dossier-local-machine-view/1', title: 'Kestrel', reviewStatus: [{ id: 'review-status/design', text: 'none' }], pages: ['index.html'] }, null, 2)}\n`],
]);
const input = (files: ReadonlyMap<string, string>) => ({ run: '/state/run-x', runId: 'run-x', pinnedRevision: 'a'.repeat(40), files });
const built = (files = site()) => {
  const out = buildNewcomerPacket(input(files));
  if (!out.ok) throw new Error(`packet refused: ${out.reason}`);
  return out;
};
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const IDS = ['purpose', 'beneficiary', 'central-thesis', 'important-capabilities', 'architectural-choice', 'limit', 'uncertainty'];
const answered = (questionId: string, sectionId = 'overview'): Doc => ({ questionId, kind: 'answered', text: `About ${questionId}.`, citations: [{ page: 'index.html', sectionId }], attemptedPaths: ['index.html'] });
const cannot = (questionId: string): Doc => ({ questionId, kind: 'cannot-answer', reason: 'This read does not say.', attemptedPaths: ['index.html'] });
const answers = (packetSha256: string, list: Doc[] = IDS.map((id) => answered(id))): Doc => ({ schema: NEWCOMER_ANSWERS_SCHEMA, packetSha256, sessionId: 'newcomer-1', answers: list });
const SEEN = new Map<string, string>();

describe('each newcomer question carries its read (the question schema)', () => {
  it('freezes a depth and read for each of the seven questions, in the question file\'s order', () => {
    expect(newcomerQuestions().map((question) => [question.id, question.depth, question.read])).toEqual([
      ['purpose', 1, '30 seconds'],
      ['beneficiary', 1, '30 seconds'],
      ['central-thesis', 1, '30 seconds'],
      ['important-capabilities', 2, '5 minutes'],
      ['architectural-choice', 3, 'everything'],
      ['limit', 2, '5 minutes'],
      ['uncertainty', 1, '30 seconds'],
    ]);
    expect(Object.keys(NEWCOMER_QUESTION_DEPTH).sort()).toEqual([...IDS].sort());
  });

  it('puts each question\'s depth and read into the packet, in format 2, and the reader\'s instruction into its criteria', () => {
    const packet = JSON.parse(built().bytes);
    expect(packet.format).toBe('polaris-dossier-newcomer-packet/2');
    expect(packet.questions.map((question: Doc) => `${question.id}:${question.depth}:${question.read}`)).toEqual([
      'purpose:1:30 seconds', 'beneficiary:1:30 seconds', 'central-thesis:1:30 seconds', 'important-capabilities:2:5 minutes',
      'architectural-choice:3:everything', 'limit:2:5 minutes', 'uncertainty:1:30 seconds',
    ]);
    expect(packet.criteria.join('\n')).toContain('Answer each question from its own read alone.');
    expect(packet.criteria.join('\n')).toContain('A short read that does not answer its questions is a result to report, never a reason to read deeper.');
    // The answer schema is unchanged: no depth member for the reader to fill in.
    expect(packet.answerSchema.$id).toBe('polaris-dossier-newcomer-answers/1');
  });
});

describe('depthView', () => {
  it('removes every wrapper deeper than the read, with what it holds, and keeps the rest byte for byte', () => {
    const html = `<p>a</p>${wrap(1, 'one')}${wrap(2, 'two')}${wrap(3, 'three')}<p>z</p>`;
    expect(depthView(html, 1)).toEqual({ ok: true, content: '<p>a</p><div class="depth" data-depth="1">one</div><p>z</p>', removed: 2 });
    expect(depthView(html, 2)).toEqual({ ok: true, content: '<p>a</p><div class="depth" data-depth="1">one</div><div class="depth" data-depth="2">two</div><p>z</p>', removed: 1 });
  });

  it('removes a nested wrapper with its outer one, and keeps ordinary divs inside a kept wrapper', () => {
    const html = `${wrap(1, '<div class="x">keep<div>inner</div></div>')}${wrap(2, `<div>one${wrap(3, 'deeper')}</div>tail`)}end`;
    expect(depthView(html, 1)).toEqual({ ok: true, content: `${wrap(1, '<div class="x">keep<div>inner</div></div>')}end`, removed: 1 });
    expect(depthView(html, 2)).toEqual({ ok: true, content: `${wrap(1, '<div class="x">keep<div>inner</div></div>')}${wrap(2, '<div>one</div>tail')}end`, removed: 1 });
  });

  it('reads the depth from any quoting, and is not fooled by a quoted >, a comment or a style block', () => {
    const html = '<div title="a > b" data-depth=\'2\'>x</div><!-- a comment --><style>div>p{}</style><div data-depth=3>y</div>!';
    expect(depthView(html, 1)).toEqual({ ok: true, content: '<!-- a comment --><style>div>p{}</style>!', removed: 2 });
  });

  it('skips a comment whole, even one holding > and a div end tag', () => {
    expect(depthView('<!-- a > </div> -->x', 1)).toEqual({ ok: true, content: '<!-- a > </div> -->x', removed: 0 });
  });

  it('reads tag and attribute names without regard to case, and attributes separated by / or by nothing after a quote', () => {
    expect(depthView('a<DIV DATA-DEPTH="2">DEEP</DIV>z', 1)).toEqual({ ok: true, content: 'az', removed: 1 });
    expect(depthView('a<div/data-depth="2">DEEP</div>z', 1)).toEqual({ ok: true, content: 'az', removed: 1 });
    expect(depthView('a<div class="x"data-depth="2">DEEP</div>z', 1)).toEqual({ ok: true, content: 'az', removed: 1 });
    expect(depthView('a<div CLASS="depth">DEEP</div>z', 1)).toEqual({ ok: false, reason: 'the depth wrapper at offset 1 has no data-depth' });
    // A name inside another attribute's value is never read, and the first of a repeated attribute counts, as in HTML.
    expect(depthView('a<div title="a data-depth=1 " data-depth="3">DEEP</div>z', 2)).toEqual({ ok: true, content: 'az', removed: 1 });
    expect(depthView('a<div data-depth="3" data-depth="1">DEEP</div>z', 2)).toEqual({ ok: true, content: 'az', removed: 1 });
    // A character reference is not decoded into a depth: refused.
    expect(depthView('<div data-depth="&#50;">x</div>', 1)).toEqual({ ok: false, reason: 'the depth wrapper at offset 0 has data-depth "&#50;", not 1, 2 or 3' });
  });

  it('refuses, by the backstop, a div start tag that looks like a wrapper but is not read as one', () => {
    expect(depthView('a<div class="DEPTH">DEEP</div>z', 1)).toEqual({ ok: false, reason: 'the div start tag at offset 1 looks like a depth wrapper but is not read as one' });
    expect(depthView('<!-- <div data-depth="3"> -->x', 1)).toEqual({ ok: false, reason: 'the div start tag at offset 5 looks like a depth wrapper but is not read as one' });
    expect(depthView('<script>let s = "<div data-depth=2>";</script>x', 1)).toEqual({ ok: false, reason: 'the div start tag at offset 17 looks like a depth wrapper but is not read as one' });
  });

  it('refuses a </div inside a raw-text element or an attribute value, and a start tag or quoted value that does not end', () => {
    for (const name of ['script', 'style', 'textarea', 'title', 'xmp', 'noscript', 'iframe', 'noembed', 'noframes']) {
      expect(depthView(`<div><div data-depth="2"><${name}></div></${name}>DEEP</div></div>`, 1)).toEqual({ ok: false, reason: `the <${name}> element at offset 25 holds </div` });
    }
    expect(depthView('<div><div data-depth="2"><plaintext></div>DEEP', 1)).toEqual({ ok: false, reason: 'the <plaintext> element at offset 25 holds </div' });
    expect(depthView('<div><div><div data-depth="2"><span title="</div>">DEEP</span></div></div></div>', 1)).toEqual({ ok: false, reason: 'an attribute value of the <span> start tag at offset 30 holds </div' });
    expect(depthView('<div data-depth="2" title="open', 1)).toEqual({ ok: false, reason: 'a quoted value in the <div> start tag at offset 0 does not end' });
    expect(depthView('<div data-depth="2"', 1)).toEqual({ ok: false, reason: 'the <div> start tag at offset 0 does not end' });
    // Raw text without a </div is skipped whole, so a div tag in it is never read.
    expect(depthView('<textarea><div>t</textarea><xmp></xmp>x', 1)).toEqual({ ok: true, content: '<textarea><div>t</textarea><xmp></xmp>x', removed: 0 });
  });

  it('leaves a page with no deeper part as it is, and counts nothing removed', () => {
    const html = page(SHORT_BODY);
    expect(depthView(html, 1)).toEqual({ ok: true, content: html, removed: 0 });
    expect(depthView('<div class="depth-switch"><p data-depth-state="1">s</p></div>', 1)).toEqual({ ok: true, content: '<div class="depth-switch"><p data-depth-state="1">s</p></div>', removed: 0 });
  });

  it('refuses a wrapper of any depth that does not close, and a div close with no open div', () => {
    expect(depthView(`<p>a</p><div class="depth" data-depth="2"><p>b</p>`, 1)).toEqual({ ok: false, reason: 'a depth 2 wrapper at offset 8 does not close' });
    expect(depthView(`<p>a</p><div class="depth" data-depth="1"><p>b</p>`, 1)).toEqual({ ok: false, reason: 'a depth 1 wrapper at offset 8 does not close' });
    expect(depthView(`<div class="depth" data-depth="1"><div class="depth" data-depth="3">x</div>`, 2)).toEqual({ ok: false, reason: 'a depth 1 wrapper at offset 0 does not close' });
    expect(depthView('<p>a</p></div>', 2)).toEqual({ ok: false, reason: 'a </div> at offset 8 closes no open div' });
    // An unclosed ordinary div, and a stray end tag of any other element, are not read.
    expect(depthView('<div class="x"><p>a</p></span>', 1)).toEqual({ ok: true, content: '<div class="x"><p>a</p></span>', removed: 0 });
  });

  it('refuses a wrapper whose depth is absent or not 1, 2 or 3, so no deeper part passes as a short read', () => {
    expect(depthView('<p>a</p><div class="depth"><p>b</p></div>', 1)).toEqual({ ok: false, reason: 'the depth wrapper at offset 8 has no data-depth' });
    expect(depthView('<div class="figure depth" data-x="1">b</div>', 2)).toEqual({ ok: false, reason: 'the depth wrapper at offset 0 has no data-depth' });
    expect(depthView('<div data-depth="4">x</div>', 1)).toEqual({ ok: false, reason: 'the depth wrapper at offset 0 has data-depth "4", not 1, 2 or 3' });
    expect(depthView('<div class="depth" data-depth="">x</div>', 1)).toEqual({ ok: false, reason: 'the depth wrapper at offset 0 has data-depth "", not 1, 2 or 3' });
    expect(depthView('<div class="depth" data-depth>x</div>', 2)).toEqual({ ok: false, reason: 'the depth wrapper at offset 0 has a data-depth with no value' });
    expect(depthView('<div class="depth" data-depth="02">x</div>', 2)).toEqual({ ok: false, reason: 'the depth wrapper at offset 0 has data-depth "02", not 1, 2 or 3' });
  });

  it('knows whether a page marks any reading depth', () => {
    expect(marksDepth(page(SHORT_BODY))).toBe(true);
    expect(marksDepth(page('<section id="s"><p>plain</p></section>'))).toBe(false);
    expect(marksDepth('<p data-depth="1">not a div</p><li data-depth-level="1"></li><div class="depth-switch"></div>')).toBe(false);
    expect(marksDepth('<div data-depth="2">x</div>')).toBe(true);
    // A wrapper with no depth is refused, so it marks nothing; its packet is refused.
    expect(marksDepth('<div class="depth">x</div>')).toBe(false);
    // An attribute that only begins with data-depth, or a class token that only begins with depth, marks no wrapper.
    expect(marksDepth('<div class="depth-state" data-depth-state="1">x</div>')).toBe(false);
    expect(depthView('<div class="depth-state" data-depth-state="1">x</div>', 1)).toEqual({ ok: true, content: '<div class="depth-state" data-depth-state="1">x</div>', removed: 0 });
  });
});

describe('the packet\'s shorter reads', () => {
  it('carries a copy of each page holding a deeper part, at each shorter read, and none of a page with nothing deeper', () => {
    const one = built();
    const packet = JSON.parse(one.bytes);
    expect(packet.readingDepth.marked).toBe(true);
    expect(packet.readingDepth.copies.map((copy: Doc) => [copy.depth, copy.read, copy.files.map((file: Doc) => file.path)])).toEqual([
      [1, '30 seconds', ['index.html']],
      [2, '5 minutes', ['index.html']],
    ]);
    const at30 = packet.readingDepth.copies[0].files[0].content as string;
    const at5 = packet.readingDepth.copies[1].files[0].content as string;
    expect(at30).toContain('Kestrel moves files.');
    expect(at30).toContain('Safety.');
    expect(at30).not.toContain('It copies, then deletes.');
    expect(at30).not.toContain('Large trees are slow.');
    expect(at30).not.toContain('Copy first keeps a file');
    expect(at5).toContain('It copies, then deletes.');
    expect(at5).toContain('Large trees are slow.');
    expect(at5).not.toContain('Copy first keeps a file');
    expect(at30).not.toContain('Fidelity review: none counts.');
    expect([...one.depthSections.get(1)!.get('index.html')!]).toEqual(['overview', 'subsection-why', 'limits']);
    expect([...one.depthSections.get(2)!.get('index.html')!]).toEqual(['overview', 'subsection-why', 'limits', 'deep-limits']);
    expect(one.depthSections.get(1)!.has('sources/a.html')).toBe(false);
  });

  it('says so when no page marks a reading depth, and carries no copy', () => {
    const plain = site('<section id="overview"><p>Kestrel moves files.</p></section>', '<section id="source-a"><p>A.</p></section>');
    const one = built(plain);
    expect(one.depthMarked).toBe(false);
    expect(JSON.parse(one.bytes).readingDepth).toEqual({ marked: false, copies: [{ depth: 1, read: '30 seconds', files: [] }, { depth: 2, read: '5 minutes', files: [] }] });
  });

  it('counts the site as marking a depth where any one page marks one', () => {
    expect(built(site(INDEX_BODY, '<section id="source-a"><p>A.</p></section>')).depthMarked).toBe(true);
    expect(built(site('<section id="overview"><p>Plain.</p></section>', SHORT_BODY)).depthMarked).toBe(true);
  });

  it('leaves the packet unbuilt, with why, where a page\'s deeper wrapper does not close', () => {
    const broken = site(`<section id="overview"><div class="depth" data-depth="3"><p>open</p></section>`);
    expect(buildNewcomerPacket(input(broken))).toEqual({
      ok: false, stage: 'depth',
      reason: 'index.html cannot be read for 30 seconds: a depth 3 wrapper at offset 56 does not close',
    });
  });

  it('leaves the packet unbuilt, with why, where a wrapper\'s depth is absent or out of range', () => {
    expect(buildNewcomerPacket(input(site(INDEX_BODY, '<section id="source-a"><div class="depth"><p>A.</p></div></section>')))).toEqual({
      ok: false, stage: 'depth', reason: 'sources/a.html cannot be read for 30 seconds: the depth wrapper at offset 56 has no data-depth',
    });
    expect(buildNewcomerPacket(input(site(INDEX_BODY, `<section id="source-a">${wrap(4, '<p>A.</p>')}</section>`)))).toEqual({
      ok: false, stage: 'depth', reason: 'sources/a.html cannot be read for 30 seconds: the depth wrapper at offset 56 has data-depth "4", not 1, 2 or 3',
    });
  });

  it('changes its digest when only a deeper part of a page changes', () => {
    expect(built(site(INDEX_BODY.replace('Large trees are slow.', 'Large trees are slower.'))).sha256).not.toBe(built().sha256);
  });
});

describe('a citation outside its question\'s read', () => {
  // Built in beforeAll: a fixture that throws at describe time reports zero tests.
  let one: ReturnType<typeof built>;
  beforeAll(() => { one = built(); });
  const kinds = (doc: Doc) => validateNewcomerAnswers(doc, one, SEEN).map((problem) => `${problem.kind} ${problem.at}`);
  const withCitation = (questionId: string, sectionId: string) => answers(one.sha256, IDS.map((id) => (id === questionId ? answered(id, sectionId) : answered(id))));

  it('refuses a 30-second question citing a section only the 5-minute read shows, naming the read', () => {
    const problems = validateNewcomerAnswers(withCitation('purpose', 'deep-limits'), one, SEEN);
    expect(problems).toEqual([{
      kind: 'unresolved-reference', at: '$.answers[0].citations[0].sectionId',
      detail: 'the question purpose is read for 30 seconds, and that read of the page "index.html" does not show the section "deep-limits"',
    }]);
  });

  it('refuses a 5-minute question citing a section only everything shows, and admits it for the everything question', () => {
    expect(validateNewcomerAnswers(withCitation('limit', 'deep-choice'), one, SEEN)).toEqual([{
      kind: 'unresolved-reference', at: '$.answers[5].citations[0].sectionId',
      detail: 'the question limit is read for 5 minutes, and that read of the page "index.html" does not show the section "deep-choice"',
    }]);
    expect(kinds(withCitation('important-capabilities', 'deep-choice'))).toEqual(['unresolved-reference $.answers[3].citations[0].sectionId']);
    expect(kinds(withCitation('purpose', 'deep-choice'))).toEqual(['unresolved-reference $.answers[0].citations[0].sectionId']);
    expect(kinds(withCitation('architectural-choice', 'deep-choice'))).toEqual([]);
  });

  it('admits the same section for a 5-minute question and an everything question', () => {
    expect(kinds(withCitation('limit', 'deep-limits'))).toEqual([]);
    expect(kinds(withCitation('architectural-choice', 'deep-limits'))).toEqual([]);
  });

  it('admits a 30-second citation of a section that read shows, and of a page with no copy', () => {
    expect(kinds(withCitation('uncertainty', 'limits'))).toEqual([]);
    const sourced = answers(one.sha256, IDS.map((id) => (id === 'purpose' ? { ...answered(id), citations: [{ page: 'sources/a.html', sectionId: 'source-a' }] } : answered(id))));
    expect(kinds(sourced)).toEqual([]);
  });
});

describe('a fixture graded per depth', () => {
  let one: ReturnType<typeof built>;
  beforeAll(() => { one = built(); });
  const counted = (doc: Doc, depthMarked = true): NewcomerProbeState => ({ counts: true, number: 1, session: 1, packetSha256: one.sha256, answers: answersOfRecord(doc), depthMarked });
  // One 30-second question (central thesis) and one 5-minute question (a limit) the reader could not answer.
  const graded = (): Doc => answers(one.sha256, IDS.map((id) => (id === 'central-thesis' || id === 'limit' ? cannot(id) : answered(id))));

  it('reports, for each read, how many of its questions the reader answered', () => {
    const record = answersOfRecord(graded());
    expect(record.map((answer) => `${answer.questionId}:${answer.depth}:${answer.answer.kind}`)).toEqual([
      'purpose:1:answered', 'beneficiary:1:answered', 'central-thesis:1:unknown', 'important-capabilities:2:answered',
      'architectural-choice:3:answered', 'limit:2:unknown', 'uncertainty:1:answered',
    ]);
    const results = newcomerReadResults(record.map((answer) => ({ depth: answer.depth, answered: answer.answer.kind === 'answered' })));
    expect(results).toEqual([
      { depth: 1, read: '30 seconds', questions: 4, answered: 3 },
      { depth: 2, read: '5 minutes', questions: 2, answered: 1 },
      { depth: 3, read: 'everything', questions: 1, answered: 1 },
    ]);
    expect(readResultWords(results)).toBe('30 seconds 3 of 4, 5 minutes 1 of 2, everything 1 of 1');
  });

  it('states the figures by read in the region, every grade still Unknown', () => {
    expect(newcomerStatusItem(counted(graded()))).toEqual({
      id: NEWCOMER_STATUS_ID,
      text: `Newcomer reader probe: one counts, bound to packet ${one.sha256}, which Syzygy built at this render from these pages outside this region; the reader answered 5 of 7 questions (by read: 30 seconds 3 of 4, 5 minutes 1 of 2, everything 1 of 1), each answer the reader's own and ungraded (grades Unknown, not-graded); advice only: it never blocks the run and never makes it ready.`,
      label: 'Inferred',
    });
    expect(newcomerStatusItem(counted(graded(), false)).text).toContain('(by read: 30 seconds 3 of 4, 5 minutes 1 of 2, everything 1 of 1, and no page marks a reading depth, so every read was the whole page)');
    for (const answer of answersOfRecord(graded())) expect(answer.grade).toEqual({ value: 'unknown', reason: 'not-graded', label: 'Unknown' });
  });

  it('names each question\'s read on the review page', () => {
    const items = newcomerAnswerItems(counted(graded()), (text) => text);
    expect(items.map((item) => item.text)).toEqual([
      'Newcomer answer, purpose (read for 30 seconds): About purpose. (from index.html#overview; grade Unknown (not-graded)).',
      'Newcomer answer, beneficiary (read for 30 seconds): About beneficiary. (from index.html#overview; grade Unknown (not-graded)).',
      'Newcomer answer, central thesis (read for 30 seconds): Unknown, the reader could not answer: This read does not say; grade Unknown (not-graded).',
      'Newcomer answer, important capabilities (read for 5 minutes): About important-capabilities. (from index.html#overview; grade Unknown (not-graded)).',
      'Newcomer answer, one architectural choice (read for everything): About architectural-choice. (from index.html#overview; grade Unknown (not-graded)).',
      'Newcomer answer, a limit (read for 5 minutes): Unknown, the reader could not answer: This read does not say; grade Unknown (not-graded).',
      'Newcomer answer, an uncertainty (read for 30 seconds): About uncertainty. (from index.html#overview; grade Unknown (not-graded)).',
    ]);
  });

  it('keeps the version 2.82 lines while no answers count', () => {
    expect(newcomerStatusItem(undefined)).toEqual({ id: NEWCOMER_STATUS_ID, text: 'Newcomer reader probe: not yet decided at this render (advice only: it never blocks the run and never makes it ready).', label: 'Unknown' });
    expect(newcomerStatusItem({ counts: false, why: 'no newcomer answers have been checked' }).text).toBe('Newcomer reader probe: none counts (no newcomer answers have been checked); advice only: it never blocks the run and never makes it ready.');
    expect(newcomerAnswerItems(undefined, (text) => text)[0]!.text).toBe('Newcomer answer, purpose: Unknown, not yet decided at this render; grade Unknown (not-graded).');
    expect(newcomerAnswerItems({ counts: false, why: 'x' }, (text) => text)[6]!.text).toBe('Newcomer answer, an uncertainty: Unknown, no newcomer answers count; grade Unknown (not-graded).');
  });
});

describe('the status line by read, from frozen answers', () => {
  const frozen = (list: Doc[]): string => {
    const run = tempDir('dossier-newcomer-depth-status-');
    fs.mkdirSync(path.join(run, 'reviews', 'checks'), { recursive: true });
    const bytes = JSON.stringify(answers('a'.repeat(64), list));
    fs.writeFileSync(path.join(run, 'reviews', 'newcomer-verdict-0.json'), bytes);
    fs.writeFileSync(path.join(run, 'reviews', 'checks', 'newcomer-verdict-0.json'), JSON.stringify({ outcome: 'validated', verdict: { sha256: sha256(bytes) } }));
    return newcomerProbeLine(run);
  };

  it('states the figures by read when the answers hold each question once', () => {
    expect(frozen(IDS.map((id) => (id === 'limit' ? cannot(id) : answered(id))))).toContain('the reader answered 6 of 7 questions (by read: 30 seconds 4 of 4, 5 minutes 1 of 2, everything 1 of 1), the rest Unknown');
  });

  it('states the probe Unknown, never a figure, when an answer names an unknown question or a question twice, or one is missing', () => {
    const unknown = 'Newcomer reader probe: Unknown; the frozen newcomer answers 0 do not hold exactly one answer for each question (advice only, never a readiness condition; whether these answers count is decided at render, from the pages it renders).';
    expect(frozen(IDS.map((id) => answered(id === 'limit' ? 'not-a-question' : id)))).toBe(unknown);
    expect(frozen(IDS.map((id) => answered(id === 'limit' ? 'purpose' : id)))).toBe(unknown);
    expect(frozen(IDS.slice(1).map((id) => answered(id)))).toBe(unknown);
    expect(frozen([...IDS.map((id) => answered(id)), answered('purpose')])).toBe(unknown);
  });
});
