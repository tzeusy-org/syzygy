// The coach's captures (task 2.7; `design.md`, "The sessions" and "Captures and the inspected scope"): a layout capture of each
// view the core names (`captureTargets`), made by a headless Chrome from the published site's own files. A layout capture is text
// (`layout-capture.ts`): the view's visible elements and text with their boxes, font sizes and colours. No image is made, so
// nothing the coach is handed escapes the run's generated-text screen; whether a pixel image of the screened site may be sent to
// the provider is the owner's question (syzygy-p7je), and A-453 narrows design.md's "viewport captures" to this until it is ruled.
//
// The mechanism, chosen and recorded by syzygy-x0j4.5.2 (A-453):
// - One Chrome process per coach packet, started with `--remote-debugging-pipe`: the DevTools protocol runs over two inherited
//   pipes, so the browser opens no debugging port, and no WebSocket or other dependency is needed.
// - The browser is given nothing of the command's environment but `PATH`; its profile, home, temporary and XDG directories are
//   all under the scratch directory the command names inside the output directory, which is removed after the captures, so the
//   capability creates no file outside the output directory (the specification's "Output directory") [Inferred: Chrome is told
//   to keep every file there; that it keeps none elsewhere is not proven by this module].
// - Offline: every host resolves nowhere and every proxy is a closed port, and each page has its network emulated offline. Each
//   page is opened from a `file://` URL under the site directory and nothing else; script is disabled before it loads.
// - The browser reads no file itself (syzygy-x0j4.31): every request a page makes, the page's own included, is paused before it
//   is sent (`Fetch.enable`, every address) and answered by the command with the bytes of a file publication or the command wrote
//   in the site (`CaptureRequest.files`), read through directories held where the site's path means them (`readHeld`), and only
//   when they are still the bytes written, by digest: the stop's audit of the site (`site-audit.ts`), made per file at the moment
//   the file is handed over. Anything else is refused, and a view that asked for anything refused, or whose page loaded anything
//   the command did not answer, is Unknown, saying what: a page or a stylesheet swapped, or a link planted in the site, after it
//   was written, is never rendered.
// - Each view is one navigation at its viewport (`VIEWPORTS`), scrolled to its fragment by the browser, and one DOM snapshot of
//   the laid-out page (`DOMSnapshot.captureSnapshot`, which needs no page script), read into the view's layout capture. A view
//   that cannot be captured is Unknown with why; the browser that cannot be started makes every view Unknown.
// - The whole packet's captures are bounded in time (`CAPTURE_MILLISECONDS` from the browser's start), within a view as well as
//   between views: the view in progress at the bound, and every one after it, is Unknown with why. Closing the browser then
//   takes at most twice `CLOSE_MILLISECONDS` more before its process group is killed (#1217 review N1).
// - Chrome's own sandbox stays on. Where the host gives it none (a kernel that refuses unprivileged user namespaces, as this
//   repository's development host does), Chrome refuses to start and every view is Unknown with that reason: the command never
//   renders a candidate's pages in a browser without its sandbox. Only a checker's test turns it off, on a site the test wrote.
//
// The layout capture holds the page's own visible text, so it is screened as generated text where the coach's working directory
// is built, as every file of the packet is (PEX-REQ-002); a capture the screen withholds is recorded by digest, and the coach is
// told it was not handed over.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, realpath, rm } from 'node:fs/promises';
import * as path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { VIEWPORTS, unknownBecause, type CaptureTarget, type Unknown } from '@syzygy/polaris-explanation';
import { readHeld } from './held-read.js';
import { LAYOUT_STYLES, layoutCapture } from './layout-capture.js';

/** What the command asks for: the views, the published site directory they are on, the files publication and the command wrote
 * there with the digest of each (by path under the site, `/` between segments; the only files a capture may hand the browser, and
 * only while each holds those bytes), and a scratch directory inside the output directory that the capturer may create and must
 * leave removed. */
export interface CaptureRequest {
  readonly site: string;
  readonly targets: readonly CaptureTarget[];
  readonly files: Readonly<Record<string, string>>;
  readonly scratch: string;
}

