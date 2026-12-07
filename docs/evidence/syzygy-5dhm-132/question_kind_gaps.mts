/**
 * syzygy-5dhm.132 part 2: rule `question-kind-coverage` version 1 over stored runs, read-only.
 *
 * For each run directory named, reads the newest draft revision (`drafts/rev-<n>.json`, the highest n) and the derived-structure record
 * the check of that revision kept (`derived/rev-<n>.json`), whose tree facts are the facts rule `top-level-unit` derived from the pinned
 * tree. Computes the coverage as check does: the draft as written for its sections' kinds, the draft with its system model expanded for
 * its citations (bases unresolved, as `expandModel` gives them with no derived maps). Reads nothing else and writes nothing but stdout.
 *
 * Usage: npx tsx --conditions=source docs/evidence/syzygy-5dhm-132/question_kind_gaps.mts <run-dir> [<run-dir> ...]
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { hasModelForm } from '../../../packages/polaris-dossier/src/draft-schema.js';
import { questionKindCoverage } from '../../../packages/polaris-dossier/src/question-kind-coverage.js';
import { expandModel } from '../../../packages/polaris-dossier/src/system-model.js';
import type { TreeFacts } from '../../../packages/polaris-dossier/src/derive.js';

const sha = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const newest = (dir: string): string => {
  const revs = readdirSync(dir).flatMap((name) => { const m = /^rev-(\d+)\.json$/u.exec(name); return m === null ? [] : [Number(m[1])]; });
  return `rev-${Math.max(...revs)}.json`;
};

const runs = process.argv.slice(2).map((runDir) => {
  const rev = newest(join(runDir, 'drafts'));
  const draftBytes = readFileSync(join(runDir, 'drafts', rev));
  const derivedBytes = readFileSync(join(runDir, 'derived', rev));
  const runBytes = readFileSync(join(runDir, 'run.json'));
  const run = JSON.parse(runBytes.toString('utf8')) as { subject: { repository: { url: string }; pinnedRevision: { commit: string } } };
  const doc = JSON.parse(draftBytes.toString('utf8')) as Record<string, unknown>;
  const derived = JSON.parse(derivedBytes.toString('utf8')) as TreeFacts & { state: string };
  const reading = hasModelForm(doc['schemaVersion']) ? { ...expandModel(doc).doc, schemaVersion: doc['schemaVersion'] } : doc;
  const coverage = questionKindCoverage(doc, reading, derived.state === 'derived' ? derived : undefined);
  return {
    run: basename(runDir), runRecordSha256: sha(runBytes), repository: run.subject.repository.url, pinnedRevision: run.subject.pinnedRevision.commit,
    draft: { revision: rev, schemaVersion: doc['schemaVersion'], sha256: sha(draftBytes) },
    derivedRecord: { revision: rev, sha256: sha(derivedBytes) },
    coverage,
  };
});

process.stdout.write(`${JSON.stringify({
  format: 'syzygy-5dhm-132/question-kind-gaps/1',
  subject: 'rule question-kind-coverage version 1 over the newest draft revision of each stored run, with its kept derived-structure record',
  basis: 'docs/evidence/syzygy-5dhm-132/question_kind_gaps.mts at the commit that adds it, run with npx tsx --conditions=source (tsx is fetched by npx, not a dependency of the repository); the run directories are those of ~/.local/state/syzygy-dossier',
  method: [
    'The newest draft revision of each run, which is not necessarily the last one check passed.',
    'The written form is the stored draft; the reading form is its system model expanded by expandModel with no resolved bases, where check expands it with the bases it resolved, so a citation only a resolved base supplies is not seen here.',
    'The tree facts are those the check of the same revision kept in derived/<revision>.json.',
  ],
  reading: 'Over these four runs the rule finds no gap for the whole repository or for src: one place of a kind anywhere answers it, so this presence floor does not by itself detect the pilot\'s 4 and 29 percent. Its gaps are in the major directories the reading content cites least (deps, tests and .github here).',
  runs,
}, null, 1)}\n`);
