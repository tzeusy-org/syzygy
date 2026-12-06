#!/usr/bin/env node
// Rule-6 mutation run for syzygy-5dhm.57 (REQ-polaris-generation-034 version 2.103, the shape vocabulary; first run at 2.64, second at 2.81).
// Usage: node docs/evidence/syzygy-5dhm-57/shape_vocabulary_mutation.mjs <out.json>
// Applies each mutant (an exact, unique old -> new fragment) to a clean tree, runs the shape tests (the unit file and the system-model
// render tests named by -t), records the failed-test count read from vitest's output, and restores the file byte for byte. Refuses to
// start on a dirty source or test file. Layers: `table` (the shapes, words and geometry), `legend`, and `wiring` (each emitter and the
// renderer's call sites).
import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';

const DIR = 'apps/three-surface-poc/src/polaris-generation';
const SHAPES = `${DIR}/dossier-element-shapes.ts`;
const LAYOUT = `${DIR}/diagram-layout.ts`;
const SITE = `${DIR}/dossier-site.ts`;
const UNIT = [`${DIR}/dossier-element-shapes.test.ts`, 'packages/polaris-dossier/src/system-model.test.ts', 'packages/polaris-dossier/src/render.test.ts', '-t', 'shape|migrates a v10|keeps check and every figure'];
const TEST_FILES = UNIT.slice(0, 3);
const BROWSER = UNIT;

// [id, layer, file, old, new]
const MUTANTS = [
  ['store-is-box', 'table', SHAPES, "  store: 'cylinder',\n", "  store: 'box',\n"],
  ['external-is-pill', 'table', SHAPES, "  external: 'frame',\n", "  external: 'pill',\n"],
  ['person-is-hexagon', 'table', SHAPES, "  person: 'shouldered',\n", "  person: 'hexagon',\n"],
  ['store-words-wrong', 'table', SHAPES, "  cylinder: 'Cylinder: a store',\n", "  cylinder: 'Cylinder: a service',\n"],
  ['box-radius-changed', 'table', SHAPES, 'width="${width}" height="${height}" rx="6"/>`;', 'width="${width}" height="${height}" rx="5"/>`;'],
  ['hexagon-inset-14', 'table', SHAPES, 'const c = Math.min(8, width / 6, height / 2);', 'const c = Math.min(14, width / 6, height / 2);'],
  ['frame-gap-3', 'table', SHAPES, 'const FRAME_GAP = 5;', 'const FRAME_GAP = 3;'],
  ['cylinder-top-overshoots', 'table', SHAPES, '${arc(1, middle, y)} ${arc(1, right, y + r)}', '${arc(1, middle, y - 2)} ${arc(1, right, y + r)}'],
  ['legend-for-box-alone', 'legend', SHAPES, "if (shapes.every(shape => shape === 'box')) return '';", "if (shapes.length === 0) return '';"],
  ['legend-in-drawn-order', 'legend', SHAPES, 'const shapes = shapesDrawn(drawn);', 'const shapes = [...new Set(drawn.filter((shape): shape is ShapeName => shape !== undefined))];'],
  ['legend-always-box', 'legend', SHAPES, 'SHAPES.filter(shape => drawn.includes(shape))', "SHAPES.filter(shape => shape === 'box' || drawn.includes(shape))"],
  ['frame-dash-literal', 'legend', SHAPES, 'stroke-dasharray:${tokens.line.svgFrameDash}', 'stroke-dasharray:6 4'],
  ['containment-hide-rule-dropped', 'legend', SHAPES, "  + tokens.containmentFormWidths.map(w => `@container (width < ${w}px){.figure-forms[data-figure-width=\"${w}\"]>.shape-legend{display:none}}`).join('')", "  + ''"],
  ['graph-emitter-unshaped', 'wiring', LAYOUT, '? shapeOutline(decoration?.shape, at.x, at.y, nodeWidth, NODE_HEIGHT)', '? shapeOutline(undefined, at.x, at.y, nodeWidth, NODE_HEIGHT)'],
  ['hero-takes-typed-shape', 'wiring', LAYOUT, ': sketchOutline(at.x, at.y, nodeWidth, NODE_HEIGHT);', ": shapeOutline('cylinder', at.x, at.y, nodeWidth, NODE_HEIGHT);"],
  ['containment-emitter-unshaped', 'wiring', LAYOUT, '${shapeOutline(decoration?.shape, at.x, at.y, at.width, at.height)}', '${shapeOutline(undefined, at.x, at.y, at.width, at.height)}'],
  ['figure-box-off-table', 'wiring', LAYOUT, '${shapeOutline(undefined, at.x, at.y, FIGURE_COLUMN, FIGURE_BOX)}', '<rect x="${num(at.x)}" y="${num(at.y)}" width="${FIGURE_COLUMN}" height="${FIGURE_BOX}" rx="9"/>'],
  ['site-graph-untyped', 'wiring', SITE, 'const shapeById = new Map(d.nodes.map(n => [n.id, isBase(n.id) ? undefined : shapeOfType(typeOf.get(n.id))]));', 'const shapeById = new Map(d.nodes.map(n => [n.id, isBase(n.id) ? undefined : shapeOfType(undefined)]));'],
  ['site-containment-untyped', 'wiring', SITE, 'const shapeById = new Map(preorder.map(({ group }) => [group.id, isBase(group.id) ? undefined : shapeOfType(typeOf.get(group.id))]));', 'const shapeById = new Map(preorder.map(({ group }) => [group.id, isBase(group.id) ? undefined : shapeOfType(undefined)]));'],
  ['site-graph-legend-dropped', 'wiring', SITE, "${walked?.list ?? ''}${shapes}${legend}", "${walked?.list ?? ''}${legend}"],
  ['site-containment-legend-after-forms', 'wiring', SITE, '<div class="diagram-scroll figure-drawing">${drawing}</div>${shapes}<ul class="figure-outline">', '<div class="diagram-scroll figure-drawing">${drawing}</div><ul class="figure-outline">${shapes}'],
  ['site-shape-css-dropped', 'wiring', SITE, "${shapePages.has(path) ? SHAPE_CSS : ''}", ''],
  ['site-shape-css-everywhere', 'wiring', SITE, "${shapePages.has(path) ? SHAPE_CSS : ''}", '${SHAPE_CSS}'],
];