/** One view's capture: its layout capture's text, or why there is none. */
export type Captured =
  | { readonly target: CaptureTarget; readonly text: string }
  | { readonly target: CaptureTarget; readonly unknown: string };

/** Makes the captures of one packet; Unknown, with why, when none could be made. */
export type Capturer = (request: CaptureRequest) => Promise<readonly Captured[] | Unknown>;

const CANDIDATE_EXECUTABLES = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'] as const;

/** The browser to drive: `SYZYGY_EXPLAIN_BROWSER`, else `SYZYGY_POC_BROWSER` (the one the repository's browser tests use), else
 * the first Chrome or Chromium on `PATH`; undefined when there is none. */
export function findCaptureBrowser(env: NodeJS.ProcessEnv = process.env): string | undefined {
  for (const name of ['SYZYGY_EXPLAIN_BROWSER', 'SYZYGY_POC_BROWSER']) {
    const named = env[name];
    if (named !== undefined && named !== '') return named;
  }
  for (const candidate of CANDIDATE_EXECUTABLES) {
    const probe = spawnSync('which', [candidate], { encoding: 'utf8', env: { PATH: env['PATH'] ?? '' } });
    if (probe.status === 0 && probe.stdout.trim() !== '') return probe.stdout.trim();
  }
  return undefined;
}

/** How long one packet's captures may take, start to finish, and how long one protocol command may take. */
export const CAPTURE_MILLISECONDS = 60_000;
const COMMAND_MILLISECONDS = 15_000;
/** The longest path a Unix socket may have, in bytes. */
const SOCKET_PATH_LIMIT = 107;
/** How long the browser has to exit once asked to close, before its process group is killed. */
const CLOSE_MILLISECONDS = 5_000;

/** The options the browser is started with, beside its directories. */
export const BROWSER_OPTIONS = [
  '--headless=new',
  '--remote-debugging-pipe',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-extensions',
  '--disable-default-apps',
  '--disable-sync',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-crash-reporter',
  '--disable-breakpad',
  '--mute-audio',
  '--hide-scrollbars',
  '--host-resolver-rules=MAP * ~NOTFOUND',
  '--proxy-server=http://127.0.0.1:9',
  '--proxy-bypass-list=<-loopback>',
] as const;

/** The browser's whole argument list: the options above, `--no-sandbox` only when a checker asks for it, the profile and a blank
 * first page. */
export function browserArguments(profile: string, sandbox: boolean): string[] {
  return [...BROWSER_OPTIONS, ...(sandbox ? [] : ['--no-sandbox']), `--user-data-dir=${profile}`, 'about:blank'];
}

interface Reply {
  readonly id?: number;
  readonly method?: string;
  readonly sessionId?: string;
  readonly params?: Record<string, unknown>;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly message?: string };
}

/** The DevTools protocol over the browser's pipes: NUL-terminated JSON messages, written on fd 3 and read on fd 4. */
class Pipe {
  private next = 1;
  private buffered = '';
  private closed: string | undefined;
  private readonly waiting = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (cause: Error) => void }>();
  private readonly listeners = new Set<(reply: Reply) => void>();

  constructor(private readonly out: Writable, input: Readable) {
    input.setEncoding('utf8');
    input.on('data', (chunk: string) => {
      this.buffered += chunk;
      let end = this.buffered.indexOf('\0');
      while (end >= 0) {
        const text = this.buffered.slice(0, end);
        this.buffered = this.buffered.slice(end + 1);
        end = this.buffered.indexOf('\0');
        let reply: Reply;
        try {
          reply = JSON.parse(text) as Reply;
        } catch {
          continue;
        }
        if (reply.id !== undefined) {
          const waiter = this.waiting.get(reply.id);
          this.waiting.delete(reply.id);
          if (reply.error !== undefined) waiter?.reject(new Error(reply.error.message ?? 'the browser refused a command'));
          else waiter?.resolve(reply.result ?? {});
        } else {
          for (const listener of this.listeners) listener(reply);
        }
      }
    });
    const end = (why: string): void => {
      this.closed ??= why;
      for (const waiter of this.waiting.values()) waiter.reject(new Error(why));
      this.waiting.clear();
    };
    input.on('close', () => end('the browser closed its pipe'));
    input.on('error', () => end('the browser\'s pipe failed'));
    out.on('error', () => end('the browser\'s pipe failed'));
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown>> {
    if (this.closed !== undefined) return Promise.reject(new Error(this.closed));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        reject(new Error(`the browser did not answer ${method} within ${COMMAND_MILLISECONDS / 1000} seconds`));
      }, COMMAND_MILLISECONDS);
      this.waiting.set(id, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (cause) => { clearTimeout(timer); reject(cause); },
      });
      this.out.write(`${JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) })}\0`);
    });
  }

  /** Calls `listener` with every event until the answer is called. */
  on(listener: (reply: Reply) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Resolves at the first event named `method` in `sessionId`, or rejects after the command bound. */
  event(method: string, sessionId: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(listener);
        reject(new Error(`the page did not report ${method} within ${COMMAND_MILLISECONDS / 1000} seconds`));
      }, COMMAND_MILLISECONDS);
      const listener = (reply: Reply): void => {
        if (reply.method !== method || reply.sessionId !== sessionId) return;
        clearTimeout(timer);
        this.listeners.delete(listener);
        resolve();
      };
      this.listeners.add(listener);
    });
  }
}

