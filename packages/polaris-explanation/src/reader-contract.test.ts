// The opening and journey checks over parsed pages (PEX-REQ-030, PEX-REQ-031; syzygy-x0j4.6.1): the cases the conformance
// fixtures do not each hold. References resolve when their value starts `ok/`. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { attributeOf, readMarkup, type ElementNode, type MarkupDocument, type Node } from './markup.js';
import { checkJourney, checkOpening, type ContractPage } from './reader-contract.js';
import { readStatements } from './statements.js';

const pageOf = (site: string, markup: string, linksTo: readonly string[] = []): ContractPage => {
  const document = readMarkup(`<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>t</title>\n</head>\n<body>\n${markup}\n</body>\n</html>\n`);
  if ('fault' in document) throw new Error(document.fault);
  const parentOf = new Map<ElementNode, ElementNode | null>();
  const link = (nodes: readonly Node[], parent: ElementNode | null): void => {
    for (const node of nodes) {
      if (node.kind !== 'element') continue;
      parentOf.set(node, parent);
      link(node.children, node);
    }
  };
  link((document as MarkupDocument).children, null);
  const html = (document as MarkupDocument).children.find((node): node is ElementNode => node.kind === 'element')!;
  const body = html.children.filter((node): node is ElementNode => node.kind === 'element')[1]!;
  return { site, body, statements: readStatements(body, parentOf), resolves: (element) => (attributeOf(element, 'data-pex-ref') ?? '').startsWith('ok/'), linksTo };
};
const result = (outcome: ReturnType<typeof checkOpening>): (string | undefined)[] => [outcome.result, outcome.detail, outcome.at?.page, outcome.at?.element.name];

const OPENING = '<section data-pex-opening=""><h1 data-pex-framing="">What it is</h1><p data-pex-kind="declares" data-pex-ref="ok/README.md#L1">An HTTP library.</p></section>';
const JOURNEY = [
  '<section data-pex-journey="">',
  '<p data-pex-kind="declares" data-pex-input="" data-pex-ref="ok/README.md#L3">A call to get(url).</p>',
  '<ol data-pex-framing=""><li data-pex-step="" data-pex-kind="implementation" data-pex-ref="ok/api.py#L1">The call builds a request.</li>',
  '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="ok/sessions.py#L2">The session sends it.</li></ol>',
  '<p data-pex-kind="implementation" data-pex-outcome="" data-pex-ref="ok/models.py#L4">A Response comes back.</p>',
  '</section>',
].join('');
const LIMIT = '<p data-pex-kind="implementation" data-pex-limit="" data-pex-ref="ok/adapters.py#L9">A timeout ends the call.</p>';

