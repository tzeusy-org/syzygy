// Headless Chromium CDP geometry & offline-integrity oracle (zero external npm dependencies).
// Uses Node 24 native WebSocket + Chromium DevTools Protocol to measure real rendered SVG boxes,
// text clipping, mobile/desktop overflow, zero external requests, and interactive Code Desk sync.
import { spawn, type ChildProcess } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  type BigIntStats,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export interface BrowserGeometryMetrics {
  readonly chromeBin: string;
  readonly scenesVisited: number;
  readonly scenariosTested: number;
  readonly svgNodesMeasured: number;
  readonly svgOverlaps: number;
  readonly svgTextClips: number;
  readonly externalRequests: readonly string[];
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly desktopOverflow: boolean;
  readonly mobileOverflow: boolean;
  readonly threadRendered: boolean;
  readonly focusedLensVerified: boolean;
  readonly keyboardNavVerified: boolean;
  readonly mapOverlayChecked: boolean;
  readonly provenanceChecked: boolean;
  readonly passed: boolean;
}

/** Finds a local Chromium/Chrome executable without downloading anything. */
export function findChromiumExecutable(): string | null {
  const fromEnv =
    process.env['POLARIS_CHROME_BIN']
    ?? process.env['SYZYGY_POC_BROWSER']
    ?? process.env['CHROME_BIN'];
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  for (const bin of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (existsSync(bin)) return bin;
  }

  const pwCache = join(homedir(), '.cache', 'ms-playwright');
  if (existsSync(pwCache)) {
    const dirs = readdirSync(pwCache)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const d of dirs) {
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const candidate = join(pwCache, d, rel);
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  return null;
}

interface CdpMessage {
  readonly id?: number;
  readonly method?: string;
  readonly params?: Record<string, unknown>;
  readonly result?: Record<string, unknown>;
  readonly error?: { readonly message?: string };
}

class CdpClient {
  readonly #ws: WebSocket;
  #nextId = 1;
  readonly #pending = new Map<number, { resolve: (v: Record<string, unknown>) => void; reject: (e: Error) => void }>();
  readonly #listeners = new Map<string, ((params: Record<string, unknown>) => void)[]>();

  private constructor(ws: WebSocket) {
    this.#ws = ws;
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as CdpMessage;
      if (typeof msg.id === 'number') {
        const slot = this.#pending.get(msg.id);
        if (slot) {
          this.#pending.delete(msg.id);
          if (msg.error) slot.reject(new Error(msg.error.message ?? 'CDP error'));
          else slot.resolve(msg.result ?? {});
        }
        return;
      }
      if (msg.method) {
        for (const fn of this.#listeners.get(msg.method) ?? []) {
          fn(msg.params ?? {});
        }
      }
    });
  }

  static async connect(wsUrl: string): Promise<CdpClient> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((res, rej) => {
      ws.addEventListener('open', () => res(), { once: true });
      ws.addEventListener('error', () => rej(new Error(`CDP WebSocket failed to connect: ${wsUrl}`)), { once: true });
    });
    return new CdpClient(ws);
  }

  on(method: string, handler: (params: Record<string, unknown>) => void): void {
    const list = this.#listeners.get(method) ?? [];
    list.push(handler);
    this.#listeners.set(method, list);
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = this.#nextId++;
    return new Promise((res, rej) => {
      this.#pending.set(id, { resolve: res, reject: rej });
      this.#ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evalJson<T>(expression: string): Promise<T> {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    const ex = res['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (ex) {
      throw new Error(`Page evaluation failed: ${ex.exception?.description ?? ex.text ?? 'unknown error'}`);
    }
    const val = (res['result'] as { value?: T } | undefined)?.value;
    return val as T;
  }

  close(): void {
    try {
      this.#ws.close();
    } catch {
      // ignore close race
    }
  }
}

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const MEASURE_SVG_JS = `(() => {
  const svgs = [...document.querySelectorAll('#stage svg, #sheet svg')];
  let nodesMeasured = 0;
  let overlaps = 0;
  let clips = 0;
  for (const svg of svgs) {
    const svgRect = svg.getBoundingClientRect();
    if (svgRect.width < 10 || svgRect.height < 10) continue;

    // 1. Check graph node rect overlaps & text inside rect
    const nodeGroups = [...svg.querySelectorAll('g.d-node')];
    const boxes = [];
    for (const g of nodeGroups) {
      const rectEl = g.querySelector('rect');
      if (!rectEl) continue;
      const r = rectEl.getBoundingClientRect();
      boxes.push(r);
      nodesMeasured += 1;
      for (const t of g.querySelectorAll('text')) {
        const tr = t.getBoundingClientRect();
        if (tr.width > 0 && (tr.left < r.left - 3 || tr.right > r.right + 3 || tr.top < r.top - 3 || tr.bottom > r.bottom + 3)) {
          clips += 1;
        }
      }
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const sepX = a.right <= b.left + 0.5 || b.right <= a.left + 0.5;
        const sepY = a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5;
        if (!sepX && !sepY) overlaps += 1;
      }
    }

    // 2. Check sequence lane header boxes & text fit
    for (const lane of svg.querySelectorAll('g.seq-lane')) {
      const rectEl = lane.querySelector('rect');
      if (!rectEl) continue;
      const r = rectEl.getBoundingClientRect();
      nodesMeasured += 1;
      for (const t of lane.querySelectorAll('text')) {
        const tr = t.getBoundingClientRect();
        if (tr.width > 0 && (tr.left < r.left - 3 || tr.right > r.right + 3)) {
          clips += 1;
        }
      }
    }

    // 3. Check no SVG text escapes the SVG viewport horizontally
    for (const t of svg.querySelectorAll('text')) {
      const tr = t.getBoundingClientRect();
      if (tr.width > 0 && (tr.left < svgRect.left - 4 || tr.right > svgRect.right + 4)) {
        clips += 1;
      }
    }
  }
  const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
  const threadD = document.querySelector('#thread-path')?.getAttribute('d') || '';
  return { nodesMeasured, overlaps, clips, overflow, threadNonEmpty: threadD.length > 0 };
})()`;

