#!/usr/bin/env node
// The Polaris benchmark scorer (pursuit 2026-11-21b R1 slice 3, syzygy-5dhm.83). The protocol and the win rule are
// docs/polaris-generation/BENCHMARK.md, frozen by the digest in docs/evidence/syzygy-5dhm-83/protocol-freeze.json; the record format and
// the rule are packages/polaris-dossier/src/benchmark-win-rule.ts.
//
//   node scripts/score_benchmark.mjs --score <record.json> [--check <verdict.json>]
//       check that BENCHMARK.md still has the frozen digest, apply the win rule to the record and print the verdict as JSON
//       (polaris-benchmark-verdict/1). With --check, compare it with a stored verdict instead and name the first difference.
//       Exit 0 when scored (and, with --check, equal), 1 when the record is refused, the protocol moved or the verdict differs,
//       2 on any other error.
//
// Run `npm run build` first: the rule is loaded from this checkout's dist. Nothing here calls a model.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULE = path.join(ROOT, 'packages/polaris-dossier/dist/benchmark-win-rule.js');
const PROTOCOL = path.join(ROOT, 'docs/polaris-generation/BENCHMARK.md');
const FREEZE = path.join(ROOT, 'docs/evidence/syzygy-5dhm-83/protocol-freeze.json');
const MAX_RECORD_BYTES = 1024 * 1024;

const usage = () => {
  process.stderr.write('usage: score_benchmark.mjs --score <record.json> [--check <verdict.json>]\n');
  process.exit(2);
};
const readJson = (file) => {
  const bytes = fs.readFileSync(file);
  if (bytes.length > MAX_RECORD_BYTES) throw new Error(`${file} is over ${MAX_RECORD_BYTES} bytes`);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
};

async function main(argv) {
  if (argv[0] !== '--score' || (argv.length !== 2 && !(argv.length === 4 && argv[2] === '--check'))) usage();
  if (!fs.existsSync(RULE)) throw new Error(`${path.relative(ROOT, RULE)} is missing: run \`npm run build\` first`);
  const frozen = readJson(FREEZE).protocol.sha256;
  const current = createHash('sha256').update(fs.readFileSync(PROTOCOL)).digest('hex');
  if (current !== frozen) {
    process.stdout.write(`${JSON.stringify({ refused: `BENCHMARK.md has SHA-256 ${current}, not the frozen ${frozen}: a changed protocol is a new version with a new freeze record` })}\n`);
    return 1;
  }
  const { scoreBenchmark } = await import(pathToFileURL(RULE).href);
  const result = scoreBenchmark(readJson(argv[1]), frozen);
  if (!result.ok) {
    process.stdout.write(`${JSON.stringify({ refusals: result.refusals }, null, 2)}\n`);
    return 1;
  }
  const text = `${JSON.stringify(result.verdict, null, 2)}\n`;
  if (argv.length === 2) {
    process.stdout.write(text);
    return 0;
  }
  const stored = fs.readFileSync(argv[3], 'utf8');
  if (stored === text) {
    process.stdout.write(`check: the verdict of ${path.basename(argv[1])} equals ${path.basename(argv[3])} (${result.verdict.verdict})\n`);
    return 0;
  }
  const a = stored.split('\n'), b = text.split('\n');
  const at = a.findIndex((line, index) => line !== b[index]);
  process.stdout.write(`check: differs at line ${at + 1}: stored ${JSON.stringify(a[at])}, recomputed ${JSON.stringify(b[at])}\n`);
  return 1;
}

main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
  process.stderr.write(`score_benchmark: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
