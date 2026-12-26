import { request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isTailscaleCgnatIpv4, startFolioServer, validateServeHost } from './serve.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('SEC-1 local/tailnet static server guard (PFOL-REQ-008)', () => {
  it('accepts loopback and Tailscale CGNAT 100.64.0.0/10 addresses only', () => {
    expect(validateServeHost('127.0.0.1')).toEqual({ ok: true, normalizedHost: '127.0.0.1', kind: 'loopback' });
    expect(validateServeHost('::1')).toEqual({ ok: true, normalizedHost: '::1', kind: 'loopback' });
    expect(validateServeHost('localhost')).toEqual({ ok: true, normalizedHost: 'localhost', kind: 'loopback' });
    expect(validateServeHost('100.64.0.1')).toEqual({ ok: true, normalizedHost: '100.64.0.1', kind: 'tailnet' });
    expect(validateServeHost('100.70.169.117')).toEqual({ ok: true, normalizedHost: '100.70.169.117', kind: 'tailnet' });
    expect(validateServeHost('100.127.255.254')).toEqual({ ok: true, normalizedHost: '100.127.255.254', kind: 'tailnet' });

    for (const bad of ['0.0.0.0', '::', '*', '192.168.1.50', '10.0.0.5', '172.16.0.1', '8.8.8.8', '100.63.255.255', '100.128.0.0', '0100.64.0.1', 'example.com']) {
      const res = validateServeHost(bad);
      expect(res.ok, `expected ${bad} to be refused`).toBe(false);
      if (!res.ok) expect(res.reason).toContain('SEC-1');
    }
    expect(isTailscaleCgnatIpv4('100.64.0.0')).toBe(true);
    expect(isTailscaleCgnatIpv4('100.128.0.1')).toBe(false);
  });

  it('refuses 0.0.0.0 and LAN IPs before opening a listening socket', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'polaris-serve-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'index.html'), '<h1>ok</h1>', 'utf8');

    await expect(startFolioServer(dir, { host: '0.0.0.0', port: 0 })).rejects.toThrow(/SEC-1/u);
    await expect(startFolioServer(dir, { host: '192.168.1.50', port: 0 })).rejects.toThrow(/SEC-1/u);
  });

  it('serves bundled static assets on 127.0.0.1 and blocks path traversal', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'polaris-serve-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Polaris</title>', 'utf8');

    const srv = await startFolioServer(dir, { host: '127.0.0.1', port: 0 });
    try {
      const okRes = await fetch(srv.url);
      expect(okRes.status).toBe(200);
      expect(await okRes.text()).toContain('<title>Polaris</title>');

      const missingRes = await fetch(`${srv.url}does-not-exist.js`);
      expect(missingRes.status).toBe(404);

      const travStatus = await new Promise<number>((res, rej) => {
        const req = httpRequest(
          { host: '127.0.0.1', port: srv.port, path: '/%2e%2e/package.json', method: 'GET' },
          (resp) => {
            resp.resume();
            res(resp.statusCode ?? 0);
          },
        );
        req.on('error', rej);
        req.end();
      });
      expect(travStatus).toBe(403);

      const badEncodingStatus = await new Promise<number>((res, rej) => {
        const req = httpRequest(
          { host: '127.0.0.1', port: srv.port, path: '/%ZZbad', method: 'GET' },
          (resp) => {
            resp.resume();
            res(resp.statusCode ?? 0);
          },
        );
        req.on('error', rej);
        req.end();
      });
      expect(badEncodingStatus).toBe(400);

      const rebindStatus = await new Promise<number>((res, rej) => {
        const req = httpRequest(
          { host: '127.0.0.1', port: srv.port, path: '/', method: 'GET', headers: { Host: 'attacker.example:8765' } },
          (resp) => {
            resp.resume();
            res(resp.statusCode ?? 0);
          },
        );
        req.on('error', rej);
        req.end();
      });
      expect(rebindStatus).toBe(403);
    } finally {
      await srv.close();
    }
  });
});
