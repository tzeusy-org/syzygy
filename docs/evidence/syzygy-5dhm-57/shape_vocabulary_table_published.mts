// syzygy-5dhm.57: check that the shape table the renderer draws from is published row for row in the proposed requirement.
// Usage: npx tsx --conditions=source docs/evidence/syzygy-5dhm-57/shape_vocabulary_table_published.mts
// Each row of `dossier-element-shapes.ts` (type, shape name, legend words) must appear in the requirement as `type` ... (`shape`, legended `words`),
// in the table's order, and the requirement must publish no other row of that form.
import { readFileSync } from 'node:fs';
import { ELEMENT_SHAPES, SHAPES, SHAPE_WORDS } from '../../../apps/three-surface-poc/src/polaris-generation/dossier-element-shapes.ts';

const path = 'openspec/changes/dossier-shape-vocabulary/proposed/polaris-generation/spec.md';
const spec = readFileSync(path, 'utf8');
const published = [...spec.matchAll(/`([a-z]+)` [^`]*? \(`([a-z-]+)`, legended `([^`]+)`\)/gu)].map(match => [match[1], match[2], match[3]]);
const code = Object.entries(ELEMENT_SHAPES).map(([type, shape]) => [type, shape, SHAPE_WORDS[shape]]);
const legendOrder = SHAPES.filter(shape => Object.values(ELEMENT_SHAPES).includes(shape));
const result = {
  spec: path, rowsInCode: code.length, rowsPublished: published.length,
  sameRows: JSON.stringify(published) === JSON.stringify(code),
  legendOrderIsTypeOrder: JSON.stringify(legendOrder) === JSON.stringify(code.map(([, shape]) => shape)),
};
console.log(JSON.stringify(result, null, 2));
if (!result.sameRows || !result.legendOrderIsTypeOrder) process.exit(1);
