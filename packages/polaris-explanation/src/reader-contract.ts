// The opening and the journey (PEX-REQ-030, PEX-REQ-031; tasks.md 3.1), read from the published pages as the conventions mark
// them (`recipe/conventions.md`, "The reading route"). Both checks are mechanical: they read marks, kinds, references and links,
// never whether a cited text is in truth a statement of purpose (U-2) or whether a step is the right one (U-3).
//
// - The opening is the first element marked `data-pex-opening` in reading order, the first stop of the primary reading route the
//   entry page lists. Its first block that is not framing is either of kind *declares*, with text and at least one evidence
//   reference of its own that resolves, or of kind *Unknown* whose text is the fixed no-declared-purpose form. Anything else,
//   and no opening at all, is a failed opening check.
// - The journey is the element marked `data-pex-journey`; the site gives one. It holds a named input (`data-pex-input`), two or
//   more steps (`data-pex-step`) and a named outcome (`data-pex-outcome`), in that order, each a block that carries a kind and
//   holds text. After its outcome, on the journey's page or on a page a reader reaches by following links onward from the journey, the
//   site holds a block marked `data-pex-branch` or `data-pex-limit` that carries a kind and holds text, or the fixed
//   no-branch-or-limit form. In its place the author may give a block of kind *Unknown* with its reason, and nothing else is
//   asked of it. The journey stands on the opening's page or on a page the opening's page links to. Anything else, and no
//   journey at all, is a failed journey check. A framing input, step, outcome, branch or limit fails: each carries a kind
//   even when another branch or limit already satisfies the requirement.
//
// The fixed forms are the capability's, not the recipe's: the same in every run, handed to the author in its hand-over
// (`session.ts`), and matched literally once every run of whitespace is one space and the ends are trimmed.
import { attributeOf, textOf, type ElementNode } from './markup.js';
import type { Statements } from './statements.js';
import { STATEMENT_KINDS, type StatementKind } from './vocabulary.js';

/** The fixed form an opening takes when the subject declares no purpose in the admitted set (PEX-REQ-030). */
export const NO_DECLARED_PURPOSE = 'The subject declares no purpose in the files admitted for this run.';

/** The fixed form that follows a journey when the author identified no branch or limit of it (PEX-REQ-031). */
export const NO_BRANCH_OR_LIMIT = 'The author identified no branch or limit of this journey.';

/** One published page as the checks read it. */
export interface ContractPage {
  /** The page's site path, `pages/<name>`. */
  readonly site: string;
  readonly body: ElementNode;
  readonly statements: Statements;
  /** Whether an element's `data-pex-ref` resolves at the pinned commit. */
  readonly resolves: (element: ElementNode) => boolean;
  /** The site paths of the pages this page's internal links reach and that resolve. */
  readonly linksTo: readonly string[];
}

/** Where a failed check's mark goes: inside `element` on `page`, or, with no page, on the entry page. */
export interface ContractResult {
  readonly check: 'opening' | 'journey';
  readonly result: 'passed' | 'failed';
  readonly detail: string;
  readonly at?: { readonly page: string; readonly element: ElementNode };
}

const has = (element: ElementNode, name: string): boolean => attributeOf(element, name) !== undefined;
const words = (text: string): string => text.replace(/[\t\n\f\r ]+/gu, ' ').trim();

function* descendantsOrSelf(element: ElementNode): Generator<ElementNode> {
  yield element;
  for (const child of element.children) if (child.kind === 'element') yield* descendantsOrSelf(child);
}

/** The kind an element is marked with, or undefined when it is framing, marked twice, or names no kind the conventions name. */
function kindOf(element: ElementNode): StatementKind | undefined {
  const value = attributeOf(element, 'data-pex-kind');
  const kind = STATEMENT_KINDS.find((candidate) => candidate === value);
  return kind !== undefined && !has(element, 'data-pex-framing') ? kind : undefined;
}

/** Read text where it occurs: an unmarked paragraph before a declaration cannot be skipped, and text after it cannot
 * make the enclosing section come first. Framing owns its text but may contain independently marked blocks. */
function firstBlock(element: ElementNode, framed: boolean): ElementNode | undefined {
  if (element.namespace === 'html' && has(element, 'data-pex-kind')) return element;
  const framing = framed || (element.namespace === 'html' && has(element, 'data-pex-framing'));
  for (const child of element.children) {
    if (child.kind === 'text' && !framing && /[^\t\n\f\r ]/u.test(child.text)) return element;
    if (child.kind === 'element') {
      const first = firstBlock(child, framing);
      if (first !== undefined) return first;
    }
  }
  return undefined;
}