const reason = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause));

/** Whether `page` names a file under `site`, by a path with no step out of it. */
function underSite(site: string, page: string): string | undefined {
  if (page === '' || page.includes('\\') || page.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) return undefined;
  const file = path.resolve(site, ...page.split('/'));
  return file.startsWith(`${path.resolve(site)}${path.sep}`) ? file : undefined;
}

/** The most bytes of one file of the site the browser is handed. */
const SITE_FILE_LIMIT = 32 * 1024 * 1024;

/** The media type a file of the site is answered with, by its name's ending, as the browser would take it from a file. */
function mediaType(name: string): string {
  const ending = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  if (ending === 'html' || ending === 'htm') return 'text/html';
  if (ending === 'css') return 'text/css';
  if (ending === 'svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

/** What the browser is answered for one request: the bytes of a file written in the site, as they were written, or why not. */
async function siteBytes(request: CaptureRequest, real: string, address: string): Promise<{ readonly name: string; readonly bytes: Uint8Array } | { readonly refused: string }> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { refused: 'an address that does not parse' };
  }
  if (url.protocol !== 'file:') return { refused: `an address that is not a file of the site (${url.protocol})` };
  url.hash = '';
  url.search = '';
  let name: string;
  try {
    name = path.relative(path.resolve(request.site), fileURLToPath(url)).split(path.sep).join('/');
  } catch {
    return { refused: 'an address that is not a file of the site' };
  }
  if (underSite(request.site, name) === undefined) return { refused: 'an address outside the site' };
  const written = Object.hasOwn(request.files, name) ? request.files[name] : undefined;
  if (written === undefined) return { refused: `${name}, which neither publication nor the command wrote` };
  const bytes = await readHeld(request.site, real, name, SITE_FILE_LIMIT).catch(() => 'not-a-file' as const);
  if (!(bytes instanceof Uint8Array)) return { refused: `${name}, which is no longer a regular file where it was written` };
  if (createHash('sha256').update(bytes).digest('hex') !== written) return { refused: `${name}, whose bytes are not those written` };
  return { name, bytes };
}

/** One view: a fresh page, offline and with script disabled, at the view's viewport, opened at its fragment, every file it loads
 * answered by the command from the files written in the site (the head of this file); its layout capture. */
