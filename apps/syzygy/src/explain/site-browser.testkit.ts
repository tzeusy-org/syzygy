// The checker's browser, for the conformance tests of PEX-REQ-010 and PEX-REQ-013 (syzygy-x0j4.4.3). It drives a headless
// Chrome through the Three-Surface POC's DevTools driver (apps/three-surface-poc/src/cdp-browser.ts), which launches it with focus
// emulation on and IPC flooding protection off (AGENTS.md, CDP guardrails). Every page is opened with the network emulated
// offline, and what the page does while it loads is captured: each request it sends, each load that fails and each script the
// browser parses. The site is read from `file://` URLs only.
import { pathToFileURL } from 'node:url';
import { describe, it } from 'vitest';
import { findBrowserExecutable, type BrowserPage } from '../../../three-surface-poc/src/cdp-browser.js';

export { findBrowserExecutable, launchBrowser, type Browser, type BrowserPage } from '../../../three-surface-poc/src/cdp-browser.js';

/** Whether `CI` says the rows run on CI: any value but none, empty or `false` (the #1235 review N6). */
export function onCi(value: string | undefined): boolean {
  return value !== undefined && value !== '' && value.toLowerCase() !== 'false';
}

/** The browser a requirement's rows run on, or undefined with none installed (`SYZYGY_POC_BROWSER` unset and none on `PATH`).
 * With none, the rows are skipped loudly, never passed: a skipped row named for the reason stands in the run's report, and the
 * reason is written to standard error. On CI (`CI` set to anything but empty or `false`) a missing browser is a failed row
 * instead, as the workflow's own browser prerequisite fails closed (syzygy-x0j4.21). Call it once at a test module's top level. */
export function browserForRows(requirement: string): string | undefined {
  const executable = findBrowserExecutable();
  if (executable !== undefined) return executable;
  const reason = `${requirement}: the browser rows did not run: no Chrome or Chromium was found (set SYZYGY_POC_BROWSER to one); they are not passed`;
  if (onCi(process.env['CI'])) {
    describe(reason, () => {
      it('has a browser to run on (CI fails closed)', () => {
        throw new Error(reason);
      });
    });
  } else {
    process.stderr.write(`${reason}\n`);
    describe.skip(reason, () => {
      it('needs a browser', () => {});
    });
  }
  return undefined;
}

export interface PageLoad {
  /** Every URL the page requested while it loaded. */
  readonly requests: readonly string[];
  /** Every load that failed, with the browser's error text. */
  readonly failed: readonly { readonly url: string; readonly error: string }[];
  /** How many scripts the browser parsed while the page loaded. */
  readonly scripts: number;
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

/** Puts a fresh page offline and records what it does; call once per page before `open`. */
export async function prepareOffline(page: BrowserPage): Promise<void> {
  await page.send('Network.enable');
  await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
}

/** Opens `file` with the network offline and answers what the page requested, what failed and how many scripts it parsed. The
 * debugger runs only while the page loads, so a script the checker itself evaluates afterwards is not counted. */
export async function openCaptured(page: BrowserPage, file: string): Promise<PageLoad> {
  const requests: string[] = [];
  const failed: { url: string; error: string }[] = [];
  const ids = new Map<string, string>();
  let scripts = 0;
  let loading = false;
  const stop = page.onEvent((method, params) => {
    const event = params as Record<string, unknown>;
    if (method === 'Network.requestWillBeSent') {
      const url = (event['request'] as { url: string }).url;
      ids.set(event['requestId'] as string, url);
      requests.push(url);
    } else if (method === 'Network.loadingFailed') {
      failed.push({ url: ids.get(event['requestId'] as string) ?? '(unknown)', error: String(event['errorText']) });
    } else if (method === 'Debugger.scriptParsed' && loading) {
      scripts += 1;
    }
  });
  try {
    await page.send('Debugger.enable');
    loading = true;
    await page.navigate(pathToFileURL(file).href);
    await settle();
    loading = false;
    await page.send('Debugger.disable');
  } finally {
    stop();
  }
  return { requests, failed, scripts };
}

/** Waits for the next document load or same-document navigation of `page`. */
export function nextNavigation(page: BrowserPage): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop(); reject(new Error('no navigation within 10s')); }, 10_000);
    const stop = page.onEvent((method) => {
      if (method === 'Page.loadEventFired' || method === 'Page.navigatedWithinDocument') {
        clearTimeout(timer);
        stop();
        resolve();
      }
    });
  });
}

/** The properties a reader sees change when an element takes focus. A property counts only where it draws something: an outline
 * whose style is none or whose width is zero draws nothing whatever its colour or offset, and so does a border likewise; Chrome's
 * own focus rule changes `outline-offset` on an element whose outline is none, which a reader cannot see. */
export const FOCUS_PROPERTIES = [
  'outline-style', 'outline-width', 'outline-color', 'outline-offset', 'box-shadow', 'background-color', 'color', 'text-decoration-line',
  'border-top-style', 'border-top-color', 'border-top-width',
] as const;

/** An expression evaluating to what `selector`'s element number `index`, or the active element, visibly draws of FOCUS_PROPERTIES:
 * the outline and border as one entry each, `none` when they draw nothing. */
