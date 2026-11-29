#!/usr/bin/env node
// The blind first-screen rating and recall scorer (pursuit 2026-11-21b R17 slice 1, syzygy-5dhm.76). The protocol is
// docs/polaris-generation/FIRST-SCREEN-RATING-PROTOCOL.md; the record format and the scoring rules are
// packages/polaris-dossier/src/first-screen-rating.ts.
//
//   node scripts/score_first_screen_ratings.mjs --score <record.json>
//       check the record and print its score as JSON (polaris-first-screen-score/1). Exit 0 when the record is scored (measured, or
//       Unknown when it holds no response), 1 when it is refused (the refusals are printed in the score), 2 on any other error
//   node scripts/score_first_screen_ratings.mjs --digest <screenshot>...
//       print one `<sha256>  <basename>` line per screenshot file: the digest is how a record names it. It reads only the bytes it hashes
//
// Run `npm run build` first: the scorer is loaded from this checkout's dist. Nothing here calls a model or opens a browser.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCORER = path.join(ROOT, 'packages/polaris-dossier/dist/first-screen-rating.js');
const DECODER = path.join(ROOT, 'packages/support/dist/decode-utf8.js');
const MAX_RECORD_BYTES = 4 * 1024 * 1024;

const usage = () => {
  process.stderr.write('usage: score_first_screen_ratings.mjs --score <record.json> | --digest <screenshot>...\n');
  process.exit(2);
};

async function main(argv) {
  const [mode, ...rest] = argv;
  if (mode === '--digest' && rest.length > 0) {
    for (const file of rest) process.stdout.write(`${createHash('sha256').update(fs.readFileSync(file)).digest('hex')}  ${path.basename(file)}\n`);
    return 0;
  }
  if (mode !== '--score' || rest.length !== 1) usage();
  if (!fs.existsSync(SCORER)) throw new Error(`${path.relative(ROOT, SCORER)} is missing: run \`npm run build\` first`);
  const { scoreRatings } = await import(pathToFileURL(SCORER).href);
  const { decodeUtf8 } = await import(pathToFileURL(DECODER).href);
  const bytes = fs.readFileSync(rest[0]);
  if (bytes.length > MAX_RECORD_BYTES) throw new Error(`the record is over ${MAX_RECORD_BYTES} bytes`);
  const score = scoreRatings(JSON.parse(decodeUtf8(bytes)));
  process.stdout.write(`${JSON.stringify(score, null, 2)}\n`);
  return score.state === 'refused' ? 1 : 0;
}

main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
  process.stderr.write(`score_first_screen_ratings: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
