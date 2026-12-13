// PEX-REQ-013 — The site works offline and by keyboard along its primary reading route. Opened from local files with no network,
// every page, style, figure and evidence route renders with no missing resource; every stop of the primary reading route is
// reachable and operable by keyboard alone, with focus visible. A failed load or stop is recorded as a trust failure of the
// candidate.
//
// Observable: the browser's resource-load results, focus position and computed styles. The browser run is the checker's: a
// headless Chrome with focus emulation on and the network emulated offline (site-browser.testkit.ts); the stop list is read from
// the published navigation, and the checker confirms it covers every figure by its own count of the published files. The test
// prints the browser build it ran on. With no Chrome installed (SYZYGY_POC_BROWSER unset and none on PATH) the browser rows
// skip, and say so in the run's output and on standard error (`browserForRows`); they are not passed. On CI they fail instead.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { filesUnder, sha256Hex } from './fixtures.testkit.js';
import { PLANTED_ASSIGNMENT } from './sessions.testkit.js';
import { page, readHtml, readText, runWithCandidate, walk, type PublishedRun } from './publication-fixtures.testkit.js';
import {
  browserForRows, focusRingPixels, inkPixels, launchBrowser, nextNavigation, openCaptured, prepareOffline, styleExpression, type Browser, type BrowserPage,
} from './site-browser.testkit.js';

const FIGURE = (name: string, ref: string): string => [
  '<figure data-pex-figure="" data-pex-kind="implementation">',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 40"><text x="10" y="20" data-pex-ref="${ref}">${name} in</text><text x="150" y="20">${name} out</text></svg>`,
  `<figcaption>${name}</figcaption>`,
  `<div data-pex-text-equivalent=""><p>${name} in, then ${name} out.</p></div>`,
  '</figure>',
].join('\n');

const FILES = {
  'a-opening.html': page('Opening', [
    '<main>',
    '<section data-pex-opening=""><h1 data-pex-framing="">What the fixture is for</h1><p data-pex-kind="declares" data-pex-ref="README.md#L1">It prints one line.</p></section>',
    // An Unknown with its reason in the journey's place, so the site passes the journey check (x0j4.6.1) and stays clean.
    '<section data-pex-journey=""><h2 data-pex-framing="">One run</h2><p data-pex-kind="unknown">How one run reads and prints is not set out: <span data-pex-reason="">this fixture is about loads and stops</span>.</p></section>',
    FIGURE('Reading', 'src/main.py#L1'),
    '</main>',
  ].join('\n'), '<link rel="stylesheet" href="look.css">\n'),
  'b-detail.html': page('Detail', `<main>\n${FIGURE('Printing', 'src/main.py#L1')}\n</main>`, '<link rel="stylesheet" href="look.css">\n'),
  'look.css': 'main { max-width: 40rem; }\nfigure { margin: 1rem 0; }\na { color: #003366; }\n',
};

const CITED_LINE = `    print("a long line with a continuous token: <${'b'.repeat(64)}&>")`;

const PROVIDER = 'm'.repeat(64);
const LONG_PAGE = `${'w'.repeat(64)}.html`;
const LONG_PATH = `src/${'W'.repeat(64)}.py`;
const WITHHELD = page('Withheld', `<p>${PLANTED_ASSIGNMENT}</p>`);

const ROUTE = 'nav[aria-label="Primary reading route"] a';

// A link on the shell's white and a link on an author background of the focus outline's own colour, #b3261e, which hid a
// one-colour ring (#1203 review S1).
const RING_FILES = {
  'a-ring.html': page('On the ring\'s colour', '<main>\n<p data-pex-framing="">Before <a id="ring-target" href="b-plain.html">the plain page</a> after.</p>\n</main>', '<link rel="stylesheet" href="ring.css">\n'),
  'b-plain.html': page('On white', '<main>\n<p data-pex-framing="">Before <a id="ring-target" href="a-ring.html">the ring page</a> after.</p>\n</main>'),
  'ring.css': 'main { background-color: #b3261e; padding: 1rem; }\n',
  // A link the shell's external mark follows at once: the mark is raised above later boxes, and the focused link above the
  // mark, so the mark does not cover the ring's right side (#1205 recheck B1b).
  'c-marked.html': page('A mark beside the link', '<main>\n<p data-pex-framing="">Before <a id="ring-target" href="https://example.invalid/page">an outside page</a> after.</p>\n</main>'),
};
const executable = browserForRows('PEX-REQ-013');

