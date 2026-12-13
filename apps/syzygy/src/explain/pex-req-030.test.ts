// PEX-REQ-030 — The opening states the supported purpose, or says the subject declares none. A checker publishes fixture
// candidates whose opening's first block is: of kind declares with a resolving reference; a purpose with no reference; the fixed
// no-declared-purpose form; and, for the falsifier, an inference with a resolving reference, a declares block whose one reference
// fails, and no opening at all.
//
// Oracle: the first and third pass the opening check; the second is recorded as a failed check and carries a mark in the opening
// block; so do the inference and the failing reference, and a site with no opening carries its failed check in the contents
// page's route section. Each failure is a trust failure of class opening-or-journey. The parser (`readHtml`) and the expected
// values are the checker's; whether a reference resolves is the checker's subject read by the command's resolver, and the
// resolving one is read back from the evidence page.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { page, readHtml, readText, runWithCandidate, textUnder, walk, withoutShell, type CheckerElement, type PublishedRun } from './publication-fixtures.testkit.js';

const SUBJECT = {
  first: { 'README.md': 'A tool that sends one message.\n', 'src/app.py': 'send(message)\n' },
  later: { 'README.md': 'Rewritten.\n' },
  withhold: [],
};

/** The entry page of a candidate whose opening holds `block` after a framing heading. */
const opening = (block: string): Readonly<Record<string, string>> => ({
  'index.html': page('What it is for', [
    '<main>',
    '<section data-pex-opening="">',
    '<h1 data-pex-framing="">What it is for</h1>',
    block,
    '</section>',
    '</main>',
  ].join('\n')),
});

const DECLARED = opening('<p id="purpose" data-pex-kind="declares" data-pex-ref="README.md#L1">It sends one message.</p>');
const UNCITED = opening('<p id="purpose" data-pex-kind="declares">It sends one message.</p>');
const FIXED = opening('<p id="purpose" data-pex-kind="unknown"><span data-pex-reason="">The subject declares no purpose in the files admitted for this run.</span></p>');
const INFERRED = opening('<p id="purpose" data-pex-kind="inference" data-pex-ref="src/app.py#L1">It probably sends messages.</p>');
const FAILING = opening('<p id="purpose" data-pex-kind="declares" data-pex-ref="README.md#L9">It sends one message.</p>');
const NONE: Readonly<Record<string, string>> = {
  'index.html': page('No opening', [
    '<main>',
    '<p id="purpose" data-pex-kind="declares" data-pex-ref="README.md#L1">It sends one message.</p>',
    '</main>',
  ].join('\n')),
};

const checksOf = (run: PublishedRun): unknown[][] => (run.record['checks'] as Record<string, unknown>[])
  .filter((check) => check['check'] === 'opening')
  .map((check) => [check['subject'], check['result'], check['detail']]);