describe('checkOpening (PEX-REQ-030)', () => {
  it('passes a declared purpose with a resolving reference, past a framing heading, and the fixed form', () => {
    const inherited = pageOf('pages/index.html', '<main data-pex-framing="">' + OPENING.replace(' data-pex-framing=""', '') + '</main>');
    expect(inherited.statements.findings).toEqual([]);
    expect(checkOpening([inherited]).result).toBe('passed');
    expect(result(checkOpening([pageOf('pages/index.html', OPENING)]))).toEqual(['passed', 'the opening\'s first block states what the subject declares, with a reference that resolves at the pinned commit', undefined, undefined]);
    expect(result(checkOpening([pageOf('pages/index.html', '<div data-pex-opening=""><p data-pex-kind="unknown"><span data-pex-reason="">The subject declares   no purpose in the files admitted for this run.</span></p></div>')])))
      .toEqual(['passed', 'the opening\'s first block is the fixed form saying the subject declares no purpose in the admitted set', undefined, undefined]);
  });

  it('fails every other opening at its first block, and no opening on the entry page', () => {
    const fails = (markup: string): (string | undefined)[] => result(checkOpening([pageOf('pages/index.html', markup)]));
    expect(fails('<p data-pex-opening="" data-pex-kind="declares">An HTTP library.</p>')).toEqual(['failed', 'the opening\'s first block is marked as what the subject declares but carries no evidence reference', 'pages/index.html', 'p']);
    expect(fails('<p data-pex-opening="" data-pex-kind="declares" data-pex-ref="bad/README.md#L1">An HTTP library.</p>')).toEqual(['failed', 'the opening\'s first block is marked as what the subject declares, but none of its evidence references resolves', 'pages/index.html', 'p']);
    expect(fails('<p data-pex-opening="" data-pex-kind="inference" data-pex-ref="ok/README.md#L1">It is probably for HTTP.</p>')).toEqual(['failed', 'the opening\'s first block is the author\'s inference, which does not stand for a purpose the subject declares', 'pages/index.html', 'p']);
    expect(fails('<p data-pex-opening="" data-pex-kind="unknown"><span data-pex-reason="">No purpose is stated.</span></p>')).toEqual(['failed', 'the opening\'s first block is Unknown but is not the fixed form saying the subject declares no purpose', 'pages/index.html', 'p']);
    expect(fails('<p data-pex-opening="" data-pex-kind="implementation" data-pex-ref="ok/api.py#L1">It sends requests.</p>')).toEqual(['failed', 'the opening\'s first block is of kind implementation, neither what the subject declares with a resolving reference nor the fixed form saying none is declared', 'pages/index.html', 'p']);
    expect(fails('<div data-pex-opening=""><h1 data-pex-framing="">Only a heading</h1></div>')).toEqual(['failed', 'the opening holds no block of a kind, so it states no purpose and does not say that none is declared', 'pages/index.html', 'div']);
    expect(fails(OPENING.replace('</h1>', '</h1>Unmarked purpose.'))[0]).toBe('failed');
    expect(fails('<p data-pex-framing="">No opening.</p>')).toEqual(['failed', 'the site marks no opening: no element carries data-pex-opening', undefined, undefined]);
  });

  it('judges the first opening in reading order, and a declares block whose reference sits on an inner element', () => {
    expect(result(checkOpening([
      pageOf('pages/a.html', '<p data-pex-opening="" data-pex-kind="inference" data-pex-ref="ok/x#L1">Guess.</p>'),
      pageOf('pages/index.html', OPENING),
    ]))[0]).toBe('failed');
    expect(result(checkOpening([pageOf('pages/index.html', '<p data-pex-opening="" data-pex-kind="declares">It is <q data-pex-ref="ok/README.md#L1" data-pex-quote="">HTTP for Humans</q>.</p>')]))[0]).toBe('passed');
  });
});

