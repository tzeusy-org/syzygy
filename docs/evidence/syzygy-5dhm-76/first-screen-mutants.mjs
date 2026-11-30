#!/usr/bin/env node
// Rule-6 mutants for the first-screen rating scorer (syzygy-5dhm.76). Each mutant replaces one fragment of
// packages/polaris-dossier/src/first-screen-rating.ts, runs its unit test file, and restores the source.
//   node docs/evidence/syzygy-5dhm-76/first-screen-mutants.mjs <out.json>
// Run it from a clean worktree at the commit it records; it rewrites the source in place while it runs.
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const SOURCE = path.join(ROOT, 'packages/polaris-dossier/src/first-screen-rating.ts');
const TEST = 'packages/polaris-dossier/src/first-screen-rating.test.ts';
const MUTANTS = [
  ['unknown-record', "return record.responses.length === 0", 'return false'],
  ['unknown-group', "if (responses.length === 0) return { state: 'unknown'", "if (false) return { state: 'unknown'"],
  ['unknown-recall', 'const recall: RecallSummary | Unknown = recalls.length === 0', 'const recall: RecallSummary | Unknown = false'],
  ['epistemic-label', "epistemic: reader === 'model' ? 'Inferred' : 'Observed'", "epistemic: 'Observed'"],
  ['readers-pooled', "model: groupScore('model', mine.filter((response) => response.session.reader === 'model'), key)", "model: groupScore('model', mine, key)"],
  ['calibrated-either-check', "response.calibration.ownerSpecimen !== 'not-run' && response.calibration.humanPanel", "response.calibration.ownerSpecimen !== 'not-run' || response.calibration.humanPanel"],
  ['check-counts', "disagrees: responses.filter((response) => response.calibration[check] === 'disagrees').length", "disagrees: responses.filter((response) => response.calibration[check] === 'agrees').length"],
  ['fresh-session', "if (sessions.has(session['id']))", 'if (false)'],
  ['model-names-model', "if (session['reader'] === 'model' ? !isText(session['model']) : session['model'] !== null)", 'if (false)'],
  ['digest-only', 'const SHA256 = /^[0-9a-f]{64}$/u;', 'const SHA256 = /^.+$/u;'],
  ['digest-once', 'if (digests.has(digest))', 'if (false)'],
  ['subject-closed', "keysAre(subject, ['id', 'arm', 'firstScreen', 'fullPage', 'answerKey', 'tokenSet', 'mechanismVersion'])", 'true'],
  ['scale-top', 'score > SCALE_MAX)', 'score > SCALE_MAX + 1)'],
  ['scale-integer', '!Number.isInteger(score)', 'false'],
  ['reason-one-line', '/[\\r\\n]/u.test(reason)', 'false'],
  ['reason-length', 'reason.length > REASON_MAX', 'false'],
  ['human-ten-seconds', "exposure['milliseconds'] !== HUMAN_EXPOSURE_MS", 'false'],
  ['model-single-view', "exposure['kind'] !== 'single-view'", 'false'],
  ['term-every-word', 'termWords.every((word) => answer.has(word))', 'termWords.some((word) => answer.has(word))'],
  ['pole-alias', '[pole.name, ...pole.aliases].some', '[pole.name].some'],
  ['pole-per-part', 'key.poles.filter((pole) => parts.some((part) => poleIn(pole, part)))', 'key.poles.filter((pole) => poleIn(pole, new Set(parts.flatMap((part) => [...part]))))'],
  ['term-has-word', 'value.every((term) => words(term).size > 0)', 'true'],
  ['pole-distinct', 'if (names.has(name))', 'if (false)'],
  ['median-even', '(sorted[middle - 1]! + sorted[middle]!) / 2', 'sorted[middle]!'],
  ['parts-on-key-null', 'withParts.length === 0 ? null', 'withParts.length === 0 ? 0'],
  ['words-fold-case', ".normalize('NFKC').toLowerCase()", ".normalize('NFKC')"],
];

const original = fs.readFileSync(SOURCE, 'utf8');
const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
const results = [];
try {
  for (const [id, oldFragment, newFragment] of MUTANTS) {
    const count = original.split(oldFragment).length - 1;
    if (count !== 1) { results.push({ id, old: oldFragment, new: newFragment, outcome: `not-applied (${count} matches)` }); continue; }
    fs.writeFileSync(SOURCE, original.replace(oldFragment, newFragment));
    const run = spawnSync('npx', ['vitest', 'run', TEST], { cwd: ROOT, encoding: 'utf8' });
    results.push({ id, old: oldFragment, new: newFragment, outcome: run.status === 0 ? 'survived' : 'killed' });
    process.stdout.write(`${id}: ${results.at(-1).outcome}\n`);
  }
} finally {
  fs.writeFileSync(SOURCE, original);
}
const record = {
  subject: 'packages/polaris-dossier/src/first-screen-rating.ts',
  subjectSha256: (await import('node:crypto')).createHash('sha256').update(original).digest('hex'),
  commit: head, test: TEST, mutants: results.length,
  killed: results.filter((r) => r.outcome === 'killed').length,
  survived: results.filter((r) => r.outcome === 'survived').map((r) => r.id),
  results,
};
fs.writeFileSync(process.argv[2], `${JSON.stringify(record, null, 2)}\n`);
