#!/usr/bin/env node
/**
 * Delegating entrypoint for the consolidated Orrery Map Surface daemon.
 *
 * All HTTP, SSE, and MCP-backing routes, SEC-1/RFC5-2..5/RFC5-8..10 admission,
 * Host-aware cookie/mount prefixing, and SEC-4 OWNED-REPOSITORIES.md enforcement
 * live in `apps/syzygy/src/orrery/surface.ts` on Syzygy's shared `@syzygy/http-host`
 * daemon (proposal.md:16 — zero parallel standalone Orrery HTTP server).
 */
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeOnSignal } from '../../packages/http-host/dist/index.js';
import { createConsolidatedOrreryDaemon, validateOrreryExposurePolicy } from '../syzygy/dist/orrery/surface.js';

/**
 * Compatibility facade preserving `.listen()` / `.address()` / `.close()` / `'error'` events
 * for `verify-study.mjs` while running 100% through `@syzygy/http-host`'s `createDaemon`.
 */
export function createOrreryStudyServer(options = {}) {
  // Validate SEC-1 / RFC5-8..10 network exposure policy synchronously without double-loading JSON datasets.
  validateOrreryExposurePolicy(options);

  const bootstrapToken =
    (typeof options.bootstrapToken === 'string' && options.bootstrapToken.trim()) ||
    (process.env.ORRERY_BOOTSTRAP_TOKEN || '').trim() ||
    randomBytes(24).toString('hex');

  let consolidated = null;
  let startPromise = null;
  let closed = false;

  const facade = Object.assign(new EventEmitter(), {
    authToken: typeof options.authToken === 'string' ? options.authToken : '',
    bootstrapToken,
    credentialPath: '',
    bootstrapTokenPath: '',
    getAuditLog() {
      return consolidated ? consolidated.getAuditLog() : [];
    },
    address() {
      if (!consolidated) return null;
      return { address: consolidated.daemon.host, family: 'IPv4', port: consolidated.daemon.port };
    },
    listen(port = 0, hostOrCb, maybeCb) {
      const cb = typeof hostOrCb === 'function' ? hostOrCb : maybeCb;
      const bindHost = typeof hostOrCb === 'string' ? hostOrCb : options.bindHost;
      const pending = createConsolidatedOrreryDaemon({
        ...options,
        ...(bindHost ? { bindHost } : {}),
        bootstrapToken: facade.bootstrapToken,
        port,
      }).then(
        async (started) => {
          if (closed) {
            await started.close().catch(() => undefined);
            return null;
          }
          consolidated = started;
          facade.credentialPath = started.credentialPath;
          facade.bootstrapTokenPath = started.bootstrapTokenPath;
          facade.authToken = readFileSync(started.credentialPath, 'utf8').trim();
          cb?.();
          return started;
        },
        (err) => {
          if (!closed) facade.emit('error', err);
          return null;
        },
      );
      startPromise = pending;
      return facade;
    },
    close(cb) {
      closed = true;
      const target = consolidated;
      consolidated = null;
      const finish = async () => {
        if (target) {
          await target.close();
          return;
        }
        if (startPromise) {
          const started = await startPromise;
          if (started) await started.close();
        }
      };
      void finish().then(
        () => cb?.(),
        (err) => cb?.(err),
      );
      return facade;
    },
  });
  return facade;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number.parseInt(process.env.ORRERY_PORT || '4173', 10);
  const stateDir = process.env.ORRERY_STATE_DIR?.trim() || undefined;
  const snapshotPath = process.env.ORRERY_SNAPSHOT_PATH?.trim() || undefined;
  const classifierPath = process.env.ORRERY_CLASSIFIER_PATH?.trim() || undefined;
  const timelapsePath = process.env.ORRERY_TIMELAPSE_PATH?.trim() || undefined;
  const targetRepo = process.env.ORRERY_TARGET_REPO?.trim() || undefined;
  const bindHost = process.env.ORRERY_BIND_HOST?.trim() || undefined;
  const rawDevNoAuth = (process.env.ORRERY_DEV_NO_AUTH || '').trim().toLowerCase();
  const devNoAuth = rawDevNoAuth === '1' || rawDevNoAuth === 'true' ? true : undefined;
  const started = await createConsolidatedOrreryDaemon({
    port,
    stateDir,
    ...(bindHost ? { bindHost } : {}),
    ...(devNoAuth ? { devNoAuth } : {}),
    ...(snapshotPath ? { snapshotPath } : {}),
    ...(classifierPath ? { classifierPath } : {}),
    ...(timelapsePath ? { timelapsePath } : {}),
    ...(targetRepo ? { targetRepo } : {}),
  });
  // SEC-1 / RFC5-4: NEVER print auth tokens, bootstrap tokens, or ?bootstrap= launch URLs to stdout!
  if (started.surface.devNoAuth) {
    process.stdout.write(
      [
        `syzygy orrery dev server listening at http://${started.daemon.host}:${started.daemon.port}/ (dev-no-auth; SEC-5 screening + SEC-3 zero-exec enforced)`,
        'open directly in your browser (unset ORRERY_DEV_NO_AUTH for strict SEC-1 bootstrap-token mode).',
        '',
      ].join('\n'),
    );
  } else {
    process.stdout.write(
      [
        `syzygy orrery daemon listening at http://${started.daemon.host}:${started.daemon.port}/ (SEC-1 / @syzygy/http-host)`,
        `machine credential at: ${started.credentialPath}`,
        `browser bootstrap token at: ${started.bootstrapTokenPath}`,
        'credential values are never printed; submit browser-bootstrap.token via POST /api/auth/session.',
        '',
      ].join('\n'),
    );
  }
  await closeOnSignal(started, {
    onSignal: (signal, listener) => { process.on(signal, listener); },
    announce: (signal) => { process.stdout.write(`syzygy orrery daemon: ${signal} received, shutting down\n`); },
    closeFailed: (cause) => {
      process.stderr.write(`syzygy orrery daemon: close failed: ${cause instanceof Error ? cause.message : String(cause)}\n`);
    },
  });
}
