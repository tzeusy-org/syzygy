// The capture mechanism (task 2.7, `capture.ts`, `layout-capture.ts`): a headless Chrome over its DevTools pipe makes one layout
// capture per view of the published site (A-453): the text of the view's visible elements and text runs, with their boxes in the
// viewport, computed font sizes and colours, at the view's viewport and scrolled to its fragment, offline and with script
// disabled, from `file://` pages under the site only; it makes no image, and leaves no scratch directory and no process behind.
// The command keeps Chrome's sandbox on; this checker's host gives it none, so the tests that need a capture turn it off, on a
// site the test wrote itself. Observable: each layout capture's JSON, the Unknown entries with why, the scratch directory and the
// browser's process group. Text boxes depend on the host's fonts, so only boxes the fixture's own styles fix are compared.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BROWSER_OPTIONS, browserArguments, browserCapturer, findCaptureBrowser, type Captured } from './capture.js';
import { tempDir } from '@syzygy/test-kit';
import { listing } from './fixtures.testkit.js';

const executable = findCaptureBrowser();

/** The digest of what was written, by the test's own hash. */
const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** What publication wrote in a site: each named file, as it stands now, with its digest. */
const written = (directory: string, names: readonly string[]): Record<string, string> =>
  Object.fromEntries(names.map((name) => [name, sha256(readFileSync(join(directory, ...name.split('/'))))]));

function site(): { readonly root: string; readonly site: string; readonly files: Record<string, string> } {
  const root = tempDir('pc-');
  const directory = join(root, 'site');
  mkdirSync(join(directory, 'pages'), { recursive: true });
  writeFileSync(join(directory, 'pages', 'index.html'), [
    '<!DOCTYPE html><html><head><title>Capture fixture</title></head>',
    '<body style="margin:0;background:#ffffff;font-size:20px;color:#111111">',
    '<div id="top" style="height:3000px;background:#ff0000"><p style="margin:0;font-size:24px;color:#003366">Top words</p></div>',
    '<div id="below" style="height:900px;background:#0000ff">',
    '<svg width="200" height="100"><rect width="200" height="100" fill="#eeeeee"></rect></svg>',
    '<p style="visibility:hidden">Hidden words</p>',
    '</div>',
    // A script the browser must not run: it would add words and remove every block.
    '<script>document.body.append("script ran"); document.querySelectorAll("div").forEach((d) => d.remove());</script>',
    '</body></html>',
  ].join('\n'));
  // Outside the site: a page and a directory, each reached from inside it by a link.
  writeFileSync(join(root, 'outside.html'), '<!DOCTYPE html><html><body><p>Outside words</p></body></html>');
  mkdirSync(join(root, 'elsewhere'));
  writeFileSync(join(root, 'elsewhere', 'index.html'), '<!DOCTYPE html><html><body><p>Elsewhere words</p></body></html>');
  symlinkSync(join(root, 'outside.html'), join(directory, 'pages', 'linked.html'));
  symlinkSync(join(root, 'elsewhere'), join(directory, 'linked'));
  return { root, site: directory, files: written(directory, ['pages/index.html']) };
}

/** The command lines of the processes that name `path`, by pgrep, asynchronously (the suite allows no long synchronous call);
 * pgrep exits 1, with nothing printed, when none does. */
function processesNaming(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('pgrep', ['-f', path], { encoding: 'utf8' }, (error, stdout) => {
      if (error !== null && error.code !== 1) reject(error);
      else resolve(stdout.trim());
    });
  });
}

type Layout = { view: string; viewport: unknown; scroll: unknown; elements: Record<string, unknown>[] };
const layoutOf = (entry: Captured): Layout | string => ('text' in entry ? JSON.parse(entry.text) as Layout : entry.unknown);