const CHROME_SINGLETON_DIRECTORY = /^\.?(?:com\.google\.Chrome|org\.chromium\.Chromium)\.[A-Za-z0-9]+$/;
const RETRYABLE_RM_CODES = new Set(['EBUSY', 'EMFILE', 'ENFILE', 'ENOTEMPTY']);
const BROWSER_CLOSE_GRACE_MS = 1_000;
const BROWSER_PROFILE_DRAIN_MS = 5_000;

interface ChromeSingletonDirectory {
  readonly path: string;
  readonly dev: bigint;
  readonly ino: bigint;
}

interface PrivateBrowserGroup {
  readonly id: number;
  readonly uid: number;
  readonly leaderStart: string;
}

function ownedByRunningUser(entry: BigIntStats): boolean {
  const user = process.getuid?.();
  return user === undefined || entry.uid === BigInt(user);
}

function isChromeSingletonDirectory(dir: string): boolean {
  return dirname(dir) === tmpdir() && CHROME_SINGLETON_DIRECTORY.test(basename(dir));
}

function readChromeSingleton(profileDir: string): ChromeSingletonDirectory | null {
  const link = join(profileDir, 'SingletonSocket');
  try {
    if (!ownedByRunningUser(lstatSync(profileDir, { bigint: true })) || !ownedByRunningUser(lstatSync(link, { bigint: true }))) {
      return null;
    }
    const dir = dirname(readlinkSync(link));
    if (!isChromeSingletonDirectory(dir)) return null;
    const { dev, ino } = lstatSync(dir, { bigint: true });
    return { path: dir, dev, ino };
  } catch {
    return null;
  }
}

function removeChromeSingleton(recorded: ChromeSingletonDirectory): void {
  if (!isChromeSingletonDirectory(recorded.path)) return;
  try {
    const entry = lstatSync(recorded.path, { bigint: true });
    if (entry.isDirectory() && ownedByRunningUser(entry) && entry.dev === recorded.dev && entry.ino === recorded.ino) {
      rmSync(recorded.path, { recursive: true, force: true });
    }
  } catch {
    // Chrome removes its own singleton directory on clean shutdown.
  }
}

function parseProcStat(value: string): { readonly state: string; readonly group: number; readonly session: number; readonly started: string } | null {
  const end = value.lastIndexOf(')');
  const fields = end < 0 ? [] : value.slice(end + 2).trim().split(/\s+/);
  const group = Number(fields[2]);
  const session = Number(fields[3]);
  const state = fields[0];
  const started = fields[19];
  if (fields.length < 20 || !Number.isSafeInteger(group) || !Number.isSafeInteger(session) || !state || !started) {
    return null;
  }
  return { state, group, session, started };
}