const out = process.argv[2];
if (!out) throw new Error('usage: shape_vocabulary_mutation.mjs <out.json>');
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const files = [...new Set(MUTANTS.map((m) => m[2]))];
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...files, ...TEST_FILES], { encoding: 'utf8' });
if (dirty !== '') throw new Error(`refusing: source or test files differ from HEAD:\n${dirty}`);

const run = (args) => {
  const result = spawnSync('npx', ['vitest', 'run', ...args], { encoding: 'utf8', env: process.env, maxBuffer: 64 * 1024 * 1024 });
  const text = `${result.stdout}\n${result.stderr}`.replace(/\u001b\[[0-9;]*m/gu, '');
  const failed = Number(/Tests\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  const passed = Number(/(\d+) passed/u.exec(/Tests\s+[^\n]*/u.exec(text)?.[0] ?? '')?.[1] ?? 0);
  const fileFailures = Number(/Test Files\s+(\d+) failed/u.exec(text)?.[1] ?? 0);
  return { exit: result.status, failed, passed, fileFailures };
};
const argsOf = (tier) => (tier === 'browser' ? BROWSER : UNIT);

const baseline = { unit: run(UNIT) };
for (const b of Object.values(baseline)) if (b.exit !== 0 || b.failed !== 0 || b.passed === 0) throw new Error(`baseline not green: ${JSON.stringify(baseline)}`);
const results = [];
for (const [id, layer, file, oldText, newText, tier] of MUTANTS) {
  const original = fs.readFileSync(file, 'utf8');
  const occurrences = original.split(oldText).length - 1;
  if (occurrences !== 1) { results.push({ id, layer, file, old: oldText, new: newText, outcome: 'not-applied', occurrences }); console.log(id, 'not-applied', occurrences); continue; }
  fs.writeFileSync(file, original.replace(oldText, () => newText));
  try {
    const outcome = run(argsOf(tier));
    results.push({ id, layer, file, old: oldText, new: newText, tests: tier ?? 'unit', outcome: outcome.exit !== 0 && (outcome.failed > 0 || outcome.fileFailures > 0) ? 'killed' : 'survived', ...outcome });
  } finally {
    fs.writeFileSync(file, original);
  }
  console.log(id, results.at(-1).outcome);
}
const after = { unit: run(UNIT) };
const record = {
  subject: 'REQ-polaris-generation-034 version 2.103 shape vocabulary (syzygy-5dhm.57)',
  rule: 'AGENTS.md verification rule 6',
  commit,
  files,
  tests: { unit: UNIT },
  command: { unit: `npx vitest run ${UNIT.join(' ')}` },
  baseline,
  restored: after,
  mutants: results.length,
  killed: results.filter((r) => r.outcome === 'killed').length,
  survived: results.filter((r) => r.outcome === 'survived').map((r) => r.id),
  notApplied: results.filter((r) => r.outcome === 'not-applied').map((r) => r.id),
  byLayer: Object.fromEntries([...new Set(results.map((r) => r.layer))].map((layer) => [layer, { mutants: results.filter((r) => r.layer === layer).length, killed: results.filter((r) => r.layer === layer && r.outcome === 'killed').length }])),
  results,
};
fs.writeFileSync(out, `${JSON.stringify(record, null, 2)}\n`);
console.log(JSON.stringify({ mutants: record.mutants, killed: record.killed, survived: record.survived, notApplied: record.notApplied }));
