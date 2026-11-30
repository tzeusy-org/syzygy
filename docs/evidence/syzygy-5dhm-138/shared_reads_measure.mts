// syzygy-5dhm.138: time the rough-edges and docs-and-code members of a render on Syzygy's own tree at a pinned commit, through the
// render's own functions and the pinned object reader, and digest each member so a before and an after run can be compared byte for
// byte. Runs nothing, fetches nothing, prints no file body: only timings, object-store opens and sha256 digests of the members.
// Usage: npx tsx --conditions=source docs/evidence/syzygy-5dhm-138/shared_reads_measure.mts <clone-path> <commit> <label> [runs]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { openPinnedObjectReader, type PinnedObjectReaderOptions } from '../../../packages/polaris-dossier/src/git-object-reader.ts';
import * as render from '../../../packages/polaris-dossier/src/render.ts';
import { buildDossierScreen } from '../../../packages/polaris-dossier/src/screen.ts';

const [clonePath, commit, label, runsArg] = process.argv.slice(2);
if (clonePath === undefined || commit === undefined || label === undefined) throw new Error('usage: shared_reads_measure.mts <clone-path> <commit> <label> [runs]');
const runs = Number(runsArg ?? '3');
const policyPath = '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json';
const load = buildDossierScreen(new Uint8Array(readFileSync(policyPath)), true, { repository: 'repository:syzygy-self', commit }, 'public');
if (!load.ok) throw new Error(load.why);
const screen = load.screen;
const consented = ['code-content', 'project-documentation'];
const sha = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Count the readers opened and the reader calls made, without changing what they return.
let readersOpened = 0, readerCalls = 0;
const openReader = (options: PinnedObjectReaderOptions) => {
  readersOpened++;
  const inner = openPinnedObjectReader(options);
  return new Proxy(inner, {
    get(target, key, receiver) {
      const v = Reflect.get(target, key, receiver);
      return typeof v === 'function' ? (...args: unknown[]) => { readerCalls++; return (v as (...a: unknown[]) => unknown).apply(target, args); } : v;
    },
  });
};
const lister = openPinnedObjectReader({ gitDir: path.join(clonePath, '.git'), revision: commit });

const samples = [];
let digests: Record<string, string> | undefined;
for (let i = 0; i < runs; i++) {
  readersOpened = 0; readerCalls = 0;
  const started = performance.now();
  // Before syzygy-5dhm.138 render.ts has no `openBodyReads` and each member opens its own reader, reading one blob per `readBlobs` call;
  // after it, the render shares one body-read session between the two members, as `renderRun` does.
  const shared = (render as { openBodyReads?: typeof import('../../../packages/polaris-dossier/src/render.ts')['openBodyReads'] }).openBodyReads;
  const bodies = shared?.(clonePath, commit, { openReader });
  const both = { roughEdges: await render.renderRoughEdges(clonePath, commit, { openReader }, screen, consented, lister, bodies?.read),
    docsAndCode: await render.renderDocsAndCode(clonePath, commit, { openReader }, screen, consented, lister, bodies?.read) };
  await bodies?.close();
  const elapsedMs = Math.round(performance.now() - started);
  const d = { roughEdges: sha(both.roughEdges), docsAndCode: sha(both.docsAndCode) };
  if (digests !== undefined && JSON.stringify(d) !== JSON.stringify(digests)) throw new Error('the members differ between runs');
  digests = d;
  samples.push({ elapsedMs, readersOpened, readerCalls });
}
const ms = samples.map((s) => s.elapsedMs).sort((a, b) => a - b);
console.log(JSON.stringify({ label, subject: { tree: 'syzygy (this repository)', commit, policy: `${screen.policyId} ${screen.policyVersion}`, consented },
  digests, samples, medianMs: ms[Math.floor(ms.length / 2)] }, null, 2));