function vanished(cause: unknown): boolean {
  const code = cause !== null && typeof cause === 'object' && 'code' in cause ? String((cause as { code?: unknown }).code) : '';
  return code === 'ENOENT' || code === 'ESRCH';
}

function capturePrivateBrowserGroup(child: ChildProcess): PrivateBrowserGroup | null {
  if (process.platform !== 'linux') return null;
  const id = child.pid;
  const uid = process.getuid?.();
  if (id === undefined || uid === undefined) return null;
  try {
    const owner = statSync(`/proc/${id}`).uid;
    const identity = parseProcStat(readFileSync(`/proc/${id}/stat`, 'utf8'));
    if (identity === null || owner !== uid || identity.group !== id || identity.session !== id || identity.state === 'Z') {
      return null;
    }
    return { id, uid, leaderStart: identity.started };
  } catch {
    return null;
  }
}

function livePrivateBrowserMembers(group: PrivateBrowserGroup): number[] {
  const live: number[] = [];
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    const proc = `/proc/${name}`;
    let identity: ReturnType<typeof parseProcStat>;
    try {
      identity = parseProcStat(readFileSync(`${proc}/stat`, 'utf8'));
    } catch (cause) {
      if (vanished(cause) || !existsSync(proc)) continue;
      try {
        if (statSync(proc).uid !== group.uid) continue;
      } catch (statCause) {
        if (vanished(statCause)) continue;
      }
      continue;
    }
    if (identity === null || identity.state === 'Z' || identity.state === 'X') continue;
    if (identity.group !== group.id && identity.session !== group.id) continue;
    let owner: number;
    try {
      owner = statSync(proc).uid;
    } catch (cause) {
      if (vanished(cause)) continue;
      continue;
    }
    if (owner !== group.uid || identity.session !== group.id) continue;
    if (Number(name) === group.id && identity.started !== group.leaderStart) continue;
    live.push(Number(name));
  }
  return live;
}

function killPrivateBrowserMembers(group: PrivateBrowserGroup, live: readonly number[]): void {
  for (const pid of [-group.id, ...live]) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch (cause) {
      if (!vanished(cause)) throw cause;
    }
  }
}

async function drainPrivateBrowserGroup(group: PrivateBrowserGroup, drainMs = BROWSER_PROFILE_DRAIN_MS): Promise<void> {
  const deadline = Date.now() + drainMs;
  let emptyScans = 0;
  while (true) {
    const live = livePrivateBrowserMembers(group);
    emptyScans = live.length === 0 ? emptyScans + 1 : 0;
    if (live.length > 0) killPrivateBrowserMembers(group, live);
    if (emptyScans >= 2) return;
    if (Date.now() > deadline) {
      if (live.length > 0) {
        throw new Error(`private browser profile still held by ${live.length} process(es)`);
      }
      throw new Error('private browser profile drain did not verify two empty scans before deadline');
    }
    await delay(25);
  }
}

function removeProfileDirectory(profileDir: string): void {
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    try {
      rmSync(profileDir, { recursive: true, force: true, maxRetries: 2, retryDelay: 25 });
      return;
    } catch (cause) {
      const code = cause !== null && typeof cause === 'object' && 'code' in cause ? String((cause as { code?: unknown }).code) : '';
      if (!RETRYABLE_RM_CODES.has(code) || attempt >= 6) throw cause;
    }
  }
}

