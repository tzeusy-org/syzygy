// PEX-REQ-021 — Internal links and fragments resolve. A checker publishes a fixture candidate holding a good link, a link to a
// missing page, a link to a missing fragment and one external link; the external one names a loopback server the checker runs,
// so a request to it would be seen at the network boundary.
//
// Oracle: the checker's crawler reads every published file and resolves every internal link and fragment against them; each
// unresolved one is recorded as failed and marked in place; the external link carries the external mark. The denominator is
// every link the crawler finds, the shell's included. The crawler is the checker's and reads files.
import { readdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join, posix, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkLinks } from '@syzygy/polaris-explanation';
import {
  page, readHtml, readText, runWithCandidate, withoutShell, walk, type CheckerElement, type PublishedRun,
} from './publication-fixtures.testkit.js';

/** Every file under `root`, by its path relative to it with `/` between segments. */
function filesUnder(root: string): string[] {
  const found: string[] = [];
  const visit = (directory: string): void => {
    for (const name of readdirSync(directory).sort()) {
      const full = join(directory, name);
      if (statSync(full).isDirectory()) visit(full);
      else found.push(relative(root, full).split(sep).join('/'));
    }
  };
  visit(root);
  return found;
}

interface Crawled {
  readonly page: string;
  readonly href: string;
  readonly verdict: 'resolves' | 'unresolved' | 'external';
  /** The element after the link among its parent's children, if any. */
  readonly next: CheckerElement | undefined;
}

/** The checker's crawler: every link of every published page, resolved against the published files. */
function crawl(site: string): Crawled[] {
  const files = filesUnder(site);
  const trees = new Map(files.filter((file) => file.endsWith('.html')).map((file) => [file, readHtml(readText(join(site, file)))] as const));
  const ids = (file: string): Set<string> => new Set([...walk(trees.get(file)!)].map((element) => element.attributes['id']).filter((id): id is string => id !== undefined));
  const crawled: Crawled[] = [];
  for (const [file, tree] of trees) {
    const visit = (node: CheckerElement): void => {
      const elements = node.children.filter((child): child is CheckerElement => typeof child !== 'string');
      elements.forEach((element, index) => {
        if (element.tag === 'a' && element.attributes['href'] !== undefined) {
          const href = element.attributes['href'];
          const next = elements[index + 1];
          if (/^[a-z][a-z0-9+.-]*:|^\/\//iu.test(href)) {
            crawled.push({ page: file, href, verdict: 'external', next });
          } else {
            const [path, fragment] = href.split('#') as [string, string | undefined];
            const target = path === '' ? file : posix.normalize(posix.join(posix.dirname(file), path));
            const exists = files.includes(target) && (fragment === undefined || fragment === '' || (trees.has(target) && ids(target).has(fragment)));
            crawled.push({ page: file, href, verdict: exists ? 'resolves' : 'unresolved', next });
          }
        }
        visit(element);
      });
    };
    visit(tree);
  }
  return crawled;
}

