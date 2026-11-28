// Before/after for syzygy-5dhm.47: what recognizer changelog-heading v1 reads from a pinned tree, under the committed declared-source
// policy 2.0.0 and a statement listing code content and project documentation. Before this change no derivation read a changelog heading
// and no page listed one; after it, the member below is what `syzygy dossier render` would derive for a dossier of that tree. Reads blobs
// through the pinned object reader only; runs nothing, fetches nothing. Headings are not printed: only counts, forms, versions per file,
// date spans and file dispositions.
// Usage: npx tsx --conditions=source docs/evidence/syzygy-5dhm-47/changelog_timeline_before_after.mts <git-dir> <commit> <label>
import { readFileSync } from 'node:fs';
import { deriveChangelogTimeline } from '../../../packages/polaris-dossier/src/changelog-timeline.ts';
import { openPinnedObjectReader } from '../../../packages/polaris-dossier/src/git-object-reader.ts';
import { MANIFEST_BLOB_LIMIT } from '../../../packages/polaris-dossier/src/manifest-facts.ts';
import { buildDossierScreen } from '../../../packages/polaris-dossier/src/screen.ts';

const [gitDir, commit, label] = process.argv.slice(2);
if (gitDir === undefined || commit === undefined || label === undefined) throw new Error('usage: changelog_timeline_before_after.mts <git-dir> <commit> <label>');
const policyPath = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json';
const load = buildDossierScreen(new Uint8Array(readFileSync(policyPath)), true, { repository: 'repository:before-after', commit }, 'public');
if (!load.ok) throw new Error(load.why);
const consented = ['code-content', 'project-documentation'];
const lister = openPinnedObjectReader({ gitDir, revision: commit });
const reader = openPinnedObjectReader({ gitDir, revision: commit, maxObjectBytes: MANIFEST_BLOB_LIMIT });
const entries = await lister.listTree();
const started = performance.now();
const member = await deriveChangelogTimeline({ entries, screen: load.screen, consented, read: async (p) => (await reader.readBlobs([p]))[0]! });
const elapsedMs = Math.round(performance.now() - started);
if (member.state !== 'derived') throw new Error(member.why);
const r = member.recognizer;
const reasons: Record<string, number> = {};
for (const f of r.files) if (f.epistemic === 'unknown') reasons[f.unknownReason!] = (reasons[f.unknownReason!] ?? 0) + 1;
const forms: Record<string, number> = {};
for (const f of r.files) forms[f.form] = (forms[f.form] ?? 0) + 1;
console.log(JSON.stringify({
  subject: { tree: label, commit, treeEntries: entries.length, policy: `${load.screen.policyId} ${load.screen.policyVersion}`, policySha256: load.screen.policySha256, consented },
  before: { entriesRead: 0, pagesListingEntries: 0, basis: 'no rule before REQ-polaris-generation-034 version 2.47 read a changelog heading' },
  after: {
    format: member.format,
    recognizer: { rule: r.rule, ruleVersion: r.ruleVersion, label: r.label, candidates: r.candidates, secretPathsLeftOut: r.secretPathsLeftOut, setApart: r.setApart, observed: r.observed, unknown: r.unknown, valuesLeftOut: r.valuesLeftOut, entries: r.entries, filesNotListed: r.filesNotListed },
    filesByForm: forms,
    unknownFilesListedByReason: reasons,
    timelines: member.timelines.map((t) => ({ path: t.path, form: t.form, entries: t.entries, dated: t.dated, earliest: t.earliest, latest: t.latest, listed: t.listed.length, entriesNotListed: t.entriesNotListed })),
    deriveElapsedMs: elapsedMs,
  },
}, null, 2));
