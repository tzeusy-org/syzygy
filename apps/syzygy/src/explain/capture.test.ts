// The capture mechanism (task 2.7, `capture.ts`): a headless Chrome over its DevTools pipe makes one PNG per view of the
// published site, at the view's viewport and scrolled to its fragment, offline and with script disabled, from `file://` pages
// under the site only; it leaves no scratch directory and no process behind. The command keeps Chrome's sandbox on; this
// checker's host gives it none, so the tests that need an image turn it off, on a site the test wrote itself. Observable: the
// PNG header (signature and size), the Unknown entries with why, the scratch directory and the browser's process group.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { BROWSER_OPTIONS, browserArguments, browserCapturer, findCaptureBrowser } from './capture.js';
import { tempDir } from '@syzygy/test-kit';

const executable = findCaptureBrowser();

function site(): { readonly root: string; readonly site: string } {
  const root = tempDir('pc-');
  const directory = join(root, 'site');
  mkdirSync(join(directory, 'pages'), { recursive: true });
  writeFileSync(join(directory, 'pages', 'index.html'), [
    '<!DOCTYPE html><html><head><title>Capture fixture</title></head>',
    '<body style="margin:0;background:#ffffff">',
    '<div style="height:3000px;background:#ff0000"></div>',
    '<div id="below" style="height:900px;background:#0000ff"></div>',
    // A script the browser must not run: it would turn the page green.
    '<script>document.body.style.background = "#00ff00"; document.querySelectorAll("div").forEach((d) => d.remove());</script>',
    '</body></html>',
  ].join('\n'));
  return { root, site: directory };
}

/** The PNG's width and height from its header, or undefined when the bytes are not a PNG. */
function pngSize(bytes: Uint8Array): { readonly width: number; readonly height: number } | undefined {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!signature.every((byte, at) => bytes[at] === byte)) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** The colour of the image's top-left pixel, as `#rrggbb`. Whatever the row's filter, the first pixel of the first row is stored
 * as is (each filter adds zero there), so no other pixel needs decoding. */
function firstPixel(bytes: Uint8Array): string {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts: Uint8Array[] = [];
  for (let at = 8; at < bytes.length;) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (type === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const pixels = inflateSync(Buffer.concat(parts));
  return `#${[pixels[1]!, pixels[2]!, pixels[3]!].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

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
  it('makes one PNG per view at its viewport, scrolled to its fragment, with script disabled, and names each view it could not make', async () => {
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
      ],
    });
    if ('unknown' in captured) throw new Error(captured.unknown);
    expect(captured.map((entry) => ('bytes' in entry ? { ...pngSize(entry.bytes), at: firstPixel(entry.bytes) } : entry.unknown))).toEqual([
      // The top of the page, red: the script that would have removed it and turned the page green did not run.
      { width: 1280, height: 800, at: '#ff0000' },
      // The fragment's block, blue, at the top of the narrow viewport.
      { width: 390, height: 844, at: '#0000ff' },
      'the view could not be captured: the page did not open: net::ERR_FILE_NOT_FOUND',
      'the view could not be captured: ../outside.html is not a path under the site',
    ]);
    // The scratch directory is gone, and no process the browser started is left: its group is empty.
    expect(existsSync(scratch)).toBe(false);
    const left = spawnSync('pgrep', ['-f', scratch], { encoding: 'utf8' });
    expect(left.stdout.trim()).toBe('');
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
      expect(captured.map((entry) => ('bytes' in entry ? pngSize(entry.bytes) : entry.unknown))).toEqual([{ width: 1280, height: 800 }]);
    }
    expect(existsSync(join(root, 'work', 'capture'))).toBe(false);
  }, 120_000);
});
