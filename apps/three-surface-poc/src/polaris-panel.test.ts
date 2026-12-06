import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  buildBlindedSittingView,
  buildPanelSittingRecord,
  deriveBlindArmMapping,
  readPanelArmRecord,
  readPanelSitting,
  writePanelSitting,
  type PanelSittingSpec,
} from '../../../packages/polaris-dossier/src/benchmark-human-panel.js';
import { TAILNET_HOST } from './browser-origin.js';
import {
  checkPanelRequestReachability,
  createPolarisPanelServer,
  PANEL_CSP_HEADER,
  POLARIS_PANEL_PATH,
  POLARIS_PANEL_TAILNET_PATH,
  type PanelBackend,
  type RunningPolarisPanelServer,
} from './polaris-panel.js';

const COMMIT = '6e83187b8feb273ed4c6cdab5efd8d54901dfab3';
const QUESTIONS_SHA = 'b'.repeat(64);
const FIXED_NOW = '2026-12-07T04:15:00.000Z';

const SPEC: PanelSittingSpec = {
  passId: 'pass-2026-12-07-r21',
  repository: 'https://github.com/psf/requests',
  commit: COMMIT,
  questionFileSha256: QUESTIONS_SHA,
  questions: [
    { id: 'q01', prompt: 'How does requests resolve transport adapters?' },
    { id: 'q02', prompt: 'Where are HTTP redirects bounded?' },
  ],
  armContents: {
    polaris: {
      arm: 'polaris',
      firstScreenSummary: 'Summary Alpha: structured module overview.',
    },
    'full-reach': {
      arm: 'full-reach',
      firstScreenSummary: 'Summary Beta: repository walkthrough.',
    },
  },
};

const servers: RunningPolarisPanelServer[] = [];
const cleanups: string[] = [];

afterEach(async () => {
  for (const srv of servers.splice(0)) {
    await srv.close().catch(() => undefined);
  }
  for (const dir of cleanups.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function createPanelDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'syzygy-panel-http-'));
  cleanups.push(dir);
  return dir;
}

function makeBackend(panelDir: string, spec: PanelSittingSpec = SPEC): PanelBackend {
  const viewResult = buildBlindedSittingView(spec);
  if (!viewResult.ok) throw new Error(viewResult.refusals.join('; '));
  const view = viewResult.value;

  return {
    getSittingView: () => view,
    existingRecordSha256: () => {
      const existing = readPanelSitting({ panelDir }, view.readerId, view.sittingId);
      return existing.ok ? existing.value.recordSha256 : undefined;
    },
    submit: (submission) => {
      const built = buildPanelSittingRecord(spec, submission);
      if (!built.ok) return { ok: false, kind: 'invalid', refusals: built.refusals };
      const stored = writePanelSitting({ panelDir }, built.value);
      if (!stored.ok) {
        if (stored.kind === 'sitting-already-exists') {
          return { ok: false, kind: 'already-exists', why: stored.why };
        }
        return { ok: false, kind: 'store-error', why: stored.why };
      }
      return {
        ok: true,
        sittingId: built.value.sittingId,
        recordSha256: built.value.recordSha256,
        familiarity: built.value.familiarity,
        panelMinutes: built.value.panelMinutes,
        recordedAt: built.value.recordedAt,
      };
    },
  };
}

interface HttpResult {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

function rawRequest(input: {
  readonly port: number;
  readonly method: string;
  readonly path: string;
  readonly headers?: Record<string, string>;
  readonly body?: string;
}): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: input.port,
        method: input.method,
        path: input.path,
        headers: input.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (input.body !== undefined) req.write(input.body);
    req.end();
  });
}

function extractCsrfToken(html: string): string {
  const match = /name="csrf_token"\s+value="([0-9a-f]{64})"/u.exec(html);
  if (match === null || match[1] === undefined) {
    throw new Error('csrf_token not found in rendered HTML');
  }
  return match[1];
}

