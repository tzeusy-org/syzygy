// PEX-REQ-022 — A failed reference is shown as failed, and a resolving one is never called proof. A checker publishes the
// fixture of PEX-REQ-020 and sweeps the shell's wording and the run record's result vocabulary.
//
// Oracle: each of the four failing references has a failure mark inside the block of its claim, and each block is still
// present. The wordings for check results and kinds, collected from the shell and the run record of the fixture, contain none
// of *true*, *verified*, *correct*, *proven*, *proves* or *observed*; each page with a mark holds the required sentence beside
// its first mark. The word list and the sweep are the checker's. A second candidate, whose every reference resolves, shows the
// passing case: the site says the cited text exists at the pinned commit, and nowhere that a statement is verified.
import { readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { REFS, SUBJECT } from './evidence-fixtures.testkit.js';
import {
  page, readHtml, readText, runWithCandidate, textUnder, walk, withoutShell, type CheckerElement, type CheckerNode, type PublishedRun,
} from './publication-fixtures.testkit.js';

const FORBIDDEN = /\b(?:true|verified|correct|proven|proves|observed)\b/iu;
const SENTENCE = 'What a check shows: a resolving reference shows only that the cited text exists at the pinned commit, not that a statement is right.';

function htmlFiles(site: string): string[] {
  const found: string[] = [];
  const visit = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      if (statSync(full).isDirectory()) visit(full);
      else if (name.endsWith('.html')) found.push(relative(site, full).split(sep).join('/'));
    }
  };
  visit(site);
  return found;
}

/** The shell's wording on a page: the text of every element it marks as its own, and, on a page the shell writes whole, all
 * its text but the source's lines quoted on the evidence page. */
function shellWording(file: string, tree: CheckerElement): string[] {
  const whole = !file.startsWith('pages/') || [...walk(tree)].some((element) => element.attributes['data-pex-shell'] === 'refusal');
  if (whole) {
    const strip = (node: CheckerElement): CheckerElement => ({
      ...node,
      children: node.children.filter((child) => typeof child === 'string' || child.attributes['data-pex'] !== 'cited-text')
        .map((child): CheckerNode => (typeof child === 'string' ? child : strip(child))),
    });
    return [textUnder(strip(tree))];
  }
  return [...walk(tree)].filter((element) => element.attributes['data-pex-shell'] !== undefined).map((element) => textUnder(element));
}

/** The run record's wording for check results, kinds and trust failures. */
function recordWording(record: Record<string, unknown>): string[] {
  const candidate = (record['candidates'] as Record<string, unknown>[])[0]!;
  const checks = (record['checks'] as Record<string, unknown>[]).flatMap((check) => [String(check['result']), String(check['detail'])]);
  const failures = (candidate['trustFailures'] as Record<string, unknown>[]).map((failure) => String(failure['detail']));
  const references = (candidate['evidenceReferences'] as Record<string, unknown>[]).flatMap((ref) => [String(ref['result']), String(ref['reason'] ?? '')]);
  return [...checks, ...failures, ...references];
}

/** The first element in document order that is a failed or unrun check's mark, and the element after it among its siblings. */
function firstMark(tree: CheckerElement): { mark: CheckerElement; next: CheckerElement | undefined } | undefined {
  const visit = (node: CheckerElement): { mark: CheckerElement; next: CheckerElement | undefined } | undefined => {
    const elements = node.children.filter((child): child is CheckerElement => typeof child !== 'string');
    for (const [index, element] of elements.entries()) {
      if (['failed-check', 'check-not-run'].includes(element.attributes['data-pex-shell'] ?? '')) return { mark: element, next: elements[index + 1] };
      const inner = visit(element);
      if (inner !== undefined) return inner;
    }
    return undefined;
  };
  return visit(tree);
}