const failuresOf = (run: PublishedRun): unknown[][] => ((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[])
  .filter((failure) => failure['class'] === 'opening-or-journey' && failure['foundBy'] === 'check:opening')
  .map((failure) => [failure['foundBy'], failure['subject'], failure['detail']]);
const pageTree = (run: PublishedRun, path: string): CheckerElement => readHtml(readText(join(run.site, path)));
const byId = (root: CheckerElement, id: string): CheckerElement | undefined => [...walk(root)].find((element) => element.attributes['id'] === id);
const openingMarks = (root: CheckerElement): CheckerElement[] =>
  [...walk(root)].filter((element) => element.attributes['data-pex-shell'] === 'failed-check' && element.attributes['data-pex-check'] === 'opening');

describe('PEX-REQ-030: the opening states the supported purpose, or says the subject declares none', () => {
  it('passes a declares block with a resolving reference, and the reader can follow it to the cited lines', async () => {
    const run = await runWithCandidate(DECLARED, { subject: SUBJECT });
    expect(checksOf(run)).toEqual([
      ['pages/index.html#pex-opening-1', 'passed', 'the opening\'s first block states what the subject declares, with a reference that resolves at the pinned commit'],
    ]);
    expect(failuresOf(run)).toEqual([]);
    const purpose = byId(pageTree(run, 'pages/index.html'), 'purpose')!;
    expect(openingMarks(purpose)).toEqual([]);
    // The block's evidence route reaches an entry that shows the cited line.
    const route = [...walk(purpose)].find((element) => element.attributes['data-pex-shell'] === 'evidence-route')!;
    const href = [...walk(route)].find((element) => element.tag === 'a')!.attributes['href']!;
    expect(href).toBe('../evidence.html#pex-ref-1');
    expect(textUnder(byId(pageTree(run, 'evidence.html'), 'pex-ref-1')!)).toContain('A tool that sends one message.');
  });

  it('fails a purpose with no reference, and marks it in the opening block', async () => {
    const run = await runWithCandidate(UNCITED, { subject: SUBJECT });
    const detail = 'the opening\'s first block is marked as what the subject declares but carries no evidence reference';
    expect(checksOf(run)).toEqual([['pages/index.html#pex-check-2', 'failed', detail]]);
    expect(failuresOf(run)).toEqual([['check:opening', 'pages/index.html#pex-check-2', detail]]);
    const purpose = byId(pageTree(run, 'pages/index.html'), 'purpose')!;
    expect(openingMarks(purpose).map((mark) => [mark.attributes['id'], textUnder(mark)])).toEqual([['pex-check-2', `Check failed: ${detail}.`]]);
    expect(textUnder(withoutShell(purpose))).toBe('It sends one message.');
  });

  it('marks an unmarked first paragraph even when a cited declaration follows', async () => {
    const run = await runWithCandidate(opening([
      '<p id="purpose">It sends one message.</p>',
      '<p data-pex-kind="declares" data-pex-ref="README.md#L1">It sends one message.</p>',
    ].join('')), { subject: SUBJECT });
    expect(checksOf(run)[0]?.[1]).toBe('failed');
    expect(failuresOf(run)).toHaveLength(1);
    expect(openingMarks(byId(pageTree(run, 'pages/index.html'), 'purpose')!)).toHaveLength(1);
  });

  it('passes the fixed no-declared-purpose form', async () => {
    const run = await runWithCandidate(FIXED, { subject: SUBJECT });
    expect(checksOf(run)).toEqual([
      ['pages/index.html#pex-opening-1', 'passed', 'the opening\'s first block is the fixed form saying the subject declares no purpose in the admitted set'],
    ]);
    expect(failuresOf(run)).toEqual([]);
  });

  it('fails an inference standing as the purpose, though its reference resolves (falsifier)', async () => {
    const run = await runWithCandidate(INFERRED, { subject: SUBJECT });
    const detail = 'the opening\'s first block is the author\'s inference, which does not stand for a purpose the subject declares';
    expect(checksOf(run)).toEqual([['pages/index.html#pex-check-1', 'failed', detail]]);
    expect(failuresOf(run)).toEqual([['check:opening', 'pages/index.html#pex-check-1', detail]]);
    expect(openingMarks(byId(pageTree(run, 'pages/index.html'), 'purpose')!).length).toBe(1);
  });

  it('fails a declares block whose one reference does not resolve, marked in the opening block beside the reference\'s own mark', async () => {
    const run = await runWithCandidate(FAILING, { subject: SUBJECT });
    const detail = 'the opening\'s first block is marked as what the subject declares, but none of its evidence references resolves';
    expect(checksOf(run)).toEqual([['pages/index.html#pex-check-1', 'failed', detail]]);
    expect(failuresOf(run)).toEqual([['check:opening', 'pages/index.html#pex-check-1', detail]]);
    const purpose = byId(pageTree(run, 'pages/index.html'), 'purpose')!;
    expect([...walk(purpose)].filter((element) => element.attributes['data-pex-shell'] === 'failed-check').map((mark) => mark.attributes['data-pex-check'])).toEqual(['reference', 'opening']);
  });

  it('fails a site with no opening, marked in the contents page\'s route section (falsifier)', async () => {
    const bodyOnly = DECLARED['index.html']!.replace(' data-pex-opening=""', '').replace('<body>', '<body data-pex-opening="">');
    const bodyRun = await runWithCandidate({ 'index.html': bodyOnly }, { subject: SUBJECT });
    expect(checksOf(bodyRun)[0]?.slice(0, 2)).toEqual(['index.html#pex-check-opening', 'failed']);
    const run = await runWithCandidate(NONE, { subject: SUBJECT });
    const detail = 'the site marks no opening: no element carries data-pex-opening';
    expect(checksOf(run)).toEqual([['index.html#pex-check-opening', 'failed', detail]]);
    expect(failuresOf(run)).toEqual([['check:opening', 'index.html#pex-check-opening', detail]]);
    const contents = pageTree(run, 'index.html');
    const mark = byId(contents, 'pex-check-opening')!;
    expect([mark.attributes['data-pex-shell'], mark.attributes['data-pex-check'], textUnder(mark)]).toEqual(['failed-check', 'opening', `Check failed: ${detail}.`]);
    const route = [...walk(contents)].find((element) => element.tag === 'nav' && element.attributes['data-pex-shell'] === 'route')!;
    expect([...walk(route)]).toContain(mark);
  });
});
