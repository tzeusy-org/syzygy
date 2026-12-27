// Headless Chromium CDP geometry & offline-integrity oracle (zero external npm dependencies).
// Uses Node 24 native WebSocket + Chromium DevTools Protocol to measure real rendered SVG boxes,
// text clipping, element-level desktop/mobile overflow & nav clipping, zero external requests,
// exact file+line+diagram synchronization, focus/keyboard/mobile accessibility, and process-group teardown.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readlinkSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { InterruptedError } from './author.js';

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
  readonly focusedLensEligible: boolean;
  readonly focusedLensVerified: boolean;
  readonly keyboardNavVerified: boolean;
  readonly mapPresent: boolean;
  readonly mapOverlayChecked: boolean;
  readonly provenanceChecked: boolean;
  readonly mobileInteractiveChecked: boolean;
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
  #closed = false;
  readonly #pending = new Map<
    number,
    {
      resolve: (v: Record<string, unknown>) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  readonly #listeners = new Map<string, ((params: Record<string, unknown>) => void)[]>();

  private constructor(ws: WebSocket) {
    this.#ws = ws;
    const failAll = (reason: string): void => {
      this.#closed = true;
      for (const [id, slot] of this.#pending) {
        clearTimeout(slot.timer);
        this.#pending.delete(id);
        slot.reject(new Error(reason));
      }
    };
    ws.addEventListener('close', () => failAll('CDP WebSocket closed unexpectedly'));
    ws.addEventListener('error', () => failAll('CDP WebSocket transport error'));
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data)) as CdpMessage;
      if (typeof msg.id === 'number') {
        const slot = this.#pending.get(msg.id);
        if (slot) {
          clearTimeout(slot.timer);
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

  static async connect(wsUrl: string, timeoutMs = 10_000): Promise<CdpClient> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((res, rej) => {
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // ignore
        }
        rej(new Error(`CDP WebSocket connect timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      ws.addEventListener(
        'open',
        () => {
          clearTimeout(timer);
          res();
        },
        { once: true },
      );
      ws.addEventListener(
        'error',
        () => {
          clearTimeout(timer);
          rej(new Error(`CDP WebSocket failed to connect: ${wsUrl}`));
        },
        { once: true },
      );
    });
    return new CdpClient(ws);
  }

  on(method: string, handler: (params: Record<string, unknown>) => void): void {
    const list = this.#listeners.get(method) ?? [];
    list.push(handler);
    this.#listeners.set(method, list);
  }

  send(method: string, params: Record<string, unknown> = {}, commandTimeoutMs = 15_000): Promise<Record<string, unknown>> {
    if (this.#closed) {
      return Promise.reject(new Error(`CDP client closed before sending ${method}`));
    }
    const id = this.#nextId++;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        rej(new Error(`CDP command ${method} timed out after ${commandTimeoutMs}ms`));
      }, commandTimeoutMs);
      this.#pending.set(id, { resolve: res, reject: rej, timer });
      try {
        this.#ws.send(JSON.stringify({ id, method, params }));
      } catch (err) {
        clearTimeout(timer);
        this.#pending.delete(id);
        rej(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  async evalJson<T>(expression: string, commandTimeoutMs = 15_000): Promise<T> {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        returnByValue: true,
        awaitPromise: true,
      },
      commandTimeoutMs,
    );
    const ex = res['exceptionDetails'] as { text?: string; exception?: { description?: string } } | undefined;
    if (ex) {
      throw new Error(`Page evaluation failed: ${ex.exception?.description ?? ex.text ?? 'unknown error'}`);
    }
    const val = (res['result'] as { value?: T } | undefined)?.value;
    return val as T;
  }

  close(): void {
    this.#closed = true;
    for (const [id, slot] of this.#pending) {
      clearTimeout(slot.timer);
      this.#pending.delete(id);
    }
    try {
      this.#ws.close();
    } catch {
      // ignore close race
    }
  }
}

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function buildMeasureSvgJs(selector: string): string {
  return `(() => {
  const svgs = [...document.querySelectorAll(${JSON.stringify(selector)})];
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

    // 2. Check sequence lane header boxes & text fit (horizontally and vertically)
    for (const lane of svg.querySelectorAll('g.seq-lane')) {
      const rectEl = lane.querySelector('rect');
      if (!rectEl) continue;
      const r = rectEl.getBoundingClientRect();
      nodesMeasured += 1;
      for (const t of lane.querySelectorAll('text')) {
        const tr = t.getBoundingClientRect();
        if (tr.width > 0 && tr.height > 0 && (tr.left < r.left - 3 || tr.right > r.right + 3 || tr.top < r.top - 3 || tr.bottom > r.bottom + 3)) {
          clips += 1;
        }
      }
    }

    // 3. Check no SVG text escapes the SVG viewport horizontally OR vertically
    for (const t of svg.querySelectorAll('text')) {
      const tr = t.getBoundingClientRect();
      if (
        tr.width > 0
        && tr.height > 0
        && (tr.left < svgRect.left - 4 || tr.right > svgRect.right + 4 || tr.top < svgRect.top - 4 || tr.bottom > svgRect.bottom + 4)
      ) {
        clips += 1;
      }
    }
  }
  const topEl = document.querySelector('#top');
  const stageEl = document.querySelector('#stage');
  const sheetEl = document.querySelector('#sheet');
  const docOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
  const topClipped = Boolean(topEl && topEl.scrollWidth > topEl.clientWidth + 2);
  const topButtonsClipped = topEl
    ? [...topEl.querySelectorAll('button, a')].some((el) => {
        if (el.hidden) return false;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && (r.left < -1 || r.right > window.innerWidth + 1);
      })
    : false;
  const stageOverflow = Boolean(stageEl && stageEl.scrollWidth > stageEl.clientWidth + 2);
  const sheetOverflow = Boolean(
    sheetEl && !document.querySelector('#overlay')?.hidden && sheetEl.scrollWidth > sheetEl.clientWidth + 2
  );
  const overflow = docOverflow || topClipped || topButtonsClipped || stageOverflow || sheetOverflow;
  const threadD = document.querySelector('#thread-path')?.getAttribute('d') || '';
  return { nodesMeasured, overlaps, clips, overflow, threadNonEmpty: threadD.length > 0 };
})()`;
}

const MEASURE_STAGE_SVG_JS = buildMeasureSvgJs('#stage svg');
const MEASURE_SHEET_SVG_JS = buildMeasureSvgJs('#sheet svg');

/** Opens a bundled Folio offline from file:// in headless Chromium and measures real layout & interaction invariants. */
export async function measureFolioInChromium(
  folioDir: string,
  options: { readonly chromeBin?: string; readonly timeoutMs?: number; readonly signal?: AbortSignal } = {},
): Promise<BrowserGeometryMetrics> {
  if (options.signal?.aborted) {
    throw options.signal.reason instanceof Error ? options.signal.reason : new InterruptedError('SIGTERM');
  }
  const chromeBin = options.chromeBin ?? findChromiumExecutable();
  if (chromeBin === null) {
    throw new Error('Chromium executable not found (set POLARIS_CHROME_BIN or install Playwright Chromium)');
  }
  const indexHtml = resolve(folioDir, 'index.html');
  if (!existsSync(indexHtml)) {
    throw new Error(`Folio index.html not found at ${indexHtml}`);
  }

  const totalTimeoutMs = options.timeoutMs ?? 45_000;
  const deadline = Date.now() + totalTimeoutMs;
  const remainingMs = (cap = 15_000): number => {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error(`Chromium geometry measurement exceeded ${Math.round(totalTimeoutMs / 1000)}s deadline`);
    return Math.min(cap, left);
  };

  const profileDir = mkdtempSync(join(tmpdir(), 'polaris-chrome-'));
  const proc = spawn(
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

  let client: CdpClient | null = null;
  let interrupted: InterruptedError | null = null;
  let rejectInterrupt: ((err: Error) => void) | null = null;
  const interruptPromise = new Promise<never>((_res, rej) => {
    rejectInterrupt = rej;
  });
  interruptPromise.catch(() => undefined);
  const raceInterrupt = <T>(p: Promise<T>): Promise<T> => Promise.race([p, interruptPromise]);

  const onSignal = (sig: NodeJS.Signals): void => {
    if (interrupted !== null) return;
    interrupted = new InterruptedError(sig);
    const pgid = proc.pid;
    if (pgid !== undefined) {
      try {
        process.kill(-pgid, 'SIGKILL');
      } catch {
        // already exited
      }
    }
    try {
      proc.kill('SIGKILL');
    } catch {
      // already exited
    }
    client?.close();
    // Reject instead of calling process.exit() so finally cleans profileDir, singletonDir, and outer benchmark dirs.
    rejectInterrupt?.(interrupted);
  };
  const onAbort = (): void => {
    const err = options.signal?.reason instanceof InterruptedError
      ? options.signal.reason
      : new InterruptedError('SIGTERM');
    onSignal(err.signal);
  };
  const onSigInt = (): void => onSignal('SIGINT');
  const onSigTerm = (): void => onSignal('SIGTERM');
  if (options.signal !== undefined) {
    options.signal.addEventListener('abort', onAbort, { once: true });
  } else {
    process.once('SIGINT', onSigInt);
    process.once('SIGTERM', onSigTerm);
  }

  try {
    return await raceInterrupt((async (): Promise<BrowserGeometryMetrics> => {
    const wsBrowserUrl = await new Promise<string>((res, rej) => {
      const timer = setTimeout(
        () => rej(new Error('Timed out waiting for Chromium DevTools endpoint')),
        remainingMs(20_000),
      );
      let stderrBuf = '';
      const onStderr = (chunk: Buffer): void => {
        if (stderrBuf.length < 16_384) {
          stderrBuf += chunk.toString('utf8');
        }
        const m = /DevTools listening on (ws:\/\/[^\s]+)/u.exec(stderrBuf);
        if (m) {
          clearTimeout(timer);
          proc.stderr.off('data', onStderr);
          res(m[1]!);
        }
      };
      proc.stderr.on('data', onStderr);
      proc.once('error', (err) => {
        clearTimeout(timer);
        proc.stderr.off('data', onStderr);
        rej(new Error(`Failed to spawn Chromium (${chromeBin}): ${err.message}`));
      });
      proc.once('exit', (code) => {
        clearTimeout(timer);
        proc.stderr.off('data', onStderr);
        rej(new Error(`Chromium exited early with code ${code}: ${stderrBuf.slice(-400)}`));
      });
    });

    const portMatch = /:(\d+)\//u.exec(wsBrowserUrl);
    if (!portMatch) throw new Error(`Cannot parse debug port from ${wsBrowserUrl}`);
    const debugPort = portMatch[1]!;

    const targetsRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`, {
      signal: AbortSignal.timeout(remainingMs(5_000)),
    });
    const targets = (await targetsRes.json()) as { type: string; webSocketDebuggerUrl?: string }[];
    const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
    if (!pageTarget?.webSocketDebuggerUrl) throw new Error('No Chromium page target available');

    client = await CdpClient.connect(pageTarget.webSocketDebuggerUrl, remainingMs(10_000));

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

    await client.send('Page.enable', {}, remainingMs());
    await client.send('Runtime.enable', {}, remainingMs());
    await client.send('Network.enable', {}, remainingMs());
    await client.send(
      'Network.emulateNetworkConditions',
      {
        offline: true,
        latency: 0,
        downloadThroughput: 0,
        uploadThroughput: 0,
      },
      remainingMs(),
    );
    await client.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      },
      remainingMs(),
    );

    let loaded = false;
    const loadPromise = new Promise<void>((res) => {
      client!.on('Page.loadEventFired', () => {
        loaded = true;
        res();
      });
    });
    await client.send('Page.navigate', { url: pathToFileURL(indexHtml).href }, remainingMs());
    await Promise.race([loadPromise, delay(remainingMs(8_000))]);
    if (!loaded) {
      throw new Error('Timed out waiting for Folio page loadEventFired');
    }
    await delay(180);

    let svgNodesMeasured = 0;
    let svgOverlaps = 0;
    let svgTextClips = 0;
    let desktopOverflow = false;
    let threadRendered = false;
    let focusedLensVerified = false;
    let scenariosTested = 0;

    // Focused Lens eligibility is computed strictly over reachable, foldable anchors visited during scene traversal
    // (when a scene has scenarios, the Reader shows those scenario anchors rather than the fallback sc.anchor;
    // matches reader.ts `pad = 14`, folding iff visStart > 1 || visEnd < src.lineCount).
    const focusedLensEligible = await client.evalJson<boolean>(`(() => {
      const E = window.POLARIS_EDITION;
      const pad = 14;
      const visitedAnchors = [];
      for (const sc of E.scenes || []) {
        const scens = sc.scenarios || [];
        if (scens.length > 0) {
          for (const s of scens) {
            if (s.anchor) visitedAnchors.push(s.anchor);
          }
        } else if (sc.anchor) {
          visitedAnchors.push(sc.anchor);
        }
      }
      for (const a of visitedAnchors) {
        const src = E.sources && E.sources[a.file];
        if (!src || src.lineCount <= 240) continue;
        const visStart = Math.max(1, a.lines[0] - pad);
        const visEnd = Math.min(src.lineCount, a.lines[1] + pad);
        if (visStart > 1 || visEnd < src.lineCount) return true;
      }
      return false;
    })()`, remainingMs());

    // Check Prelude beats, tab semantics, and in-place focus preservation
    const beatCount = await client.evalJson<number>('window.POLARIS_EDITION.prelude.beats.length', remainingMs());
    for (let b = 0; b < beatCount; b++) {
      if (interrupted !== null) throw interrupted;
      if (b > 0) {
        const tabFocused = await client.evalJson<boolean>(`(() => {
          const tab = document.querySelector('.beat-tab[data-beat="${b}"]');
          if (!tab) return false;
          tab.focus();
          tab.click();
          return document.activeElement === tab && tab.getAttribute('aria-selected') === 'true';
        })()`, remainingMs());
        if (!tabFocused) {
          pageErrors.push(`Prelude beat tab ${b} lost focus or aria-selected state on activation`);
        }
        await delay(50);
      }
      const m = await client.evalJson<{ nodesMeasured: number; overlaps: number; clips: number; overflow: boolean }>(
        MEASURE_STAGE_SVG_JS,
        remainingMs(),
      );
      svgNodesMeasured += m.nodesMeasured;
      svgOverlaps += m.overlaps;
      svgTextClips += m.clips;
      if (m.overflow) desktopOverflow = true;
    }

    // Track self-check population coverage across all scenes: every declared check must render exactly once.
    const expectedCheckIds = await client.evalJson<string[]>(
      '(window.POLARIS_EDITION.checks || []).map((c) => c.id)',
      remainingMs(),
    );
    const renderedCheckCounts = new Map<string, number>();

    // Visit every scene and test every expected scenario pill (exact count, file, contiguous lines, exact active nodes/edges)
    const sceneCount = await client.evalJson<number>('window.POLARIS_EDITION.scenes.length', remainingMs());
    for (let i = 1; i <= sceneCount; i++) {
      if (interrupted !== null) throw interrupted;
      await client.evalJson(`document.querySelector('.spine-seg[data-go="${i}"]')?.click()`, remainingMs());
      await delay(120);
      await client.evalJson(`window.dispatchEvent(new Event('resize'))`, remainingMs());
      await delay(60);

      const expectedScenarios = await client.evalJson<number>(
        `(window.POLARIS_EDITION.scenes[${i - 1}].scenarios || []).length`,
        remainingMs(),
      );
      const pillCount = await client.evalJson<number>(`document.querySelectorAll('.scenario-pill').length`, remainingMs());
      if (pillCount !== expectedScenarios) {
        pageErrors.push(`Scene ${i} rendered ${pillCount} scenario pills, expected ${expectedScenarios}`);
      }

      const checkFocusedLensOnCurrentFile = async (): Promise<void> => {
        if (focusedLensVerified) return;
        const lensCheck = await client!.evalJson<{ isLong: boolean; hasFold: boolean; unfolded: boolean; survivedExplore: boolean }>(`(() => {
          const f = document.querySelector('#file-select')?.value;
          const src = f ? window.POLARIS_EDITION.sources[f] : null;
          const isLong = Boolean(src && src.lineCount > 240);
          const fold = document.querySelector('.code-fold');
          const hasFold = Boolean(fold);
          let unfolded = false;
          let survivedExplore = false;
          if (isLong && fold) {
            fold.click();
            unfolded = document.querySelectorAll('.code-fold').length === 0
              && document.querySelectorAll('#code-lines .code-line').length === src.lineCount;
            document.querySelector('#btn-lens')?.click();
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            survivedExplore = !document.querySelector('#btn-lens')?.hidden && document.querySelectorAll('.code-fold').length > 0;
          }
          return { isLong, hasFold, unfolded, survivedExplore };
        })()`, remainingMs());
        if (lensCheck.isLong && lensCheck.hasFold && lensCheck.unfolded && lensCheck.survivedExplore) {
          focusedLensVerified = true;
        }
      };

      if (expectedScenarios === 0) {
        const defaultAnchorOk = await client.evalJson<{ ok: boolean; detail: string }>(`(() => {
          const sc = window.POLARIS_EDITION.scenes[${i - 1}];
          const selectedFile = document.querySelector('#file-select')?.value;
          if (selectedFile !== sc.anchor.file) {
            return { ok: false, detail: 'default file mismatch: ' + selectedFile + ' != ' + sc.anchor.file };
          }
          const active = [...document.querySelectorAll('#code-lines .code-line.active')].map((el) => Number(el.dataset.ln));
          const expectedLen = sc.anchor.lines[1] - sc.anchor.lines[0] + 1;
          const exactContiguous =
            active.length === expectedLen && active.every((ln, idx) => ln === sc.anchor.lines[0] + idx);
          if (!exactContiguous) {
            return { ok: false, detail: 'default active lines mismatch' };
          }
          return { ok: true, detail: '' };
        })()`, remainingMs());
        if (!defaultAnchorOk.ok) {
          pageErrors.push(`Scene ${i} default anchor sync failed: ${defaultAnchorOk.detail}`);
        }
        await checkFocusedLensOnCurrentFile();
        const m = await client.evalJson<{
          nodesMeasured: number;
          overlaps: number;
          clips: number;
          overflow: boolean;
          threadNonEmpty: boolean;
        }>(MEASURE_STAGE_SVG_JS, remainingMs());
        svgNodesMeasured += m.nodesMeasured;
        svgOverlaps += m.overlaps;
        svgTextClips += m.clips;
        if (m.overflow) desktopOverflow = true;
        if (m.threadNonEmpty) threadRendered = true;
      } else {
        for (let p = 0; p < expectedScenarios; p++) {
          const syncRes = await client.evalJson<{ ok: boolean; detail: string }>(`(() => {
            const stage = document.querySelector('#stage');
            if (stage && stage.scrollHeight > stage.clientHeight + 20) stage.scrollTop = 24;
            const prevScroll = stage ? stage.scrollTop : 0;
            const sc = window.POLARIS_EDITION.scenes[${i - 1}];
            const scen = (sc.scenarios || [])[${p}];
            if (!scen) return { ok: false, detail: 'missing edition scenario' };
            const pill = document.querySelector('.scenario-pill[data-scenario="' + CSS.escape(scen.id) + '"]');
            if (!pill) return { ok: false, detail: 'missing pill for scenario ' + scen.id };
            pill.click();
            const selectedFile = document.querySelector('#file-select')?.value;
            if (selectedFile !== scen.anchor.file) {
              return { ok: false, detail: 'file mismatch: ' + selectedFile + ' != ' + scen.anchor.file };
            }
            const active = [...document.querySelectorAll('#code-lines .code-line.active')].map((el) => Number(el.dataset.ln));
            const expectedLen = scen.anchor.lines[1] - scen.anchor.lines[0] + 1;
            const exactContiguous =
              active.length === expectedLen && active.every((ln, idx) => ln === scen.anchor.lines[0] + idx);
            if (!exactContiguous) {
              return { ok: false, detail: 'line range mismatch (got ' + active.join(',') + ')' };
            }
            if (pill.getAttribute('aria-pressed') !== 'true') {
              return { ok: false, detail: 'aria-pressed not true' };
            }
            if (prevScroll > 0 && stage.scrollTop !== prevScroll) {
              return { ok: false, detail: 'scrollTop reset on scenario click' };
            }
            if (sc.diagram) {
              const svg = document.querySelector('#stage svg');
              if (!svg) return { ok: false, detail: 'missing SVG for scene diagram' };
              const sameSet = (expected, actual) => {
                const a = [...new Set(expected)].sort();
                const b = [...new Set(actual)].sort();
                return a.length === b.length && a.every((v, idx) => v === b[idx]);
              };
              if (sc.diagram.kind !== 'sequence') {
                const actualNodes = [...svg.querySelectorAll('.d-node.active')].map((el) => el.getAttribute('data-node-id') || '');
                const expectedNodes = scen.activeNodes || [];
                if (!sameSet(expectedNodes, actualNodes)) {
                  return { ok: false, detail: 'activeNodes set mismatch: expected [' + expectedNodes.join(',') + '] got [' + actualNodes.join(',') + ']' };
                }
                const actualEdges = [...svg.querySelectorAll('.d-edge.active[data-edge-id]')].map((el) => el.getAttribute('data-edge-id') || '');
                const expectedEdges = scen.activeEdges || [];
                if (!sameSet(expectedEdges, actualEdges)) {
                  return { ok: false, detail: 'activeEdges set mismatch: expected [' + expectedEdges.join(',') + '] got [' + actualEdges.join(',') + ']' };
                }
              } else {
                const actualLanes = [...svg.querySelectorAll('.seq-lane.active[data-node-id]')].map((el) => el.getAttribute('data-node-id') || '');
                const expectedLanes = scen.activeNodes || [];
                if (!sameSet(expectedLanes, actualLanes)) {
                  return { ok: false, detail: 'active sequence participants mismatch: expected [' + expectedLanes.join(',') + '] got [' + actualLanes.join(',') + ']' };
                }
                const actualMsgs = [...svg.querySelectorAll('.seq-msg.active')].map((el) => el.getAttribute('data-edge-id') || '');
                const expectedMsgs = scen.activeEdges || [];
                if (!sameSet(expectedMsgs, actualMsgs)) {
                  return { ok: false, detail: 'active sequence msgs mismatch: expected [' + expectedMsgs.join(',') + '] got [' + actualMsgs.join(',') + ']' };
                }
              }
            }
            return { ok: true, detail: '' };
          })()`, remainingMs());
          await delay(60);
          scenariosTested += 1;
          if (!syncRes.ok) {
            pageErrors.push(`Scenario sync failed on scene ${i} pill ${p}: ${syncRes.detail}`);
          }
          // Check Focused Lens right after each scenario renders so verification is order-independent (Codex D3).
          await checkFocusedLensOnCurrentFile();
          const m = await client.evalJson<{
            nodesMeasured: number;
            overlaps: number;
            clips: number;
            overflow: boolean;
            threadNonEmpty: boolean;
          }>(MEASURE_STAGE_SVG_JS, remainingMs());
          svgNodesMeasured += m.nodesMeasured;
          svgOverlaps += m.overlaps;
          svgTextClips += m.clips;
          if (m.overflow) desktopOverflow = true;
          if (m.threadNonEmpty) threadRendered = true;
        }
      }

      // Exercise ALL self-checks rendered on this scene: verify both Incorrect and Correct feedback against edition answers.
      const checkRes = await client.evalJson<{ ok: boolean; detail: string; renderedIds: string[] }>(`(() => {
        const cards = [...document.querySelectorAll('.check-card')];
        const renderedIds = [];
        const stage = document.querySelector('#stage');
        for (const card of cards) {
          const cid = card.dataset.checkId || '';
          renderedIds.push(cid);
          const chk = (window.POLARIS_EDITION.checks || []).find((c) => c.id === cid);
          if (!chk) return { ok: false, detail: 'rendered unknown check id: ' + cid, renderedIds };
          const choices = [...card.querySelectorAll('.check-choice')];
          if (choices.length !== chk.choices.length) {
            return { ok: false, detail: 'choice count mismatch on check ' + cid, renderedIds };
          }
          const wrongSpec = chk.choices.find((c) => c.correct !== true);
          const rightSpec = chk.choices.find((c) => c.correct === true);
          if (!rightSpec) return { ok: false, detail: 'no correct choice in edition for ' + cid, renderedIds };
          if (stage && stage.scrollHeight > stage.clientHeight + 20) stage.scrollTop = 24;
          const prevScroll = stage ? stage.scrollTop : 0;
          if (wrongSpec) {
            const wrongBtn = card.querySelector('.check-choice[data-choice="' + CSS.escape(wrongSpec.id) + '"]');
            if (!wrongBtn) return { ok: false, detail: 'missing wrong choice button on ' + cid, renderedIds };
            wrongBtn.click();
            const wrongBadge = card.querySelector('.check-badge')?.textContent || '';
            if (!wrongBadge.includes('Incorrect')) {
              return { ok: false, detail: 'wrong choice did not render Incorrect badge on ' + cid, renderedIds };
            }
          }
          const rightBtn = card.querySelector('.check-choice[data-choice="' + CSS.escape(rightSpec.id) + '"]');
          if (!rightBtn) return { ok: false, detail: 'missing right choice button on ' + cid, renderedIds };
          rightBtn.click();
          const rightBadge = card.querySelector('.check-badge')?.textContent || '';
          if (!rightBadge.includes('Correct') || rightBadge.includes('Incorrect')) {
            return { ok: false, detail: 'right choice did not render Correct badge on ' + cid, renderedIds };
          }
          if (prevScroll > 0 && stage.scrollTop !== prevScroll) {
            return { ok: false, detail: 'scrollTop reset on self-check click', renderedIds };
          }
        }
        return { ok: true, detail: '', renderedIds };
      })()`, remainingMs());
      for (const cid of checkRes.renderedIds) {
        renderedCheckCounts.set(cid, (renderedCheckCounts.get(cid) ?? 0) + 1);
      }
      if (!checkRes.ok) {
        pageErrors.push(`Self-check interaction failed on scene ${i}: ${checkRes.detail}`);
      }
      await checkFocusedLensOnCurrentFile();
    }

    // Verify complete check population: every declared check must have rendered exactly once across scenes.
    for (const cid of expectedCheckIds) {
      const count = renderedCheckCounts.get(cid) ?? 0;
      if (count !== 1) {
        pageErrors.push(`Declared check ${cid} rendered ${count} time(s) across scenes (expected exactly 1)`);
      }
    }

    // Wait past transition on scene 1 to ensure vermilion thread draws
    await client.evalJson(`document.querySelector('.spine-seg[data-go="1"]')?.click()`, remainingMs());
    await delay(700);
    const threadAfterTransition = await client.evalJson<boolean>(
      `(document.querySelector('#thread-path')?.getAttribute('d') || '').length > 0`,
      remainingMs(),
    );
    if (threadAfterTransition) threadRendered = true;

    // Check keyboard navigation (o, Escape, Alt+ArrowLeft ignored, ArrowLeft -> Prelude, ArrowRight -> Scene 1)
    const keyboardNavVerified = await client.evalJson<boolean>(`(() => {
      const before = document.querySelector('#where')?.textContent;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }));
      const enteredExplore = document.body.classList.contains('explore-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const exitedExplore = !document.body.classList.contains('explore-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }));
      const ignoredAltChord = !document.body.classList.contains('prelude-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
      const wentToPrelude = document.body.classList.contains('prelude-mode');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const returnedToScene = !document.body.classList.contains('prelude-mode') && document.querySelector('#where')?.textContent === before;
      return Boolean(before) && enteredExplore && exitedExplore && ignoredAltChord && wentToPrelude && returnedToScene;
    })()`, remainingMs());

    // Check Map overlay scoped specifically to #sheet svg + Escape focus restore + Enter keyboard navigation when linked
    const mapPresent = await client.evalJson<boolean>('!document.querySelector("#btn-map").hidden', remainingMs());
    let mapOverlayChecked = false;
    if (mapPresent) {
      await client.evalJson('(() => { const b = document.querySelector("#btn-map"); b.focus(); b.click(); })()', remainingMs());
      await delay(80);
      const m = await client.evalJson<{ nodesMeasured: number; overlaps: number; clips: number; overflow: boolean }>(
        MEASURE_SHEET_SVG_JS,
        remainingMs(),
      );
      const expectedLinks = await client.evalJson<{ readonly id: string; readonly sceneKey: string }[]>(
        '((window.POLARIS_EDITION.map && window.POLARIS_EDITION.map.nodes) || []).filter((n) => Boolean(n.scene)).map((n) => ({ id: n.id, sceneKey: n.scene }))',
        remainingMs(),
      );
      const mapA11yOk = await client.evalJson<boolean>(`(() => {
        const expected = ${JSON.stringify(expectedLinks)};
        const nodes = [...document.querySelectorAll('#sheet svg .map-node')];
        if (nodes.length !== expected.length) return false;
        return expected.every((exp) => {
          const el = nodes.find((n) => n.getAttribute('data-node-id') === exp.id);
          return Boolean(
            el
            && el.getAttribute('data-scene-key') === exp.sceneKey
            && el.getAttribute('tabindex') === '0'
            && el.getAttribute('role') === 'button'
          );
        });
      })()`, remainingMs());
      svgNodesMeasured += m.nodesMeasured;
      svgOverlaps += m.overlaps;
      svgTextClips += m.clips;
      if (m.overflow) desktopOverflow = true;

      // Press Escape -> verify overlay closes AND focus returns to #btn-map
      const focusRestored = await client.evalJson<boolean>(`(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        return document.querySelector('#overlay').hidden && document.activeElement === document.querySelector('#btn-map');
      })()`, remainingMs());
      await delay(40);

      // Exercise Enter keyboard navigation on EVERY scene-linked map node against the independent
      // `edition.map.nodes` destination (by stable node ID + active spine index, never trusting the DOM node's own attribute).
      let mapEnterNavOk = true;
      for (const expectedLink of expectedLinks) {
        const navOk = await client.evalJson<boolean>(`(() => {
          const btn = document.querySelector('#btn-map');
          btn.focus();
          btn.click();
          const nodes = [...document.querySelectorAll('#sheet svg .map-node')];
          const target = nodes.find((n) => n.getAttribute('data-node-id') === ${JSON.stringify(expectedLink.id)});
          if (!target) return false;
          const expectedSceneIndex = window.POLARIS_EDITION.scenes.findIndex((s) => s.key === ${JSON.stringify(expectedLink.sceneKey)});
          const expectedScene = expectedSceneIndex >= 0 ? window.POLARIS_EDITION.scenes[expectedSceneIndex] : null;
          if (!expectedScene) return false;
          target.focus();
          target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
          const activeSpine = document.querySelector('.spine-seg.current');
          return Boolean(
            document.querySelector('#overlay').hidden
            && document.querySelector('#where')?.textContent === expectedScene.location
            && activeSpine?.getAttribute('data-go') === String(expectedSceneIndex + 1)
          );
        })()`, remainingMs());
        await delay(30);
        if (!navOk) mapEnterNavOk = false;
      }
      mapOverlayChecked = m.nodesMeasured > 0 && mapA11yOk && focusRestored && mapEnterNavOk;
    }

    // Check Provenance overlay renders commit SHA, policy/screening disclosure, and aria-labelledby
    await client.evalJson('document.querySelector("#btn-provenance").click()', remainingMs());
    await delay(60);
    const provenanceChecked = await client.evalJson<boolean>(`(() => {
      const ov = document.querySelector('#overlay');
      const sheet = document.querySelector('#sheet');
      const shortCommit = (window.POLARIS_EDITION.subject.commit || '').slice(0, 7);
      const txt = sheet?.textContent || '';
      return !ov.hidden
        && ov.getAttribute('aria-labelledby') === 'sheet-title'
        && txt.includes('Screening')
        && txt.includes(shortCommit);
    })()`, remainingMs());
    await client.evalJson(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`, remainingMs());
    await delay(40);

    // Mobile viewport check (390x844): overflow, #top nav fit, Provenance reachable, source citation opens #desk
    await client.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width: 390,
        height: 844,
        deviceScaleFactor: 2,
        mobile: true,
      },
      remainingMs(),
    );
    await delay(100);
    let mobileOverflow = false;
    for (let idx = 0; idx <= sceneCount; idx++) {
      if (interrupted !== null) throw interrupted;
      await client.evalJson(`document.querySelector('.spine-seg[data-go="${idx}"]')?.click()`, remainingMs());
      await delay(60);
      const ov = await client.evalJson<{ nodesMeasured: number; overlaps: number; clips: number; overflow: boolean }>(
        MEASURE_STAGE_SVG_JS,
        remainingMs(),
      );
      svgNodesMeasured += ov.nodesMeasured;
      svgOverlaps += ov.overlaps;
      svgTextClips += ov.clips;
      if (ov.overflow) mobileOverflow = true;
    }

    // Verify mobile Provenance visibility & opening + mobile source citation drawer focus transfer/restoration + Escape on select
    await client.evalJson(`document.querySelector('.spine-seg[data-go="1"]')?.click()`, remainingMs());
    await delay(80);
    const mobileInteractiveChecked = await client.evalJson<boolean>(`(() => {
      const provBtn = document.querySelector('#btn-provenance');
      const provRect = provBtn?.getBoundingClientRect();
      if (!provBtn || !provRect || provRect.width < 10 || provRect.height < 10 || provRect.right > window.innerWidth + 1) {
        return false;
      }
      provBtn.click();
      const provOpened = !document.querySelector('#overlay').hidden;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const anchorBtn = document.querySelector('#focus-anchor');
      if (!anchorBtn) return false;
      anchorBtn.focus();
      anchorBtn.click();
      const deskVisible = document.body.classList.contains('explore-mode');
      const backBtn = document.querySelector('#btn-expand');
      const movedFocusToBack = document.activeElement === backBtn;
      const backVisible = Boolean(
        backBtn && getComputedStyle(backBtn).display !== 'none' && (backBtn.textContent || '').includes('Back')
      );
      backBtn?.click();
      const returnedToStage = !document.body.classList.contains('explore-mode');
      const restoredAnchorFocus = document.activeElement === anchorBtn;
      // Also confirm Escape still closes drawer when #file-select holds focus
      anchorBtn.focus();
      anchorBtn.click();
      const fileSel = document.querySelector('#file-select');
      fileSel?.focus();
      fileSel?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const escapedFromSelect = !document.body.classList.contains('explore-mode');
      return provOpened && deskVisible && movedFocusToBack && backVisible && returnedToStage && restoredAnchorFocus && escapedFromSelect;
    })()`, remainingMs());

    const passed =
      externalRequests.length === 0
      && consoleErrors.length === 0
      && pageErrors.length === 0
      && svgOverlaps === 0
      && svgTextClips === 0
      && !desktopOverflow
      && !mobileOverflow
      && threadRendered
      && (!focusedLensEligible || focusedLensVerified)
      && keyboardNavVerified
      && (!mapPresent || mapOverlayChecked)
      && provenanceChecked
      && mobileInteractiveChecked;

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
      focusedLensEligible,
      focusedLensVerified,
      keyboardNavVerified,
      mapPresent,
      mapOverlayChecked,
      provenanceChecked,
      mobileInteractiveChecked,
      passed,
    };
    })());
  } finally {
    if (options.signal !== undefined) {
      options.signal.removeEventListener('abort', onAbort);
    } else {
      process.off('SIGINT', onSigInt);
      process.off('SIGTERM', onSigTerm);
    }
    let singletonDir: string | null = null;
    try {
      const link = readlinkSync(join(profileDir, 'SingletonSocket'));
      const dir = dirname(link);
      const name = basename(dir);
      if (name.startsWith('org.chromium.Chromium.') || name.startsWith('.com.google.Chrome.') || name.startsWith('com.google.Chrome.')) {
        singletonDir = dir;
      }
    } catch {
      // No SingletonSocket symlink present.
    }
    const activeClient = client as CdpClient | null;
    if (activeClient !== null) {
      if (interrupted === null) {
        try {
          await Promise.race([activeClient.send('Browser.close', {}, 1500), delay(1500)]);
        } catch {
          // ignore close race
        }
      }
      activeClient.close();
    }
    const pgid = proc.pid;
    if (proc.exitCode === null && proc.signalCode === null) {
      await Promise.race([
        new Promise<void>((r) => proc.once('exit', () => r())),
        delay(1000),
      ]);
    }
    if (proc.exitCode === null && proc.signalCode === null) {
      if (pgid !== undefined) {
        try {
          process.kill(-pgid, 'SIGKILL');
        } catch {
          // Process group already exited.
        }
      }
      try {
        proc.kill('SIGKILL');
      } catch {
        // Process already exited.
      }
      await new Promise<void>((r) => {
        if (proc.exitCode !== null || proc.signalCode !== null) r();
        else proc.once('exit', () => r());
      });
    }
    if (pgid !== undefined) {
      const drainDeadline = Date.now() + 2500;
      while (Date.now() < drainDeadline) {
        try {
          process.kill(-pgid, 'SIGKILL');
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === 'ESRCH') break;
        }
        await delay(25);
      }
    }
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    if (singletonDir !== null) {
      rmSync(singletonDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