describe('checkJourney (PEX-REQ-031)', () => {
  it('passes a journey of steps with a limit after it, on the opening\'s page or one it links to', () => {
    expect(result(checkJourney([pageOf('pages/index.html', `${OPENING}${JOURNEY}${LIMIT}`)])))
      .toEqual(['passed', 'the journey names its input and its outcome, holds 2 steps each of a kind, and is followed by a branch or limit', undefined, undefined]);
    // The outcome's closing tag and the limit's opening tag share a boundary.
    expect(checkJourney([pageOf('pages/index.html', OPENING + JOURNEY.replace('</section>', LIMIT + '</section>'))]).result).toBe('passed');
    // The limit on a page the reader reaches through the journey's page (#1230 N1).
    expect(result(checkJourney([pageOf('pages/index.html', OPENING, ['pages/flow.html']), pageOf('pages/flow.html', JOURNEY, ['pages/fail.html']), pageOf('pages/fail.html', LIMIT)]))[0]).toBe('passed');
    expect(result(checkJourney([pageOf('pages/index.html', `${OPENING}${JOURNEY}<p data-pex-framing="">The author identified no branch or limit of this journey.</p>`)])))
      .toEqual(['passed', 'the journey names its input and its outcome, holds 2 steps each of a kind, and is followed by the fixed form saying the author identified no branch or limit', undefined, undefined]);
  });

  it('passes an Unknown with its reason in the journey\'s place', () => {
    const unknown = '<p data-pex-kind="unknown">No input reaches an outcome: <span data-pex-reason="">the subject has no entry point</span>.</p>';
    const inherited = pageOf('pages/index.html', `${OPENING}<main data-pex-framing=""><div data-pex-journey=""><h2>One run</h2>${unknown}</div></main>`);
    expect(inherited.statements.findings).toEqual([]);
    expect(checkJourney([inherited]).result).toBe('passed');
    expect(result(checkJourney([pageOf('pages/index.html', `${OPENING}<div data-pex-journey="">${unknown}</div>`)])))
      .toEqual(['passed', 'no journey is given: an Unknown with its reason stands in its place', undefined, undefined]);
  });

  it('fails no journey, an empty one, and one with each part missing, naming every condition not met', () => {
    expect(result(checkJourney([pageOf('pages/index.html', OPENING)]))).toEqual(['failed', 'the site marks no journey, and no Unknown stands in its place: no element carries data-pex-journey', undefined, undefined]);
    expect(result(checkJourney([pageOf('pages/index.html', `${OPENING}<div data-pex-journey=""><p data-pex-framing="">Soon.</p></div>${LIMIT}`)])))
      .toEqual(['failed', 'the journey marks no input, step or outcome, and no Unknown with its reason stands in its place', 'pages/index.html', 'div']);
    const one = '<div data-pex-journey=""><p data-pex-step="" data-pex-framing="">Then it is sent.</p></div>';
    expect(result(checkJourney([pageOf('pages/index.html', `${OPENING}${one}`)]))).toEqual([
      'failed',
      'the journey names no starting input (data-pex-input); the journey names no outcome (data-pex-outcome); the journey holds one step between its input and its outcome, where it needs two or more; a step carries no kind of statement: each step is a block of a kind, never framing; no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none',
      'pages/index.html', 'div',
    ]);
  });

  it('fails an empty declared purpose (#1230 S1)', () => {
    expect(result(checkOpening([pageOf('pages/index.html', '<p data-pex-opening="" data-pex-kind="declares" data-pex-ref="ok/README.md#L1"> </p>')])))
      .toEqual(['failed', 'the opening\'s first block is marked as what the subject declares but holds no text', 'pages/index.html', 'p']);
  });

  it('fails an empty or framing input, step, outcome, branch or limit (#1230 S1, S2 X3, N2)', () => {
    const detail = (markup: string): string => checkJourney([pageOf('pages/index.html', `${OPENING}${markup}`)]).detail;
    // Empty input and outcome, each with a kind.
    expect(detail(`${JOURNEY.replace('A call to get(url).', ' ')}${LIMIT}`)).toBe('the journey names no starting input (data-pex-input)');
    expect(detail(`${JOURNEY.replace('A Response comes back.', '')}${LIMIT}`)).toBe('the journey names no outcome (data-pex-outcome)');
    // Framing input and outcome, with text.
    expect(detail(`${JOURNEY.replace('<p data-pex-kind="declares" data-pex-input=""', '<p data-pex-framing="" data-pex-input=""')}${LIMIT}`))
      .toBe('the journey\'s input carries no kind of statement: it is a block of a kind, never framing');
    expect(detail(`${JOURNEY.replace('<p data-pex-kind="implementation" data-pex-outcome=""', '<p data-pex-framing="" data-pex-outcome=""')}${LIMIT}`))
      .toBe('the journey\'s outcome carries no kind of statement: it is a block of a kind, never framing');
    // An empty step of a kind.
    expect(detail(`${JOURNEY.replace('The session sends it.', '')}${LIMIT}`)).toBe('a step holds no text');
    // A valid alternative cannot excuse another marked branch or limit without a kind.
    const framingBranch = '<p data-pex-framing="" data-pex-branch="">Try again.</p>';
    const unmarkedLimit = '<p data-pex-limit="">Timeout.</p>';
    const fixed = '<p data-pex-framing="">The author identified no branch or limit of this journey.</p>';
    const verdict = (after: string): string => checkJourney([pageOf('pages/index.html', OPENING + JOURNEY + after)]).result;
    expect.soft(verdict(LIMIT + framingBranch)).toBe('failed');
    expect.soft(verdict(unmarkedLimit + LIMIT)).toBe('failed');
    expect.soft(verdict(fixed + framingBranch)).toBe('failed');
    expect.soft(verdict(LIMIT + LIMIT.replace('data-pex-limit', 'data-pex-branch'))).toBe('passed');
    // A framing limit, and an empty limit of a kind.
    expect(detail(`${JOURNEY}<p data-pex-framing="" data-pex-limit="">A timeout ends the call.</p>`)).toBe('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
    expect(detail(`${JOURNEY}${LIMIT.replace('A timeout ends the call.', '')}`)).toBe('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
  });

  it('requires a single input and outcome enclosing a sequence of distinct, non-overlapping steps', () => {
    const verdict = (journey: string): string => checkJourney([pageOf('pages/index.html', OPENING + journey + LIMIT)]).result;
    const extra = '<p data-pex-kind="implementation" data-pex-ref="ok/api.py#L1"';
    expect.soft(verdict(JOURNEY.replace('<ol ', extra + ' data-pex-input="">Another input.</p><ol '))).toBe('failed');
    expect.soft(verdict(JOURNEY.replace('</section>', extra + ' data-pex-outcome="">Another result.</p></section>'))).toBe('failed');
    expect.soft(verdict(JOURNEY.replace('<ol ', extra + ' data-pex-outcome="">Early result.</p><ol '))).toBe('failed');
    expect.soft(verdict(JOURNEY.replace('<p ', '<div ').replace('</p><ol', '<ol').replace('</ol>', '</ol></div>'))).toBe('failed');
    expect.soft(verdict(JOURNEY.replace('</li><li', '<ul><li').replace('</ol>', '</ul></li></ol>'))).toBe('failed');
    expect.soft(verdict(JOURNEY.replace('it.</li></ol><p ', 'it.<p ').replace('</p></section>', '</p></li></ol></section>'))).toBe('failed');
  });

  it('counts only pages reachable after the journey, even with cycles or a different file order', () => {
    const route = (earlier: string, onward: string[]): string => checkJourney([
      pageOf('pages/extra.html', LIMIT.replace('data-pex-limit', 'data-pex-branch')),
      pageOf('pages/index.html', OPENING + earlier, ['pages/flow.html', 'pages/extra.html']),
      pageOf('pages/flow.html', JOURNEY, onward),
      pageOf('pages/more.html', '', ['pages/flow.html', 'pages/extra.html']),
    ]).result;
    expect.soft(route(LIMIT, ['pages/index.html'])).toBe('failed');
    expect.soft(route('<p data-pex-framing="">The author identified no branch or limit of this journey.</p>', [])).toBe('failed');
    expect.soft(route('', [])).toBe('failed');
    expect.soft(route('', ['pages/more.html'])).toBe('passed');
  });

  it('fails a step after the outcome, the fixed form before the journey, and a limit on a page no reader reaches (#1230 S2 X2, X4, N1)', () => {
    const detail = (pages: ContractPage[]): string => checkJourney(pages).detail;
    const late = '<li data-pex-step="" data-pex-kind="implementation" data-pex-ref="ok/x.py#L1">A late step.</li>';
    expect(detail([pageOf('pages/index.html', `${OPENING}${JOURNEY.replace('</section>', `<ol data-pex-framing="">${late}</ol></section>`)}${LIMIT}`)]))
      .toBe('a step stands after the journey\'s outcome');
    expect(detail([pageOf('pages/index.html', `${OPENING}<p data-pex-framing="">The author identified no branch or limit of this journey.</p>${JOURNEY}`)])).toBe('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
    expect(detail([pageOf('pages/index.html', OPENING, ['pages/flow.html']), pageOf('pages/flow.html', JOURNEY), pageOf('pages/fail.html', LIMIT)])).toBe('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
  });

  it('fails a journey with no branch or limit after its outcome, a limit before it, steps out of order, two journeys, and an unreachable page', () => {
    const detail = (pages: ContractPage[]): string => checkJourney(pages).detail;
    expect(detail([pageOf('pages/index.html', `${OPENING}${JOURNEY}`)])).toBe('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
    expect(detail([pageOf('pages/index.html', `${OPENING}${LIMIT}${JOURNEY}`)])).toBe('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
    expect(detail([pageOf('pages/index.html', `${OPENING}${JOURNEY.replace('<p data-pex-kind="declares" data-pex-input=""', '<p data-pex-kind="declares" data-pex-x=""').replace('</section>', '<p data-pex-kind="declares" data-pex-input="" data-pex-ref="ok/r#L1">Late input.</p></section>')}${LIMIT}`)]))
      .toBe('a step stands before the journey\'s input');
    expect(detail([pageOf('pages/index.html', `${OPENING}${JOURNEY}${JOURNEY}${LIMIT}`)])).toBe('the site marks 2 journeys, where it gives one');
    expect(detail([pageOf('pages/index.html', OPENING), pageOf('pages/flow.html', `${JOURNEY}${LIMIT}`)])).toBe('the journey\'s page pages/flow.html is neither the opening\'s page nor linked from it');
    expect(detail([pageOf('pages/flow.html', `${JOURNEY}${LIMIT}`)])).toBe('no opening is marked, so the journey is not reachable from one');
  });
});
