// The capture mechanism (task 2.7, `capture.ts`, `layout-capture.ts`): a headless Chrome over its DevTools pipe makes one layout
// capture per view of the published site (A-453): the text of the view's visible elements and text runs, with their boxes in the
// viewport, computed font sizes and colours, at the view's viewport and scrolled to its fragment, offline and with script
// disabled, from `file://` pages under the site only; it makes no image, and leaves no scratch directory and no process behind.
// The command keeps Chrome's sandbox on; this checker's host gives it none, so the tests that need a capture turn it off, on a
// site the test wrote itself. Observable: each layout capture's JSON, the Unknown entries with why, the scratch directory and the
// browser's process group. Text boxes depend on the host's fonts, so only boxes the fixture's own styles fix are compared.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BROWSER_OPTIONS, browserArguments, browserCapturer, findCaptureBrowser, type Captured } from './capture.js';
import { tempDir } from '@syzygy/test-kit';

const executable = findCaptureBrowser();

function site(): { readonly root: string; readonly site: string } {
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
  return { root, site: directory };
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
    const { root, site: directory } = site();
    const scratch = join(root, 'work', 'capture');
    mkdirSync(join(root, 'work'));
    expect(await browserCapturer(undefined)({ site: directory, scratch, targets: [{ page: 'pages/index.html', fragment: null, viewport: 'desktop' }] }))
      .toEqual({ unknown: 'no headless browser was found (SYZYGY_EXPLAIN_BROWSER, SYZYGY_POC_BROWSER or a Chrome on PATH)' });
    expect(existsSync(scratch)).toBe(false);
  });
});

describe.skipIf(executable === undefined)('the capturer, on a headless Chrome', () => {
  it('makes one layout capture per view at its viewport, scrolled to its fragment, with script disabled, and names each view it could not make', async () => {
    const { root, site: directory } = site();
    mkdirSync(join(root, 'work'));
    const scratch = join(root, 'work', 'cap');
    const captured = await browserCapturer(executable, { sandbox: false })({
      site: directory,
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
    // A page that is not a regular file of the site is not opened: one missing, one outside it by path, one a link to a file
    // outside it, and one reached through a linked directory (#1217 review N2).
    expect([missing, outside, linkedPage, linkedDirectory]).toEqual([
      'the view could not be captured: pages/missing.html is not a regular file under the site',
      'the view could not be captured: ../outside.html is not a path under the site',
      'the view could not be captured: pages/linked.html is not a regular file under the site',
      'the view could not be captured: linked/index.html is not a regular file under the site',
    ]);
    // The scratch directory is gone, and no process the browser started is left: its group is empty.
    expect(existsSync(scratch)).toBe(false);
    expect(await processesNaming(scratch)).toBe('');
  }, 120_000);

  it('makes no capture, and says why, when the output directory is too deep for the browser\'s socket', async () => {
    const { root, site: directory } = site();
    const deep = join(root, 'work', 'x'.repeat(100));
    mkdirSync(deep, { recursive: true });
    const captured = await browserCapturer(executable, { sandbox: false })({ site: directory, scratch: join(deep, 'cap'), targets: [{ page: 'pages/index.html', fragment: null, viewport: 'desktop' }] });
    expect('unknown' in captured && captured.unknown).toMatch(/^the output directory's path is too long for the headless browser's socket \(\d+ bytes; at most 107\)$/u);
    expect(existsSync(join(deep, 'cap'))).toBe(false);
  });

  it('makes no capture, and says why, when the browser has no usable sandbox here, rather than run it without one', async () => {
    const { root, site: directory } = site();
    mkdirSync(join(root, 'work'));
    const captured = await browserCapturer(executable)({ site: directory, scratch: join(root, 'work', 'capture'), targets: [{ page: 'pages/index.html', fragment: null, viewport: 'desktop' }] });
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