describe('PEX-REQ-022: a failed reference is shown as failed, and a resolving one is never called proof', () => {
  let run: PublishedRun;
  let passing: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate({ 'refs.html': REFS }, { subject: SUBJECT });
    passing = await runWithCandidate({
      'good.html': page('Good', [
        '<main>',
        // An opening and a journey that pass their checks with no reference (x0j4.6.1), so the site carries no check mark.
        '<section data-pex-opening=""><p data-pex-kind="unknown"><span data-pex-reason="">The subject declares no purpose in the files admitted for this run.</span></p></section>',
        '<section data-pex-journey=""><p data-pex-kind="unknown">No journey is given: <span data-pex-reason="">the fixture holds two statements only</span>.</p></section>',
        '<p data-pex-kind="implementation" data-pex-ref="src/run.py#L1">It imports sys.</p>',
        '<p data-pex-kind="declares"><q data-pex-ref="docs/promise.md#L5" data-pex-quote="">It keeps no state between runs.</q></p>',
        '</main>',
      ].join('\n')),
    }, { subject: SUBJECT });
  });

  it('keeps each failing reference\'s block, with a failure mark inside it', () => {
    const published = readHtml(readText(join(run.site, 'pages', 'refs.html')));
    const blocks = [...walk(published)].filter((element) => element.tag === 'p' && element.attributes['data-pex-kind'] !== undefined);
    const failing = blocks.filter((block) => [...walk(block)].some((element) => element.attributes['data-pex-shell'] === 'failed-check' && element.attributes['data-pex-check'] === 'reference'));
    expect(failing.map((block) => textUnder(withoutShell(block)))).toEqual([
      'Statement 2.',
      'Statement 3.',
      'Statement 4.',
      'Statement 5: It keeps some state between runs.',
    ]);
    // Every authored block is still there, in order, with its text.
    const authored = [...walk(readHtml(REFS))].filter((element) => element.tag === 'p').map((element) => textUnder(element));
    expect(blocks.map((block) => textUnder(withoutShell(block)))).toEqual(authored);
    expect(blocks.length).toBe(6);
  });

  it('uses none of the checker\'s words of proof or observation in the shell\'s wording or the run record\'s', () => {
    for (const target of [run, passing]) {
      const wordings = htmlFiles(target.site).flatMap((file) => shellWording(file, readHtml(readText(join(target.site, file)))));
      expect(wordings.length).toBeGreaterThan(0);
      expect(wordings.filter((wording) => FORBIDDEN.test(wording))).toEqual([]);
      expect(recordWording(target.record).filter((wording) => FORBIDDEN.test(wording))).toEqual([]);
    }
    // The sweep bites: the word list finds a planted wording.
    expect(FORBIDDEN.test('The statement is Verified.')).toBe(true);
  });

  it('states, beside the first mark of every page that carries one, what a resolving reference shows', () => {
    const marked: string[] = [];
    for (const file of htmlFiles(run.site)) {
      const first = firstMark(readHtml(readText(join(run.site, file))));
      if (first === undefined) continue;
      marked.push(file);
      expect(first.next?.attributes['data-pex-shell'], file).toBe('what-a-check-shows');
      expect(textUnder(first.next!), file).toBe(SENTENCE);
    }
    // The fixture marks no opening and no journey, so the contents carries both failed checks in its route section (x0j4.6.1).
    expect(marked).toEqual(['evidence.html', 'index.html', 'pages/refs.html']);
  });

  it('states the same sentence beside a page\'s first mark when that mark is a check not run (#1205 review N6, E7)', async () => {
    const unrun = await runWithCandidate({
      'dot.html': page('Dot', [
        '<main>',
        '<figure data-pex-figure="" data-pex-framing="">',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="10" fill="#333"></circle></svg>',
        '<figcaption>A dot</figcaption>',
        '<div data-pex-text-equivalent=""><p>A dark dot.</p></div>',
        '</figure>',
        '</main>',
      ].join('\n')),
    }, { subject: SUBJECT });
    const first = firstMark(readHtml(readText(join(unrun.site, 'pages', 'dot.html'))))!;
    expect([first.mark.attributes['data-pex-shell'], first.next?.attributes['data-pex-shell'], textUnder(first.next!)]).toEqual(['check-not-run', 'what-a-check-shows', SENTENCE]);
  });

  it('says on a site whose references all resolve that the cited text exists at the pinned commit, and carries no check mark', () => {
    const evidence = readHtml(readText(join(passing.site, 'evidence.html')));
    const entries = [...walk(evidence)].filter((element) => element.tag === 'li' && element.attributes['id']?.startsWith('pex-ref-'));
    expect(entries.length).toBe(2);
    for (const entry of entries) expect(textUnder(entry)).toContain('The cited text exists at the pinned commit:');
    for (const file of htmlFiles(passing.site)) expect(firstMark(readHtml(readText(join(passing.site, file)))), file).toBeUndefined();
  });
});
