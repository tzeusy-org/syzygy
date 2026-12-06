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
    trust_arm_a: '',
    ...{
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
    },
    ...overrides,
  };
  delete fields['trust_arm_a'];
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

  it('serves GET on the tailnet mount and refuses non-tailnet and direct loopback hosts by default', async () => {
    const panelDir = createPanelDir();
    const start = await createPolarisPanelServer({
      backend: makeBackend(panelDir),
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
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['cache-control']).toBe('no-store');
      // Zero-<script> invariant.
      expect(/<script\b/i.test(res.body)).toBe(false);
      // Form posts back to the tailnet-prefixed mount path.
      expect(res.body).toContain(`action="${POLARIS_PANEL_TAILNET_PATH}"`);
      // Blinding invariant: no true arm labels or blinding seed leak into the form.
      const mapping = deriveBlindArmMapping(SPEC);
      expect(res.body).not.toContain('full-reach');
      expect(res.body).not.toContain(mapping.seedSha256);
    }

    // Direct loopback is refused by default (tailnet-mount-required).
    const directLoopback = await rawRequest({
      port: start.server.port,
      method: 'GET',
      path: POLARIS_PANEL_PATH,
      headers: { host: `127.0.0.1:${start.server.port}` },
    });
    expect(directLoopback.status).toBe(403);
    expect(JSON.parse(directLoopback.body)).toEqual({ served: 'nothing', reason: 'tailnet-mount-required' });

    // Non-tailnet / external host is refused fail-closed.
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
});

describe('polaris human-panel server — POST guards, zero-<script>, and atomic storage', () => {
  it('enforces Origin, Content-Type, body size, CSRF token, and VIS-4 owner-only policy', async () => {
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

    // Oversized body -> 413.
    const oversized = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: validFormBody(csrf, { 'answer_arm-a_q01': 'x'.repeat(3000) }),
    });
    expect(oversized.status).toBe(413);

    // Invalid CSRF token -> 403.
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

    // Tampered multi-user / non-owner reader -> 400 (VIS-4 refusal, zero-<script>, nothing stored).
    const multiUser = await rawRequest({
      port: start.server.port,
      method: 'POST',
      path: POLARIS_PANEL_PATH,
      headers: {
        host: TAILNET_HOST,
        origin: `https://${TAILNET_HOST}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: validFormBody(csrf, { reader_id: 'guest', multi_user: 'true' }),
    });
    expect(multiUser.status).toBe(400);
    expect(/<script\b/i.test(multiUser.body)).toBe(false);
    expect(multiUser.body).toContain('VIS-4');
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