describe('the capturer keeps the browser sandboxed unless a checker says otherwise', () => {
  it('starts the browser with no option that turns off its sandbox, or that reaches a network', () => {
    const options = [
      '--headless=new', '--remote-debugging-pipe', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
      '--disable-default-apps', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-crash-reporter',
      '--disable-breakpad', '--mute-audio', '--hide-scrollbars', '--host-resolver-rules=MAP * ~NOTFOUND', '--proxy-server=http://127.0.0.1:9',
      '--proxy-bypass-list=<-loopback>',
    ];
    expect(BROWSER_OPTIONS).toEqual(options);
    expect(browserArguments('/out/work/cap/p', true)).toEqual([...options, '--user-data-dir=/out/work/cap/p', 'about:blank']);
    // Only a checker turns the sandbox off, by asking.
    expect(browserArguments('/out/work/cap/p', false)).toEqual([...options, '--no-sandbox', '--user-data-dir=/out/work/cap/p', 'about:blank']);
  });

  it('makes no capture, and says why, when there is no browser', async () => {
    const { root, site: directory, files } = site();
    const scratch = join(root, 'work', 'capture');
    mkdirSync(join(root, 'work'));
    expect(await browserCapturer(undefined)({ site: directory, files, scratch, targets: [{ page: 'pages/index.html', fragment: null, viewport: 'desktop' }] }))
      .toEqual({ unknown: 'no headless browser was found (SYZYGY_EXPLAIN_BROWSER, SYZYGY_POC_BROWSER or a Chrome on PATH)' });
    expect(existsSync(scratch)).toBe(false);
  });
});

describe.skipIf(executable === undefined)('the capturer, on a headless Chrome', () => {
  it('makes one layout capture per view at its viewport, scrolled to its fragment, with script disabled, and names each view it could not make', async () => {
    const { root, site: directory, files } = site();
    mkdirSync(join(root, 'work'));
    const scratch = join(root, 'work', 'cap');
    const before = listing(root);
    const captured = await browserCapturer(executable, { sandbox: false })({
      site: directory,
      files,
      scratch,
      targets: [
        { page: 'pages/index.html', fragment: null, viewport: 'desktop' },
        { page: 'pages/index.html', fragment: 'below', viewport: 'narrow' },
        { page: 'pages/missing.html', fragment: null, viewport: 'desktop' },
        { page: '../outside.html', fragment: null, viewport: 'desktop' },
        { page: 'pages/linked.html', fragment: null, viewport: 'desktop' },
        { page: 'linked/index.html', fragment: null, viewport: 'desktop' },
      ],
    });
    if ('unknown' in captured) throw new Error(captured.unknown);
    const [top, below, missing, outside, linkedPage, linkedDirectory] = captured.map(layoutOf) as [Layout, Layout, string, string, string, string];
    // The top of the page at the desktop viewport: the red block and its words, as laid out; nothing below the fold.
    expect([top.view, top.viewport, top.scroll]).toEqual(['pages/index.html', { name: 'desktop', width: 1280, height: 800 }, { x: 0, y: 0 }]);
    expect(top.elements.map(({ box: _box, ...entry }) => entry)).toEqual([
      { element: 'body', depth: 0, fontSize: '20px', color: 'rgb(17, 17, 17)', background: 'rgb(255, 255, 255)' },
      { element: 'div', id: 'top', depth: 1, fontSize: '20px', color: 'rgb(17, 17, 17)', background: 'rgb(255, 0, 0)' },
      { element: 'p', depth: 2, fontSize: '24px', color: 'rgb(0, 51, 102)' },
      { text: 'Top words', depth: 3, fontSize: '24px', color: 'rgb(0, 51, 102)' },
    ]);
    expect(top.elements[1]!['box']).toEqual([0, 0, 1280, 3000]);
    // The fragment's block at the top of the narrow viewport: the blue block and its drawing; the hidden words are not shown, and
    // the script that would have added words and removed every block did not run.
    expect([below.view, below.viewport, below.scroll]).toEqual(['pages/index.html#below', { name: 'narrow', width: 390, height: 844 }, { x: 0, y: 3000 }]);
    expect(below.elements).toEqual([
      { element: 'body', depth: 0, box: [0, -3000, 390, 3900], fontSize: '20px', color: 'rgb(17, 17, 17)', background: 'rgb(255, 255, 255)' },
      { element: 'div', id: 'below', depth: 1, box: [0, 0, 390, 900], fontSize: '20px', color: 'rgb(17, 17, 17)', background: 'rgb(0, 0, 255)' },
      { element: 'svg', depth: 2, box: [0, 0, 200, 100], fontSize: '20px', color: 'rgb(17, 17, 17)', fill: 'rgb(0, 0, 0)' },
      { element: 'rect', depth: 3, box: [0, 0, 200, 100], fontSize: '20px', color: 'rgb(17, 17, 17)', fill: 'rgb(238, 238, 238)' },
    ]);
    expect(JSON.stringify(captured)).not.toContain('script ran');
    // A page neither publication nor the command wrote is not opened: one missing, one outside it by path, one a link to a file outside it,
    // and one reached through a linked directory (#1217 review N2; syzygy-x0j4.31).
    expect([missing, outside, linkedPage, linkedDirectory]).toEqual([
      "the view could not be captured: pages/missing.html is not a page publication or the command wrote",
      'the view could not be captured: ../outside.html is not a path under the site',
      "the view could not be captured: pages/linked.html is not a page publication or the command wrote",
      "the view could not be captured: linked/index.html is not a page publication or the command wrote",
    ]);
    // The scratch directory is gone, and no process the browser started is left: its group is empty.
    expect(listing(root)).toEqual(before);
    expect(existsSync(scratch)).toBe(false);
    expect(await processesNaming(scratch)).toBe('');
  }, 120_000);

  it('makes no capture, and says why, when the output directory is too deep for the browser\'s socket', async () => {
    const { root, site: directory, files } = site();
    const deep = join(root, 'work', 'x'.repeat(100));
    mkdirSync(deep, { recursive: true });
    const captured = await browserCapturer(executable, { sandbox: false })({ site: directory, files, scratch: join(deep, 'cap'), targets: [{ page: 'pages/index.html', fragment: null, viewport: 'desktop' }] });
    expect('unknown' in captured && captured.unknown).toMatch(/^the output directory's path is too long for the headless browser's socket \(\d+ bytes; at most 107\)$/u);
    expect(existsSync(join(deep, 'cap'))).toBe(false);
  });

  it('makes no capture, and says why, when the browser has no usable sandbox here, rather than run it without one', async () => {
    const { root, site: directory, files } = site();
    mkdirSync(join(root, 'work'));
    const captured = await browserCapturer(executable)({ site: directory, files, scratch: join(root, 'work', 'capture'), targets: [{ page: 'pages/index.html', fragment: null, viewport: 'desktop' }] });
    // Where the host gives Chrome a sandbox, the capture is made; where it gives none, it is Unknown with that reason. Either way
    // no option turned the sandbox off.
    if ('unknown' in captured) {
      expect(captured).toEqual({ unknown: 'the headless browser found no usable sandbox on this host, and the command does not render the site in a browser without one' });
    } else {
      expect(captured.map((entry) => ('text' in entry ? (JSON.parse(entry.text) as Layout).viewport : entry.unknown))).toEqual([{ name: 'desktop', width: 1280, height: 800 }]);
    }
    expect(existsSync(join(root, 'work', 'capture'))).toBe(false);
  }, 120_000);
});