/** Opens a bundled Folio offline from file:// in headless Chromium and measures real layout & interaction invariants. */
export async function measureFolioInChromium(
  folioDir: string,
  options: { readonly chromeBin?: string; readonly timeoutMs?: number } = {},
): Promise<BrowserGeometryMetrics> {
  const chromeBin = options.chromeBin ?? findChromiumExecutable();
  if (chromeBin === null) {
    throw new Error('Chromium executable not found (set POLARIS_CHROME_BIN or install Playwright Chromium)');
  }
  const indexHtml = resolve(folioDir, 'index.html');
  if (!existsSync(indexHtml)) {
    throw new Error(`Folio index.html not found at ${indexHtml}`);
  }

  const profileDir = mkdtempSync(join(tmpdir(), 'polaris-chrome-'));
  let proc: ChildProcess | null = null;
  let spawnErrored = false;
  let privateGroup: PrivateBrowserGroup | null = null;
  let singleton: ChromeSingletonDirectory | null = null;
  let client: CdpClient | null = null;

  try {
    proc = spawn(
      chromeBin,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-crash-reporter',
        '--disable-dev-shm-usage',
        '--disable-background-networking',
        '--disable-component-update',
        '--disable-extensions',
        '--disable-ipc-flooding-protection',
        '--remote-debugging-port=0',
        `--user-data-dir=${profileDir}`,
        'about:blank',
      ],
      {
        stdio: ['ignore', 'ignore', 'pipe'],
        detached: true,
        env: {
          ...process.env,
          HOME: profileDir,
          XDG_CONFIG_HOME: profileDir,
          XDG_CACHE_HOME: profileDir,
        },
      },
    );
    proc.once('error', () => {
      spawnErrored = true;
    });
    privateGroup = capturePrivateBrowserGroup(proc);

    const spawnedProc = proc;
    const wsBrowserUrl = await new Promise<string>((res, rej) => {
      const timer = setTimeout(() => rej(new Error('Timed out waiting for Chromium DevTools endpoint')), options.timeoutMs ?? 20_000);
      let stderrBuf = '';
      spawnedProc.stderr?.on('data', (chunk: Buffer) => {
        stderrBuf += chunk.toString('utf8');
        const m = /DevTools listening on (ws:\/\/[^\s]+)/u.exec(stderrBuf);
        if (m) {
          clearTimeout(timer);
          res(m[1]!);
        }
      });
      spawnedProc.once('error', (err) => {
        clearTimeout(timer);
        rej(err);
      });
      spawnedProc.once('exit', (code) => {
        clearTimeout(timer);
        rej(new Error(`Chromium exited early with code ${code}: ${stderrBuf.slice(-400)}`));
      });
    });

    singleton = readChromeSingleton(profileDir);

    const portMatch = /:(\d+)\//u.exec(wsBrowserUrl);
    if (!portMatch) throw new Error(`Cannot parse debug port from ${wsBrowserUrl}`);
    const debugPort = portMatch[1]!;

    const targetsRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
    const targets = (await targetsRes.json()) as { type: string; webSocketDebuggerUrl?: string }[];
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!pageTarget?.webSocketDebuggerUrl) throw new Error('No Chromium page target available');

    client = await CdpClient.connect(pageTarget.webSocketDebuggerUrl);

    const externalRequests: string[] = [];
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    client.on('Network.requestWillBeSent', (params) => {
      const req = params['request'] as { url?: string } | undefined;
      const url = req?.url ?? '';
      if (url.startsWith('http://') || url.startsWith('https://')) {
        externalRequests.push(url);
      }
    });
    client.on('Runtime.consoleAPICalled', (params) => {
      if (params['type'] === 'error') {
        const args = (params['args'] as { value?: unknown; description?: string }[] | undefined) ?? [];
        consoleErrors.push(args.map((a) => String(a.description ?? a.value ?? '')).join(' '));
      }
    });
    client.on('Runtime.exceptionThrown', (params) => {
      const details = params['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
      pageErrors.push(details?.exception?.description ?? details?.text ?? 'uncaught page exception');
    });

    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');
    await client.send('Network.emulateNetworkConditions', {
      offline: true,
      latency: 0,
      downloadThroughput: 0,
      uploadThroughput: 0,
    });
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const loadPromise = new Promise<void>((res) => {
      client!.on('Page.loadEventFired', () => res());
    });
    await client.send('Page.navigate', { url: pathToFileURL(indexHtml).href });
    await Promise.race([loadPromise, delay(8_000)]);
    await delay(200);

    let svgNodesMeasured = 0;
    let svgOverlaps = 0;
    let svgTextClips = 0;
    let desktopOverflow = false;
    let threadRendered = false;
    let focusedLensVerified = false;
    let scenariosTested = 0;

    // Check Prelude beats
    const beatCount = await client.evalJson<number>('window.POLARIS_EDITION.prelude.beats.length');
    for (let b = 0; b < beatCount; b++) {
      if (b > 0) {
        await client.evalJson(`document.querySelector('.beat-tab[data-beat="${b}"]')?.click()`);
        await delay(50);
      }
      const m = await client.evalJson<{ nodesMeasured: number; overlaps: number; clips: number; overflow: boolean }>(MEASURE_SVG_JS);
      svgNodesMeasured += m.nodesMeasured;
      svgOverlaps += m.overlaps;
      svgTextClips += m.clips;
      if (m.overflow) desktopOverflow = true;
    }

    // Visit every scene and test every scenario pill
    const sceneCount = await client.evalJson<number>('window.POLARIS_EDITION.scenes.length');
    for (let i = 1; i <= sceneCount; i++) {
      await client.evalJson(`document.querySelector('.spine-seg[data-go="${i}"]')?.click()`);
      await delay(120);
      // Force immediate thread redraw after transition
      await client.evalJson(`window.dispatchEvent(new Event('resize'))`);
      await delay(80);

      const pillCount = await client.evalJson<number>(`document.querySelectorAll('.scenario-pill').length`);
      const iterations = Math.max(1, pillCount);
      for (let p = 0; p < iterations; p++) {
        if (pillCount > 0) {
          await client.evalJson(`document.querySelectorAll('.scenario-pill')[${p}]?.click()`);
          await delay(80);
          scenariosTested += 1;
          // Verify Code Desk active lines synced with active scenario
          const syncOk = await client.evalJson<boolean>(`(() => {
            const sc = window.POLARIS_EDITION.scenes[${i - 1}];
            const pill = document.querySelectorAll('.scenario-pill')[${p}];
            const scen = sc.scenarios.find((s) => s.id === pill.dataset.scenario);
            const active = [...document.querySelectorAll('#code-lines .code-line.active')].map((el) => Number(el.dataset.ln));
            return active.length > 0 && active[0] === scen.anchor.lines[0] && active[active.length - 1] === scen.anchor.lines[1];
          })()`);
          if (!syncOk) {
            pageErrors.push(`Code Desk active lines failed to synchronize on scene ${i} scenario ${p}`);
          }
        }
        const m = await client.evalJson<{
          nodesMeasured: number;
          overlaps: number;
          clips: number;
          overflow: boolean;
          threadNonEmpty: boolean;
        }>(MEASURE_SVG_JS);
        svgNodesMeasured += m.nodesMeasured;
        svgOverlaps += m.overlaps;
        svgTextClips += m.clips;
        if (m.overflow) desktopOverflow = true;
        if (m.threadNonEmpty) threadRendered = true;
      }

      // Check Focused Lens folds distant lines AND interactively unfolds when clicked on >240-line files
      const lensCheck = await client.evalJson<{ isLong: boolean; hasFold: boolean; unfolded: boolean }>(`(() => {
        const f = document.querySelector('#file-select')?.value;
        const src = f ? window.POLARIS_EDITION.sources[f] : null;
        const isLong = Boolean(src && src.lineCount > 240);
        const fold = document.querySelector('.code-fold');
        const hasFold = Boolean(fold);
        let unfolded = false;
        if (isLong && fold) {
          fold.click();
          unfolded = document.querySelectorAll('.code-fold').length === 0
            && document.querySelectorAll('#code-lines .code-line').length === src.lineCount;
          document.querySelector('#btn-lens')?.click();
        }
        return { isLong, hasFold, unfolded };
      })()`);
      if (lensCheck.isLong && lensCheck.hasFold && lensCheck.unfolded) {
        focusedLensVerified = true;
      }
    }

    // Wait past transition on scene 1 to ensure vermilion thread definitely draws
    await client.evalJson(`document.querySelector('.spine-seg[data-go="1"]')?.click()`);
    await delay(720);
    const threadAfterTransition = await client.evalJson<boolean>(
      `(document.querySelector('#thread-path')?.getAttribute('d') || '').length > 0`,
    );
    if (threadAfterTransition) threadRendered = true;

    // Check keyboard navigation (ArrowRight, ArrowLeft, o, Escape)
    const keyboardNavVerified = await client.evalJson<boolean>(`(() => {
      const before = document.querySelector('#where')?.textContent;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }));
      const enteredExplore = document.body.classList.contains('explore-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const exitedExplore = !document.body.classList.contains('explore-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      const wentToPrelude = document.body.classList.contains('prelude-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      return Boolean(before) && enteredExplore && exitedExplore && wentToPrelude;
    })()`);

    // Check Map overlay if present
    const hasMap = await client.evalJson<boolean>('!document.querySelector("#btn-map").hidden');
    let mapOverlayChecked = false;
    if (hasMap) {
      await client.evalJson('document.querySelector("#btn-map").click()');
      await delay(80);
      const m = await client.evalJson<{ nodesMeasured: number; overlaps: number; clips: number }>(MEASURE_SVG_JS);
      svgNodesMeasured += m.nodesMeasured;
      svgOverlaps += m.overlaps;
      svgTextClips += m.clips;
      mapOverlayChecked = m.nodesMeasured > 0;
      await client.evalJson(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
      await delay(40);
    }

    // Check Provenance overlay renders disclosure
    await client.evalJson('document.querySelector("#btn-provenance").click()');
    await delay(60);
    const provenanceChecked = await client.evalJson<boolean>(
      `!document.querySelector('#overlay').hidden && document.querySelector('#sheet')?.textContent?.includes('Screening') === true`,
    );
    await client.evalJson(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await delay(40);

    // Mobile viewport check (390x844) across Prelude and every scene
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await delay(100);
    let mobileOverflow = false;
    for (let idx = 0; idx <= sceneCount; idx++) {
      await client.evalJson(`document.querySelector('.spine-seg[data-go="${idx}"]')?.click()`);
      await delay(60);
      const ov = await client.evalJson<boolean>(
        'document.documentElement.scrollWidth > window.innerWidth + 1',
      );
      if (ov) mobileOverflow = true;
    }

    const passed =
      externalRequests.length === 0
      && consoleErrors.length === 0
      && pageErrors.length === 0
      && svgOverlaps === 0
      && svgTextClips === 0
      && !desktopOverflow
      && !mobileOverflow
      && threadRendered
      && keyboardNavVerified
      && provenanceChecked;

    return {
      chromeBin,
      scenesVisited: sceneCount,
      scenariosTested,
      svgNodesMeasured,
      svgOverlaps,
      svgTextClips,
      externalRequests,
      consoleErrors,
      pageErrors,
      desktopOverflow,
      mobileOverflow,
      threadRendered,
      focusedLensVerified,
      keyboardNavVerified,
      mapOverlayChecked,
      provenanceChecked,
      passed,
    };
  } finally {
    singleton ??= readChromeSingleton(profileDir);
    const exited =
      proc === null || spawnErrored || proc.pid === undefined || proc.exitCode !== null || proc.signalCode !== null
        ? Promise.resolve()
        : new Promise<void>((r) => {
            proc!.once('exit', () => r());
          });
    if (client !== null) {
      const deadline = Date.now() + BROWSER_CLOSE_GRACE_MS;
      let acknowledged = false;
      try {
        await Promise.race([
          client.send('Browser.close').then(
            () => {
              acknowledged = true;
            },
            () => undefined,
          ),
          delay(BROWSER_CLOSE_GRACE_MS),
        ]);
      } catch {
        // ignore close race
      }
      const remaining = deadline - Date.now();
      if (acknowledged && remaining > 0 && proc !== null && proc.exitCode === null && proc.signalCode === null) {
        await Promise.race([exited, delay(remaining)]);
      }
      client.close();
    }
    proc?.stderr?.destroy();
    if (proc !== null && !spawnErrored && proc.pid !== undefined && proc.exitCode === null && proc.signalCode === null) {
      if (privateGroup !== null) {
        killPrivateBrowserMembers(privateGroup, [proc.pid]);
      } else {
        try {
          process.kill(-proc.pid, 'SIGKILL');
        } catch (cause) {
          if (!vanished(cause)) proc.kill('SIGKILL');
        }
      }
    }
    await exited;
    if (privateGroup !== null) {
      await drainPrivateBrowserGroup(privateGroup);
    } else if (proc !== null && !spawnErrored && proc.pid !== undefined) {
      try {
        process.kill(-proc.pid, 'SIGKILL');
      } catch {
        // Group already gone.
      }
    }
    removeProfileDirectory(profileDir);
    if (singleton !== null) {
      removeChromeSingleton(singleton);
    }
  }
}
