import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import * as http from 'node:http';

import { DAEMON_HOST, escapeHtml } from '@syzygy/http-host';

import { BROWSER_ORIGIN_REFUSAL, browserRequestAllowed, TAILNET_HOST } from './browser-origin.js';
import { DESIGN_TOKENS_CSS } from './design-tokens.js';
import { mountPrefixForRequest, TAILNET_MOUNT_PREFIX, withMountPrefix } from './tailnet.js';

/** R21 S1 — Local tailnet-mounted human-panel answer page (`syzygy-5dhm.101`, moving R21 `syzygy-5dhm.98`).
 *
 * Security & reachability invariants:
 * - Loopback-only bind (`127.0.0.1` ONLY): refuses any non-loopback bind host before opening a socket.
 * - Tailnet-mount reachability FIRST: by default (`allowDirectLoopback: false`), accepts requests ONLY on the
 *   tailnet mount (`Host: tzeusy.parrot-hen.ts.net` via `tailscale serve --set-path /butlers-syzygy`),
 *   enforced before URL, route, or method dispatch so non-tailnet callers always receive 403.
 * - Strict origin-form request target matching with no dot-segment normalization.
 * - Zero `<script>`: pure server-rendered HTML form + CSS with strict `Content-Security-Policy`
 *   (`default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`).
 * - Strict POST guards: required exact `Origin` header, `Sec-Fetch-Site` defense-in-depth,
 *   single HMAC-SHA256 CSRF token bound to the sitting, `application/x-www-form-urlencoded` content-type,
 *   exact form-field allowlist refusing duplicate/unexpected keys (anti-HPP), and bounded body size (413 + Connection: close).
 * - Owner-alone default (VIS-4): single-reader mode only; no multi-user auth or external access.
 * - Blinded presentation: renders only `Arm A` / `Arm B` (`arm-a` / `arm-b`) and never reveals true
 *   arm names (`polaris` / `full-reach`) before or during the form or confirmation.
 */

export const POLARIS_PANEL_PATH = '/polaris/panel' as const;
export const POLARIS_PANEL_TAILNET_PATH = `${TAILNET_MOUNT_PREFIX}${POLARIS_PANEL_PATH}` as const;

export const PANEL_DEFAULT_MAX_BODY_BYTES = 65_536 as const;

export const PANEL_CSP_HEADER =
  "default-src 'none'; script-src 'none'; object-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" as const;

export const PANEL_TAILNET_REFUSAL = {
  served: 'nothing',
  reason: 'tailnet-mount-required',
} as const;

export const PANEL_ORIGIN_REQUIRED_REFUSAL = {
  served: 'nothing',
  reason: 'origin-required-for-post',
} as const;

export const PANEL_CSRF_REFUSAL = {
  served: 'nothing',
  reason: 'csrf-token-invalid',
} as const;

export const PANEL_CONTENT_TYPE_REFUSAL = {
  served: 'nothing',
  reason: 'content-type-must-be-form-urlencoded',
} as const;

export const PANEL_BODY_TOO_LARGE_REFUSAL = {
  served: 'nothing',
  reason: 'request-body-too-large',
} as const;

// ---- Structural view & backend interfaces (matches `@syzygy/polaris-dossier` benchmark-human-panel) ----

export type PanelBlindArmId = 'arm-a' | 'arm-b';
export type PanelFamiliarityChoice = 'unfamiliar' | 'somewhat-familiar' | 'familiar';
export type PanelBlindPreferenceChoice = 'arm-a' | 'arm-b' | 'no-preference';

export interface PanelQuestionItem {
  readonly id: string;
  readonly prompt: string;
}

export interface PanelBlindedArmItem {
  readonly blindId: PanelBlindArmId;
  readonly displayLabel: 'Arm A' | 'Arm B';
  readonly firstScreenSummary: string;
  readonly readingMaterial?: string;
}

export interface PanelSittingFormView {
  readonly sittingId: string;
  readonly passId: string;
  readonly repository: string;
  readonly commit: string;
  readonly questionFileSha256: string;
  readonly readerId: 'owner';
  readonly readerMode: 'owner-only';
  readonly questions: readonly PanelQuestionItem[];
  readonly blindArms: readonly [PanelBlindedArmItem, PanelBlindedArmItem];
  readonly familiarityScale: readonly PanelFamiliarityChoice[];
  readonly ratingScale: { readonly min: number; readonly max: number };
}

