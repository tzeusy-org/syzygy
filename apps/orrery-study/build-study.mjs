#!/usr/bin/env node
/**
 * Builds the Orrery Study 3D city UI bundle via esbuild:
 *   1. apps/orrery-study/dist/app.js     (ES bundle for loopback server.mjs; __ORRERY_OFFLINE_ONLY__ = false)
 *   2. apps/orrery-study/dist/live.html  (strict CSP `script-src 'self'` live shell)
 *   3. apps/orrery-study/index.html      (standalone offline single-file HTML < 2 MiB; __ORRERY_OFFLINE_ONLY__ = true,
 *                                         zero network APIs / zero external URLs — Syzygy site Check-7 clean)
 *
 * Parameterized offline mode (--out <htmlPath>) builds ONLY the Check-7-clean standalone offline HTML
 * for any target project without modifying apps/orrery-study/dist/ or apps/orrery-study/index.html.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import * as esbuild from 'esbuild';
import { ONTOLOGICAL_PRESET_PROPOSALS, ONTOLOGICAL_PRESET_STORIES } from '../syzygy/dist/orrery/presets.js';
import { SourceExcerptProvider } from '../syzygy/dist/orrery/source-excerpt.js';
import { applyDeterministicClassifier, DEFAULT_MIN_CLASSIFICATION_BAR, parseSourceRef } from '../../packages/orrery-core/dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(__dirname, 'dist');
const DEFAULT_SNAPSHOT_PATH = resolve(__dirname, 'snapshots/ontological.json');
const DEFAULT_TIMELAPSE_PATH = resolve(__dirname, 'snapshots/ontological-timelapse.json');
const DEFAULT_CLASSIFIER_PATH = resolve(__dirname, 'classifiers/ontological.classifier.json');

const SAFE_RELATIVE_BACK_HREF_RE = /^(?:\.\.\/)*[A-Za-z0-9._\/-]+(?:#[A-Za-z0-9._:~%-]+)?$/u;

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function validateSafeRelativeBackHref(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') || trimmed.startsWith('//') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/u.test(trimmed)) {
    return null;
  }
  if (!SAFE_RELATIVE_BACK_HREF_RE.test(trimmed)) return null;
  const pathPart = trimmed.split('#', 1)[0];
  if (pathPart.includes('//')) return null;
  const segments = pathPart.split('/');
  let seenNonParent = false;
  let hasConcreteSegment = false;
  let parentCount = 0;
  for (const seg of segments) {
    if (seg === '..') {
      if (seenNonParent) return null;
      parentCount += 1;
    } else {
      seenNonParent = true;
      if (seg.length > 0 && seg !== '.') hasConcreteSegment = true;
    }
  }
  if (!hasConcreteSegment || parentCount > 4) return null;
  return trimmed;
}

function usageText() {
  return [
    'Usage: node apps/orrery-study/build-study.mjs [options]',
    '',
    'Options:',
    '  --live-only                Build only dist/app.js and dist/live.html for live loopback server',
    '  --snapshot <path>          Snapshot JSON path (defaults to Ontological snapshot when omitted)',
    '  --timelapse <path>         Optional timelapse JSON path',
    '  --no-timelapse             Skip embedding timelapse data',
    '  --classifier <path>        Optional deterministic classifier JSON path',
    '  --no-classifier            Skip applying a deterministic classifier',
    '  --no-enforce-bar           Do not fail if classifier coverage is below the minimum bar',
    '  --out <htmlPath>           Write standalone offline HTML to <htmlPath> without modifying dist/ or index.html',
    '  --title <string>           Custom HTML <title> for standalone offline HTML',
    '  --back-href <relPath>      Optional safe relative return link embedded in offline bootstrap',
    '  --back-label <string>      Optional label for the return link (default: "Orrery")',
    '  -h, --help                 Show this help text',
  ].join('\n');
}

function parseCliArgs(argv) {
  const opts = {
    help: false,
    liveOnly: false,
    snapshot: null,
    timelapse: null,
    noTimelapse: false,
    classifier: null,
    noClassifier: false,
    noEnforceBar: false,
    out: null,
    title: null,
    backHref: null,
    backLabel: null,
  };

  const valueFlags = new Set([
    '--snapshot',
    '--timelapse',
    '--classifier',
    '--out',
    '--title',
    '--back-href',
    '--back-label',
  ]);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
      continue;
    }
    if (arg === '--live-only') {
      opts.liveOnly = true;
      continue;
    }
    if (arg === '--no-timelapse') {
      opts.noTimelapse = true;
      continue;
    }
    if (arg === '--no-classifier') {
      opts.noClassifier = true;
      continue;
    }
    if (arg === '--no-enforce-bar') {
      opts.noEnforceBar = true;
      continue;
    }

    let flag = arg;
    let inlineVal = null;
    const eqIdx = arg.indexOf('=');
    if (eqIdx > 0) {
      flag = arg.slice(0, eqIdx);
      inlineVal = arg.slice(eqIdx + 1);
    }

    if (!valueFlags.has(flag)) {
      throw new Error(`Unknown CLI argument: ${arg}\n\n${usageText()}`);
    }

    let value = inlineVal;
    if (value === null) {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${flag}`);
      }
      i += 1;
      value = argv[i];
    }

    switch (flag) {
      case '--snapshot':
        opts.snapshot = value;
        break;
      case '--timelapse':
        opts.timelapse = value;
        break;
      case '--classifier':
        opts.classifier = value;
        break;
      case '--out':
        opts.out = value;
        break;
      case '--title':
        opts.title = value;
        break;
      case '--back-href':
        opts.backHref = value;
        break;
      case '--back-label':
        opts.backLabel = value;
        break;
      default:
        break;
    }
  }

  if (opts.liveOnly && opts.out) {
    throw new Error('--live-only and --out cannot be combined');
  }
  if (opts.timelapse && opts.noTimelapse) {
    throw new Error('--timelapse and --no-timelapse cannot be combined');
  }
  if (opts.classifier && opts.noClassifier) {
    throw new Error('--classifier and --no-classifier cannot be combined');
  }

  return opts;
}

async function buildAppBundle(offlineOnly) {
  const appBuild = await esbuild.build({
    entryPoints: [resolve(__dirname, 'ui/app.mjs')],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2022'],
    define: {
      __ORRERY_OFFLINE_ONLY__: offlineOnly ? 'true' : 'false',
    },
    write: false,
  });
  return appBuild.outputFiles[0].text;
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    console.log(usageText());
    return;
  }

  // Extract CSS string cleanly by bundling styles.mjs into an inline module via esbuild.
  const cssBuild = await esbuild.build({
    entryPoints: [resolve(__dirname, 'ui/styles.mjs')],
    bundle: true,
    write: false,
    format: 'esm',
  });
  const cssModUrl = `data:text/javascript;base64,${Buffer.from(cssBuild.outputFiles[0].text).toString('base64')}`;
  const { STUDY_CSS } = await import(cssModUrl);

  const iconLink = `<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%2327688a'/%3E%3Cpath d='M8 22V12l8-4 8 4v10l-8 4z' fill='%23f2efe9'/%3E%3C/svg%3E" />`;

  const writeLiveOutputs = !cli.out;
  let liveAppJsBytes = null;

  if (writeLiveOutputs) {
    mkdirSync(distDir, { recursive: true });
    const liveAppJs = await buildAppBundle(false);
    writeFileSync(resolve(distDir, 'app.js'), liveAppJs, 'utf8');
    liveAppJsBytes = Buffer.byteLength(liveAppJs, 'utf8');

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

    if (cli.liveOnly) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            liveOnly: true,
            appJsBytes: liveAppJsBytes,
            outputs: [resolve(distDir, 'app.js'), resolve(distDir, 'live.html')],
          },
          null,
          2,
        ),
      );
      console.log('orrery-ui: 2 outputs, 0 failed');
      return;
    }
  }

  let safeBackHref = null;
  if (cli.backHref !== null) {
    safeBackHref = validateSafeRelativeBackHref(cli.backHref);
    if (!safeBackHref) {
      throw new Error(`Invalid --back-href (must be a safe relative site path): ${cli.backHref}`);
    }
  }

  const customSnapshot = cli.snapshot !== null;
  const snapshotPath = customSnapshot ? resolve(process.cwd(), cli.snapshot) : DEFAULT_SNAPSHOT_PATH;
  if (!existsSync(snapshotPath)) {
    throw new Error(`Snapshot file not found: ${snapshotPath}`);
  }

  let timelapsePath = null;
  if (!cli.noTimelapse) {
    if (cli.timelapse !== null) {
      timelapsePath = resolve(process.cwd(), cli.timelapse);
      if (!existsSync(timelapsePath)) {
        throw new Error(`Timelapse file not found: ${timelapsePath}`);
      }
    } else if (!customSnapshot && existsSync(DEFAULT_TIMELAPSE_PATH)) {
      timelapsePath = DEFAULT_TIMELAPSE_PATH;
    }
  }

  let classifierPath = null;
  if (!cli.noClassifier) {
    if (cli.classifier !== null) {
      classifierPath = resolve(process.cwd(), cli.classifier);
      if (!existsSync(classifierPath)) {
        throw new Error(`Classifier file not found: ${classifierPath}`);
      }
    } else if (!customSnapshot && existsSync(DEFAULT_CLASSIFIER_PATH)) {
      classifierPath = DEFAULT_CLASSIFIER_PATH;
    }
  }

  const rawSnapshot = JSON.parse(readFileSync(snapshotPath, 'utf8'));
  const rawTimelapse = timelapsePath ? JSON.parse(readFileSync(timelapsePath, 'utf8')) : null;
  const classifierSpec = classifierPath ? JSON.parse(readFileSync(classifierPath, 'utf8')) : null;

  const applied = classifierSpec
    ? applyDeterministicClassifier(rawSnapshot, classifierSpec, {
        minBar: DEFAULT_MIN_CLASSIFICATION_BAR,
        enforceBar: !cli.noEnforceBar,
      })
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

  const presets = customSnapshot ? [] : ONTOLOGICAL_PRESET_STORIES;
  const presetProposals = customSnapshot ? [] : ONTOLOGICAL_PRESET_PROPOSALS;

  const targetRepo = (process.env.ORRERY_TARGET_REPO || '').trim();
  const sourceExcerpts = {};
  if (targetRepo && existsSync(targetRepo) && presets.length > 0) {
    const sourceProvider = new SourceExcerptProvider(targetRepo, snapshot);
    for (const story of presets) {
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
    presets,
    presetProposals,
    ...(safeBackHref ? { backHref: safeBackHref } : {}),
    ...(safeBackHref && cli.backLabel && cli.backLabel.trim() ? { backLabel: cli.backLabel.trim() } : {}),
  };
  const bootstrapGzipB64 = gzipSync(Buffer.from(JSON.stringify(bootstrapPayload), 'utf8'), { level: 9 }).toString('base64');

  const offlineAppJs = await buildAppBundle(true);
  const offlineJsBytes = Buffer.byteLength(offlineAppJs, 'utf8');

  const defaultTitle = customSnapshot
    ? `Orrery \u2014 ${rawSnapshot.projectName || rawSnapshot.projectId || 'Project'} 3D Codebase City (Offline Snapshot)`
    : 'Orrery Study \u2014 Ontological 3D Codebase City (Offline Snapshot)';
  const pageTitle = cli.title && cli.title.trim() ? cli.title.trim() : defaultTitle;

  const offlineHtml = `<!doctype html>
<html lang="en" data-orrery-mode="offline" data-theme="light">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(pageTitle)}</title>
  ${iconLink}
  <style>${STUDY_CSS}</style>
</head>
<body>
  <div id="app"></div>
  <script type="text/plain" id="orrery-bootstrap" data-encoding="gzip-base64">${bootstrapGzipB64}</script>
  <script>${offlineAppJs.replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`;

  const offlinePath = cli.out ? resolve(process.cwd(), cli.out) : resolve(__dirname, 'index.html');
  mkdirSync(dirname(offlinePath), { recursive: true });
  writeFileSync(offlinePath, offlineHtml, 'utf8');

  const offlineBytes = Buffer.byteLength(offlineHtml, 'utf8');
  const MAX_HUMAN_BYTES = 2 * 1024 * 1024;
  if (offlineBytes > MAX_HUMAN_BYTES) {
    throw new Error(`Offline bundle (${offlineBytes} B) exceeds PWB_RESOURCE_LIMITS.maxHumanResponseBytes (${MAX_HUMAN_BYTES} B)`);
  }

  const outputs = writeLiveOutputs
    ? [resolve(distDir, 'app.js'), resolve(distDir, 'live.html'), offlinePath]
    : [offlinePath];

  console.log(
    JSON.stringify(
      {
        ok: true,
        ...(liveAppJsBytes !== null ? { appJsBytes: liveAppJsBytes } : {}),
        offlineJsBytes,
        offlineHtmlBytes: offlineBytes,
        under2MiB: offlineBytes <= MAX_HUMAN_BYTES,
        outputs,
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
