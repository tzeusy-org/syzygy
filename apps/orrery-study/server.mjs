#!/usr/bin/env node
/**
 * Delegating CLI entrypoint for the consolidated Orrery Map Surface daemon.
 *
 * All HTTP, SSE, and MCP-backing routes, SEC-1/RFC5-2..5/RFC5-8..10 admission,
 * Host-aware cookie/mount prefixing, and SEC-4 OWNED-REPOSITORIES.md enforcement
 * live in `apps/syzygy/src/orrery/surface.ts` on Syzygy's shared `@syzygy/http-host`
 * daemon (proposal.md:16 — zero parallel standalone Orrery HTTP server).
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeOnSignal } from '../../packages/http-host/dist/index.js';
import { createConsolidatedOrreryDaemon } from '../syzygy/dist/orrery/surface.js';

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
