#!/usr/bin/env node
// The Polaris benchmark scorer, protocol version 2 (syzygy-5dhm.143). The protocol is docs/polaris-generation/BENCHMARK-v2.md; it and
// every part it names are frozen by the digests in docs/evidence/syzygy-5dhm-143/protocol-freeze.json; the rule is
// packages/polaris-dossier/src/benchmark-win-rule-v2.ts.
//
//   node scripts/score_benchmark_v2.mjs --score <record.json> [--check <verdict.json>]
//       apply the win rule to one run's record and print its verdict (polaris-benchmark-verdict/2); with --check, compare instead
//   node scripts/score_benchmark_v2.mjs --subject <record.json> <record.json> [...] [--check <subject.json>]
//       score each run and print the subject's verdict, the weaker run's
//
// Before scoring, every frozen part is hashed again and compared with the freeze record; a moved part refuses the score (a changed
// protocol is a new version). Exit 0 when scored (and, with --check, equal), 1 when refused or different, 2 on any other error.
// Run `npm run build` first: the rule is loaded from this checkout's dist. Nothing here calls a model.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULE = path.join(ROOT, 'packages/polaris-dossier/dist/benchmark-win-rule-v2.js');
const FREEZE = path.join(ROOT, 'docs/evidence/syzygy-5dhm-143/protocol-freeze.json');
const MAX_RECORD_BYTES = 1024 * 1024;

const usage = () => {
  process.stderr.write('usage: score_benchmark_v2.mjs --score <record.json> [--check <verdict.json>] | --subject <record.json>... [--check <subject.json>]\n');
  process.exit(2);
};
const readJson = (file) => {
  const bytes = fs.readFileSync(file);
  if (bytes.length > MAX_RECORD_BYTES) throw new Error(`${file} is over ${MAX_RECORD_BYTES} bytes`);
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
};
const sha = (file) => createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');

function compare(text, storedFile, name) {
  const stored = fs.readFileSync(storedFile, 'utf8');
  if (stored === text) {
    process.stdout.write(`check: ${name} equals ${path.basename(storedFile)}\n`);
    return 0;
  }
  const a = stored.split('\n'), b = text.split('\n');
  const at = a.findIndex((line, index) => line !== b[index]);
  process.stdout.write(`check: differs at line ${at + 1}: stored ${JSON.stringify(a[at])}, recomputed ${JSON.stringify(b[at])}\n`);
  return 1;
}

async function main(argv) {
  const checkAt = argv.indexOf('--check');
  const check = checkAt === -1 ? null : argv[checkAt + 1];
  const args = checkAt === -1 ? argv : argv.slice(0, checkAt);
  if (checkAt !== -1 && (check === undefined || argv.length !== checkAt + 2)) usage();
  if (!((args[0] === '--score' && args.length === 2) || (args[0] === '--subject' && args.length >= 2))) usage();
  if (!fs.existsSync(RULE)) throw new Error(`${path.relative(ROOT, RULE)} is missing: run \`npm run build\` first`);
  const freeze = readJson(FREEZE);
  const moved = freeze.parts.filter((part) => sha(part.path) !== part.sha256).map((part) => part.path);
  if (moved.length > 0) {
    process.stdout.write(`${JSON.stringify({ refused: `frozen parts changed: ${moved.join(', ')}; a changed protocol is a new version with a new freeze record` })}\n`);
    return 1;
  }
  const protocol = freeze.parts.find((part) => part.role === 'protocol').sha256;
  const { scoreBenchmarkV2, subjectVerdict } = await import(pathToFileURL(RULE).href);
  const verdicts = [];
  for (const file of args.slice(1)) {
    const result = scoreBenchmarkV2(readJson(file), protocol);
    if (!result.ok) {
      process.stdout.write(`${JSON.stringify({ record: path.basename(file), refusals: result.refusals }, null, 2)}\n`);
      return 1;
    }
    verdicts.push(result.verdict);
  }
  let out;
  if (args[0] === '--score') out = verdicts[0];
  else {
    const subject = subjectVerdict(verdicts);
    if (!subject.ok) {
      process.stdout.write(`${JSON.stringify({ refusals: subject.refusals }, null, 2)}\n`);
      return 1;
    }
    out = { format: 'polaris-benchmark-subject/2', protocolSha256: protocol, runs: subject.runs, weaker: subject.weaker, verdict: subject.verdict.verdict, perRun: verdicts };
  }
  const text = `${JSON.stringify(out, null, 2)}\n`;
  if (check === null) {
    process.stdout.write(text);
    return 0;
  }
  return compare(text, check, args[0] === '--score' ? 'the verdict' : 'the subject verdict');
}

main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
  process.stderr.write(`score_benchmark_v2: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(2);
});
