// syzygy-5dhm.47: check that every pattern recognizer changelog-heading v1 runs is published verbatim in the proposed requirement.
// Usage: npx tsx --conditions=source docs/evidence/syzygy-5dhm-47/changelog_timeline_patterns_published.mts
// The heading grammar is published with its date forms written once as DATE, so it is checked in that form and the date forms alone.
import { readFileSync } from 'node:fs';
import { ATX, DATE_FORM, SETEXT_UNDERLINE, VERSION_HEADING } from '../../../packages/polaris-dossier/src/changelog-recognize.ts';

const spec = readFileSync('openspec/changes/dossier-changelog-timeline/proposed/polaris-generation/spec.md', 'utf8');
const grammar = VERSION_HEADING.source.replace(DATE_FORM, 'DATE');
if (grammar === VERSION_HEADING.source) throw new Error('the heading grammar does not hold the date forms');
const patterns = [['version heading (DATE written out once)', grammar], ['date forms', DATE_FORM], ['ATX heading', ATX.source], ['setext underline', SETEXT_UNDERLINE.source]] as const;
const results = patterns.map(([name, source]) => ({ name, source, published: spec.includes(`\`${source}\``) }));
console.log(JSON.stringify({ spec: 'openspec/changes/dossier-changelog-timeline/proposed/polaris-generation/spec.md', patterns: results.length, published: results.filter((r) => r.published).length, results }, null, 2));
if (results.some((r) => !r.published)) process.exit(1);