export interface PanelFormSubmission {
  readonly readerId?: string;
  readonly multiUserRequested?: boolean;
  readonly familiarity: unknown;
  readonly panelMinutes: unknown;
  readonly blindAnswers: Readonly<Record<PanelBlindArmId, {
    readonly answers: Readonly<Record<string, string>>;
    readonly firstScreen: { readonly trust: number; readonly clarity: number };
  }>>;
  readonly blindPreference: unknown;
  readonly recordedAt: string;
}

export type PanelSubmitOutcome =
  | {
      readonly ok: true;
      readonly sittingId: string;
      readonly recordSha256: string;
      readonly familiarity: PanelFamiliarityChoice;
      readonly panelMinutes: number;
      readonly recordedAt: string;
    }
  | { readonly ok: false; readonly kind: 'invalid'; readonly refusals: readonly string[] }
  | { readonly ok: false; readonly kind: 'already-exists'; readonly why: string }
  | { readonly ok: false; readonly kind: 'store-error'; readonly why: string };

export interface PanelBackend {
  readonly getSittingView: () => PanelSittingFormView;
  /** Returns the stored record digest if this sitting is already persisted, or `undefined` if still open. */
  readonly existingRecordSha256: () => string | undefined;
  readonly submit: (submission: PanelFormSubmission) => PanelSubmitOutcome;
}

export interface PolarisPanelServerOptions {
  readonly backend: PanelBackend;
  /** Bind address — MUST be `'127.0.0.1'` (loopback only). Any other value is refused fail-closed. */
  readonly host?: string;
  /** TCP port; 0 (default) selects an ephemeral port. */
  readonly port?: number;
  /** When false (default), only requests arriving via the tailnet mount (`Host: tzeusy.parrot-hen.ts.net`)
   * are admitted. Set true only when explicitly testing direct loopback access. */
  readonly allowDirectLoopback?: boolean;
  /** Maximum POST form body size in bytes (default 65,536). */
  readonly maxBodyBytes?: number;
  /** Clock provider for `recordedAt` timestamps (defaults to UTC ISO clock). */
  readonly now?: () => string;
  /** Optional CSRF HMAC key (defaults to 32 random bytes per server instance). */
  readonly csrfSecret?: Buffer;
}

export interface RunningPolarisPanelServer {
  readonly host: typeof DAEMON_HOST;
  readonly port: number;
  readonly path: typeof POLARIS_PANEL_PATH;
  readonly tailnetPath: typeof POLARIS_PANEL_TAILNET_PATH;
  close(): Promise<void>;
}

export type PolarisPanelServerStart =
  | { readonly started: true; readonly server: RunningPolarisPanelServer }
  | {
      readonly started: false;
      readonly failure:
        | { readonly kind: 'non-loopback-bind-refused'; readonly detail: string }
        | { readonly kind: 'invalid-config'; readonly detail: string }
        | { readonly kind: 'bind-failed'; readonly detail: string };
    };

// ---- Reachability & Security Guards ----

