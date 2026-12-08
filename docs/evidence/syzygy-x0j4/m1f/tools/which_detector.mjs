// Names, per withheld file, the detector ids of the declared policy that match it, and on which line numbers; never the text.
import { readFileSync } from 'node:fs';
const [root, subject, ...files] = process.argv.slice(2);
const { compileDetectors } = await import(`${root}/packages/three-surface-poc-core/dist/screening.js`);
const policy = JSON.parse(readFileSync(`${root}/.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json`, 'utf8'));
const sets = [['detectors', compileDetectors({ detectors: policy.detectors })]];
sets.push(['scopeDetectors', compileDetectors({ detectors: policy.publicSourceScope.scopeDetectors.detectors })]);
for (const file of files) {
  const text = readFileSync(`${subject}/${file}`, 'utf8');
  const lines = text.split('\n');
  const found = [];
  for (const [set, detectors] of sets) for (const d of detectors) {
    if (!d.matches(text)) continue;
    const at = lines.flatMap((line, i) => (d.matches(line) ? [i + 1] : []));
    found.push(`${set}:${d.id} lines ${at.length ? at.slice(0, 8).join(',') : '(spans lines)'}${at.length > 8 ? ` +${at.length - 8}` : ''}`);
  }
  console.log(`${file}: ${found.join('; ') || 'no detector matches the whole text'}`);
}
