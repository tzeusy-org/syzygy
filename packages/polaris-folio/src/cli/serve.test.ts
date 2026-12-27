import { request as httpRequest } from 'node:http';
import { createConnection } from 'node:net';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startFolioServer, validateAllowHost, validateServeHost } from './serve.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function rawGetStatus(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<number> {
  return new Promise<number>((res, rej) => {
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'GET', headers }, (resp) => {
      resp.resume();
      res(resp.statusCode ?? 0);
    });
    req.on('error', rej);
    req.end();
  });
}

describe('SEC-1 loopback-only static server guard (PFOL-REQ-008)', () => {
  it('accepts loopback addresses only and refuses wildcard, LAN, public, and unauthenticated Tailscale CGNAT binds', () => {
    expect(validateServeHost('127.0.0.1')).toEqual({ ok: true, normalizedHost: '127.0.0.1', kind: 'loopback' });
    expect(validateServeHost('::1')).toEqual({ ok: true, normalizedHost: '::1', kind: 'loopback' });
    expect(validateServeHost('localhost')).toEqual({ ok: true, normalizedHost: 'localhost', kind: 'loopback' });

    for (const bad of [
      '0.0.0.0',
      '::',
      '*',
      '192.168.1.50',
      '10.0.0.5',
      '172.16.0.1',
      '8.8.8.8',
      '100.64.0.1',
      '100.70.169.117',
      '100.127.255.254',
      'example.com',
    ]) {
      const res = validateServeHost(bad);
      expect(res.ok, `expected ${bad} to be refused`).toBe(false);
      if (!res.ok) expect(res.reason).toContain('SEC-1');
    }
  });

  it('refuses 0.0.0.0, LAN, and plain-HTTP CGNAT IPs before opening a listening socket', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'polaris-serve-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'index.html'), '<h1>ok</h1>', 'utf8');

    await expect(startFolioServer(dir, { host: '0.0.0.0', port: 0 })).rejects.toThrow(/SEC-1/u);
    await expect(startFolioServer(dir, { host: '192.168.1.50', port: 0 })).rejects.toThrow(/SEC-1/u);
    await expect(startFolioServer(dir, { host: '100.64.0.1', port: 0 })).rejects.toThrow(/SEC-1/u);
  });

  it('serves static assets on 127.0.0.1 while blocking XSSI, cross-site fetches, malformed Host, dotfiles, and traversal', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'polaris-serve-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Polaris</title>', 'utf8');
    writeFileSync(join(dir, 'edition.js'), 'window.POLARIS_EDITION = {};\n', 'utf8');
    writeFileSync(join(dir, '.env'), 'SECRET=1\n', 'utf8');

    const srv = await startFolioServer(dir, { host: '127.0.0.1', port: 0 });
    try {
      const okRes = await fetch(srv.url);
      expect(okRes.status).toBe(200);
      expect(okRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(await okRes.text()).toContain('<title>Polaris</title>');

      const missingRes = await fetch(`${srv.url}does-not-exist.js`);
      expect(missingRes.status).toBe(404);

      // Traversal, bad encoding, dotfiles
      expect(await rawGetStatus(srv.port, '/%2e%2e/package.json')).toBe(403);
      expect(await rawGetStatus(srv.port, '/%ZZbad')).toBe(400);
      expect(await rawGetStatus(srv.port, '/.env')).toBe(403);

      // Strict Host + port checks (rebinding, bracket abuse, wrong port)
      expect(await rawGetStatus(srv.port, '/', { Host: 'attacker.example:8765' })).toBe(403);
      expect(await rawGetStatus(srv.port, '/', { Host: '[::1]evil.com' })).toBe(403);
      expect(await rawGetStatus(srv.port, '/', { Host: 'localhost:evil' })).toBe(403);
      expect(await rawGetStatus(srv.port, '/', { Host: `127.0.0.1:${srv.port + 1}` })).toBe(403);

      // SEC-1 XSSI / CSRF browser guards: block cross-site subresources while permitting top-level HTML document links
      expect(
        await rawGetStatus(srv.port, '/', {
          Host: `127.0.0.1:${srv.port}`,
          'Sec-Fetch-Site': 'cross-site',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Dest': 'document',
        }),
      ).toBe(200);
      expect(
        await rawGetStatus(srv.port, '/edition.js', {
          Host: `127.0.0.1:${srv.port}`,
          'Sec-Fetch-Site': 'cross-site',
          'Sec-Fetch-Mode': 'navigate',
          'Sec-Fetch-Dest': 'document',
        }),
      ).toBe(403);
      expect(
        await rawGetStatus(srv.port, '/edition.js', {
          Host: `127.0.0.1:${srv.port}`,
          'Sec-Fetch-Site': 'cross-site',
          'Sec-Fetch-Dest': 'script',
        }),
      ).toBe(403);
      expect(
        await rawGetStatus(srv.port, '/edition.js', {
          Host: `127.0.0.1:${srv.port}`,
          Origin: 'https://evil.example',
        }),
      ).toBe(403);
      expect(
        await rawGetStatus(srv.port, '/edition.js', {
          Host: `127.0.0.1:${srv.port}`,
          'Sec-Fetch-Site': 'same-origin',
          Origin: `http://127.0.0.1:${srv.port}`,
        }),
      ).toBe(200);

      // HEAD returns 200 with security headers and empty body; POST returns 405
      const headRes = await fetch(srv.url, { method: 'HEAD' });
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get('content-security-policy')).toContain("default-src 'none'");
      expect(headRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(headRes.headers.get('x-frame-options')).toBe('DENY');
      expect(headRes.headers.get('referrer-policy')).toBe('no-referrer');
      expect(await headRes.text()).toBe('');

      const postRes = await fetch(srv.url, { method: 'POST' });
      expect(postRes.status).toBe(405);
      expect(postRes.headers.get('allow')).toBe('GET, HEAD');

      // Broken symlink inside bundle dir returns 404 cleanly without crashing server
      symlinkSync(join(dir, 'nonexistent-target.html'), join(dir, 'broken.html'));
      const brokenRes = await fetch(`${srv.url}broken.html`);
      expect(brokenRes.status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it('closes promptly even when a half-open slow client socket is connected', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'polaris-serve-slow-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'index.html'), '<h1>ok</h1>', 'utf8');

    const srv = await startFolioServer(dir, { host: '127.0.0.1', port: 0 });
    const sock = createConnection({ host: '127.0.0.1', port: srv.port });
    await new Promise<void>((res) => sock.once('connect', () => res()));
    sock.write(`GET /index.html HTTP/1.1\r\nHost: 127.0.0.1:${srv.port}\r\n`);

    const t0 = Date.now();
    await srv.close();
    sock.destroy();
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  it('validates and serves explicit --allow-host *.ts.net reverse-proxied tailscale serve headers while staying loopback-bound (ASR R2)', async () => {
    expect(validateAllowHost('My-Box.Tailnet.ts.net')).toEqual({ ok: true, normalizedHost: 'my-box.tailnet.ts.net' });
    for (const bad of ['evil.com', 'ts.net', 'my-box.ts.net:8443', '100.64.0.1', 'https://box.ts.net']) {
      expect(validateAllowHost(bad).ok, bad).toBe(false);
    }

    const dir = mkdtempSync(join(tmpdir(), 'polaris-serve-ts-'));
    tempDirs.push(dir);
    writeFileSync(join(dir, 'index.html'), '<h1>tailnet ok</h1>', 'utf8');
    writeFileSync(join(dir, 'edition.js'), 'window.POLARIS_EDITION = {};\n', 'utf8');

    await expect(startFolioServer(dir, { host: '127.0.0.1', port: 0, allowHost: 'evil.com' })).rejects.toThrow(/SEC-1/u);

    const srv = await startFolioServer(dir, {
      host: '127.0.0.1',
      port: 0,
      allowHost: 'my-box.tailnet.ts.net',
    });
    try {
      expect(srv.host).toBe('127.0.0.1');
      expect(await rawGetStatus(srv.port, '/', { Host: 'my-box.tailnet.ts.net' })).toBe(200);
      expect(
        await rawGetStatus(srv.port, '/edition.js', {
          Host: 'my-box.tailnet.ts.net',
          Origin: 'https://my-box.tailnet.ts.net',
          'Sec-Fetch-Site': 'same-origin',
        }),
      ).toBe(200);
      expect(await rawGetStatus(srv.port, '/', { Host: 'other.tailnet.ts.net' })).toBe(403);
      expect(
        await rawGetStatus(srv.port, '/edition.js', {
          Host: 'my-box.tailnet.ts.net',
          Origin: 'http://my-box.tailnet.ts.net',
        }),
      ).toBe(403);
    } finally {
      await srv.close();
    }
  });
});