async function captureView(pipe: Pipe, request: CaptureRequest, real: string, target: CaptureTarget): Promise<string> {
  const file = underSite(request.site, target.page);
  if (file === undefined) throw new Error(`${target.page} is not a path under the site`);
  if (!Object.hasOwn(request.files, target.page)) throw new Error(`${target.page} is not a page publication or the command wrote`);
  const url = pathToFileURL(file);
  if (target.fragment !== null) url.hash = target.fragment;
  const created = await pipe.send('Target.createTarget', { url: 'about:blank' });
  const targetId = String(created['targetId']);
  // What the page asked for and was refused, and every request the browser reported sending against every one the command
  // answered: a request it sent without pausing it was answered by the browser itself, from a file the command never checked.
  const refused: string[] = [];
  const sent = new Set<string>();
  const answered = new Set<string>();
  // Each paused request's answer, as it is being made: all are settled before a refusal is looked for (the #1228 review's N1).
  const handled: Promise<unknown>[] = [];
  let stop: (() => void) | undefined;
  try {
    const attached = await pipe.send('Target.attachToTarget', { targetId, flatten: true });
    const sessionId = String(attached['sessionId']);
    stop = pipe.on((reply) => {
      if (reply.sessionId !== sessionId) return;
      const params = reply.params ?? {};
      if (reply.method === 'Network.requestWillBeSent') sent.add(String(params['requestId']));
      if (reply.method !== 'Fetch.requestPaused') return;
      const requestId = String(params['requestId']);
      answered.add(String(params['networkId']));
      const address = String((params['request'] as { readonly url?: unknown } | undefined)?.url);
      handled.push(siteBytes(request, real, address).then((found) => {
        if ('refused' in found) {
          refused.push(found.refused);
          return pipe.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId);
        }
        return pipe.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: mediaType(found.name) }],
          body: Buffer.from(found.bytes).toString('base64'),
        }, sessionId);
      }).catch(() => undefined));
    });
    await pipe.send('Network.enable', {}, sessionId);
    await pipe.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, sessionId);
    await pipe.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] }, sessionId);
    await pipe.send('Emulation.setScriptExecutionDisabled', { value: true }, sessionId);
    const viewport = VIEWPORTS[target.viewport];
    await pipe.send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: false }, sessionId);
    await pipe.send('Page.enable', {}, sessionId);
    const loaded = pipe.event('Page.loadEventFired', sessionId);
    // Awaited below only when the navigation started; a refused navigation leaves it to time out unobserved.
    loaded.catch(() => undefined);
    const navigated = await pipe.send('Page.navigate', { url: url.href }, sessionId);
    const failed = typeof navigated['errorText'] === 'string' && navigated['errorText'] !== '' ? navigated['errorText'] : undefined;
    if (failed === undefined) await loaded;
    const snapshot = failed === undefined ? await pipe.send('DOMSnapshot.captureSnapshot', { computedStyles: [...LAYOUT_STYLES] }, sessionId) : undefined;
    // No request paused after this is answered; every one paused so far has its refusal, if any, recorded before one is looked for.
    stop();
    stop = undefined;
    await Promise.allSettled(handled);
    if (refused.length > 0) throw new Error(`the page asked for what the command does not hand the browser: ${[...new Set(refused)].join('; ')}`);
    if (failed !== undefined) throw new Error(`the page did not open: ${failed}`);
    if ([...sent].some((id) => !answered.has(id))) throw new Error('the browser loaded what the command did not hand it');
    return layoutCapture(target, snapshot!);
  } finally {
    stop?.();
    await pipe.send('Target.closeTarget', { targetId }).catch(() => undefined);
  }
}

/** Waits until `child` has exited, up to `milliseconds`; answers whether it did. */
function exited(child: ChildProcess, milliseconds: number): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), milliseconds);
    child.once('exit', () => { clearTimeout(timer); resolve(true); });
  });
}