/** A synthetic canary, never a secret: in any capture, it means the browser rendered a file that was not written in the site. */
const OUTSIDE = 'PEX_SYNTHETIC_OUTSIDE_5e1d';

/** A site whose pages link stylesheets: one written, one not, one outside the site by path, and one the
 * browser makes itself; and, outside the site, a stylesheet and a copy of the site's pages directory that name the canary. */
function linkingSite(): { readonly root: string; readonly site: string; readonly files: Record<string, string> } {
  const root = tempDir('pc-');
  const directory = join(root, 'site');
  mkdirSync(join(directory, 'pages'), { recursive: true });
  const page = (stylesheet: string, words: string): string =>
    `<!DOCTYPE html><html><head><title>Fixture</title><link rel="stylesheet" href="${stylesheet}"></head><body><p>${words}</p></body></html>`;
  const pages = {
    'a.html': page('a.css', 'Audited words'),
    'a.css': 'p { color: rgb(0, 51, 102); }',
    'b.html': page('extra.css', 'Unadmitted stylesheet'),
    'extra.css': 'p { color: rgb(1, 2, 3); }',
    'c.html': page('../../outside.css', 'Outside stylesheet'),
    'd.html': page('data:text/css,p%20%7B%20color%3A%20rgb(4%2C%205%2C%206)%3B%20%7D', 'Made by the browser'),
  };
  for (const [name, text] of Object.entries(pages)) writeFileSync(join(directory, 'pages', name), text);
  writeFileSync(join(root, 'outside.css'), `p::after { content: "${OUTSIDE}"; } p { color: rgb(255, 0, 0); }`);
  mkdirSync(join(root, 'elsewhere'));
  writeFileSync(join(root, 'elsewhere', 'a.html'), pages['a.html']);
  writeFileSync(join(root, 'elsewhere', 'a.css'), pages['a.css']);
  return { root, site: directory, files: written(directory, ['pages/a.html', 'pages/a.css', 'pages/b.html', 'pages/c.html', 'pages/d.html']) };
}