function validFormBody(csrfToken: string, overrides: Record<string, string> = {}): string {
  const fields: Record<string, string> = {
    csrf_token: csrfToken,
    familiarity: 'somewhat-familiar',
    'trust_arm-a': '4',
    'clarity_arm-a': '5',
    'answer_arm-a_q01': 'Session.get_adapter matches longest URL prefix.',
    'answer_arm-a_q02': 'SessionRedirectMixin.resolve_redirects checks max_redirects.',
    'trust_arm-b': '3',
    'clarity_arm-b': '3',
    'answer_arm-b_q01': 'Adapters are looked up on the session object.',
    'answer_arm-b_q02': 'Redirect loop enforces max_redirects.',
    preference: 'arm-a',
    panel_minutes: '22.5',
    ...overrides,
  };
  return new URLSearchParams(fields).toString();
}

describe('polaris human-panel server — loopback & tailnet-only reachability', () => {
  it('refuses any non-loopback bind host fail-closed before opening a socket', async () => {
    const panelDir = createPanelDir();
    const backend = makeBackend(panelDir);
    for (const badHost of ['0.0.0.0', '::', '::1', '192.168.1.50', 'example.com', 'localhost']) {
      const start = await createPolarisPanelServer({ backend, host: badHost });
      expect(start.started).toBe(false);
      if (!start.started) {
        expect(start.failure.kind).toBe('non-loopback-bind-refused');
      }
    }
  });

  it('rejects array-valued origin/x-forwarded-host and cross-site/non-string sec-fetch-site in checkPanelRequestReachability', () => {
    // Array-valued Origin refused on both GET and POST.
    expect(checkPanelRequestReachability('GET', {
      host: TAILNET_HOST,
      origin: [`https://${TAILNET_HOST}`, 'https://evil.example'],
    }).allowed).toBe(false);
    expect(checkPanelRequestReachability('POST', {
      host: TAILNET_HOST,
      origin: [`https://${TAILNET_HOST}`],
    }).allowed).toBe(false);

    // Array-valued X-Forwarded-Host refused even if an element matches TAILNET_HOST.
    expect(checkPanelRequestReachability('GET', {
      host: TAILNET_HOST,
      'x-forwarded-host': [TAILNET_HOST],
    }).allowed).toBe(false);
    expect(checkPanelRequestReachability('GET', {
      host: TAILNET_HOST,
      'x-forwarded-host': [TAILNET_HOST, 'evil.example'],
    }).allowed).toBe(false);

    // Sec-Fetch-Site defense-in-depth on POST.
    expect(checkPanelRequestReachability('POST', {
      host: TAILNET_HOST,
      origin: `https://${TAILNET_HOST}`,
      'sec-fetch-site': 'cross-site',
    }).allowed).toBe(false);
    expect(checkPanelRequestReachability('POST', {
      host: TAILNET_HOST,
      origin: `https://${TAILNET_HOST}`,
      'sec-fetch-site': ['same-origin'],
    }).allowed).toBe(false);
    expect(checkPanelRequestReachability('POST', {
      host: TAILNET_HOST,
      origin: `https://${TAILNET_HOST}`,
      'sec-fetch-site': 'same-origin',
    }).allowed).toBe(true);
  });

  it('serves GET on the tailnet mount, enforces reachability BEFORE 404/405, refuses // and .. paths, and escapes HTML', async () => {
    const panelDir = createPanelDir();
    const xssSpec: PanelSittingSpec = {
      ...SPEC,
      repository: 'https://github.com/psf/requests?<script>alert(1)</script>',
      questions: [
        { id: 'q01', prompt: 'Check <script>alert("q")</script> escaping?' },
        { id: 'q02', prompt: 'Check & "quotes" escaping?' },
      ],
      armContents: {
        polaris: {
          arm: 'polaris',
          firstScreenSummary: 'Summary <script>evil()</script> alpha.',
        },
        'full-reach': {
          arm: 'full-reach',
          firstScreenSummary: 'Summary <img src=x onerror=alert(1)> beta.',
        },
      },
    };
    const start = await createPolarisPanelServer({
      backend: makeBackend(panelDir, xssSpec),
      now: () => FIXED_NOW,
    });
    expect(start.started).toBe(true);
    if (!start.started) return;
    servers.push(start.server);
    expect(start.server.host).toBe('127.0.0.1');

    // Tailnet mount GET succeeds at both stripped path and prefixed path.
    for (const reqPath of [POLARIS_PANEL_PATH, POLARIS_PANEL_TAILNET_PATH]) {
      const res = await rawRequest({
        port: start.server.port,
        method: 'GET',
        path: reqPath,
        headers: { host: TAILNET_HOST },
      });
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.headers['content-security-policy']).toBe(PANEL_CSP_HEADER);
      expect(PANEL_CSP_HEADER).toContain("script-src 'none'");
      expect(PANEL_CSP_HEADER).toContain("object-src 'none'");
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['cache-control']).toBe('no-store');
      // Zero-<script> invariant even with hostile XSS payloads in repository/prompts/summaries.
      expect(/<script\b/i.test(res.body)).toBe(false);
      expect(res.body).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
      expect(res.body).toContain('&lt;img src=x onerror=alert(1)&gt;');
      // Form posts back to the tailnet-prefixed mount path.
      expect(res.body).toContain(`action="${POLARIS_PANEL_TAILNET_PATH}"`);
      // Blinding invariant: no true arm labels or blinding seed leak into the form.
      const mapping = deriveBlindArmMapping(xssSpec);
      expect(res.body).not.toContain('full-reach');
      expect(res.body).not.toContain(mapping.seedSha256);
    }

    // Reachability runs BEFORE 404/405: direct loopback and external hosts get 403 even on unknown paths or DELETE.
    const probeDirectLoopback = await rawRequest({
      port: start.server.port,
      method: 'DELETE',
      path: '/nonexistent-probe',
      headers: { host: `127.0.0.1:${start.server.port}` },
    });
    expect(probeDirectLoopback.status).toBe(403);
    expect(JSON.parse(probeDirectLoopback.body)).toEqual({ served: 'nothing', reason: 'tailnet-mount-required' });

    const probeExternal = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: '/nonexistent-probe',
      headers: { host: 'example.com' },
    });
    expect(probeExternal.status).toBe(403);
    expect(JSON.parse(probeExternal.body)).toEqual({ served: 'nothing', reason: 'browser-origin-refused' });

    // Malformed / double-slash / dot-segment paths on tailnet host are refused without normalization.
    const doubleSlash = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: '//polaris/panel',
      headers: { host: TAILNET_HOST },
    });
    expect(doubleSlash.status).toBe(400);

    for (const dotPath of ['/polaris/../polaris/panel', '/butlers-syzygy/polaris/../panel', '/polaris/./panel']) {
      const res = await rawRequest({
        port: start.server.port,
        method: 'GET',
        path: dotPath,
        headers: { host: TAILNET_HOST },
      });
      expect(res.status).toBe(404);
    }

    // Non-tailnet / external host is refused fail-closed on panel path.
    for (const badHost of ['example.com', '10.0.0.5:7478', 'tzeusy.parrot-hen.ts.net.attacker.invalid']) {
      const res = await rawRequest({
        port: start.server.port,
        method: 'GET',
        path: POLARIS_PANEL_PATH,
        headers: { host: badHost },
      });
      expect(res.status).toBe(403);
      expect(JSON.parse(res.body)).toEqual({ served: 'nothing', reason: 'browser-origin-refused' });
    }

    // Spoofed X-Forwarded-Host is refused.
    const spoofed = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: POLARIS_PANEL_PATH,
      headers: { host: TAILNET_HOST, 'x-forwarded-host': 'evil.example' },
    });
    expect(spoofed.status).toBe(403);
  });

  it('catches unexpected backend throws and returns bounded 500 JSON without crashing', async () => {
    const start = await createPolarisPanelServer({
      backend: {
        getSittingView: () => {
          throw new Error('simulated backend failure');
        },
        existingRecordSha256: () => undefined,
        submit: () => ({ ok: false, kind: 'store-error', why: 'boom' }),
      },
    });
    expect(start.started).toBe(true);
    if (!start.started) return;
    servers.push(start.server);

    const res = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: POLARIS_PANEL_PATH,
      headers: { host: TAILNET_HOST },
    });
    expect(res.status).toBe(500);
    expect(JSON.parse(res.body)).toEqual({ served: 'nothing', reason: 'internal-error' });
  });
});