export const styleExpression = (target: { readonly selector: string; readonly index: number } | 'active'): string => {
  const element = target === 'active' ? 'document.activeElement' : `document.querySelectorAll(${JSON.stringify(target.selector)})[${target.index}]`;
  return `(() => {
    const s = getComputedStyle(${element});
    const v = (p) => s.getPropertyValue(p);
    const drawn = (style, width, rest) => (style === 'none' || style === 'hidden' || parseFloat(width) === 0 ? 'none' : [style, width, ...rest].join(' '));
    return [
      'outline ' + drawn(v('outline-style'), v('outline-width'), [v('outline-color'), v('outline-offset')]),
      'border-top ' + drawn(v('border-top-style'), v('border-top-width'), [v('border-top-color')]),
      'box-shadow ' + v('box-shadow'), 'background-color ' + v('background-color'), 'color ' + v('color'),
      'text-decoration-line ' + v('text-decoration-line'),
    ];
  })()`;
};

/** What a reader sees change around the target element when it takes focus by keyboard, counted in pixels rather than read
 * from computed styles: a computed outline can be drawn and still be invisible, on a background of its own colour (#1203 review
 * S1). Screenshots the element's box and 8 pixels round it, presses Tab until the element is focused, screenshots again, and
 * counts the pixels whose colour differs by more than 48 of 255 in some channel. Answers that count beside the element's
 * perimeter, the pixels of a band one pixel wide all the way round it, and the Tab presses it took. */
export async function focusRingPixels(page: BrowserPage, target: string | { readonly selector: string; readonly index: number }): Promise<{
  readonly differing: number;
  readonly perimeter: number;
  readonly tabs: number;
  /** The pixels changed in the six-pixel band just outside each side of the link, where the ring is drawn (#1205 recheck B1b). */
  readonly sides: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number };
  /** The link's box, in whole pixels. */
  readonly width: number;
  readonly height: number;
}> {
  const element = typeof target === 'string' ? `document.getElementById(${JSON.stringify(target)})`
    : `document.querySelectorAll(${JSON.stringify(target.selector)})[${target.index}]`;
  const box = await page.evaluate<{ x: number; y: number; width: number; height: number }>(`(() => {
    const r = ${element}.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  })()`);
  const clip = { x: Math.floor(box.x) - 8, y: Math.floor(box.y) - 8, width: Math.ceil(box.width) + 16, height: Math.ceil(box.height) + 16 };
  const before = Buffer.from(await page.screenshot(clip)).toString('base64');
  let tabs = 0;
  for (; tabs < 40; tabs += 1) {
    if (await page.evaluate<boolean>(`document.activeElement === ${element}`)) break;
    await page.press('Tab');
  }
  const after = Buffer.from(await page.screenshot(clip)).toString('base64');
  const [width, height] = [Math.round(box.width), Math.round(box.height)];
  const [left, top] = [Math.round(box.x) - clip.x, Math.round(box.y) - clip.y];
  const changed = await page.evaluate<{ differing: number; sides: { top: number; right: number; bottom: number; left: number } }>(`(async () => {
    const load = (data) => new Promise((resolve, reject) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = reject; image.src = 'data:image/png;base64,' + data; });
    const pixels = (image) => { const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0); return context.getImageData(0, 0, image.width, image.height).data; };
    const images = await Promise.all([load(${JSON.stringify(before)}), load(${JSON.stringify(after)})]);
    const [p, q] = images.map(pixels);
    const width = images[0].width;
    const [x0, y0, w, h] = [${left}, ${top}, ${width}, ${height}];
    let count = 0;
    const sides = { top: 0, right: 0, bottom: 0, left: 0 };
    for (let k = 0; k < p.length; k += 4) {
      if (Math.max(Math.abs(p[k] - q[k]), Math.abs(p[k + 1] - q[k + 1]), Math.abs(p[k + 2] - q[k + 2])) <= 48) continue;
      count += 1;
      const x = (k / 4) % width;
      const y = Math.floor(k / 4 / width);
      const across = x >= x0 && x < x0 + w;
      const down = y >= y0 && y < y0 + h;
      if (across && y >= y0 - 6 && y < y0) sides.top += 1;
      if (across && y >= y0 + h && y < y0 + h + 6) sides.bottom += 1;
      if (down && x >= x0 - 6 && x < x0) sides.left += 1;
      if (down && x >= x0 + w && x < x0 + w + 6) sides.right += 1;
    }
    return { differing: count, sides };
  })()`);
  return { differing: changed.differing, perimeter: 2 * (width + height), tabs, sides: changed.sides, width, height };
}

/** How many pixels of `clip` on `page` are ink: a luminance under 128 of 255, so dark text on the shell's white reads as ink and
 * white or near-white does not (#1205 review B1). */
export async function inkPixels(page: BrowserPage, clip: { readonly x: number; readonly y: number; readonly width: number; readonly height: number }): Promise<number> {
  const shot = Buffer.from(await page.screenshot(clip)).toString('base64');
  return page.evaluate<number>(`(async () => {
    const image = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = 'data:image/png;base64,${shot}'; });
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const data = context.getImageData(0, 0, image.width, image.height).data;
    let count = 0;
    for (let k = 0; k < data.length; k += 4) if (0.2126 * data[k] + 0.7152 * data[k + 1] + 0.0722 * data[k + 2] < 128) count += 1;
    return count;
  })()`);
}