function singleHeader(value: string | readonly string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export type PanelRequestGate =
  | { readonly allowed: true; readonly mountPrefix: '' | typeof TAILNET_MOUNT_PREFIX }
  | { readonly allowed: false; readonly status: 403; readonly refusal: { readonly served: 'nothing'; readonly reason: string } };

/** Fail-closed reachability & origin check for the local human-panel page.
 * Explicitly rejects array-valued `origin`, `x-forwarded-host`, and `sec-fetch-site` headers. */
export function checkPanelRequestReachability(
  method: string,
  headers: Readonly<Record<string, string | readonly string[] | undefined>>,
  allowDirectLoopback = false,
): PanelRequestGate {
  // Explicitly reject array-valued Origin on both GET and POST (never coerce to undefined).
  const rawOrigin = headers['origin'];
  if (Array.isArray(rawOrigin)) {
    return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
  }

  if (!browserRequestAllowed(headers)) {
    return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
  }

  const host = singleHeader(headers['host']);
  if (host === undefined) {
    return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
  }

  // Explicitly reject array-valued or mismatched X-Forwarded-Host.
  const rawForwardedHost = headers['x-forwarded-host'];
  if (rawForwardedHost !== undefined && (typeof rawForwardedHost !== 'string' || rawForwardedHost !== host)) {
    return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
  }

  if (!allowDirectLoopback && host !== TAILNET_HOST) {
    return { allowed: false, status: 403, refusal: PANEL_TAILNET_REFUSAL };
  }

  if (method === 'POST') {
    if (rawOrigin === undefined) {
      return { allowed: false, status: 403, refusal: PANEL_ORIGIN_REQUIRED_REFUSAL };
    }
    if (typeof rawOrigin !== 'string') {
      return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
    }
    const expectedOrigin = host === TAILNET_HOST ? `https://${host}` : `http://${host}`;
    if (rawOrigin !== expectedOrigin) {
      return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
    }
    // Defense-in-depth: reject cross-site or non-string Sec-Fetch-Site on POST.
    const rawSecFetchSite = headers['sec-fetch-site'];
    if (rawSecFetchSite !== undefined) {
      if (typeof rawSecFetchSite !== 'string' || rawSecFetchSite.trim().toLowerCase() === 'cross-site') {
        return { allowed: false, status: 403, refusal: BROWSER_ORIGIN_REFUSAL };
      }
    }
  }

  return { allowed: true, mountPrefix: mountPrefixForRequest(headers) };
}

function makeCsrfToken(secret: Buffer, sittingId: string): string {
  return createHmac('sha256', secret).update(`polaris-panel-csrf/1\0${sittingId}`).digest('hex');
}

function verifyCsrfToken(secret: Buffer, sittingId: string, presented: string | null): boolean {
  if (typeof presented !== 'string' || !/^[0-9a-f]{64}$/u.test(presented)) return false;
  const expected = Buffer.from(makeCsrfToken(secret, sittingId), 'hex');
  const actual = Buffer.from(presented, 'hex');
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function isFormUrlEncodedContentType(header: string | readonly string[] | undefined): boolean {
  const raw = singleHeader(header);
  if (raw === undefined) return false;
  const mediaType = raw.split(';', 1)[0]?.trim().toLowerCase();
  return mediaType === 'application/x-www-form-urlencoded';
}

// ---- Zero-<script> HTML Rendering ----

const PANEL_STYLE = `
  .panel-wrap { max-width: 56rem; margin: 0 auto; padding: 1.5rem 1.25rem 3rem; display: grid; gap: 1.5rem; }
  .panel-card { background: linear-gradient(145deg, #102126, var(--panel, #0d1d22)); border: 1px solid var(--line, #234046); padding: 1.25rem 1.4rem; display: grid; gap: .9rem; }
  .panel-meta { display: grid; grid-template-columns: max-content 1fr; gap: .3rem 1rem; margin: 0; font-size: .85rem; }
  .panel-meta dt { color: var(--muted, #9ab4b2); }
  .panel-meta dd { margin: 0; overflow-wrap: anywhere; }
  .panel-fieldset { border: 1px solid var(--line, #234046); padding: 1rem 1.2rem; display: grid; gap: .75rem; margin: 0; }
  .panel-fieldset legend { font-weight: 700; padding: 0 .4rem; }
  .panel-radio-row { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; }
  .panel-radio-row label { display: inline-flex; gap: .35rem; align-items: center; cursor: pointer; }
  .panel-question { display: grid; gap: .35rem; }
  .panel-question textarea { width: 100%; min-height: 4.5rem; font: inherit; background: #071316; color: #e7f3f2; border: 1px solid var(--line, #234046); padding: .5rem; }
  .panel-input-number { width: 8rem; font: inherit; background: #071316; color: #e7f3f2; border: 1px solid var(--line, #234046); padding: .4rem .5rem; }
  .panel-submit { font: inherit; font-weight: 700; background: var(--cyan, #5ce1e6); color: #06171a; border: none; padding: .7rem 1.3rem; cursor: pointer; justify-self: start; }
  .panel-error { border-color: #c95d5d; }
  .panel-error ul { margin: 0; padding-left: 1.2rem; }
  .panel-notice { font-size: .85rem; color: var(--muted, #9ab4b2); margin: 0; }
  .panel-excerpt { background: #071316; border: 1px solid var(--line, #234046); padding: .8rem 1rem; white-space: pre-wrap; font-size: .9rem; margin: 0; }
`;

const FAMILIARITY_LABELS: Readonly<Record<PanelFamiliarityChoice, string>> = {
  unfamiliar: 'Unfamiliar (new to this repository)',
  'somewhat-familiar': 'Somewhat familiar (read or used before)',
  familiar: 'Familiar (know this repository well)',
};

function panelDocument(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>${DESIGN_TOKENS_CSS}${PANEL_STYLE}</style>
</head>
<body>
  <main class="panel-wrap" id="main-content">
    ${body}
  </main>
</body>
</html>`;
}

function renderRatingRadios(name: string, label: string, min: number, max: number): string {
  const options: string[] = [];
  for (let score = min; score <= max; score += 1) {
    options.push(
      `<label><input type="radio" name="${escapeHtml(name)}" value="${score}" required> ${score}</label>`,
    );
  }
  return `<div class="panel-radio-row" role="radiogroup" aria-label="${escapeHtml(label)}">
    <span>${escapeHtml(label)} (${min}–${max}):</span>
    ${options.join(' ')}
  </div>`;
}

/** Render the blinded, zero-`<script>` HTML answer form for a panel sitting. */
export function renderHumanPanelFormPage(input: {
  readonly view: PanelSittingFormView;
  readonly csrfToken: string;
  readonly mountPrefix: string;
  readonly errors?: readonly string[];
}): string {
  const { view, csrfToken, mountPrefix, errors } = input;
  const action = withMountPrefix(mountPrefix, POLARIS_PANEL_PATH);

  const errorBlock = errors !== undefined && errors.length > 0
    ? `<section class="panel-card panel-error" role="alert" data-panel-errors>
        <h2>Submission refused — nothing was stored</h2>
        <ul>${errors.map((err) => `<li>${escapeHtml(err)}</li>`).join('')}</ul>
      </section>`
    : '';

  const familiarityRadios = view.familiarityScale
    .map(
      (level) => `<label><input type="radio" name="familiarity" value="${escapeHtml(level)}" required> ${escapeHtml(FAMILIARITY_LABELS[level])}</label>`,
    )
    .join('\n');

  const armSections = view.blindArms
    .map((arm) => {
      const questionsHtml = view.questions
        .map(
          (q) => `<div class="panel-question">
            <label for="ans-${escapeHtml(arm.blindId)}-${escapeHtml(q.id)}"><strong>${escapeHtml(q.id)}</strong>: ${escapeHtml(q.prompt)}</label>
            <textarea id="ans-${escapeHtml(arm.blindId)}-${escapeHtml(q.id)}" name="answer_${escapeHtml(arm.blindId)}_${escapeHtml(q.id)}" required></textarea>
          </div>`,
        )
        .join('\n');

      const readingBlock = arm.readingMaterial === undefined
        ? ''
        : `<pre class="panel-excerpt">${escapeHtml(arm.readingMaterial)}</pre>`;

      return `<fieldset class="panel-fieldset" data-blind-arm="${escapeHtml(arm.blindId)}">
        <legend>${escapeHtml(arm.displayLabel)} (blinded)</legend>
        <p class="panel-notice">First-screen summary for ${escapeHtml(arm.displayLabel)}:</p>
        <pre class="panel-excerpt">${escapeHtml(arm.firstScreenSummary)}</pre>
        ${readingBlock}
        ${renderRatingRadios(`trust_${arm.blindId}`, `${arm.displayLabel} first-screen trust`, view.ratingScale.min, view.ratingScale.max)}
        ${renderRatingRadios(`clarity_${arm.blindId}`, `${arm.displayLabel} first-screen clarity`, view.ratingScale.min, view.ratingScale.max)}
        ${questionsHtml}
      </fieldset>`;
    })
    .join('\n');

  const body = `
    <header class="panel-card">
      <h1>Polaris Benchmark — Local Human Panel</h1>
      <p class="panel-notice">Single-reader owner-only mode (VIS-4). Answers are stored locally as <strong>Observed</strong> evidence; nothing leaves the tailnet. Which arm is which is hidden during this sitting.</p>
      <dl class="panel-meta">
        <dt>Sitting</dt><dd><code>${escapeHtml(view.sittingId)}</code></dd>
        <dt>Pass</dt><dd><code>${escapeHtml(view.passId)}</code></dd>
        <dt>Repository</dt><dd><code>${escapeHtml(view.repository)}</code></dd>
        <dt>Commit</dt><dd><code>${escapeHtml(view.commit)}</code></dd>
        <dt>Questions digest</dt><dd><code>${escapeHtml(view.questionFileSha256.slice(0, 16))}…</code></dd>
        <dt>Reader</dt><dd><code>${escapeHtml(view.readerId)}</code> (${escapeHtml(view.readerMode)})</dd>
      </dl>
    </header>
    ${errorBlock}
    <form method="POST" action="${escapeHtml(action)}" class="panel-card" data-human-panel-form>
      <input type="hidden" name="csrf_token" value="${escapeHtml(csrfToken)}">
      <fieldset class="panel-fieldset">
        <legend>Familiarity with this repository</legend>
        <div class="panel-radio-row" role="radiogroup" aria-label="Repository familiarity">
          ${familiarityRadios}
        </div>
      </fieldset>
      ${armSections}
      <fieldset class="panel-fieldset">
        <legend>Overall preference</legend>
        <p class="panel-notice">Which of the two blinded arms would you rather have been given?</p>
        <div class="panel-radio-row" role="radiogroup" aria-label="Overall arm preference">
          <label><input type="radio" name="preference" value="arm-a" required> Prefer Arm A</label>
          <label><input type="radio" name="preference" value="arm-b" required> Prefer Arm B</label>
          <label><input type="radio" name="preference" value="no-preference" required> No preference</label>
        </div>
      </fieldset>
      <fieldset class="panel-fieldset">
        <legend>Panel time (R3 cost line)</legend>
        <label for="panel-minutes">Total minutes spent on this sitting:
          <input id="panel-minutes" class="panel-input-number" type="number" name="panel_minutes" min="0" max="1440" step="0.5" required>
        </label>
      </fieldset>
      <button type="submit" class="panel-submit">Record Observed panel sitting</button>
    </form>`;

  return panelDocument(`Human Panel · ${view.passId}`, body);
}

/** Render the confirmation page after a sitting is persisted (no secrets, no unblinded spoilers). */
export function renderHumanPanelConfirmationPage(input: {
  readonly sittingId: string;
  readonly recordSha256: string;
  readonly familiarity?: PanelFamiliarityChoice;
  readonly panelMinutes?: number;
  readonly alreadyRecorded?: boolean;
}): string {
  const heading = input.alreadyRecorded
    ? 'Panel sitting already recorded'
    : 'Panel sitting recorded (Observed)';
  const detail = input.alreadyRecorded
    ? 'This sitting is already stored locally and was not overwritten.'
    : 'Your answers, first-screen ratings, familiarity, preference, and panel minutes were stored locally as Observed evidence. Arm blinding is preserved on this confirmation page.';

  const extras = input.familiarity !== undefined && input.panelMinutes !== undefined
    ? `<dt>Familiarity</dt><dd><code>${escapeHtml(input.familiarity)}</code></dd>
       <dt>Panel minutes</dt><dd><code>${escapeHtml(String(input.panelMinutes))}</code></dd>`
    : '';

  const body = `
    <section class="panel-card" data-panel-confirmation>
      <h1>${escapeHtml(heading)}</h1>
      <p class="panel-notice">${escapeHtml(detail)}</p>
      <dl class="panel-meta">
        <dt>Sitting</dt><dd><code data-panel-sitting-id>${escapeHtml(input.sittingId)}</code></dd>
        <dt>Record SHA-256</dt><dd><code data-panel-record-sha256>${escapeHtml(input.recordSha256)}</code></dd>
        <dt>Epistemic label</dt><dd><code>Observed</code></dd>
        ${extras}
      </dl>
    </section>`;

  return panelDocument(heading, body);
}

// ---- Strict Form Body Parsing (Anti-HPP Allowlist) ----

function parseStrictInt(raw: string | undefined): number {
  if (raw === undefined || !/^[0-9]+$/u.test(raw.trim())) return Number.NaN;
  return Number.parseInt(raw.trim(), 10);
}

function parseStrictNumber(raw: string | undefined): number {
  if (raw === undefined || raw.trim().length === 0) return Number.NaN;
  const trimmed = raw.trim();
  if (!/^(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/u.test(trimmed)) return Number.NaN;
  return Number(trimmed);
}

function allowedFormFieldsFor(view: PanelSittingFormView): ReadonlySet<string> {
  const allowed = new Set<string>([
    'csrf_token',
    'familiarity',
    'panel_minutes',
    'preference',
    'trust_arm-a',
    'clarity_arm-a',
    'trust_arm-b',
    'clarity_arm-b',
  ]);
  for (const blindId of ['arm-a', 'arm-b'] as const) {
    for (const q of view.questions) {
      allowed.add(`answer_${blindId}_${q.id}`);
    }
  }
  return allowed;
}

type ParsedFormResult =
  | { readonly ok: true; readonly submission: PanelFormSubmission }
  | { readonly ok: false; readonly refusals: readonly string[] };

function parseStrictFormSubmission(
  params: URLSearchParams,
  view: PanelSittingFormView,
  recordedAt: string,
): ParsedFormResult {
  const allowed = allowedFormFieldsFor(view);
  const seen = new Map<string, string>();
  const refusals: string[] = [];
  let vis4Refused = false;

  for (const [key, value] of params.entries()) {
    if (key === 'reader_id' || key === 'multi_user') {
      if (!vis4Refused) {
        refusals.push(
          `form field "${key}" is refused: panel is single-reader owner-only by default (VIS-4); multi-user or alternate reader overrides are not permitted`,
        );
        vis4Refused = true;
      }
      continue;
    }
    if (!allowed.has(key)) {
      refusals.push(`unexpected form field "${key}"`);
      continue;
    }
    if (seen.has(key)) {
      refusals.push(`duplicate form field "${key}"`);
      continue;
    }
    seen.set(key, value);
  }

  if (refusals.length > 0) {
    return { ok: false, refusals };
  }

  const buildArm = (blindId: PanelBlindArmId) => {
    const answers: Record<string, string> = {};
    for (const q of view.questions) {
      const value = seen.get(`answer_${blindId}_${q.id}`);
      if (value !== undefined) answers[q.id] = value;
    }
    return {
      answers,
      firstScreen: {
        trust: parseStrictInt(seen.get(`trust_${blindId}`)),
        clarity: parseStrictInt(seen.get(`clarity_${blindId}`)),
      },
    };
  };

  return {
    ok: true,
    submission: {
      familiarity: seen.get('familiarity') ?? null,
      panelMinutes: parseStrictNumber(seen.get('panel_minutes')),
      blindAnswers: {
        'arm-a': buildArm('arm-a'),
        'arm-b': buildArm('arm-b'),
      },
      blindPreference: seen.get('preference') ?? null,
      recordedAt,
    },
  };
}

type BodyReadResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: 'too-large' | 'invalid-utf8' | 'aborted' | 'io-error' };

async function readBoundedBody(
  req: http.IncomingMessage,
  maxBytes: number,
): Promise<BodyReadResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const finish = (result: BodyReadResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    req.on('data', (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        req.pause();
        finish({ ok: false, reason: 'too-large' });
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
        finish({ ok: true, text });
      } catch {
        finish({ ok: false, reason: 'invalid-utf8' });
      }
    });
    req.on('aborted', () => {
      finish({ ok: false, reason: 'aborted' });
    });
    req.on('close', () => {
      if (!req.complete) {
        finish({ ok: false, reason: 'aborted' });
      }
    });
    req.on('error', () => {
      finish({ ok: false, reason: 'io-error' });
    });
  });
}

// ---- Security Headers & Response Helper ----

function writePanelResponse(
  res: http.ServerResponse,
  status: number,
  contentType: string,
  body: string,
  extraHeaders?: Readonly<Record<string, string>>,
): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return;
  res.writeHead(status, {
    'content-type': contentType,
    'content-security-policy': PANEL_CSP_HEADER,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'cache-control': 'no-store',
    ...(extraHeaders ?? {}),
  });
  res.end(body);
}

// ---- HTTP Server Factory ----

/** Create and start the local, loopback-only, tailnet-mounted human-panel HTTP server.
 * Refuses any non-loopback bind address fail-closed before opening a socket. */
export async function createPolarisPanelServer(
  options: PolarisPanelServerOptions,
): Promise<PolarisPanelServerStart> {
  const requestedHost = options.host ?? DAEMON_HOST;
  if (requestedHost !== DAEMON_HOST) {
    return {
      started: false,
      failure: {
        kind: 'non-loopback-bind-refused',
        detail: `refused bind host "${requestedHost}": human panel server binds loopback ${DAEMON_HOST} only (VIS-4)`,
      },
    };
  }

  const maxBodyBytes = options.maxBodyBytes ?? PANEL_DEFAULT_MAX_BODY_BYTES;
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes <= 0 || maxBodyBytes > 1_048_576) {
    return {
      started: false,
      failure: { kind: 'invalid-config', detail: 'maxBodyBytes must be a positive integer <= 1,048,576' },
    };
  }

  const allowDirectLoopback = options.allowDirectLoopback ?? false;
  const now = options.now ?? (() => new Date().toISOString());
  const csrfSecret = options.csrfSecret ?? randomBytes(32);

  const server = http.createServer((req, res) => {
    void handlePanelHttpRequest(req, res);
  });

  async function handlePanelHttpRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    try {
      const method = req.method ?? 'GET';

      // Reachability gate runs FIRST, before URL, route, or method dispatch,
      // so non-tailnet / direct-loopback callers always receive 403 rather than probing 404/405.
      const gate = checkPanelRequestReachability(method, req.headers, allowDirectLoopback);
      if (!gate.allowed) {
        writePanelResponse(res, gate.status, 'application/json', JSON.stringify(gate.refusal));
        return;
      }

      // Strict origin-form request target validation with no dot-segment normalization.
      const rawUrl = req.url;
      if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) {
        writePanelResponse(
          res,
          400,
          'application/json',
          JSON.stringify({ served: 'nothing', reason: 'invalid-request-target' }),
        );
        return;
      }
      const queryIndex = rawUrl.indexOf('?');
      const pathname = queryIndex === -1 ? rawUrl : rawUrl.slice(0, queryIndex);

      if (pathname !== POLARIS_PANEL_PATH && pathname !== POLARIS_PANEL_TAILNET_PATH) {
        writePanelResponse(
          res,
          404,
          'application/json',
          JSON.stringify({ served: 'nothing', reason: 'unknown-route', method, path: pathname }),
        );
        return;
      }

      if (method !== 'GET' && method !== 'POST') {
        writePanelResponse(
          res,
          405,
          'application/json',
          JSON.stringify({ served: 'nothing', reason: 'method-not-allowed', method }),
        );
        return;
      }

      const view = options.backend.getSittingView();

      if (method === 'GET') {
        const existingSha = options.backend.existingRecordSha256();
        if (existingSha !== undefined) {
          writePanelResponse(
            res,
            200,
            'text/html; charset=utf-8',
            renderHumanPanelConfirmationPage({
              sittingId: view.sittingId,
              recordSha256: existingSha,
              alreadyRecorded: true,
            }),
          );
          return;
        }
        const csrfToken = makeCsrfToken(csrfSecret, view.sittingId);
        writePanelResponse(
          res,
          200,
          'text/html; charset=utf-8',
          renderHumanPanelFormPage({ view, csrfToken, mountPrefix: gate.mountPrefix }),
        );
        return;
      }

      // POST
      if (!isFormUrlEncodedContentType(req.headers['content-type'])) {
        writePanelResponse(res, 415, 'application/json', JSON.stringify(PANEL_CONTENT_TYPE_REFUSAL));
        return;
      }

      // Reject declared Content-Length > maxBodyBytes upfront before buffering.
      const rawContentLength = req.headers['content-length'];
      if (rawContentLength !== undefined) {
        if (typeof rawContentLength !== 'string' || !/^[0-9]+$/u.test(rawContentLength.trim())) {
          writePanelResponse(
            res,
            400,
            'application/json',
            JSON.stringify({ served: 'nothing', reason: 'invalid-content-length' }),
          );
          return;
        }
        const declaredLength = Number(rawContentLength.trim());
        if (!Number.isSafeInteger(declaredLength) || declaredLength > maxBodyBytes) {
          writePanelResponse(
            res,
            413,
            'application/json',
            JSON.stringify(PANEL_BODY_TOO_LARGE_REFUSAL),
            { connection: 'close' },
          );
          return;
        }
      }

      const bodyRead = await readBoundedBody(req, maxBodyBytes);
      if (!bodyRead.ok) {
        if (bodyRead.reason === 'too-large') {
          writePanelResponse(
            res,
            413,
            'application/json',
            JSON.stringify(PANEL_BODY_TOO_LARGE_REFUSAL),
            { connection: 'close' },
          );
          return;
        }
        if (bodyRead.reason === 'aborted') {
          return;
        }
        writePanelResponse(
          res,
          400,
          'application/json',
          JSON.stringify({ served: 'nothing', reason: bodyRead.reason }),
        );
        return;
      }

      const params = new URLSearchParams(bodyRead.text);
      const csrfValues = params.getAll('csrf_token');
      if (csrfValues.length !== 1 || !verifyCsrfToken(csrfSecret, view.sittingId, csrfValues[0] ?? null)) {
        writePanelResponse(res, 403, 'application/json', JSON.stringify(PANEL_CSRF_REFUSAL));
        return;
      }

      const parsedForm = parseStrictFormSubmission(params, view, now());
      if (!parsedForm.ok) {
        writePanelResponse(
          res,
          400,
          'text/html; charset=utf-8',
          renderHumanPanelFormPage({
            view,
            csrfToken: makeCsrfToken(csrfSecret, view.sittingId),
            mountPrefix: gate.mountPrefix,
            errors: parsedForm.refusals,
          }),
        );
        return;
      }

      const outcome = options.backend.submit(parsedForm.submission);

      if (!outcome.ok) {
        if (outcome.kind === 'already-exists') {
          const existingSha = options.backend.existingRecordSha256();
          writePanelResponse(
            res,
            409,
            'text/html; charset=utf-8',
            existingSha !== undefined
              ? renderHumanPanelConfirmationPage({
                  sittingId: view.sittingId,
                  recordSha256: existingSha,
                  alreadyRecorded: true,
                })
              : renderHumanPanelFormPage({
                  view,
                  csrfToken: makeCsrfToken(csrfSecret, view.sittingId),
                  mountPrefix: gate.mountPrefix,
                  errors: [outcome.why],
                }),
          );
          return;
        }
        const errors = outcome.kind === 'invalid' ? outcome.refusals : [outcome.why];
        const status = outcome.kind === 'invalid' ? 400 : 500;
        writePanelResponse(
          res,
          status,
          'text/html; charset=utf-8',
          renderHumanPanelFormPage({
            view,
            csrfToken: makeCsrfToken(csrfSecret, view.sittingId),
            mountPrefix: gate.mountPrefix,
            errors,
          }),
        );
        return;
      }

      writePanelResponse(
        res,
        201,
        'text/html; charset=utf-8',
        renderHumanPanelConfirmationPage({
          sittingId: outcome.sittingId,
          recordSha256: outcome.recordSha256,
          familiarity: outcome.familiarity,
          panelMinutes: outcome.panelMinutes,
        }),
      );
    } catch {
      writePanelResponse(
        res,
        500,
        'application/json',
        JSON.stringify({ served: 'nothing', reason: 'internal-error' }),
      );
    }
  }

  const port = options.port ?? 0;
  const bound = await new Promise<
    { readonly ok: true; readonly port: number } | { readonly ok: false; readonly detail: string }
  >((resolve) => {
    server.once('error', (cause) => {
      resolve({ ok: false, detail: cause.message });
    });
    server.listen(port, DAEMON_HOST, () => {
      const address = server.address();
      if (address === null || typeof address === 'string') {
        server.close();
        resolve({ ok: false, detail: 'server bound without a TCP address' });
        return;
      }
      resolve({ ok: true, port: address.port });
    });
  });

  if (!bound.ok) {
    return { started: false, failure: { kind: 'bind-failed', detail: bound.detail } };
  }

  return {
    started: true,
    server: {
      host: DAEMON_HOST,
      port: bound.port,
      path: POLARIS_PANEL_PATH,
      tailnetPath: POLARIS_PANEL_TAILNET_PATH,
      close: () =>
        new Promise<void>((resolve, reject) => {
          server.close((cause) => (cause ? reject(cause) : resolve()));
        }),
    },
  };
}