/** A route stop may start inside a framing block. Each element belongs to its nearest marked owner only. */
function firstAtStop(statements: Statements, element: ElementNode): ElementNode | undefined {
  const owner = statements.blocks.find((block) => statements.owns.get(block)?.includes(element));
  return firstBlock(element, owner !== undefined && has(owner, 'data-pex-framing') && !has(owner, 'data-pex-kind'));
}

/** Every element marked `name` across the pages, in reading order, with its page. */
function marked(pages: readonly ContractPage[], name: string): { page: ContractPage; element: ElementNode }[] {
  // Publication lists route stops below the body, never the body itself.
  return pages.flatMap((page) => [...descendantsOrSelf(page.body)]
    .filter((element) => element !== page.body && element.namespace === 'html' && has(element, name))
    .map((element) => ({ page, element })));
}

const hasReason = (page: ContractPage, block: ElementNode): boolean =>
  (page.statements.owns.get(block) ?? []).some((element) => has(element, 'data-pex-reason') && words(textOf(element)) !== '');

/** The opening check (PEX-REQ-030). */
export function checkOpening(pages: readonly ContractPage[]): ContractResult {
  const opening = marked(pages, 'data-pex-opening')[0];
  if (opening === undefined) {
    const detail = pages.some((page) => has(page.body, 'data-pex-opening'))
      ? 'data-pex-opening on the body gives no route stop: mark an element inside the body'
      : 'the site marks no opening: no element carries data-pex-opening';
    return { check: 'opening', result: 'failed', detail };
  }
  const { page, element } = opening;
  const first = firstAtStop(page.statements, element);
  const failed = (detail: string): ContractResult => ({ check: 'opening', result: 'failed', detail, at: { page: page.site, element: first ?? element } });
  if (first === undefined) return failed('the opening holds no block of a kind, so it states no purpose and does not say that none is declared');
  const kind = kindOf(first);
  if (kind === 'declares') {
    if (words(textOf(first)) === '') return failed('the opening\'s first block is marked as what the subject declares but holds no text');
    const references = (page.statements.owns.get(first) ?? []).filter((inner) => has(inner, 'data-pex-ref'));
    if (references.some((inner) => page.resolves(inner))) {
      return { check: 'opening', result: 'passed', detail: 'the opening\'s first block states what the subject declares, with a reference that resolves at the pinned commit' };
    }
    return failed(references.length === 0
      ? 'the opening\'s first block is marked as what the subject declares but carries no evidence reference'
      : 'the opening\'s first block is marked as what the subject declares, but none of its evidence references resolves');
  }
  if (kind === 'unknown' && words(textOf(first)) === NO_DECLARED_PURPOSE) {
    return { check: 'opening', result: 'passed', detail: 'the opening\'s first block is the fixed form saying the subject declares no purpose in the admitted set' };
  }
  if (kind === 'inference') return failed('the opening\'s first block is the author\'s inference, which does not stand for a purpose the subject declares');
  if (kind === 'unknown') return failed('the opening\'s first block is Unknown but is not the fixed form saying the subject declares no purpose');
  return failed(kind === undefined
    ? 'the opening\'s first block carries no kind the conventions name'
    : `the opening's first block is of kind ${kind}, neither what the subject declares with a resolving reference nor the fixed form saying none is declared`);
}

