#!/usr/bin/env node
// The live scorecard (pursuit 2026-11-21 Q13 slice 3, syzygy-3efd.57): numbers for finished Polaris dossier runs of the live corpus,
// scored against frozen per-shape questions. A local tool, not a specification; a score is advice, never a readiness input, verdict or
// gate. The rules are packages/polaris-dossier/src/live-scorecard.ts.
//
// The default questions file is instrument version 2, scripts/dossier_live_scorecard-v2.json (syzygy-9xau): it admits the declared-source
// policies 2.0.0, 3.0.0, 5.0.0 and 6.0.0 and prints figures per policy (polaris-live-scorecard/2), never pooled across policies. Version 1,
// scripts/dossier_live_scorecard.json, stays frozen and readable with --questions: it admits 2.0.0 to 4.0.0 and pools them
// (polaris-live-scorecard/1). A grade record names the SHA-256 of the one instrument it was written against.
//
//   node scripts/dossier_live_scorecard.mjs --check [--questions <file>]
//       check the questions file and print its version, whether it scores per policy, its SHA-256 (what a grade record must name), the
//       admitted policy versions, the number of corpus entries, the kinds and the number of questions per shape. Exit 0 when valid, 1 when not
//   node scripts/dossier_live_scorecard.mjs --score [--questions <file>] --record <run dir>/record.json ... [--grade <grade.json> ...]
//       print the scorecard as JSON (polaris-live-scorecard/2 under the default version 2, polaris-live-scorecard/1 under version 1).
//       Exit 0 when scored, 1 when an input is refused (fixed reasons with the input's position are printed, never an input's text or path)
//
// Any other fault exits 2. It reads only the files named: the questions file, the closed Execution Record of each finished run, and
// grade records. It starts no run, asks for no consent and writes nothing. Every one of those paths passes one guard before it is
// opened: no `..` segment, and no run-*.agents or run-*.sessions component as written or in its directory's real path. The output holds
// identifiers, counts and shares only: never draft text, question text or quoted source. Only the owner starts a dossier run.
// Run `npm run build` first: the rules are loaded from this checkout's dist.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_QUESTIONS = path.join(ROOT, 'scripts/dossier_live_scorecard-v2.json');
const DIST = path.join(ROOT, 'packages/polaris-dossier/dist');
const USAGE = 'usage: dossier_live_scorecard.mjs --check [--questions <file>] | --score [--questions <file>] --record <record.json>... [--grade <grade.json>...]';

function parse(argv) {
  const [mode, ...rest] = argv;
  if (mode !== '--check' && mode !== '--score') throw new Error(USAGE);
  const options = { mode, questions: DEFAULT_QUESTIONS, records: [], grades: [] };
  for (let i = 0; i < rest.length; i += 2) {
    const [flag, value] = [rest[i], rest[i + 1]];
    if (value === undefined || value.startsWith('--')) throw new Error(USAGE);
    if (flag === '--questions') options.questions = value;
    else if (flag === '--record' && mode === '--score') options.records.push(value);
    else if (flag === '--grade' && mode === '--score') options.grades.push(value);
    else throw new Error(USAGE);
  }
  if (mode === '--score' && options.records.length === 0) throw new Error(USAGE);
  return options;
}

async function main(argv) {
  const options = parse(argv);
  if (!fs.existsSync(path.join(DIST, 'live-scorecard-read.js'))) throw new Error('packages/polaris-dossier/dist is missing: run `npm run build` first');
  const { scoreFiles, readQuestionsFile } = await import(pathToFileURL(path.join(DIST, 'live-scorecard-read.js')).href);
  if (options.mode === '--check') {
    const read = readQuestionsFile(options.questions);
    if (!read.ok) { process.stdout.write(`${JSON.stringify({ valid: false, refusals: read.refusals }, null, 2)}\n`); return 1; }
    const q = read.questions;
    process.stdout.write(`${JSON.stringify({
      valid: true, version: q.version, partitionedByPolicy: q.partitioned, sha256: q.sha256,
      admitted: q.admitted.map((policy) => policy.policyVersion), entries: q.corpus.length, kinds: q.kinds,
      questionsPerShape: Object.fromEntries([...q.shapes].map(([shape, list]) => [shape, list.length])),
    }, null, 2)}\n`);
    return 0;
  }
  const result = scoreFiles(options.questions, options.records, options.grades);
  process.stdout.write(`${JSON.stringify(result.ok ? result.scorecard : { refused: true, refusals: result.refusals }, null, 2)}\n`);
  return result.ok ? 0 : 1;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
  process.stderr.write(`dossier_live_scorecard: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 2;
});
