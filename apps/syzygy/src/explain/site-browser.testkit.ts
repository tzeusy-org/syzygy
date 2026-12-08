// The checker's browser, for the conformance tests of PEX-REQ-010 and PEX-REQ-013 (syzygy-x0j4.4.3). It drives a headless
// Chrome through the Three-Surface POC's DevTools driver (apps/three-surface-poc/src/cdp-browser.ts), which launches it with focus
// emulation on and IPC flooding protection off (AGENTS.md, CDP guardrails). Every page is opened with the network emulated
// offline, and what the page does while it loads is captured: each request it sends, each load that fails and each script the
// browser parses. The site is read from `file://` URLs only.
import { pathToFileURL } from 'node:url';
import type { BrowserPage } from '../../../three-surface-poc/src/cdp-browser.js';

export { findBrowserExecutable, launchBrowser, type Browser, type BrowserPage } from '../../../three-surface-poc/src/cdp-browser.js';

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