describe('PEX-REQ-013: the capability\'s own offline and keyboard checks', () => {
  it('records every published page\'s loads and every stop as passed on a clean site, and no trust failure', async () => {
    const run = await runWithCandidate(FILES);
    const checks = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['check'] === 'offline' || check['check'] === 'keyboard');
    expect(checks.map((check) => [check['check'], check['subject'], check['result']])).toEqual([
      ['offline', 'evidence.html', 'passed'],
      ['offline', 'index.html', 'passed'],
      ['offline', 'pages/a-opening.html', 'passed'],
      ['offline', 'pages/b-detail.html', 'passed'],
      ['keyboard', 'pages/a-opening.html#pex-opening-1', 'passed'],
      ['keyboard', 'pages/a-opening.html#pex-journey-1', 'passed'],
      // In reading order (x0j4.24): openings, journeys, figures, then the evidence routes.
      ['keyboard', 'pages/a-opening.html#pex-text-1', 'passed'],
      ['keyboard', 'pages/b-detail.html#pex-text-1', 'passed'],
      ['keyboard', 'evidence.html#pex-ref-1', 'passed'],
      ['keyboard', 'evidence.html#pex-ref-2', 'passed'],
      ['keyboard', 'evidence.html#pex-ref-3', 'passed'],
    ]);
    const clean = (run.record['candidates'] as Record<string, unknown>[])[0]!;
    expect(clean['renderedVisibility']).toEqual({ unknown: expect.stringMatching(/static/u) });
    expect((run.record['checks'] as Record<string, unknown>[]).some((check) => check['result'] === 'not-run')).toBe(false);
    expect(clean['trustFailures']).toEqual([]);
  });

  it('records a page that loads a stylesheet the site lacks as a failed offline check and a trust failure naming the resource', async () => {
    const run = await runWithCandidate({ ...FILES, 'b-detail.html': FILES['b-detail.html'].replace('look.css', 'absent.css') });
    const failed = (run.record['checks'] as Record<string, unknown>[]).filter((check) => check['result'] === 'failed');
    expect(failed.map((check) => [check['check'], check['subject'], check['detail']])).toEqual([
      ['offline', 'pages/b-detail.html', 'the page loads pages/absent.css, which the site does not hold'],
    ]);
    expect((run.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures']).toEqual([
      { class: 'offline-or-keyboard', foundBy: 'check:offline', subject: 'pages/b-detail.html', detail: 'the page loads pages/absent.css, which the site does not hold' },
    ]);
  });
});