const view = (page: string): { readonly page: string; readonly fragment: null; readonly viewport: 'desktop' } => ({ page, fragment: null, viewport: 'desktop' });
const asked = (what: string): string => `the view could not be captured: the page asked for what the command does not hand the browser: ${what}`;

describe.skipIf(executable === undefined)('the capturer hands the browser only the files written in the site, as written, so nothing outside the output directory is rendered (PEX-REQ-005; syzygy-x0j4.31)', () => {
  const capture = async (fixture: ReturnType<typeof linkingSite>, pages: readonly string[]): Promise<(Layout | string)[]> => {
    mkdirSync(join(fixture.root, 'work'), { recursive: true });
    const scratch = join(fixture.root, 'work', 'cap');
    const captured = await browserCapturer(executable, { sandbox: false })({ site: fixture.site, files: fixture.files, scratch, targets: pages.map(view) });
    if ('unknown' in captured) throw new Error(captured.unknown);
    expect(JSON.stringify(captured)).not.toContain(OUTSIDE);
    expect(existsSync(scratch)).toBe(false);
    return captured.map(layoutOf);
  };
  const colourOf = (layout: Layout | string): unknown => (typeof layout === 'string' ? layout : layout.elements.find((entry) => entry['element'] === 'p')?.['color']);

  it('renders a written page with its written stylesheet, and refuses whatever else a page asks for, naming it', async () => {
    const fixture = linkingSite();
    expect((await capture(fixture, ['pages/a.html', 'pages/b.html', 'pages/c.html', 'pages/d.html'])).map(colourOf)).toEqual([
      // The stylesheet written, handed over by the command: the browser read no file of its own.
      'rgb(0, 51, 102)',
      asked("pages/extra.css, which neither publication nor the command wrote"),
      asked('an address outside the site'),
      // A stylesheet the browser makes itself from its address is never paused, so the command cannot vouch for it.
      'the view could not be captured: the browser loaded what the command did not hand it',
    ]);
  }, 120_000);

  it('refuses a stylesheet swapped for a link after it was written, and a page swapped for a link', async () => {
    const fixture = linkingSite();
    rmSync(join(fixture.site, 'pages', 'a.css'));
    symlinkSync(join(fixture.root, 'outside.css'), join(fixture.site, 'pages', 'a.css'));
    expect((await capture(fixture, ['pages/a.html'])).map(colourOf)).toEqual([asked('pages/a.css, which is no longer a regular file where it was written')]);
    const swapped = linkingSite();
    renameSync(join(swapped.site, 'pages', 'a.html'), join(swapped.root, 'a-seen.html'));
    symlinkSync(join(swapped.root, 'a-seen.html'), join(swapped.site, 'pages', 'a.html'));
    expect((await capture(swapped, ['pages/a.html'])).map(colourOf)).toEqual([asked('pages/a.html, which is no longer a regular file where it was written')]);
  }, 120_000);

  it('refuses a page whose bytes changed after it was written', async () => {
    const fixture = linkingSite();
    writeFileSync(join(fixture.site, 'pages', 'a.html'), `<!DOCTYPE html><html><body><p>${OUTSIDE}</p></body></html>`);
    expect((await capture(fixture, ['pages/a.html'])).map(colourOf)).toEqual([asked('pages/a.html, whose bytes are not those written')]);
  }, 120_000);

  it('refuses every file of a site swapped whole for a link after it was written, even to a copy holding the very bytes written (the #1228 review N3)', async () => {
    const fixture = linkingSite();
    const copy = join(fixture.root, 'copy');
    mkdirSync(join(copy, 'pages'), { recursive: true });
    for (const name of ['a.html', 'a.css']) writeFileSync(join(copy, 'pages', name), readFileSync(join(fixture.site, 'pages', name)));
    renameSync(fixture.site, join(fixture.root, 'site-seen'));
    symlinkSync(copy, fixture.site);
    expect((await capture(fixture, ['pages/a.html'])).map(colourOf)).toEqual([asked('pages/a.html, which is no longer a regular file where it was written')]);
  }, 120_000);

  it('refuses every file under a directory swapped for a link after it was written, even one holding the very bytes written', async () => {
    const fixture = linkingSite();
    renameSync(join(fixture.site, 'pages'), join(fixture.root, 'pages-seen'));
    symlinkSync(join(fixture.root, 'elsewhere'), join(fixture.site, 'pages'));
    expect((await capture(fixture, ['pages/a.html'])).map(colourOf)).toEqual([asked('pages/a.html, which is no longer a regular file where it was written')]);
  }, 120_000);
});
