#!/usr/bin/env node
// The figure readability round trip's offline steps (pursuit 2026-11-21 Q11 S5, syzygy-3efd.65). The protocol is
// docs/polaris-generation/FIGURE-READABILITY-PROTOCOL.md; the snapshot helpers are apps/three-surface-poc/src/polaris-generation/figure-snapshot.ts
// and the grader packages/polaris-dossier/src/figure-readability.ts.
//
//   node scripts/render_figure_pngs.mjs --render <render-input.json> --out <directory> [--width <px>]
//       render a committed figure fixture (format polaris-figure-render-input/1: a git-tracked, unmodified .json directly under
//       scripts/fixtures/figure-readability/, such as rust-cli-render-input.json; any other path is refused before it is read, see
//       scripts/figure_fixture_guard.mjs) with this checkout's renderer, open each figure's page from disk in
//       the local browser harness, and write <figure>.png and <figure>.model.json (polaris-figure-model/1) into the directory, which must
//       not exist yet. Prints one JSON summary. Exit 0 when every figure was captured, 1 when any was not, 2 on any other error
//   node scripts/render_figure_pngs.mjs --grade <model.json> <transcription.json>
//       grade a transcription (polaris-figure-transcription/1) against a model, printing the score (polaris-figure-readability-score/1).
//       Exit 0 when scored, 1 when refused, 2 on any other error. These two paths are not guarded: point them only at files the round trip
//       wrote. A file that is not JSON is reported by path alone, never quoted
//
// Run `npm run build` first: everything is loaded from this checkout's dist. The browser is SYZYGY_POC_BROWSER or the first Chrome on PATH.
// Nothing here calls a model, starts a dossier run, or sends an image anywhere: the reader step is the operator's, under the protocol.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fixtureFacts, fixtureRefusal, readCommittedFixture } from './figure_fixture_guard.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = (relative) => import(pathToFileURL(path.join(ROOT, relative)).href);
const MAX_INPUT_BYTES = 16 * 1024 * 1024;

const usage = () => {
  process.stderr.write('usage: render_figure_pngs.mjs --render <render-input.json> --out <directory> [--width <px>] | --grade <model.json> <transcription.json>\n');
  process.exit(2);
};

function readBounded(file) {
  const size = fs.statSync(file).size;
  if (size > MAX_INPUT_BYTES) throw new Error(`${file}: ${size} bytes, over ${MAX_INPUT_BYTES}`);
  return fs.readFileSync(file, 'utf8');
}

async function render(inputFile, out, width) {
  const facts = fixtureFacts(ROOT, inputFile);
  const refusal = fixtureRefusal(inputFile, facts);
  if (refusal !== null) throw new Error(`refused: ${refusal}`);
  // The admitted fixture's blob at HEAD, never the working-tree file (R65-CODE notes 1 and 2).
  const text = readCommittedFixture(facts.root, facts.lexical, MAX_INPUT_BYTES);
  const snapshot = await dist('apps/three-surface-poc/dist/polaris-generation/figure-snapshot.js');
  const { renderLocalDossier } = await dist('apps/three-surface-poc/dist/polaris-generation/dossier-site.js');
  const { findBrowserExecutable, launchBrowser } = await dist('apps/three-surface-poc/dist/cdp-browser.js');
  const executable = findBrowserExecutable();
  if (executable === undefined) throw new Error('no browser: set SYZYGY_POC_BROWSER or put Chrome on PATH');
  const input = snapshot.decodeRenderInput(text);
  const { files } = renderLocalDossier(input);
  const shapes = snapshot.figureShapes(input.local.draft);
  fs.mkdirSync(out, { recursive: false });
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'figure-pngs-site-'));
  let browser;
  try {
    for (const [relative, content] of files) {
      fs.mkdirSync(path.dirname(path.join(site, relative)), { recursive: true });
      fs.writeFileSync(path.join(site, relative), content);
    }
    browser = await launchBrowser(executable);
    const page = await browser.newPage();
    const snaps = await snapshot.snapshotFigures(page, `${pathToFileURL(site).href}/`, files, shapes, width);
    const summary = [];
    for (const snap of snaps) {
      if (!('png' in snap)) { summary.push({ figure: snap.figure, page: snap.page, missing: snap.missing }); continue; }
      const stem = snap.figure.replace(/[^A-Za-z0-9._-]/gu, '_');
      fs.writeFileSync(path.join(out, `${stem}.png`), snap.png);
      fs.writeFileSync(path.join(out, `${stem}.model.json`), `${JSON.stringify(snap.model, null, 1)}\n`);
      summary.push({ figure: snap.figure, page: snap.page, png: `${stem}.png`, model: `${stem}.model.json`, image: snap.model.image });
    }
    process.stdout.write(`${JSON.stringify({ format: 'polaris-figure-snapshots/1', width, browser: browser.version, figures: summary }, null, 1)}\n`);
    return summary.every((entry) => entry.missing === undefined) ? 0 : 1;
  } finally {
    await browser?.close();
    fs.rmSync(site, { recursive: true, force: true });
  }
}

/** A `--grade` input as JSON. Any failure names the path and a fixed reason only: an engine message would quote the file's first bytes
 * (R65-CODE note 4). The inputs are not guarded like `--render`'s; the score prints the labels both files hold. */
function readJson(file) {
  let text;
  try { text = readBounded(file); } catch { throw new Error(`${file}: unreadable, or over ${MAX_INPUT_BYTES} bytes`); }
  try { return JSON.parse(text); } catch { throw new Error(`${file}: not JSON`); }
}

async function grade(modelFile, transcriptionFile) {
  const model = readJson(modelFile), transcription = readJson(transcriptionFile);
  const { gradeTranscription } = await dist('packages/polaris-dossier/dist/figure-readability.js');
  const score = gradeTranscription(model, transcription);
  process.stdout.write(`${JSON.stringify(score, null, 1)}\n`);
  return score.outcome === 'scored' ? 0 : 1;
}

async function main(argv) {
  const [mode, ...rest] = argv;
  if (mode === '--grade' && rest.length === 2) return grade(rest[0], rest[1]);
  if (mode !== '--render' || rest.length < 3 || rest[1] !== '--out') usage();
  let width = 1440;
  if (rest.length === 5 && rest[3] === '--width' && /^[1-9][0-9]{2,3}$/u.test(rest[4])) width = Number(rest[4]);
  else if (rest.length !== 3) usage();
  return render(rest[0], rest[2], width);
}

main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
  process.stderr.write(`render_figure_pngs: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
