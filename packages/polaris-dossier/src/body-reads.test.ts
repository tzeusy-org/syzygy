import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { tempDir } from '@syzygy/test-kit';
import { beforeAll, describe, expect, it } from 'vitest';
import { GitObjectReadRefusal, openPinnedObjectReader, type PinnedObjectReader, type PinnedObjectReaderOptions } from './git-object-reader.js';
import { MANIFEST_BLOB_LIMIT } from './manifest-facts.js';
import { deriveCheckBodyFacts } from './check.js';
import { IMPORT_BLOB_LIMIT, deriveImportFacts } from './import-facts.js';
import { deriveManifestFacts } from './manifest-facts.js';
import { openBodyReads, renderBodyMembers, renderChangelogTimeline, renderDocsAndCode, renderManifestFacts, renderRoughEdges, renderTestNames } from './render.js';
import { deriveTestNames } from './test-names.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

// syzygy-5dhm.138: the rough-edges and docs-and-code members read their bodies through one blob session of one bounded reader, which
// opens the object store once for every read instead of once per read. Fixture clones are built with the git CLI; the reader spawns
// nothing. Planted secret values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICY_V2 = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const SECRET_VALUE = ['gh', 'p_', 'Q7'.repeat(18)].join('');
const BOTH = ['code-content', 'project-documentation'];
const env = {
  ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', HOME: '/nonexistent',
  GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  GIT_AUTHOR_DATE: '2026-11-29T00:00:00Z', GIT_COMMITTER_DATE: '2026-11-29T00:00:00Z',
};
const git = (cwd: string, args: readonly string[]): string =>
  execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// Twelve code files, two documents naming them, one document whose body carries a secret, a test file, a manifest and a changelog.
const FILES: Record<string, string> = {
  'README.md': 'See `src/f0.ts`, `src/f5.ts` and [the guide](docs/guide.md).\nCall `fn3()`.\n',
  'docs/guide.md': 'Back to [the readme](../README.md); `src/gone.ts` is gone.\n',
  'docs/keys.md': `The deploy token is ${SECRET_VALUE} for now.\n`,
  'src/f0.test.ts': "import { it } from 'vitest';\nit('adds one to one', () => {});\nit('keeps zero', () => {});\n",
  'package.json': '{ "name": "fixture", "version": "1.0.0", "dependencies": { "left-pad": "1.3.0" } }\n',
  'CHANGELOG.md': '# Changelog\n\n## 1.1.0\n\n- Faster.\n\n## 1.0.0\n\n- First.\n',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`src/f${i}.ts`, `// TODO: tidy file ${i}\nexport function fn${i}() { return ${i}; }\n`])),
};