/** The capturer of the command: one headless Chrome per packet, as the head of this file says. */
export function browserCapturer(executable: string | undefined, options: { readonly sandbox: boolean } = { sandbox: true }): Capturer {
  return async (request) => {
    if (request.targets.length === 0) return [];
    if (executable === undefined) return unknownBecause('no headless browser was found (SYZYGY_EXPLAIN_BROWSER, SYZYGY_POC_BROWSER or a Chrome on PATH)');
    // One-letter names: Chrome's singleton socket lies under the temporary directory, and a socket's path may not pass 107 bytes.
    const directories = {
      profile: path.join(request.scratch, 'p'),
      home: path.join(request.scratch, 'h'),
      temporary: path.join(request.scratch, 't'),
      runtime: path.join(request.scratch, 'r'),
    };
    const socket = Buffer.byteLength(path.join(directories.temporary, 'org.chromium.Chromium.XXXXXX', 'SingletonSocket'));
    if (socket > SOCKET_PATH_LIMIT) {
      return unknownBecause(`the output directory's path is too long for the headless browser's socket (${socket} bytes; at most ${SOCKET_PATH_LIMIT})`);
    }
    // Where the site must be: the output directory's real path (the operator's, taken as given) joined with the site's name, so
    // a site swapped for a link hands the browser nothing.
    let real: string;
    try {
      real = path.join(await realpath(path.dirname(request.site)), path.basename(request.site));
    } catch (cause) {
      return unknownBecause(`the site's output directory cannot be found (${(cause as NodeJS.ErrnoException).code ?? 'unknown-error'})`);
    }
    await mkdir(request.scratch);
    for (const directory of Object.values(directories)) await mkdir(directory, { mode: 0o700 });
    let child: ChildProcess | undefined;
    try {
      try {
        child = spawn(executable, browserArguments(directories.profile, options.sandbox), {
          stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'],
          detached: true,
          env: {
            PATH: process.env['PATH'] ?? '',
            HOME: directories.home,
            TMPDIR: directories.temporary,
            XDG_CONFIG_HOME: path.join(directories.home, '.config'),
            XDG_CACHE_HOME: path.join(directories.home, '.cache'),
            XDG_DATA_HOME: path.join(directories.home, '.local', 'share'),
            XDG_RUNTIME_DIR: directories.runtime,
          },
        });
      } catch (cause) {
        return unknownBecause(`the headless browser could not be started: ${reason(cause)}`);
      }
      const started = child;
      // Standard error is read only to say why the browser did not start; nothing of it is kept or recorded.
      let noSandbox = false;
      let seen = 0;
      started.stderr?.setEncoding('utf8');
      started.stderr?.on('data', (chunk: string) => {
        if (seen < 65_536 && chunk.includes('No usable sandbox')) noSandbox = true;
        seen += chunk.length;
      });
      const failedToStart = new Promise<string>((resolve) => started.once('error', (cause) => resolve(reason(cause))));
      const pipe = new Pipe(started.stdio[3] as Writable, started.stdio[4] as Readable);
      const deadline = Date.now() + CAPTURE_MILLISECONDS;
      const version = await Promise.race([pipe.send('Browser.getVersion').then(() => undefined, (cause) => reason(cause)), failedToStart]);
      if (version !== undefined) {
        await exited(started, CLOSE_MILLISECONDS);
        return unknownBecause(noSandbox
          ? 'the headless browser found no usable sandbox on this host, and the command does not render the site in a browser without one'
          : `the headless browser could not be started: ${version}`);
      }
      const late = `the captures ran past their bound of ${CAPTURE_MILLISECONDS / 1000} seconds`;
      const captured: Captured[] = [];
      for (const target of request.targets) {
        if (Date.now() >= deadline) {
          captured.push({ target, unknown: late });
          continue;
        }
        let timer: NodeJS.Timeout | undefined;
        const bound = new Promise<'late'>((resolve) => { timer = setTimeout(() => resolve('late'), deadline - Date.now()); });
        try {
          const view = captureView(pipe, request, real, target);
          // A view abandoned at the bound may still settle; its outcome is not wanted.
          view.catch(() => undefined);
          const text = await Promise.race([view, bound]);
          captured.push(text === 'late' ? { target, unknown: late } : { target, text });
        } catch (cause) {
          captured.push({ target, unknown: `the view could not be captured: ${reason(cause)}` });
        } finally {
          clearTimeout(timer);
        }
      }
      await pipe.send('Browser.close').catch(() => undefined);
      return captured;
    } finally {
      if (child !== undefined && child.pid !== undefined) {
        const closed = await exited(child, CLOSE_MILLISECONDS);
        // Whatever the browser left in its group (its renderers and helpers) ends with it; a group already gone is no fault.
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // The group is gone already.
        }
        if (!closed) await exited(child, CLOSE_MILLISECONDS);
      }
      await rm(request.scratch, { recursive: true, force: true });
    }
  };
}
