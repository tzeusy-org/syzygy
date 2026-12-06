// syzygy-5dhm.141: time every single-blob member of a render and of a check on Syzygy's own tree at a pinned commit, and digest each
// member so a before and an after run can be compared byte for byte. Render: manifest facts, test names, rough edges, docs and code,
// changelog timeline. Check: manifest facts, import facts, test names. Runs nothing, fetches nothing, prints no file body: timings,
// reader counts and sha256 digests only.
// Before this change render.ts has no `renderBodyMembers` and check.ts no `deriveCheckBodyFacts`; the script then reads as the code at
// that commit did (the check's three inline readers are mirrored here verbatim, one readBlobs([path]) call per file).
// Usage: npx tsx --conditions=source docs/evidence/syzygy-5dhm-141/body_reads_measure.mts <clone-path> <commit> <label> [runs]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as check from '../../../packages/polaris-dossier/src/check.ts';
import { openPinnedObjectReader, type PinnedObjectReader, type PinnedObjectReaderOptions } from '../../../packages/polaris-dossier/src/git-object-reader.ts';
import { IMPORT_BLOB_LIMIT, deriveImportFacts } from '../../../packages/polaris-dossier/src/import-facts.ts';
import { MANIFEST_BLOB_LIMIT, deriveManifestFacts } from '../../../packages/polaris-dossier/src/manifest-facts.ts';
import * as render from '../../../packages/polaris-dossier/src/render.ts';
import { buildDossierScreen } from '../../../packages/polaris-dossier/src/screen.ts';
import { deriveTestNames } from '../../../packages/polaris-dossier/src/test-names.ts';

const [clonePath, commit, label, runsArg] = process.argv.slice(2);
if (clonePath === undefined || commit === undefined || label === undefined) throw new Error('usage: body_reads_measure.mts <clone-path> <commit> <label> [runs]');
const runs = Number(runsArg ?? '3');
const policyPath = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json';
const load = buildDossierScreen(new Uint8Array(readFileSync(policyPath)), true, { repository: 'repository:syzygy-self', commit }, 'public');
if (!load.ok) throw new Error(load.why);
const screen = load.screen;
const consented = ['code-content', 'project-documentation'];
const sha = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

let readersOpened = 0, readBlobsCalls = 0, sessionsOpened = 0;
const openReader = (options: PinnedObjectReaderOptions): PinnedObjectReader => {
  readersOpened++;
  const inner = openPinnedObjectReader(options);
  return {
    ...inner,
    readBlobs: (paths) => { readBlobsCalls++; return inner.readBlobs(paths); },
    ...(inner.openBlobSession === undefined ? {} : { openBlobSession: () => { sessionsOpened++; return inner.openBlobSession!(); } }),
  };
};
const lister = openPinnedObjectReader({ gitDir: path.join(clonePath, '.git'), revision: commit });
const entries = await lister.listTree();
const deps = { openReader };
type Any = (...a: unknown[]) => Promise<Record<string, unknown>>;

async function renderMembers(): Promise<Record<string, unknown>> {
  const manifestFacts = await render.renderManifestFacts(clonePath!, commit!, deps, screen, consented, lister);
  const shared = (render as unknown as { renderBodyMembers?: Any }).renderBodyMembers;
  if (shared !== undefined) return { manifestFacts, ...(await shared(clonePath, commit, deps, screen, consented, lister)) };
  const testNames = await render.renderTestNames(clonePath!, commit!, deps, screen, consented, lister);
  const bodies = render.openBodyReads(clonePath!, commit!, deps);
  const roughEdges = await render.renderRoughEdges(clonePath!, commit!, deps, screen, consented, lister, bodies.read);
  const docsAndCode = await render.renderDocsAndCode(clonePath!, commit!, deps, screen, consented, lister, bodies.read);
  await bodies.close();
  const changelogTimeline = await render.renderChangelogTimeline(clonePath!, commit!, deps, screen, consented, lister);
  return { manifestFacts, testNames, roughEdges, docsAndCode, changelogTimeline };
}

async function checkMembers(): Promise<Record<string, unknown>> {
  const shared = (check as unknown as { deriveCheckBodyFacts?: Any }).deriveCheckBodyFacts;
  if (shared !== undefined) return shared({ clonePath, pinned: commit, openReader, entries, screen, consented });
  const at = (maxObjectBytes: number) => openReader({ gitDir: path.join(clonePath!, '.git'), revision: commit!, maxObjectBytes });
  const manifestReader = at(MANIFEST_BLOB_LIMIT);
  const manifestFacts = await deriveManifestFacts({ entries, screen, consented, read: async (p) => (await manifestReader.readBlobs([p]))[0]! });
  const importReader = at(IMPORT_BLOB_LIMIT);
  const importFacts = await deriveImportFacts({ entries, screen, consented, manifestFacts, read: async (p) => (await importReader.readBlobs([p]))[0]! });
  const testReader = at(MANIFEST_BLOB_LIMIT);
  const testNames = await deriveTestNames({ entries, screen, consented, read: async (p) => (await testReader.readBlobs([p]))[0]! });
  return { manifestFacts, importFacts, testNames };
}

async function measure(name: string, body: () => Promise<Record<string, unknown>>) {
  const samples = [];
  let digests: Record<string, string> | undefined;
  for (let i = 0; i < runs; i++) {
    readersOpened = 0; readBlobsCalls = 0; sessionsOpened = 0;
    const started = performance.now();
    const members = await body();
    const elapsedMs = Math.round(performance.now() - started);
    const d = Object.fromEntries(Object.entries(members).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sha(v)]));
    if (digests !== undefined && JSON.stringify(d) !== JSON.stringify(digests)) throw new Error(`${name}: the members differ between runs`);
    digests = d;
    samples.push({ elapsedMs, readersOpened, readBlobsCalls, sessionsOpened });
  }
  const ms = samples.map((s) => s.elapsedMs).sort((a, b) => a - b);
  return { digests, samples, medianMs: ms[Math.floor(ms.length / 2)] };
}

console.log(JSON.stringify({ label, subject: { tree: 'syzygy (this repository)', commit, policy: `${screen.policyId} ${screen.policyVersion}`, consented },
  render: await measure('render', renderMembers), check: await measure('check', checkMembers) }, null, 2));