let T = '', LOOSE = '', PACKED = '', HEAD = '', V2: DossierScreen;
beforeAll(() => {
  T = tempDir('body-reads-');
  LOOSE = path.join(T, 'loose');
  mkdirSync(LOOSE);
  git(LOOSE, ['init', '-q', '-b', 'main']);
  git(LOOSE, ['config', 'gc.auto', '0']);
  for (const [p, body] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(LOOSE, p)), { recursive: true });
    writeFileSync(path.join(LOOSE, p), body);
  }
  git(LOOSE, ['add', '-A']);
  git(LOOSE, ['commit', '-q', '-m', 'one']);
  HEAD = git(LOOSE, ['rev-parse', 'HEAD']);
  PACKED = path.join(T, 'packed');
  cpSync(LOOSE, PACKED, { recursive: true, verbatimSymlinks: true });
  git(PACKED, ['repack', '-q', '-a', '-d']);
  git(PACKED, ['prune-packed']);
  const load = buildDossierScreen(POLICY_V2, true, { repository: 'repository:o-r', commit: HEAD }, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

/** The real reader, wrapped to count what is opened and called on it. */
function counted() {
  const tally = { readers: 0, readBlobs: 0, sessions: 0, sessionReads: 0, closed: 0 };
  const bounds: (number | undefined)[] = [];
  const readAt = new Map<number | undefined, string[]>();
  const openReader = (options: PinnedObjectReaderOptions): PinnedObjectReader => {
    tally.readers += 1;
    bounds.push(options.maxObjectBytes);
    const inner = openPinnedObjectReader(options);
    return {
      ...inner,
      readBlobs: (paths) => { tally.readBlobs += 1; return inner.readBlobs(paths); },
      openBlobSession: () => {
        tally.sessions += 1;
        const session = inner.openBlobSession!();
        return {
          readBlob: (p) => { tally.sessionReads += 1; readAt.set(options.maxObjectBytes, [...(readAt.get(options.maxObjectBytes) ?? []), p]); return session.readBlob(p); },
          close: () => { tally.closed += 1; return session.close(); },
        };
      },
    };
  };
  return { tally, bounds, readAt, openReader };
}
/** The same reader without a blob session: every read is its own `readBlobs([path])` call, as before syzygy-5dhm.138. */
const sessionless = (options: PinnedObjectReaderOptions): PinnedObjectReader => {
  const { openBlobSession: _dropped, ...rest } = openPinnedObjectReader(options);
  return rest;
};
const lister = (repo: string) => openPinnedObjectReader({ gitDir: path.join(repo, '.git'), revision: HEAD });
async function refusal(p: Promise<unknown>): Promise<string> {
  try { await p; } catch (e) { if (e instanceof GitObjectReadRefusal) return e.reason; throw e; }
  throw new Error('expected a refusal, got a result');
}

describe('one blob session serves every body read of both members', () => {
  it('one reader and one session serve N blob reads, with no readBlobs call', async () => {
    const { tally, openReader } = counted();
    const bodies = openBodyReads(PACKED, HEAD, { openReader });
    const paths = Object.keys(FILES);
    for (const p of paths) await bodies.read(p);
    await bodies.close();
    expect(tally).toEqual({ readers: 1, readBlobs: 0, sessions: 1, sessionReads: paths.length, closed: 1 });
  });

  it('each blob is the bytes, identifier and mode that readBlobs([path]) returns, from loose objects and from a pack', async () => {
    for (const repo of [LOOSE, PACKED]) {
      const bodies = openBodyReads(repo, HEAD, {});
      const fresh = openPinnedObjectReader({ gitDir: path.join(repo, '.git'), revision: HEAD, maxObjectBytes: MANIFEST_BLOB_LIMIT });
      for (const p of Object.keys(FILES)) {
        const viaSession = await bodies.read(p);
        const [viaCall] = await fresh.readBlobs([p]);
        expect(viaSession).toEqual(viaCall);
        expect(Buffer.from(viaSession.bytes).toString('utf8')).toBe(FILES[p]);
      }
      await bodies.close();
    }
  });

  it('both members, read through one shared session, equal the members each reads alone, call by call', async () => {
    const { tally, openReader } = counted();
    const bodies = openBodyReads(PACKED, HEAD, { openReader });
    const shared = {
      roughEdges: await renderRoughEdges(PACKED, HEAD, { openReader }, V2, BOTH, lister(PACKED), bodies.read),
      docsAndCode: await renderDocsAndCode(PACKED, HEAD, { openReader }, V2, BOTH, lister(PACKED), bodies.read),
    };
    await bodies.close();
    const alone = {
      roughEdges: await renderRoughEdges(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED)),
      docsAndCode: await renderDocsAndCode(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED)),
    };
    expect(shared.roughEdges.state).toBe('derived');
    expect(shared.docsAndCode.state).toBe('derived');
    expect(JSON.stringify(shared)).toBe(JSON.stringify(alone));
    expect(tally.readers).toBe(1);
    expect(tally.readBlobs).toBe(0);
    expect(tally.sessionReads).toBeGreaterThan(12);
  });

  it('a document whose body the screen excludes is still refused, and its secret reaches neither member', async () => {
    const bodies = openBodyReads(PACKED, HEAD, {});
    const docsAndCode = await renderDocsAndCode(PACKED, HEAD, {}, V2, BOTH, lister(PACKED), bodies.read);
    const roughEdges = await renderRoughEdges(PACKED, HEAD, {}, V2, BOTH, lister(PACKED), bodies.read);
    await bodies.close();
    if (docsAndCode.state !== 'derived') throw new Error('expected a derived member');
    const keys = docsAndCode.documents.files.find((f) => f.path === 'docs/keys.md');
    expect(keys).toMatchObject({ epistemic: 'unknown', unknownReason: 'secret-detector-match' });
    expect(JSON.stringify({ docsAndCode, roughEdges })).not.toContain(SECRET_VALUE);
  });
});