describe('polaris human-panel server — POST guards, anti-HPP, zero-<script>, and atomic storage', () => {
  it('enforces Origin, Sec-Fetch-Site, Content-Type, Content-Length/body size with Connection: close, CSRF, and anti-HPP allowlist', async () => {
    const panelDir = createPanelDir();
    const start = await createPolarisPanelServer({
      backend: makeBackend(panelDir),
      maxBodyBytes: 2048,
      now: () => FIXED_NOW,
    });
    expect(start.started).toBe(true);
    if (!start.started) return;
    servers.push(start.server);

    const getRes = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: POLARIS_PANEL_PATH,
      headers: { host: TAILNET_HOST },
    });
    const csrf = extractCsrfToken(getRes.body);

    // Missing Origin on POST -> 403.
    const noOrigin = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: { host: TAILNET_HOST, 'content-type': 'application/x-www-form-urlencoded' },
      body: validFormBody(csrf),
    });
    expect(noOrigin.status).toBe(403);
    expect(JSON.parse(noOrigin.body)).toEqual({ served: 'nothing', reason: 'origin-required-for-post' });

    // Wrong Origin on POST -> 403.
    const wrongOrigin = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: 'https://evil.example',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: validFormBody(csrf),
    });
    expect(wrongOrigin.status).toBe(403);

    // Sec-Fetch-Site: cross-site on POST -> 403.
    const crossSite = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'sec-fetch-site': 'cross-site',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: validFormBody(csrf),
    });
    expect(crossSite.status).toBe(403);

    // Wrong Content-Type -> 415.
    const wrongType = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ csrf_token: csrf }),
    });
    expect(wrongType.status).toBe(415);

    // Upfront Content-Length > maxBodyBytes -> 413 with Connection: close.
    const oversizedBody = validFormBody(csrf, { 'answer_arm-a_q01': 'x'.repeat(3000) });
    const oversizedUpfront = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
        'content-length': String(Buffer.byteLength(oversizedBody, 'utf8')),
      },
      body: oversizedBody,
    });
    expect(oversizedUpfront.status).toBe(413);
    expect(oversizedUpfront.headers['connection']).toBe('close');

    // Streaming oversized chunked body (no Content-Length) -> 413 with Connection: close.
    const oversizedChunked = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
        'transfer-encoding': 'chunked',
      },
      body: oversizedBody,
    });
    expect(oversizedChunked.status).toBe(413);
    expect(oversizedChunked.headers['connection']).toBe('close');

    // Invalid or duplicated CSRF token -> 403.
    const badCsrf = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: validFormBody('0'.repeat(64)),
    });
    expect(badCsrf.status).toBe(403);
    expect(JSON.parse(badCsrf.body)).toEqual({ served: 'nothing', reason: 'csrf-token-invalid' });

    const dupCsrf = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: `${validFormBody(csrf)}&csrf_token=${csrf}`,
    });
    expect(dupCsrf.status).toBe(403);

    // Anti-HPP: reader_id=owner&reader_id=guest and multi_user=false&multi_user=true -> 400 with VIS-4 refusal.
    const hppReader = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: `${validFormBody(csrf)}&reader_id=owner&reader_id=guest`,
    });
    expect(hppReader.status).toBe(400);
    expect(/<script\b/i.test(hppReader.body)).toBe(false);
    expect(hppReader.body).toContain('VIS-4');

    const hppMulti = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: `${validFormBody(csrf)}&multi_user=false&multi_user=true`,
    });
    expect(hppMulti.status).toBe(400);
    expect(hppMulti.body).toContain('VIS-4');

    // Duplicate allowlisted key -> 400.
    const dupKey = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: `${validFormBody(csrf)}&familiarity=familiar`,
    });
    expect(dupKey.status).toBe(400);
    expect(dupKey.body).toContain('duplicate form field');

    // Unexpected extra field -> 400.
    const extraKey = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: `${validFormBody(csrf)}&injected=1`,
    });
    expect(extraKey.status).toBe(400);
    expect(extraKey.body).toContain('unexpected form field');
  });

  it('persists a valid blinded sitting per reader and per arm, preserves blinding on confirmation, and refuses duplicate writes', async () => {
    const panelDir = createPanelDir();
    const start = await createPolarisPanelServer({
      backend: makeBackend(panelDir),
      now: () => FIXED_NOW,
    });
    expect(start.started).toBe(true);
    if (!start.started) return;
    servers.push(start.server);

    const getRes = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: POLARIS_PANEL_PATH,
      headers: { host: TAILNET_HOST },
    });
    expect(getRes.status).toBe(200);
    const csrf = extractCsrfToken(getRes.body);

    const postRes = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded; charset=utf-8',
      },
      body: validFormBody(csrf),
    });
    expect(postRes.status).toBe(201);
    expect(postRes.headers['content-security-policy']).toBe(PANEL_CSP_HEADER);
    expect(/<script\b/i.test(postRes.body)).toBe(false);
    // Confirmation must not leak unblinded arm mapping.
    expect(postRes.body).not.toContain('full-reach');

    const shaMatch = /data-panel-record-sha256>([0-9a-f]{64})</u.exec(postRes.body);
    const sittingMatch = /data-panel-sitting-id>([^<]+)</u.exec(postRes.body);
    expect(shaMatch?.[1]).toMatch(/^[0-9a-f]{64}$/u);
    expect(sittingMatch?.[1]).toBeTruthy();

    const sittingId = sittingMatch![1]!;
    const recordSha256 = shaMatch![1]!;

    // Verify stored sitting & both per-arm files on disk.
    const stored = readPanelSitting({ panelDir }, 'owner', sittingId);
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.value.recordSha256).toBe(recordSha256);
    expect(stored.value.epistemicLabel).toBe('Observed');
    expect(stored.value.readerId).toBe('owner');
    expect(stored.value.familiarity).toBe('somewhat-familiar');
    expect(stored.value.panelMinutes).toBe(22.5);

    const mapping = deriveBlindArmMapping(SPEC);
    expect(stored.value.preference.blindChoice).toBe('arm-a');
    expect(stored.value.preference.chosenArm).toBe(mapping.blindToTrue['arm-a']);

    const polarisArm = readPanelArmRecord({ panelDir }, 'owner', sittingId, 'polaris');
    const fullReachArm = readPanelArmRecord({ panelDir }, 'owner', sittingId, 'full-reach');
    expect(polarisArm.ok).toBe(true);
    expect(fullReachArm.ok).toBe(true);
    if (polarisArm.ok && fullReachArm.ok) {
      expect(polarisArm.value.epistemicLabel).toBe('Observed');
      expect(fullReachArm.value.epistemicLabel).toBe('Observed');
      expect(polarisArm.value.blindLabel).toBe(mapping.trueToBlind.polaris);
      expect(fullReachArm.value.blindLabel).toBe(mapping.trueToBlind['full-reach']);
    }

    // Duplicate POST -> 409 Conflict, zero-<script>, stored record unchanged.
    const duplicatePost = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: validFormBody(csrf, { panel_minutes: '99' }),
    });
    expect(duplicatePost.status).toBe(409);
    expect(/<script\b/i.test(duplicatePost.body)).toBe(false);
    expect(duplicatePost.body).toContain(recordSha256);

    // Subsequent GET renders read-only already-recorded confirmation (no overwrite form).
    const afterGet = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: POLARIS_PANEL_PATH,
      headers: { host: TAILNET_HOST },
    });
    expect(afterGet.status).toBe(200);
    expect(/<script\b/i.test(afterGet.body)).toBe(false);
    expect(afterGet.body).toContain(recordSha256);
    expect(afterGet.body).not.toContain('data-human-panel-form');
  });
});
