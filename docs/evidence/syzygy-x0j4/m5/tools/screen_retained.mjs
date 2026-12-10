#!/usr/bin/env node
// Scans every file under a directory (path and UTF-8 body) with all 8 declared secret detectors
// from .syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json
// through apps/syzygy/dist/explain/screening-policy.js.
//
// Usage: node screen_retained.mjs <directory> [--json <out.json>]
import { readdir, readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('../../../../..', import.meta.url)));
const { loadDeclaredPolicy } = await import(path.join(root, 'apps/syzygy/dist/explain/screening-policy.js'));

const args = process.argv.slice(2);
const targetDir = args[0];
if (!targetDir) {
  process.stderr.write('usage: screen_retained.mjs <directory> [--json <out.json>]\n');
  process.exit(2);
}
const jsonIndex = args.indexOf('--json');
const jsonOut = jsonIndex >= 0 ? args[jsonIndex + 1] : undefined;

const loaded = await loadDeclaredPolicy();
if ('unreadable' in loaded || !loaded.policy) {
  process.stderr.write(`cannot load declared policy: ${'unreadable' in loaded ? loaded.unreadable : 'missing policy'}\n`);
  process.exit(2);
}
const { identity, detectors } = loaded.policy;

const entries = (await readdir(targetDir, { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile())
  .map((e) => path.join(e.parentPath, e.name))
  .sort();

const decoder = new TextDecoder('utf-8', { fatal: true });
const hits = [];
let filesScanned = 0;

for (const file of entries) {
  filesScanned += 1;
  const rel = path.relative(targetDir, file).split(path.sep).join('/');
  const bytes = await readFile(file);
  let text;
  try {
    text = decoder.decode(bytes);
  } catch {
    hits.push({ file: rel, where: 'body', detector: 'non-utf8' });
    continue;
  }
  for (const detector of detectors) {
    if (detector.matches(rel)) hits.push({ file: rel, where: 'path', detector: detector.id });
    if (detector.matches(text)) hits.push({ file: rel, where: 'body', detector: detector.id });
  }
}

const report = {
  policyIdentity: identity,
  detectorCount: detectors.length,
  detectorIds: detectors.map((d) => d.id),
  filesScanned,
  hitCount: hits.length,
  hits,
};

if (jsonOut) {
  await writeFile(jsonOut, JSON.stringify(report, null, 1) + '\n');
}
process.stdout.write(JSON.stringify(report, null, 2) + '\n');
if (hits.length > 0) process.exit(1);