const packIndex = (repo: string): string => {
  const dir = path.join(repo, '.git/objects/pack');
  return path.join(dir, readdirSync(dir).find((n) => n.endsWith('.idx'))!);
};
describe('a blob session keeps the opened store, never a verified object', () => {
  it('the store is opened once: a pack index moved away after the first read still serves the session, never a fresh call', async () => {
    const repo = path.join(T, 'moved-index');
    cpSync(PACKED, repo, { recursive: true, verbatimSymlinks: true });
    const reader = openPinnedObjectReader({ gitDir: path.join(repo, '.git'), revision: HEAD, maxObjectBytes: MANIFEST_BLOB_LIMIT });
    const session = reader.openBlobSession!();
    await session.readBlob('src/f0.ts');
    renameSync(packIndex(repo), `${packIndex(repo)}.away`);
    expect(Buffer.from((await session.readBlob('src/f1.ts')).bytes).toString('utf8')).toBe(FILES['src/f1.ts']);
    expect(await refusal(reader.readBlobs(['src/f1.ts']))).toBe('object-missing');
    await session.close();
  });

  it('every read re-hashes: an object overwritten after a good read refuses the next read in the same session', async () => {
    const repo = path.join(T, 'overwritten');
    cpSync(LOOSE, repo, { recursive: true, verbatimSymlinks: true });
    const id = git(repo, ['rev-parse', 'HEAD:src/f2.ts']);
    const session = openPinnedObjectReader({ gitDir: path.join(repo, '.git'), revision: HEAD }).openBlobSession!();
    await session.readBlob('src/f2.ts');
    const loose = path.join(repo, '.git/objects', id.slice(0, 2), id.slice(2));
    chmodSync(loose, 0o644);
    writeFileSync(loose, deflateSync(Buffer.from('blob 14\0Other bytes.\n\n')));
    expect(await refusal(session.readBlob('src/f2.ts'))).toBe('identifier-mismatch');
    await session.close();
  });

  it('a refused read closes the store and the next read opens it again', async () => {
    const repo = path.join(T, 'reopened');
    cpSync(PACKED, repo, { recursive: true, verbatimSymlinks: true });
    const session = openPinnedObjectReader({ gitDir: path.join(repo, '.git'), revision: HEAD }).openBlobSession!();
    expect(await refusal(session.readBlob('src/missing.ts'))).toBe('path-not-found');
    expect(Buffer.from((await session.readBlob('src/f3.ts')).bytes).toString('utf8')).toBe(FILES['src/f3.ts']);
    // With the pack index moved away, the open store still serves; after a refusal the reopened store no longer finds the pack.
    renameSync(packIndex(repo), `${packIndex(repo)}.away`);
    await session.readBlob('src/f4.ts');
    expect(await refusal(session.readBlob('src/missing.ts'))).toBe('path-not-found');
    expect(await refusal(session.readBlob('src/f4.ts'))).toBe('object-missing');
    await session.close();
  });

  it('each read has its own per-call budget, as each readBlobs([path]) call does', async () => {
    // Commit, root tree, src tree and the blob: four objects for one read, five for two in one call (the trees read once). A budget
    // of four allows each read alone, and the session's twelve reads, but not two in one call.
    const reader = openPinnedObjectReader({ gitDir: path.join(PACKED, '.git'), revision: HEAD, maxObjectsPerCall: 4 });
    expect((await reader.readBlobs(['src/f0.ts'])).length).toBe(1);
    expect(await refusal(reader.readBlobs(['src/f0.ts', 'src/f1.ts']))).toBe('budget-exceeded');
    const session = reader.openBlobSession!();
    for (let i = 0; i < 12; i += 1) await session.readBlob(`src/f${i}.ts`);
    await session.close();
  });
});