/** The journey check (PEX-REQ-031). */
export function checkJourney(pages: readonly ContractPage[]): ContractResult {
  const journeys = marked(pages, 'data-pex-journey');
  const journey = journeys[0];
  if (journey === undefined) {
    const detail = pages.some((page) => has(page.body, 'data-pex-journey'))
      ? 'data-pex-journey on the body gives no route stop: mark an element inside the body'
      : 'the site marks no journey, and no Unknown stands in its place: no element carries data-pex-journey';
    return { check: 'journey', result: 'failed', detail };
  }
  const { page, element } = journey;
  const unmet: string[] = [];
  if (journeys.length > 1) unmet.push(`the site marks ${journeys.length} journeys, where it gives one`);
  const opening = marked(pages, 'data-pex-opening')[0];
  if (opening === undefined) unmet.push('no opening is marked, so the journey is not reachable from one');
  else if (opening.page.site !== page.site && !opening.page.linksTo.includes(page.site)) {
    unmet.push(`the journey's page ${page.site} is neither the opening's page nor linked from it`);
  }
  const inside = [...descendantsOrSelf(element)];
  const inputs = inside.filter((inner) => has(inner, 'data-pex-input'));
  const steps = inside.filter((inner) => has(inner, 'data-pex-step'));
  const outcomes = inside.filter((inner) => has(inner, 'data-pex-outcome'));
  const failed = (): ContractResult => ({ check: 'journey', result: 'failed', detail: unmet.join('; '), at: { page: page.site, element } });

  // No journey given: an Unknown with its reason stands in its place.
  if (inputs.length + steps.length + outcomes.length === 0) {
    const first = firstAtStop(page.statements, element);
    if (first !== undefined && kindOf(first) === 'unknown' && hasReason(page, first)) {
      if (unmet.length > 0) return failed();
      return { check: 'journey', result: 'passed', detail: 'no journey is given: an Unknown with its reason stands in its place' };
    }
    unmet.unshift('the journey marks no input, step or outcome, and no Unknown with its reason stands in its place');
    return failed();
  }

  const input = inputs[0];
  const outcome = outcomes[0];
  if (inputs.length > 1) unmet.push(`the journey names ${inputs.length} starting inputs, where it gives one`);
  if (outcomes.length > 1) unmet.push(`the journey names ${outcomes.length} outcomes, where it gives one`);
  const empty = (inner: ElementNode): boolean => words(textOf(inner)) === '';
  if (input === undefined || empty(input)) unmet.push('the journey names no starting input (data-pex-input)');
  else if (kindOf(input) === undefined) unmet.push('the journey\'s input carries no kind of statement: it is a block of a kind, never framing');
  if (outcome === undefined || empty(outcome)) unmet.push('the journey names no outcome (data-pex-outcome)');
  else if (kindOf(outcome) === undefined) unmet.push('the journey\'s outcome carries no kind of statement: it is a block of a kind, never framing');
  if (steps.length < 2) unmet.push(`the journey holds ${steps.length === 0 ? 'no step' : 'one step'} between its input and its outcome, where it needs two or more`);
  const kindless = steps.filter((step) => kindOf(step) === undefined).length;
  if (kindless > 0) unmet.push(`${kindless === 1 ? 'a step carries' : `${kindless} steps carry`} no kind of statement: each step is a block of a kind, never framing`);
  const blank = steps.filter(empty).length;
  if (blank > 0) unmet.push(`${blank === 1 ? 'a step holds' : `${blank} steps hold`} no text`);
  const before = (left: ElementNode, right: ElementNode): boolean => (left.close ?? left.open).end <= right.open.start;
  const overlap = (left: ElementNode, right: ElementNode): boolean => !before(left, right) && !before(right, left);
  if (input !== undefined && steps.some((step) => overlap(input, step))) unmet.push('a step overlaps the journey\'s input');
  else if (input !== undefined && steps.some((step) => before(step, input))) unmet.push('a step stands before the journey\'s input');
  if (outcome !== undefined && steps.some((step) => overlap(step, outcome))) unmet.push('a step overlaps the journey\'s outcome');
  else if (outcome !== undefined && steps.some((step) => before(outcome, step))) unmet.push('a step stands after the journey\'s outcome');
  if (steps.some((step, index) => index > 0 && !before(steps.at(index - 1)!, step))) unmet.push('one journey step contains another');

  // The opening-to-journey link was checked above. Follow the route onward from the journey, without backtracking
  // through the opening. On the journey page itself a block must start after the complete outcome.
  const reachable = new Set<string>([page.site]);
  const links = new Map(pages.map((one) => [one.site, one.linksTo]));
  for (const site of reachable) {
    for (const target of links.get(site) ?? []) {
      if (target !== opening?.page.site) reachable.add(target);
    }
  }
  const after = (candidate: { page: ContractPage; element: ElementNode }): boolean => candidate.page.site === page.site
    ? outcome !== undefined && before(outcome, candidate.element)
    : reachable.has(candidate.page.site);
  const isBlock = (candidate: { page: ContractPage; element: ElementNode }): boolean =>
    candidate.page.statements.blocks.includes(candidate.element) && kindOf(candidate.element) !== undefined && !empty(candidate.element);
  const following = [...marked(pages, 'data-pex-branch'), ...marked(pages, 'data-pex-limit')].filter(after);
  const branches = following.filter(isBlock);
  const fixed = pages.flatMap((one) => one.statements.blocks.map((block) => ({ page: one, element: block })))
    .filter((candidate) => after(candidate) && words(textOf(candidate.element)) === NO_BRANCH_OR_LIMIT);
  if (branches.length === 0 && fixed.length === 0) {
    unmet.push('no block of a kind marked as a branch or a limit follows the journey where a reader reaches it, nor the fixed form saying the author identified none');
  } else if (following.some(({ element }) => kindOf(element) === undefined)) {
    unmet.push('a branch or limit carries no kind of statement: each is a block of a kind, never framing');
  }
  if (unmet.length > 0) return failed();
  return {
    check: 'journey', result: 'passed',
    detail: `the journey names its input and its outcome, holds ${steps.length} steps each of a kind, and ${branches.length > 0 ? `is followed by ${branches.length === 1 ? 'a branch or limit' : `${branches.length} branches or limits`}` : 'is followed by the fixed form saying the author identified no branch or limit'}`,
  };
}
