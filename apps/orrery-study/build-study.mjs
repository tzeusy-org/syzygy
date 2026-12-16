#!/usr/bin/env node
/**
 * Builds the Orrery Study 3D city UI bundle via esbuild:
 *   1. apps/orrery-study/dist/app.js     (ES bundle for loopback server.mjs)
 *   2. apps/orrery-study/dist/live.html  (strict CSP `script-src 'self'` live shell)
 *   3. apps/orrery-study/index.html      (standalone offline single-file HTML < 2 MiB)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';
import { ONTOLOGICAL_PRESET_PROPOSALS, ONTOLOGICAL_PRESET_STORIES } from './presets.mjs';
import { SourceExcerptProvider } from './source-excerpt.mjs';
import { applyDeterministicClassifier, DEFAULT_MIN_CLASSIFICATION_BAR, parseSourceRef } from '../../packages/orrery-core/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(__dirname, 'dist');
const snapshotPath = resolve(__dirname, 'snapshots/ontological.json');
const timelapsePath = resolve(__dirname, 'snapshots/ontological-timelapse.json');
const classifierPath = resolve(__dirname, 'classifiers/ontological.classifier.json');

function safeJsonForHtml(obj) {
  return JSON.stringify(obj).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
}

const liveOnly = process.argv.includes('--live-only');

async function main() {
  mkdirSync(distDir, { recursive: true });

  // Extract CSS string cleanly by bundling styles.ts into an inline module or reading via esbuild.
  const cssBuild = await esbuild.build({
    entryPoints: [resolve(__dirname, 'ui/styles.mjs')],
    bundle: true,
    write: false,
    format: 'esm',
  });
  const cssModUrl = `data:text/javascript;base64,${Buffer.from(cssBuild.outputFiles[0].text).toString('base64')}`;
  const { STUDY_CSS } = await import(cssModUrl);

  const appBuild = await esbuild.build({
    entryPoints: [resolve(__dirname, 'ui/app.mjs')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2022'],
    write: false,
  });
  const appJs = appBuild.outputFiles[0].text;
  writeFileSync(resolve(distDir, 'app.js'), appJs, 'utf8');

  const iconLink = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2327688a'/%3E%3Cpath d='M8 22V12l8-4 8 4v10l-8 4z' fill='%23f2efe9'/%3E%3C/svg%3E" />`;

  const liveHtml = `<!doctype html>
<html lang="en" data-orrery-mode="live" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Orrery Study — 3D Codebase City (Live Loopback)</title>
  <link rel="icon" href="/favicon.ico" />
  <style>${STUDY_CSS}</style>
</head>
<body>
  <div id="app"></div>
  <script src="/app.js"></script>
</body>
</html>
`;
  writeFileSync(resolve(distDir, 'live.html'), liveHtml, 'utf8');

  if (liveOnly) {
    const appBytes = Buffer.byteLength(appJs, 'utf8');
    console.log(
      JSON.stringify(
        {
          ok: true,
          liveOnly: true,
          appJsBytes: appBytes,
          outputs: [resolve(distDir, 'app.js'), resolve(distDir, 'live.html')],
        },
        null,
        2,
      ),
    );
    return;
  }

  const rawSnapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const rawTimelapse = existsSync(timelapsePath) ? JSON.parse(readFileSync(timelapsePath, 'utf8')) : null;
  const classifierSpec = existsSync(classifierPath) ? JSON.parse(readFileSync(classifierPath, 'utf8')) : null;
  const applied = classifierSpec
    ? applyDeterministicClassifier(rawSnapshot, classifierSpec, { minBar: DEFAULT_MIN_CLASSIFICATION_BAR, enforceBar: true })
    : { ok: true, snapshot: rawSnapshot, coverage: null };
  if (!applied.ok) {
    throw new Error(`Bundled deterministic classifier failed minimum bar: ${applied.error}`);
  }
  const snapshot = applied.snapshot;
  const timelapse =
    rawTimelapse &&
    classifierSpec &&
    rawTimelapse.schemaVersion !== 'orrery-timelapse/2.0' &&
    rawTimelapse.schemaVersion !== 'map-timelapse/2.0'
      ? {
          ...rawTimelapse,
          frames: rawTimelapse.frames.map((frame) => ({
            ...frame,
            snapshot: applyDeterministicClassifier(frame.snapshot, classifierSpec, {
              minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
              enforceBar: false,
            }).snapshot,
          })),
        }
      : rawTimelapse;
  const targetRepo = process.env.ORRERY_TARGET_REPO || '/home/orca/orca/projects/ontological/ontological';
  const sourceProvider = new SourceExcerptProvider(targetRepo, snapshot);
  const sourceExcerpts = {};
  for (const story of ONTOLOGICAL_PRESET_STORIES) {
    for (const step of story.steps) {
      const refStr = typeof step === 'string' ? step : step.ref;
      const parsed = parseSourceRef(refStr);
      if (!parsed) continue;
      const key = `${parsed.path}:${parsed.line ?? 1}`;
      if (sourceExcerpts[key]) continue;
      const res = sourceProvider.getExcerpt(parsed.path, parsed.line ?? 1);
      if (res.ok) sourceExcerpts[key] = res.excerpt;
    }
  }
  // Embed rawSnapshot + deterministic classifierSpec once (ui/app.mjs derives classified snapshot in <1ms)
  // so offline bundle stays well within PWB_RESOURCE_LIMITS.maxHumanResponseBytes without dropping any commit or test file!
  const bootstrapPayload = {
    mode: 'offline',
    rawSnapshot,
    timelapse,
    classifierSpec,
    minClassificationBar: DEFAULT_MIN_CLASSIFICATION_BAR,
    sourceExcerpts,
    presets: ONTOLOGICAL_PRESET_STORIES,
    presetProposals: ONTOLOGICAL_PRESET_PROPOSALS,
  };
  const bootstrapGzipB64 = gzipSync(Buffer.from(JSON.stringify(bootstrapPayload), 'utf8'), { level: 9 }).toString('base64');

  const offlineHtml = `<!doctype html>
<html lang="en" data-orrery-mode="offline" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Orrery Study — Ontological 3D Codebase City (Offline Snapshot)</title>
  ${iconLink}
  <style>${STUDY_CSS}</style>
</head>
<body>
  <div id="app"></div>
  <script type="text/plain" id="orrery-bootstrap" data-encoding="gzip-base64">${bootstrapGzipB64}</script>
  <script>${appJs.replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`;
  const offlinePath = resolve(__dirname, 'index.html');
  writeFileSync(offlinePath, offlineHtml, 'utf8');

  const appBytes = Buffer.byteLength(appJs, 'utf8');
  const offlineBytes = Buffer.byteLength(offlineHtml, 'utf8');
  const MAX_HUMAN_BYTES = 2 * 1024 * 1024;
  if (offlineBytes > MAX_HUMAN_BYTES) {
    throw new Error(`Offline bundle (${offlineBytes} B) exceeds PWB_RESOURCE_LIMITS.maxHumanResponseBytes (${MAX_HUMAN_BYTES} B)`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        appJsBytes: appBytes,
        offlineHtmlBytes: offlineBytes,
        under2MiB: offlineBytes <= MAX_HUMAN_BYTES,
        outputs: [resolve(distDir, 'app.js'), resolve(distDir, 'live.html'), offlinePath],
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