describe('every single-blob member of a render and of a check reads through sessions (syzygy-5dhm.141)', () => {
  it('the render\'s four members after its maps share one reader and one session, and equal each member read alone', async () => {
    const { tally, bounds, openReader } = counted();
    const shared = await renderBodyMembers(PACKED, HEAD, { openReader }, V2, BOTH, lister(PACKED));
    expect(tally).toMatchObject({ readers: 1, readBlobs: 0, sessions: 1, closed: 1 });
    expect(bounds).toEqual([MANIFEST_BLOB_LIMIT]);
    const alone = {
      testNames: await renderTestNames(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED)),
      roughEdges: await renderRoughEdges(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED)),
      docsAndCode: await renderDocsAndCode(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED)),
      changelogTimeline: await renderChangelogTimeline(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED)),
    };
    for (const member of Object.values(shared)) expect(member.state).toBe('derived');
    expect(JSON.stringify(shared.testNames)).toContain('adds one to one');
    expect(JSON.stringify(shared.changelogTimeline)).toContain('1.1.0');
    expect(JSON.stringify(shared)).toBe(JSON.stringify(alone));
  });

  // R-BLOB-SESSIONS-1 finding 1: a read that throws still closes every session opened, shared or own.
  it('closes every session when a read throws, in the render\'s shared members and in the check\'s two sessions', async () => {
    const failing = (fail: string) => {
      const tally = { sessions: 0, closed: 0 };
      const openReader = (options: PinnedObjectReaderOptions): PinnedObjectReader => {
        const inner = openPinnedObjectReader(options);
        return { ...inner, openBlobSession: () => {
          tally.sessions += 1;
          const session = inner.openBlobSession!();
          return {
            readBlob: (p) => (p === fail ? Promise.reject(new Error('planted read failure')) : session.readBlob(p)),
            close: () => { tally.closed += 1; return session.close(); },
          };
        } };
      };
      return { tally, openReader };
    };
    const render = failing('CHANGELOG.md');
    await expect(renderBodyMembers(PACKED, HEAD, { openReader: render.openReader }, V2, BOTH, lister(PACKED))).rejects.toThrow('planted read failure');
    expect(render.tally).toEqual({ sessions: 1, closed: 1 });
    const entries = await lister(PACKED).listTree();
    for (const fail of ['src/f1.ts', 'src/f0.test.ts']) {
      const check = failing(fail);
      await expect(deriveCheckBodyFacts({ clonePath: PACKED, pinned: HEAD, openReader: check.openReader, entries, screen: V2, consented: BOTH }))
        .rejects.toThrow('planted read failure');
      expect(check.tally, fail).toEqual({ sessions: 2, closed: 2 });
    }
  });

  it('each render member alone opens one reader and one session and calls readBlobs never', async () => {
    for (const member of [renderManifestFacts, renderTestNames, renderChangelogTimeline]) {
      const { tally, bounds, openReader } = counted();
      const viaSession = await member(PACKED, HEAD, { openReader }, V2, BOTH, lister(PACKED));
      expect(tally, member.name).toMatchObject({ readers: 1, readBlobs: 0, sessions: 1, closed: 1 });
      expect(bounds, member.name).toEqual([MANIFEST_BLOB_LIMIT]);
      expect(JSON.stringify(viaSession), member.name).toBe(JSON.stringify(await member(PACKED, HEAD, { openReader: sessionless }, V2, BOTH, lister(PACKED))));
    }
  });

  it('the check reads manifests and tests through one 1 MiB session and imports through their own 256 KiB one, equal to one call per file', async () => {
    const { tally, bounds, readAt, openReader } = counted();
    const entries = await lister(PACKED).listTree();
    const shared = await deriveCheckBodyFacts({ clonePath: PACKED, pinned: HEAD, openReader, entries, screen: V2, consented: BOTH });
    expect(tally).toMatchObject({ readers: 2, readBlobs: 0, sessions: 2, closed: 2 });
    expect(bounds).toEqual([MANIFEST_BLOB_LIMIT, IMPORT_BLOB_LIMIT]);
    // The manifest and the test file through the 1 MiB session; the TypeScript sources through the 256 KiB one, and nothing else.
    expect(readAt.get(MANIFEST_BLOB_LIMIT)).toEqual(['package.json', 'src/f0.test.ts']);
    expect(readAt.get(IMPORT_BLOB_LIMIT)).toContain('src/f1.ts');
    expect(readAt.get(IMPORT_BLOB_LIMIT)!.every((p) => p.endsWith('.ts'))).toBe(true);
    const at = (maxObjectBytes: number) => openPinnedObjectReader({ gitDir: path.join(PACKED, '.git'), revision: HEAD, maxObjectBytes });
    const one = (r: PinnedObjectReader) => async (p: string) => (await r.readBlobs([p]))[0]!;
    const manifestFacts = await deriveManifestFacts({ entries, screen: V2, consented: BOTH, read: one(at(MANIFEST_BLOB_LIMIT)) });
    const alone = {
      manifestFacts,
      importFacts: await deriveImportFacts({ entries, screen: V2, consented: BOTH, manifestFacts, read: one(at(IMPORT_BLOB_LIMIT)) }),
      testNames: await deriveTestNames({ entries, screen: V2, consented: BOTH, read: one(at(MANIFEST_BLOB_LIMIT)) }),
    };
    expect(shared.importFacts.state).toBe('derived');
    expect(JSON.stringify(shared)).toBe(JSON.stringify(alone));
  });
});