describe.skipIf(executable === undefined)('PEX-REQ-013: the site works offline and by keyboard, in a browser', () => {
  let browser: Browser;
  let run: PublishedRun;
  let longNames: PublishedRun;
  let broken: PublishedRun;
  let ring: PublishedRun;
  beforeAll(async () => {
    run = await runWithCandidate(FILES, {
      policyIdentity: 'a'.repeat(64),
      subject: {
        first: { 'README.md': 'It prints one line.\n', 'src/main.py': `${CITED_LINE}\n` },
        later: { 'README.md': 'Later.\n' }, withhold: [],
      },
    });
    longNames = await runWithCandidate({
      [LONG_PAGE]: page('Guide', `<main><p data-pex-kind="implementation" data-pex-ref="${LONG_PATH}#L1">It prints one line.</p></main>`),
      'withheld.html': WITHHELD,
    }, {
      policyIdentity: 'a'.repeat(64),
      declaration: JSON.stringify({ providers: [{ name: PROVIDER, classes: ['code-content'] }] }),
      subject: { first: { [LONG_PATH]: `${CITED_LINE}\n` }, later: { 'README.md': 'Later.\n' }, withhold: [] },
    });
    ring = await runWithCandidate(RING_FILES);
    broken = await runWithCandidate({ ...FILES, 'b-detail.html': FILES['b-detail.html'].replace('look.css', 'absent.css') });
    browser = await launchBrowser(executable!);
    process.stdout.write(`PEX-REQ-013 browser build: ${browser.version} (${executable})\n`);
  }, 60_000);
  afterAll(async () => {
    await browser?.close();
  });

  const withPage = async <T>(use: (tab: BrowserPage) => Promise<T>): Promise<T> => {
    const tab = await browser.newPage();
    try {
      await prepareOffline(tab);
      return await use(tab);
    } finally {
      await tab.close();
    }
  };

  const htmlFiles = (site: string): string[] => filesUnder(site).filter((name) => name.endsWith('.html'));

  it.each([390, 1280])('keeps a wide table and diagram locally reachable by keyboard at %dpx (syzygy-lsqt)', async (width) => {
    const wide = page('Turns', [
      '<main><table><tr><th>Job</th><th>Priority</th><th>Outcome</th></tr><tr><td>A</td><td data-pex-ref="src/main.py#L1">3</td><td>Sent</td></tr></table>',
      '<figure data-pex-figure="" data-pex-kind="implementation">',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 660 146" width="660" height="146" font-size="16">',
      '<text x="8" y="78" data-pex-ref="src/main.py#L1">Start</text><text x="590" y="78">Finish</text></svg>',
      '<figcaption>One turn</figcaption><p data-pex-text-equivalent="">Start then Finish</p></figure>',
      FIGURE('Control', 'src/main.py#L1').replace('<svg ', '<svg class="fluid" width="660" '), '</main>',
    ].join('\n'), '<link rel="stylesheet" href="wide.css">');
    const target = await runWithCandidate({
      'wide.html': wide,
      'wide.css': 'table { width: 660px; } th { width: 210px; } .fluid { width: 100%; height: auto; } '
        + 'main > div, figure > span { width: 960px; font-size: 1px; }',
    });
    await withPage(async (tab) => {
      await tab.setViewport(width, 820);
      await tab.navigate(pathToFileURL(join(target.site, 'pages', 'wide.html')).href);
      const layout = await tab.evaluate<number[]>(`[
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        document.querySelector('table').offsetWidth, document.querySelector('svg').getBoundingClientRect().width,
        document.querySelector('svg text').getScreenCTM().a,
        Math.round(document.querySelector('.fluid').getBoundingClientRect().width) - document.querySelector('figure:last-child').clientWidth
      ]`);
      expect(layout).toEqual([0, 660, 660, 1, 0]);
      for (const [tag, first, last] of [['table', 'th', 'th:last-child'], ['svg', 'text', 'text:last-child']] as const) {
        const box = `document.querySelector('${tag}').parentElement`;
        for (let count = 0; count < 25 && !await tab.evaluate<boolean>(`document.activeElement === ${box}`); count += 1) {
          await tab.press('Tab');
        }
        expect(await tab.evaluate(`document.activeElement === ${box} && getComputedStyle(document.activeElement).outlineStyle === 'solid'`)).toBe(true);
        const visible = (selector: string) => tab.evaluate<boolean>(`(() => {
          const region = ${box}.getBoundingClientRect();
          const rect = document.querySelector('${tag} ${selector}').getBoundingClientRect();
          return rect.width > 0 && rect.left >= region.left - 1 && rect.right <= region.right + 1;
        })()`);
        expect(await visible(first)).toBe(true);
        expect(await visible(last)).toBe(width === 1280);
        if (width === 390) {
          for (let i = 0; i < 16; i += 1) {
            const key = { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 };
            await tab.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
            await tab.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
          }
          await expect.poll(() => visible(last), { timeout: 3000 }).toBe(true);
          expect(await tab.evaluate('window.scrollX')).toBe(0);
        }
      }
      expect(await tab.evaluate(`document.querySelector('[data-pex-text-equivalent]').innerText`)).toContain('Start then Finish');
      expect(await tab.evaluate(`document.querySelector('td a').getAttribute('href')`)).toMatch(/^\.\.\/evidence\.html#pex-ref-/u);
    });
  }, 60_000);

  // Measure the ink of the fixture's first line at the actual landing, excluding links and shell labels.
  const stopInk = async (tab: BrowserPage): Promise<number> => {
    const box = await tab.evaluate<{ x: number; y: number; width: number; height: number } | null>(`(() => {
      const target = document.getElementById(location.hash.slice(1));
      const text = target.querySelector('pre') || target.closest('[data-pex-text-equivalent]')?.querySelector('p')
        || target.closest('[data-pex-opening], [data-pex-journey]')?.querySelector('p')
        || target.closest('figure')?.querySelector('svg text');
      const range = document.createRange();
      const words = [...text.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
      range.selectNodeContents(words);
      range.setStart(words, words.textContent.length - words.textContent.trimStart().length);
      const rect = range.getClientRects()[0];
      if (!rect || rect.width <= 0 || rect.height <= 0 || rect.top < 0 || rect.bottom > innerHeight
        || rect.left < 0 || rect.right > innerWidth) return null;
      return { x: rect.x + scrollX, y: rect.y + scrollY, width: rect.width, height: rect.height };
    })()`);
    return box === null ? 0 : inkPixels(tab, box);
  };

  const focusLink = async (tab: BrowserPage, selector: string, index: number): Promise<number> => {
    const target = { selector, index };
    const before = await tab.evaluate<string[]>(styleExpression(target));
    const ring = await focusRingPixels(tab, target);
    expect(await tab.evaluate(`document.activeElement === document.querySelectorAll(${JSON.stringify(selector)})[${index}]`)).toBe(true);
    expect(await tab.evaluate<string[]>(styleExpression('active'))).not.toEqual(before);
    expect(ring.differing).toBeGreaterThanOrEqual(ring.perimeter);
    expect(Math.min(...Object.values(ring.sides))).toBeGreaterThan(0);
    return ring.tabs;
  };

  it('refuses white text on the shell and collapsed equivalents, keeping visible text and static results separate', async () => {
    const candidate = await runWithCandidate({
      ...FILES,
      'look.css': FILES['look.css'] + 'figure { background-color: #ffffff; } figure p { color: #ffffff; }',
      'tiny.html': FILES['b-detail.html'].replace('look.css', 'tiny.css'),
      'tiny.css': 'figure p { font-size: 0.001px; }',
    });
    const record = (candidate.record['candidates'] as Record<string, unknown>[])[0]!;
    const failures = record['trustFailures'] as Record<string, unknown>[];
    expect(failures.filter((failure) => failure['class'] === 'refused-page').map((failure) => failure['subject']))
      .toEqual(['pages/a-opening.html', 'pages/b-detail.html', 'pages/tiny.html']);
    await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(join(run.site, 'pages/a-opening.html')).href + '#pex-text-1');
      expect(await stopInk(tab)).toBeGreaterThan(0);
      // Negative control for the browser oracle, independent of the admission result.
      await tab.evaluate("document.querySelector('[data-pex-text-equivalent] p').style.color = 'white'");
      expect(await stopInk(tab)).toBe(0);
      expect(await tab.evaluate(`(() => {
        const text = document.querySelector('[data-pex-text-equivalent] p');
        text.style.cssText = 'font-size: 0.001px';
        return text.getBoundingClientRect().height;
      })()`)).toBe(0);
    });
  });

  it('distinguishes a reachable target from hidden or clipped text in the offline browser', async () => {
    const withInk = (color: string) => runWithCandidate({
      ...FILES,
      'look.css': FILES['look.css'] + `figure { background-color: #eee; } figure p { color: ${color}; }`,
    });
    const hidden = await withInk('#eee');
    const refused = (hidden.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[];
    expect(refused.filter((failure) => failure['class'] === 'refused-page').map((failure) => failure['subject']))
      .toEqual(['pages/a-opening.html', 'pages/b-detail.html']);

    const site = await withInk('#222');
    const subject = 'pages/a-opening.html#pex-text-1';
    const candidate = (site.record['candidates'] as Record<string, unknown>[])[0]!;
    expect(site.record['checks']).toContainEqual(expect.objectContaining({ check: 'keyboard', subject, result: 'passed' }));
    expect(candidate['renderedVisibility']).toEqual({ unknown: expect.stringMatching(/static/u) });
    expect(candidate['trustFailures']).toEqual([]);
    await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(join(site.site, 'index.html')).href);
      await focusLink(tab, ROUTE, 2);
      const navigated = nextNavigation(tab);
      await tab.press('Enter');
      await navigated;
      expect(await tab.evaluate('location.href')).toBe(pathToFileURL(site.site).href + '/' + subject);
      // Change only the rendering. The published bytes and the keyboard target stay fixed.
      const text = "document.querySelector('[data-pex-text-equivalent] p')";
      expect(await stopInk(tab)).toBeGreaterThan(0);
      for (const style of ['color: #eee', 'clip-path: inset(0 100% 0 0)']) {
        await tab.evaluate(`${text}.style.cssText = ${JSON.stringify(style)}`);
        expect(await stopInk(tab), style).toBe(0);
        await tab.evaluate(`${text}.style.cssText = ''`);
        expect(await stopInk(tab), style).toBeGreaterThan(0);
      }
    });
  });

  it('loads every published page offline with no failed load and no request outside the site', async () => {
    const pages = htmlFiles(run.site);
    expect(pages).toEqual(['disclosure.html', 'evidence.html', 'index.html', 'pages/a-opening.html', 'pages/b-detail.html', 'source.html']);
    const prefix = pathToFileURL(run.site).href;
    for (const name of pages) {
      const load = await withPage((tab) => openCaptured(tab, join(run.site, name)));
      expect(load.failed, name).toEqual([]);
      expect(load.requests, name).toContain(`${prefix}/shell.css`);
      expect(load.requests.filter((url) => !url.startsWith(`${prefix}/`)), name).toEqual([]);
    }
  });

  it('sees the failed load of a missing stylesheet, which the run recorded as a trust failure of the candidate', async () => {
    const load = await withPage((tab) => openCaptured(tab, join(broken.site, 'pages', 'b-detail.html')));
    expect(load.failed.map((failure) => failure.url.slice(pathToFileURL(broken.site).href.length))).toEqual(['/pages/absent.css']);
    const recorded = ((broken.record['candidates'] as Record<string, unknown>[])[0]!['trustFailures'] as Record<string, unknown>[])
      .map((failure) => [failure['class'], failure['subject']]);
    expect(recorded).toEqual([['offline-or-keyboard', 'pages/b-detail.html']]);
  });

  it('shows the focus ring in pixels, a band at least one pixel wide all round the link, on white and on the ring\'s own colour', async () => {
    const seen: [string, boolean][] = [];
    for (const name of ['b-plain.html', 'a-ring.html']) {
      const ringPixels = await withPage(async (tab) => {
        await tab.navigate(pathToFileURL(join(ring.site, 'pages', name)).href);
        return focusRingPixels(tab, 'ring-target');
      });
      process.stdout.write(`PEX-REQ-013 focus ring on ${name}: ${ringPixels.differing} pixels changed, perimeter ${ringPixels.perimeter}, ${ringPixels.tabs} Tab presses\n`);
      seen.push([name, ringPixels.differing >= ringPixels.perimeter]);
    }
    expect(seen).toEqual([['b-plain.html', true], ['a-ring.html', true]]);
    await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(join(ring.site, 'pages/b-plain.html')).href);
      await tab.evaluate(`document.getElementById('ring-target').style.cssText = 'outline: none; box-shadow: none'`);
      expect((await focusRingPixels(tab, 'ring-target')).differing).toBe(0);
    });
  });

  it('shows the focus ring on every side of a link a shell mark follows at once (#1205 recheck B1b)', async () => {
    const ringPixels = await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(join(ring.site, 'pages', 'c-marked.html')).href);
      return focusRingPixels(tab, 'ring-target');
    });
    process.stdout.write(`PEX-REQ-013 focus ring beside a mark: ${JSON.stringify(ringPixels.sides)}, ${ringPixels.tabs} Tab presses\n`);
    const { sides, width, height } = ringPixels;
    // Each side changes along at least its own length: one band of the ring, at least a pixel deep, the whole way along.
    expect([sides.top >= width, sides.right >= height, sides.bottom >= width, sides.left >= height]).toEqual([true, true, true, true]);
  });

  it('takes the reader back from each evidence entry to the statement that cites it, by Tab and Enter alone (x0j4.24)', async () => {
    const evidence = join(run.site, 'evidence.html');
    const CITED_BY = 'li[id^="pex-ref-"] a';
    const links = await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(evidence).href);
      return tab.evaluate<string[]>(`[...document.querySelectorAll(${JSON.stringify(CITED_BY)})].map((a) => a.closest('li').id + ' ' + a.getAttribute('href'))`);
    });
    expect(links).toEqual([
      'pex-ref-1 pages/a-opening.html#pex-figure-1',
      'pex-ref-2 pages/a-opening.html#pex-cite-1',
      'pex-ref-3 pages/b-detail.html#pex-figure-1',
    ]);
    const landings: string[] = [];
    for (const [index] of links.entries()) {
      landings.push(await withPage(async (tab) => {
        await tab.navigate(pathToFileURL(evidence).href);
        for (let tabs = 0; tabs < 40; tabs += 1) {
          if (await tab.evaluate<boolean>(`document.activeElement === document.querySelectorAll(${JSON.stringify(CITED_BY)})[${index}]`)) break;
          await tab.press('Tab');
        }
        const navigated = nextNavigation(tab);
        await tab.press('Enter');
        await navigated;
        // Where the reader lands: the target exists, is in view, and opens the statement (or figure) carrying the reference.
        return tab.evaluate<string>(`(() => {
          const target = document.getElementById(location.hash.slice(1));
          if (target === null) return 'no target';
          const holder = target.parentElement;
          const cited = holder.matches('[data-pex-ref]') ? holder : holder.querySelector('[data-pex-ref]');
          const top = target.getBoundingClientRect().top;
          const inView = top >= 0 && top < window.innerHeight;
          return location.href.slice(location.href.indexOf('/site/') + 6) + ' ' + (cited === null ? 'no reference' : cited.getAttribute('data-pex-ref')) + ' ' + (inView ? 'in view' : 'out of view');
        })()`);
      }));
    }
    expect(landings).toEqual([
      'pages/a-opening.html#pex-figure-1 src/main.py#L1 in view',
      'pages/a-opening.html#pex-cite-1 README.md#L1 in view',
      'pages/b-detail.html#pex-figure-1 src/main.py#L1 in view',
    ]);
  }, 60_000);

  it('lands each shell anchor of a table, row group or grouped description list where the text has it, inside the container (#1220 review N1)', async () => {
    const containers = await runWithCandidate({
      'c-containers.html': page('Containers', [
        '<main>',
        '<table data-pex-opening=""><tbody data-pex-kind="declares" data-pex-ref="README.md#L1"><tr><td>Row one</td></tr></tbody></table>',
        '<dl data-pex-journey=""><div><dt data-pex-kind="declares" data-pex-ref="README.md#L1">Term</dt><dd data-pex-framing="">Its meaning.</dd></div></dl>',
        '<table id="jobs"><tr><th>Name</th><th>Due</th><th>Paused</th><th>Priority</th><th data-pex-ref="src/main.py#L1">Failures</th><th>Would send succeed?</th></tr></table>',
        '</main>',
      ].join('\n')),
    });
    const file = join(containers.site, 'pages', 'c-containers.html');
    // The citation may add height, but should not widen this already crowded table on a phone.
    await withPage(async (tab) => {
      await tab.setViewport(390, 820);
      await tab.navigate(pathToFileURL(file).href);
      const widths = await tab.evaluate<{ published: number; withoutLink: number; label: string }>(`(() => {
        const table = document.getElementById('jobs');
        const link = table.querySelector('[data-pex-shell="evidence-route"]');
        const label = link.innerText.trim();
        const published = table.offsetWidth;
        link.remove();
        return { published, withoutLink: table.offsetWidth, label };
      })()`);
      expect(widths.label).toBe('[evidence: src/main.py, line 1]');
      expect(widths.published).toBe(widths.withoutLink);
    });
    const landings: string[] = [];
    for (const id of ['pex-opening-1', 'pex-cite-1', 'pex-journey-1', 'pex-cite-2']) {
      landings.push(await withPage(async (tab) => {
        await tab.navigate(`${pathToFileURL(file).href}#${id}`);
        // In the browser's tree, as parsed: the element the anchor sits in, and the container and reference that hold it.
        return tab.evaluate<string>(`(() => {
          const target = document.getElementById(${JSON.stringify(id)});
          if (target === null) return 'no target';
          const holder = target.closest('tbody, dl');
          const cited = target.closest('[data-pex-ref]');
          const top = target.getBoundingClientRect().top;
          return [location.hash, target.parentElement.tagName, holder === null ? 'outside' : holder.tagName, cited === null ? 'no reference' : cited.getAttribute('data-pex-ref'), top >= 0 && top < window.innerHeight ? 'in view' : 'out of view'].join(' ');
        })()`);
      }));
    }
    expect(landings).toEqual([
      '#pex-opening-1 TD TBODY README.md#L1 in view',
      '#pex-cite-1 TD TBODY README.md#L1 in view',
      '#pex-journey-1 DT DL README.md#L1 in view',
      '#pex-cite-2 DT DL README.md#L1 in view',
    ]);
  }, 60_000);

  it.each([390, 1280])('fits the shell at %dpx, keeps identities selectable and opens disclosure by Tab and Enter with visible focus', async (width) => {
    const DISCLOSURE = 'nav[data-pex-shell="disclosure"] a';
    const pages = [run, longNames].flatMap((target) => htmlFiles(target.site).map((name) => ({ target, name })));
    expect(htmlFiles(longNames.site)).toEqual(['disclosure.html', 'evidence.html', 'index.html', 'pages/withheld.html', `pages/${LONG_PAGE}`, 'source.html']);
    const seen: [string, boolean, boolean, string][] = [];
    for (const { target, name } of pages) {
      seen.push(await withPage(async (tab) => {
        await tab.setViewport(width, 820);
        await tab.navigate(pathToFileURL(join(target.site, name)).href);
        const layout = await tab.evaluate<{ overflow: number; identities: string[] }>(`(() => {
          const root = document.documentElement;
          const selection = getSelection();
          const identities = [...document.querySelectorAll('code')].map(code => {
            selection.selectAllChildren(code);
            const text = selection.toString();
            selection.removeAllRanges();
            return text;
          });
          return { overflow: root.scrollWidth - root.clientWidth, identities };
        })()`);
        expect.soft(layout.overflow, name).toBe(0);
        expect(layout.identities, name).toContain((target.record['recipe'] as { identity: string }).identity);
        if (name === 'evidence.html' || name === 'source.html') {
          expect(layout.identities, name).toContain((target.record['subject'] as { commit: string }).commit);
        }
        if (name === 'disclosure.html') expect(layout.identities).toContain('a'.repeat(64));
        if (name === 'evidence.html') {
          const cited = await tab.evaluate<string[]>('[...document.querySelectorAll("pre")].map(pre => pre.innerText)');
          expect(cited).toContain(CITED_LINE);
        }
        if (target === longNames) {
          if (name === 'disclosure.html') {
            const provider = await tab.evaluate<string[]>(`(() => {
              const item = document.querySelector('[data-pex-provider]');
              return [item.innerText, item.dataset.pexProvider, document.querySelector('[data-pex="disclosure"]').innerText,
                document.querySelector('[data-pex-disclosure]').dataset.pexDisclosure];
            })()`);
            const statement = (target.record['disclosure'] as { statement: string }).statement;
            expect(provider).toEqual([PROVIDER, PROVIDER, statement, statement]);
          }
          if (name === 'evidence.html') expect(layout.identities).toContain(`${LONG_PATH}, line 1`);
          if (name === 'pages/withheld.html') expect(layout.identities).toContain(sha256Hex(WITHHELD));
          if (name === 'index.html' || name === 'evidence.html') {
            const links = await tab.evaluate<string[][]>('[...document.links].map(a => [a.innerText, a.getAttribute("href")])');
            expect(links).toContainEqual([LONG_PAGE, `pages/${LONG_PAGE}${name === 'index.html' ? '' : '#pex-cite-1'}`]);
          }
        }
        const unfocused = await tab.evaluate<string[]>(styleExpression({ selector: DISCLOSURE, index: 0 }));
        await tab.press('Tab');
        const first = await tab.evaluate<boolean>(`document.activeElement === document.querySelector(${JSON.stringify(DISCLOSURE)})`);
        const focused = await tab.evaluate<string[]>(styleExpression('active'));
        const navigated = nextNavigation(tab);
        await tab.press('Enter');
        await navigated;
        const landed = await tab.evaluate<string>('location.href.slice(location.href.indexOf("/site/") + 6)');
        return [name, first, JSON.stringify(focused) !== JSON.stringify(unfocused), landed] as [string, boolean, boolean, string];
      }));
    }
    expect(seen).toEqual(pages.map(({ name }) => [name, true, true, 'disclosure.html']));
  }, 60_000);

  it('opens a figure without an equivalent and follows its in-page evidence link by keyboard (x0j4.53)', async () => {
    const site = await runWithCandidate({
      'drawing.html': page('Drawing', FIGURE('Reading', 'src/main.py#L1').split('\n').filter((line) => !line.includes('data-pex-text-equivalent')).join('\n')),
    });
    const figure = 'pages/drawing.html#pex-figure-1';
    const evidence = 'evidence.html#pex-ref-1';
    await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(join(site.site, 'index.html')).href);
      for (const [selector, destination] of [[ROUTE, figure], ['[data-pex-shell="evidence-route"] a', evidence]] as const) {
        await focusLink(tab, selector, 0);
        const navigated = nextNavigation(tab);
        await tab.press('Enter');
        await navigated;
        expect(await tab.evaluate('location.href')).toBe(pathToFileURL(site.site).href + '/' + destination);
        expect(await stopInk(tab), destination).toBeGreaterThan(0);
      }
    });
  });

  it('reaches every stop of the navigation by Tab and Enter alone, with focus visibly different at each, and covers every figure', async () => {
    const entry = join(run.site, 'index.html');
    const stops = await withPage(async (tab) => {
      await tab.navigate(pathToFileURL(entry).href);
      return tab.evaluate<string[]>(`[...document.querySelectorAll(${JSON.stringify(ROUTE)})].map((a) => a.getAttribute('href'))`);
    });
    expect(stops).toEqual([
      'pages/a-opening.html#pex-opening-1',
      'pages/a-opening.html#pex-journey-1',
      'pages/a-opening.html#pex-text-1',
      'pages/b-detail.html#pex-text-1',
      'evidence.html#pex-ref-1',
      'evidence.html#pex-ref-2',
      'evidence.html#pex-ref-3',
    ]);

    const arrivals: { stop: string; tabs: number; arrived: string; inEquivalent: boolean; inFigure: number }[] = [];
    for (const [index, stop] of stops.entries()) {
      arrivals.push(await withPage(async (tab) => {
        await tab.navigate(pathToFileURL(entry).href);
        const tabs = await focusLink(tab, ROUTE, index);
        if (index > 0) {
          await tab.press('Tab', { shift: true });
          expect(await tab.evaluate<boolean>(`document.activeElement === document.querySelectorAll(${JSON.stringify(ROUTE)})[${index - 1}]`)).toBe(true);
          await tab.press('Tab');
        }
        const navigated = nextNavigation(tab);
        await tab.press('Enter');
        await navigated;
        const where = await tab.evaluate<{ arrived: string; inEquivalent: boolean; inFigure: number }>(`(() => {
          const target = document.getElementById(location.hash.slice(1));
          const figure = target && target.closest('figure[data-pex-figure]');
          return {
            arrived: target === null ? 'no target' : location.href.slice(location.href.indexOf('/site/') + 6),
            inEquivalent: target !== null && target.closest('[data-pex-text-equivalent]') !== null,
            inFigure: figure === null ? -1 : [...document.querySelectorAll('figure[data-pex-figure]')].indexOf(figure),
          };
        })()`);
        expect(await stopInk(tab), stop).toBeGreaterThan(0);
        return { stop, tabs, ...where };
      }));
    }
    expect(arrivals.map((arrival) => [arrival.stop, arrival.arrived])).toEqual(stops.map((stop) => [stop, stop]));
    // The page's first focusable is the route to the disclosure page (PEX-REQ-004), then the navigation's stops in order.
    expect(arrivals.map((arrival) => arrival.tabs)).toEqual([2, 3, 4, 5, 6, 7, 8]);

    // Every figure of the site, by the checker's own count of the published files, has a stop that lands in its text equivalent.
    const figures = ['a-opening.html', 'b-detail.html'].flatMap((name) => [...walk(readHtml(readText(join(run.site, 'pages', name))))]
      .filter((element) => element.tag === 'figure' && element.attributes['data-pex-figure'] !== undefined).map((_, n) => `pages/${name}#${n}`));
    const covered = arrivals.filter((arrival) => arrival.inEquivalent).map((arrival) => `${arrival.stop.split('#')[0]}#${arrival.inFigure}`);
    expect(figures).toEqual(['pages/a-opening.html#0', 'pages/b-detail.html#0']);
    expect(covered).toEqual(figures);
  }, 120_000);
});