describe('PEX-REQ-021: internal links and fragments resolve', () => {
  let run: PublishedRun;
  let server: Server;
  const requests: string[] = [];
  let outside = '';
  beforeAll(async () => {
    server = createServer((request, response) => {
      requests.push(request.url ?? '');
      response.end('');
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    outside = `http://127.0.0.1:${typeof address === 'object' && address !== null ? address.port : 0}/outside`;
    run = await runWithCandidate({
      'start.html': page('Start', [
        '<main>',
        '<h1 data-pex-framing="">Links</h1>',
        '<p data-pex-framing="">A <a href="other.html">good link</a>, a <a href="other.html#here">good fragment</a>,',
        'a <a href="gone.html">missing page</a>, a <a href="other.html#nowhere">missing fragment</a>',
        `and an <a href="${outside}">outside page</a>.</p>`,
        '</main>',
      ].join('\n')),
      'other.html': page('Other', '<main><h1 id="here" data-pex-framing="">Here</h1></main>'),
    });
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('records each unresolved link as a failed check, and marks it where it stands', () => {
    const crawled = crawl(run.site);
    const unresolved = crawled.filter((link) => link.verdict === 'unresolved');
    expect(unresolved.map((link) => [link.page, link.href])).toEqual([['pages/start.html', 'gone.html'], ['pages/start.html', 'other.html#nowhere']]);
    for (const link of unresolved) {
      expect(link.next?.attributes['data-pex-shell']).toBe('failed-check');
      expect(link.next?.attributes['data-pex-check']).toBe('link');
    }
    const failed = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'link' && check['result'] === 'failed');
    expect(failed.map((check) => [check['subject'], check['detail']])).toEqual([
      ['pages/start.html#pex-link-1', 'the link to gone.html does not resolve: the site holds no file pages/gone.html'],
      ['pages/start.html#pex-link-2', 'the link to other.html#nowhere does not resolve: pages/other.html holds no element with the id nowhere'],
    ]);
    const failures = ((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[]);
    expect(failures.map((failure) => [failure['class'], failure['subject']])).toEqual([
      // The fixture marks no opening and no journey (x0j4.6.1).
      ['opening-or-journey', 'index.html#pex-check-opening'],
      ['opening-or-journey', 'index.html#pex-check-journey'],
      ['link', 'pages/start.html#pex-link-1'],
      ['link', 'pages/start.html#pex-link-2'],
    ]);
  });

  it('keeps every authored link: removing the shell\'s marks gives the authored page back', () => {
    const identity = (run.record['candidates'] as { identity: string }[])[0]!.identity;
    for (const name of ['start.html', 'other.html']) {
      const authored = readText(join(run.out, 'candidates', identity, 'authored', name));
      expect(withoutShell(readHtml(readText(join(run.site, 'pages', name))))).toEqual(readHtml(authored));
    }
  });

  it('marks the external link as external, and nothing requests it', () => {
    const external = crawl(run.site).filter((link) => link.verdict === 'external');
    expect(external.map((link) => [link.page, link.href, link.next?.attributes['data-pex-shell']])).toEqual([['pages/start.html', outside, 'external']]);
    expect(requests).toEqual([]);
  });

  it('marks an outside link as external however its address is spelled, as a browser reads it, and nothing requests it', async () => {
    // #1205 review S1: a reference or a leading space in the address is decoded and trimmed by the browser, which follows the
    // link out; the check reads the address the same way.
    const spelled = await runWithCandidate({
      'spelled.html': page('Spelled', [
        '<main>',
        `<p data-pex-framing="">One <a href="${outside.replace('http:', 'http&#58;')}/1">a</a>, two <a href=" ${outside}/2">b</a>,`,
        `three <a href="&#104;${outside.slice(1)}/3">c</a>.</p>`,
        '</main>',
      ].join('\n')),
    });
    const checks = (spelled.record['checks'] as Record<string, unknown>[])
      .filter((check) => check['check'] === 'link' && String(check['subject']).startsWith('pages/spelled.html'))
      .map((check) => check['result']);
    // The shell's link to the disclosure page and back to the contents, then the three outside links.
    expect(checks).toEqual(['passed', 'passed', 'external', 'external', 'external']);
    const main = [...walk(readHtml(readText(join(spelled.site, 'pages', 'spelled.html'))))].find((element) => element.tag === 'p' && element.attributes['data-pex-framing'] !== undefined)!;
    const elements = main.children.filter((child): child is CheckerElement => typeof child !== 'string');
    expect(elements.filter((element) => element.tag === 'a').map((link) => elements[elements.indexOf(link) + 1]?.attributes['data-pex-shell'])).toEqual(['external', 'external', 'external']);
    expect(requests).toEqual([]);
  });

  // The #1215 review's S3 (syzygy-x0j4.22): before #1215 the link check looked a target up by plain index, so a link to a name
  // every object inherits read as resolving where the site holds no such file, a pass with no evidence under it (VIS-2); and an
  // element named like one threw in admission (`TypeError: parents2.has is not a function`), so publication stopped. The record
  // of both, before and after, is docs/evidence/syzygy-x0j4-22/inherited-names-2026-12-09.json. Each is pinned by literal href or
  // tag. An authored page cannot write such a link (admission admits only a page of the site, a fragment or an outside link), so
  // the link check is pinned on the core's checker directly, over a page at the shell's level.
  it('fails a link to a name every object inherits, which the site does not hold (the #1215 review S3)', () => {
    const linking = page('Inherited', '<main><p><a href="../constructor">a</a> <a href="../__proto__">b</a> <a href="../hasOwnProperty">c</a> <a href="../toString">d</a></p></main>');
    expect(checkLinks({ 'pages/a.html': linking }, []).map((link) => [link.href, link.result, link.detail])).toEqual([
      ['../constructor', 'fails', 'the site holds no file constructor'],
      ['../__proto__', 'fails', 'the site holds no file __proto__'],
      ['../hasOwnProperty', 'fails', 'the site holds no file hasOwnProperty'],
      ['../toString', 'fails', 'the site holds no file toString'],
    ]);
  });

  it('refuses an authored page that links to such a name, so no check of it passes (the #1215 review S3)', async () => {
    const inherited = await runWithCandidate({
      'inherited.html': page('Inherited', '<main><p data-pex-framing="">One <a href="../constructor">a</a>, two <a href="../__proto__">b</a>, three <a href="../hasOwnProperty">c</a>.</p></main>'),
    });
    const candidate = (inherited.record['candidates'] as Record<string, unknown>[])[0]!;
    expect(candidate['refused']).toEqual([{
      path: 'inherited.html',
      classes: ['unlisted-construct'],
      found: [
        'unlisted-construct: the address "../constructor" in href on <a>',
        'unlisted-construct: the address "../__proto__" in href on <a>',
        'unlisted-construct: the address "../hasOwnProperty" in href on <a>',
      ],
      notice: 'pages/inherited.html',
    }]);
    const checks = (inherited.record['checks'] as Record<string, unknown>[])
      .filter((check) => check['check'] === 'link' && String(check['subject']).startsWith('pages/inherited.html'));
    expect(checks.map((check) => [check['subject'], check['result'], check['detail']])).toEqual([
      ['pages/inherited.html: ../disclosure.html', 'passed', 'the link reaches disclosure.html'],
      ['pages/inherited.html: ../index.html', 'passed', 'the link reaches index.html'],
    ]);
  });

  it('refuses a page with an element named like an inherited member, and publishes the rest (the #1215 review S3)', async () => {
    const named = await runWithCandidate({
      'named.html': page('Named', '<main><p data-pex-framing="">A <constructor>b</constructor> c.</p></main>'),
      'plain.html': page('Plain', '<main><p data-pex-framing="">Plain.</p></main>'),
    });
    expect(named.result.status).toBe(0);
    const candidate = (named.record['candidates'] as Record<string, unknown>[])[0]!;
    expect(candidate['refused']).toEqual([
      { path: 'named.html', classes: ['unlisted-construct'], found: ['unlisted-construct: the HTML element <constructor>'], notice: 'pages/named.html' },
    ]);
    expect(withoutShell(readHtml(readText(join(named.site, 'pages', 'plain.html'))))).toEqual(readHtml(page('Plain', '<main><p data-pex-framing="">Plain.</p></main>')));
  });

  it('checks every link the crawler finds, the shell\'s included, and fails none the crawler resolves', () => {
    // The source and disclosure pages are written when the run stops, after publication checked the site's links: their links
    // are checked and recorded at the stop (syzygy-x0j4.21), so every link the crawler finds has a recorded result.
    const crawled = crawl(run.site);
    const recorded = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'link');
    expect(recorded.length).toBe(crawled.length);
    expect(recorded.filter((check) => check['result'] === 'passed').length).toBe(crawled.filter((link) => link.verdict === 'resolves').length);
    // The external link is recorded `external`, never as a check that did not run (syzygy-x0j4.20 item 12).
    expect(recorded.filter((check) => check['result'] === 'external').length).toBe(1);
    expect(recorded.filter((check) => check['result'] === 'not-run').length).toBe(0);
    // Ten, each of the four pages publication writes links to the disclosure page (PEX-REQ-004), and the evidence page links
    // back to the contents (x0j4.24); and the source and disclosure pages' one link each, to the disclosure page.
    expect(crawled.length).toBe(17);
    expect(recorded.filter((check) => /^(?:source|disclosure)\.html: /u.test(String(check['subject']))).map((check) => [check['subject'], check['result'], check['detail']])).toEqual([
      ['disclosure.html: disclosure.html', 'passed', 'the link reaches disclosure.html'],
      ['source.html: disclosure.html', 'passed', 'the link reaches disclosure.html'],
    ]);
  });
});
