// The result readers read only the file a walk saw, where the walk saw it (syzygy-x0j4.22; the #1215 review's S2 and the #1226
// review's S2). `O_NOFOLLOW` refuses a link in a path's last component only: a directory the walk saw may be swapped for a link
// to another directory before the file under it is opened, and the open follows that link. So each reader passes what its walk's
// `lstat` saw and where the file must be, and `readBounded` refuses a file opened by another device or inode, or one the kernel
// names by another path than the walk's anchor joined with the walk's path. The second check is what refuses a swap made before
// the walk's own `lstat` of the file: that `lstat` follows the link too, so the device and inode it records are the outside
// file's, and only the path tells the two apart.
//
// The swap is a race no real process holds still, so the checker holds it: `open` and `lstat` from node:fs/promises are wrapped
// so that, at the moment a reader opens (or a walk lstats, at its `nth` call) the one file named, the directory above it becomes
// a link to a directory outside, holding a file of the same name with a synthetic canary. A file handle's `stat` may be rewritten
// too, to fake an identity no test can make on one filesystem (another device). Every other call goes to node unchanged.
// Observable: the run record, every file under the output directory, and what `readBounded` returns. The three readers that walk
// before they read: the stand-in author's result (readAuthorOut), an attempt's out/ at intake (egress), and the stand-in coach's
// assessment (the command).
//
// Since syzygy-x0j4.32 every walk holds each directory open where it meant it and reaches each name through the held handle
// (`walkHeld` in held-read.ts): a directory swapped for a link after the walk's lstat of it is never listed or descended (the
// measurement, the author's result, intake, the site's audit and the coach's copy of the site); an attempt's walks are anchored
// where the run made its working directory, never at the real path of what stands there; and the send's hashing reads the file
// the walk saw, where it saw it. A walk reaches a name as `/proc/self/fd/<fd>/<name>`, so the wrapped `open` and `lstat` match a
// race's path by the held directory's path as the kernel gives it, joined with the name. The later swap is armed after an
// `lstat` returns, too, so the walk saw a directory and the swap lands before it holds it.
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { CANDIDATE, asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { filesUnder, makeRepository, readJson, runExplain, sha256Hex, writeDeclaration } from './fixtures.testkit.js';
import { auditSite, siteRegularFiles } from './site-audit.js';
import { declaredDependencies, writeSessionRecipe } from './sessions.testkit.js';
import { authorStep, type SessionLauncher } from './session-runner.js';
import { readBounded } from './held-read.js';

const swap = vi.hoisted(() => ({
  at: undefined as ((file: string) => void) | undefined,
  atLstat: undefined as ((file: string) => void) | undefined,
  afterLstat: undefined as ((file: string) => void) | undefined,
  stat: undefined as ((stats: Stats) => Stats) | undefined,
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  const { readlinkSync } = await import('node:fs');
  /** The path a walk means by a name it reaches through a held directory (`/proc/self/fd/<fd>/<name>`): the held directory's
   * path, as the kernel gives it now, joined with the name; any other path as given. */
  const named = (file: string): string => {
    const held = /^\/proc\/self\/fd\/(\d+)\/(.+)$/u.exec(file);
    if (held === null) return file;
    try {
      return `${readlinkSync(`/proc/self/fd/${held[1]}`)}/${held[2]}`;
    } catch {
      return file;
    }
  };
  const open: typeof actual.open = async (file, ...rest) => {
    swap.at?.(named(String(file)));
    const handle = await actual.open(file, ...rest);
    const rewrite = swap.stat;
    if (rewrite === undefined) return handle;
    const stat = handle.stat.bind(handle);
    return Object.assign(handle, { stat: async (...options: Parameters<typeof handle.stat>) => rewrite(await stat(...options) as Stats) });
  };
  const lstat = (async (file: Parameters<typeof actual.lstat>[0], ...rest: unknown[]) => {
    const meant = named(String(file));
    swap.atLstat?.(meant);
    const stats = await (actual.lstat as (...args: unknown[]) => Promise<unknown>)(file, ...rest);
    swap.afterLstat?.(meant);
    return stats;
  }) as typeof actual.lstat;
  return { ...actual, open, lstat, default: { ...actual, open, lstat } };
});

afterEach(() => {
  swap.at = undefined;
  swap.atLstat = undefined;
  swap.afterLstat = undefined;
  swap.stat = undefined;
});

/** A synthetic canary, never a secret: a byte of it in any output means a file outside was read in. */
const OUTSIDE = 'PEX_SYNTHETIC_OUTSIDE_c0a7';

/** Moves the directory holding `file` aside and puts a link to a directory outside, holding `name` with `text`, in its place. */
function swapDirectory(file: string, name: string, text: string): void {
  const directory = dirname(file);
  const outside = `${directory}-outside`;
  mkdirSync(outside);
  writeFileSync(join(outside, name), text);
  renameSync(directory, `${directory}-seen`);
  symlinkSync(outside, directory);
}

/** Arms the swap: at the `nth` open of a file whose path ends with `suffix` (1 for the first), the directory holding it is
 * swapped. Once. */
function swapAt(suffix: string, name: string, text: string, nth = 1): { readonly done: () => boolean } {
  let calls = 0;
  let done = false;
  swap.at = (file) => {
    if (done || !file.endsWith(suffix)) return;
    calls += 1;
    if (calls < nth) return;
    done = true;
    swapDirectory(file, name, text);
  };
  return { done: () => done };
}

/** Arms the earlier swap (the #1226 review's S2): at the `nth` lstat of a path ending with `suffix` (1 for the first), before
 * that lstat runs, so the walk's own lstat follows the link and sees the outside file. Once. */
function swapAtLstat(suffix: string, nth: number, name: string, text: string): { readonly done: () => boolean } {
  let calls = 0;
  let done = false;
  swap.atLstat = (file) => {
    if (done || !file.endsWith(suffix)) return;
    calls += 1;
    if (calls < nth) return;
    done = true;
    swapDirectory(file, name, text);
  };
  return { done: () => done };
}

const holdersOf = (out: string, marker: string): string[] => filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes(marker));

describe('readBounded: the file opened must be the one the walk saw, where it saw it (x0j4.22, review S2)', () => {
  const fixture = async (): Promise<{ readonly scratch: string; readonly file: string; readonly seen: { dev: number; ino: number; real: string } }> => {
    const scratch = tempDir('pex-s2-');
    mkdirSync(join(scratch, 'out', 'd'), { recursive: true });
    const file = join(scratch, 'out', 'd', 'page.html');
    writeFileSync(file, '<p>inside</p>\n');
    const stats = await lstat(file);
    return { scratch, file, seen: { dev: stats.dev, ino: stats.ino, real: join(realpathSync(scratch), 'out', 'd', 'page.html') } };
  };

  it('reads through a directory swapped for a link when given nothing to compare, and refuses the file when given what lstat saw', async () => {
    const { scratch, file, seen } = await fixture();
    // The hazard: with the parent swapped, the open follows it, and without an identity the outside file is read.
    swapAt('/out/d/page.html', 'page.html', `${OUTSIDE}\n`);
    expect(new TextDecoder().decode(await readBounded(file, 100) as Uint8Array)).toBe(`${OUTSIDE}\n`);
    // With what the walk saw, the file opened is another, and is not read.
    expect(await readBounded(file, 100, seen)).toBe('not-a-file');
    // The file the walk saw, at its own path after the swap moved it, reads with its own identity and that path.
    const moved = join(scratch, 'out', 'd-seen', 'page.html');
    expect(new TextDecoder().decode(await readBounded(moved, 100, { ...seen, real: join(realpathSync(scratch), 'out', 'd-seen', 'page.html') }) as Uint8Array)).toBe('<p>inside</p>\n');
  });

  it('refuses the file the walk saw when the kernel names it by another path than the walk meant (the #1226 review S2)', async () => {
    const { scratch, file, seen } = await fixture();
    expect(new TextDecoder().decode(await readBounded(file, 100, seen) as Uint8Array)).toBe('<p>inside</p>\n');
    // Same device and inode, another path: what a swap before the walk's lstat leaves, where the identity cannot tell.
    expect(await readBounded(file, 100, { ...seen, real: `${seen.real}.elsewhere` })).toBe('not-a-file');
    // A walk anchored at an unresolved path never matches the kernel's resolved one: the anchor must be the real path.
    const linked = join(scratch, 'via');
    symlinkSync(join(scratch, 'out'), linked);
    expect(await readBounded(join(linked, 'd', 'page.html'), 100, { ...seen, real: join(linked, 'd', 'page.html') })).toBe('not-a-file');
    expect(new TextDecoder().decode(await readBounded(join(linked, 'd', 'page.html'), 100, seen) as Uint8Array)).toBe('<p>inside</p>\n');
  });

  it('sizes its buffer by what fstat says, and reads on, up to its bound, a file that grew since (the #1228 review N5)', async () => {
    const { file, seen } = await fixture();
    const text = '<p>inside</p>\n';
    // The handle's stat says the file holds fewer bytes than it does, as when it grew after the stat: every byte is still read.
    for (const size of [0, 2, text.length - 1]) {
      swap.stat = (stats) => Object.assign(Object.create(Object.getPrototypeOf(stats) as object) as Stats, stats, { size });
      expect(new TextDecoder().decode(await readBounded(file, 100, seen) as Uint8Array)).toBe(text);
      expect(await readBounded(file, text.length - 1, seen)).toBe('over');
      expect(new TextDecoder().decode(await readBounded(file, text.length, seen) as Uint8Array)).toBe(text);
    }
  });

  it('refuses a file opened on another device, the same inode number notwithstanding (the #1226 review N4)', async () => {
    const { file, seen } = await fixture();
    swap.stat = (stats) => Object.assign(Object.create(Object.getPrototypeOf(stats) as object) as Stats, stats, { dev: stats.dev + 1 });
    expect(await readBounded(file, 100, seen)).toBe('not-a-file');
    swap.stat = (stats) => Object.assign(Object.create(Object.getPrototypeOf(stats) as object) as Stats, stats, { ino: stats.ino + 1 });
    expect(await readBounded(file, 100, seen)).toBe('not-a-file');
    swap.stat = undefined;
    expect(new TextDecoder().decode(await readBounded(file, 100, seen) as Uint8Array)).toBe('<p>inside</p>\n');
  });
});

/** Where a race swaps the directory: at the reader's open (the #1215 review's S2), at the open call `nth.open` counts from the
 * run's first open of that path, or before the walk's own lstat of the file (the #1226 review's S2), at the lstat call
 * `nth.lstat` counts from the run's first lstat of that path (a measurement walks first). */
interface Nth { readonly lstat: number; readonly open: number }
type Arm = (suffix: string, name: string, text: string, nth: Nth) => { readonly done: () => boolean };
const ARMS: readonly [string, Arm][] = [
  ['at the open', (suffix, name, text, nth) => swapAt(suffix, name, text, nth.open)],
  ["before the walk's lstat of the file", (suffix, name, text, nth) => swapAtLstat(suffix, nth.lstat, name, text)],
];

/** Which lstat and which open of the file are its reader's. The author's result is measured (`measureOut`) before it is walked,
 * so its walk's lstat is the second, and its read is the first open. An attempt's out/ is measured, then listed with the rest of
 * its working directory at the step's end (syzygy-x0j4.14: the listing hashes each file), then walked by intake: intake's lstat
 * is the third and its open the second. The coach's assessment is lstat'd and opened once. At one fewer, the swap lands before
 * the reader's walk, which then sees a link; at one more, it never lands before the open: both rows then fail (measured). */
const NTH_AUTHOR: Nth = { lstat: 2, open: 1 };
const NTH_INTAKE: Nth = { lstat: 3, open: 2 };
const NTH_COACH: Nth = { lstat: 1, open: 1 };
const NTH_LISTING: Nth = { lstat: 2, open: 1 };

describe.each(ARMS)('each reader that walks passes what it saw, so a directory swapped %s is not read through (x0j4.22, review S2)', (_, arm) => {
  it("the stand-in author's result: a file under a swapped directory is a fault, and nothing outside is read", async () => {
    const swapped = arm('/author/out/d/page.html', 'page.html', `<p>${OUTSIDE}</p>\n`, NTH_AUTHOR);
    const run = await runAssessed(undefined, { candidate: { ...CANDIDATE, 'd/page.html': '<p>inside</p>\n' } });
    expect(swapped.done()).toBe(true);
    expect(run.record['stop']).toEqual({
      reason: 'recipe defect',
      detail: 'no candidate was published: the stand-in author result holds d/page.html, which is not a regular file',
      instant: '2026-12-08T00:00:00.000Z',
    });
    expect(run.record['candidates']).toEqual([]);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });

  it("an attempt's out/ at intake: the file is withheld unread, as a file that is not regular, and nothing outside is read", async () => {
    const scratch = tempDir('pex-s2-intake-');
    const subject = join(scratch, 'subject');
    makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const declaration = writeDeclaration(scratch, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n');
    const out = join(scratch, 'out');
    const writer: SessionLauncher = {
      provider: undefined,
      origin: 'stand-in',
      async launch(request) {
        writeFileSync(join(request.directory, 'out', 'index.html'), '<p>handed back</p>\n');
        mkdirSync(join(request.directory, 'out', 'd'));
        writeFileSync(join(request.directory, 'out', 'd', 'page.html'), '<p>inside</p>\n');
        return {
          launch: { mode: 'stand-in', from: 'author/' }, started: request.now(), ended: request.now(),
          exit: { unknown: 'a stand-in attempt has no process' },
          report: { end: 'completed', models: { unknown: 'x' }, usage: { 'input-tokens': 1, 'output-tokens': 2, 'cache-creation-input-tokens': 3, 'cache-read-input-tokens': 4 }, turns: 1, costUsd: { unknown: 'x' } },
        };
      },
    };
    const swapped = arm('/out/d/page.html', 'page.html', `<p>${OUTSIDE}</p>\n`, NTH_INTAKE);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    expect((await runExplain(args, declaredDependencies(authorStep(writer)))).status).toBe(0);
    expect(swapped.done()).toBe(true);
    expect(filesUnder(join(out, 'candidates/author-1'))).toEqual(['index.html']);
    expect(readJson(join(out, 'run-record.json'))['redactions']).toEqual([
      { attempt: 'author-1', file: 'd/page.html', item: 'body', class: 'unclassifiable-excluded', sha256: { unknown: 'not-a-regular-file' }, detectors: [], unread: 'not-a-regular-file' },
    ]);
    expect(holdersOf(out, OUTSIDE)).toEqual([]);
  });

  it("the stand-in coach's assessment: under a swapped directory it is not read, and nothing outside is taken in", async () => {
    const outside = wellFormed();
    (outside['dimensions'] as Record<string, unknown>)['orientation'] = { score: 0, why: OUTSIDE };
    const swapped = arm('/coach/out/assessment.json', 'assessment.json', asText(outside), NTH_COACH);
    const run = await runAssessed(asText(wellFormed()));
    expect(swapped.done()).toBe(true);
    const assessments = run.record['assessments'] as Record<string, unknown>[];
    expect(assessments.map((entry) => [entry['valid'], entry['reasons']])).toEqual([
      [false, ["no assessment was read: the stand-in's recorded out/assessment.json is not a regular file"]],
    ]);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });

  it("an attempt's working directory as listed at the step's end: the file is listed as other, and nothing outside is hashed", async () => {
    // The listing (syzygy-x0j4.14) walks after the measurement and before intake: its lstat of the file is the second, its open the
    // first. The swap's directory outside is made beside d, under out/, so intake later takes it in as a file of out/: only the
    // listing is observed here.
    const swapped = arm('/work/author-1/out/d/page.html', 'page.html', `<p>${OUTSIDE}</p>\n`, NTH_LISTING);
    const out = (await runIntake()).out;
    expect(swapped.done()).toBe(true);
    const attempts = readJson(join(out, 'run-record.json'))['attempts'] as { workingDirectory: { atEnd: { path: string }[] } }[];
    expect(attempts[0]!.workingDirectory.atEnd.filter((entry) => entry.path.startsWith('out/'))).toEqual([
      { path: 'out/d', kind: 'directory' },
      { path: 'out/d/page.html', kind: 'other' },
      { path: 'out/index.html', kind: 'file', size: 19, sha256: sha256Hex('<p>handed back</p>\n') },
    ]);
    expect(JSON.stringify(attempts[0]!.workingDirectory)).not.toContain(sha256Hex(`<p>${OUTSIDE}</p>\n`));
  });
});

/** Arms a swap of the directory a walk just saw, the moment after the `nth` lstat of a path ending with `suffix` returned (1 for
 * the first): that directory is moved aside and a link to a directory outside, holding `names`, put in its place. Once. */
function swapAfterLstat(suffix: string, nth: number, names: Readonly<Record<string, string>>): { readonly done: () => boolean } {
  let calls = 0;
  let done = false;
  swap.afterLstat = (file) => {
    if (done || !file.endsWith(suffix)) return;
    calls += 1;
    if (calls < nth) return;
    done = true;
    // Both the directory outside and the one moved aside lie outside the walked tree, so a later walk does not meet them.
    const outside = join(tempDir('pex-s2-outside-'), 'd');
    mkdirSync(outside);
    for (const [name, text] of Object.entries(names)) writeFileSync(join(outside, name), text);
    renameSync(file, join(tempDir('pex-s2-seen-'), 'd'));
    symlinkSync(outside, file);
  };
  return { done: () => done };
}

/** A name of a file outside, carrying the canary: listed into any output, it means a walk listed a directory outside. */
const OUTSIDE_NAME = `${OUTSIDE}.html`;

/** An author attempt on a stand-in launcher that writes `out/index.html` and `out/d/page.html`, then does `after` to its working
 * directory; the command's status, stderr and output directory. */
async function runIntake(after: (directory: string) => void = () => undefined): Promise<{ readonly status: number; readonly stderr: string; readonly out: string }> {
  const scratch = tempDir('pex-s2-intake-');
  const subject = join(scratch, 'subject');
  makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
  const declaration = writeDeclaration(scratch, '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n');
  const out = join(scratch, 'out');
  const writer: SessionLauncher = {
    provider: undefined,
    origin: 'stand-in',
    async launch(request) {
      writeFileSync(join(request.directory, 'out', 'index.html'), '<p>handed back</p>\n');
      mkdirSync(join(request.directory, 'out', 'd'));
      writeFileSync(join(request.directory, 'out', 'd', 'page.html'), '<p>inside</p>\n');
      after(request.directory);
      return {
        launch: { mode: 'stand-in', from: 'author/' }, started: request.now(), ended: request.now(),
        exit: { unknown: 'a stand-in attempt has no process' },
        report: { end: 'completed', models: { unknown: 'x' }, usage: { 'input-tokens': 1, 'output-tokens': 2, 'cache-creation-input-tokens': 3, 'cache-read-input-tokens': 4 }, turns: 1, costUsd: { unknown: 'x' } },
      };
    },
  };
  const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', declaration, '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
  const run = await runExplain(args, declaredDependencies(authorStep(writer)));
  return { status: run.status, stderr: run.stderr, out };
}

describe('a walk holds each directory where it saw it, so one swapped for a link after its lstat is never listed (syzygy-x0j4.32, item 1)', () => {
  it("an attempt's out/ when it is measured: the swapped directory is one entry, so nothing under it is counted", async () => {
    // Under the swapped directory, a file past the result's byte limit (sparse: no byte of it is written): counted, it would
    // make the result unreadable.
    let done = false;
    swap.afterLstat = (file) => {
      if (done || !file.endsWith('/work/author-1/out/d')) return;
      done = true;
      const outside = join(tempDir('pex-s2-outside-'), 'd');
      mkdirSync(outside);
      writeFileSync(join(outside, OUTSIDE_NAME), '');
      truncateSync(join(outside, OUTSIDE_NAME), 33 * 1024 * 1024);
      renameSync(file, join(tempDir('pex-s2-seen-'), 'd'));
      symlinkSync(outside, file);
    };
    const run = await runIntake();
    expect(done).toBe(true);
    const record = readJson(join(run.out, 'run-record.json'));
    expect((record['attempts'] as Record<string, unknown>[]).map((entry) => entry['end'])).toEqual(['completed']);
    expect(record['redactions']).toEqual([
      { attempt: 'author-1', file: 'd', item: 'body', class: 'unclassifiable-excluded', sha256: { unknown: 'not-a-regular-file' }, detectors: [], unread: 'not-a-regular-file' },
    ]);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });

  it("the site's audit and the coach's copy of the site: a swapped directory is foreign, named alone, and nothing under it is read", async () => {
    const scratch = tempDir('pex-s2-site-');
    const site = join(scratch, 'out', 'site');
    mkdirSync(join(site, 'pages'), { recursive: true });
    writeFileSync(join(site, 'index.html'), '<p>index</p>\n');
    writeFileSync(join(site, 'pages', 'a.html'), '<p>a</p>\n');
    const written = { 'index.html': sha256Hex('<p>index</p>\n'), 'pages/a.html': sha256Hex('<p>a</p>\n') };
    let swapped = swapAfterLstat('/out/site/pages', 1, { [OUTSIDE_NAME]: `<p>${OUTSIDE}</p>\n`, 'a.html': '<p>a</p>\n' });
    expect(await auditSite(site, written, [])).toEqual({ pages: { 'index.html': written['index.html'] }, foreign: ['pages', 'pages/a.html'] });
    expect(swapped.done()).toBe(true);
    // The same race, on a fresh site, for the coach's packet.
    const again = join(tempDir('pex-s2-site-'), 'out', 'site');
    mkdirSync(join(again, 'pages'), { recursive: true });
    writeFileSync(join(again, 'index.html'), '<p>index</p>\n');
    writeFileSync(join(again, 'pages', 'a.html'), '<p>a</p>\n');
    swapped = swapAfterLstat('/out/site/pages', 1, { [OUTSIDE_NAME]: `<p>${OUTSIDE}</p>\n`, 'a.html': '<p>a</p>\n' });
    expect((await siteRegularFiles(again)).map(({ name, bytes }) => [name, new TextDecoder().decode(bytes)])).toEqual([['index.html', '<p>index</p>\n']]);
    expect(swapped.done()).toBe(true);
  });

  it("the stand-in author's result: the swapped directory is a fault, named alone; no name under it is listed", async () => {
    const swapped = swapAfterLstat('/author/out/d', NTH_AUTHOR.lstat, { [OUTSIDE_NAME]: '<p>outside</p>\n' });
    const run = await runAssessed(undefined, { candidate: { ...CANDIDATE, 'd/page.html': '<p>inside</p>\n' } });
    expect(swapped.done()).toBe(true);
    expect(run.record['stop']).toEqual({
      reason: 'recipe defect',
      detail: 'no candidate was published: the stand-in author result holds d, which is not a regular file',
      instant: '2026-12-08T00:00:00.000Z',
    });
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });

  it("an attempt's out/ at intake: the swapped directory is withheld unread, named alone; no name under it is listed", async () => {
    const swapped = swapAfterLstat('/work/author-1/out/d', NTH_INTAKE.lstat, { [OUTSIDE_NAME]: '<p>outside</p>\n' });
    const run = await runIntake();
    expect(run.status).toBe(0);
    expect(swapped.done()).toBe(true);
    expect(filesUnder(join(run.out, 'candidates/author-1'))).toEqual(['index.html']);
    expect(readJson(join(run.out, 'run-record.json'))['redactions']).toEqual([
      { attempt: 'author-1', file: 'd', item: 'body', class: 'unclassifiable-excluded', sha256: { unknown: 'not-a-regular-file' }, detectors: [], unread: 'not-a-regular-file' },
    ]);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });
});

describe("an attempt's walks are anchored where the run made its working directory, never where it stands (syzygy-x0j4.32, item 3)", () => {
  /** Moves `directory` outside the output directory, puts `out/index.html` with the canary in the copy, and links it back. */
  const relocate = (directory: string): void => {
    const outside = join(dirname(dirname(dirname(directory))), 'relocated');
    renameSync(directory, outside);
    writeFileSync(join(outside, 'out', 'index.html'), `<p>${OUTSIDE}</p>\n`);
    symlinkSync(outside, directory);
  };

  it('a working directory the attempt replaced with a link is not measured: the attempt ends unreadable-result, and nothing is read', async () => {
    const run = await runIntake(relocate);
    expect(run.status).toBe(0);
    const record = readJson(join(run.out, 'run-record.json'));
    expect((record['attempts'] as Record<string, unknown>[]).map((entry) => entry['end'])).toEqual(['unreadable-result']);
    // Refused at the measurement, not first at intake.
    expect((record['stop'] as Record<string, unknown>)['detail']).toBe('no candidate was published: the author attempt ended unreadable-result (its out/ cannot be measured (ELSEWHERE)), so its result is no candidate');
    expect(existsSync(join(run.out, 'candidates'))).toBe(false);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });

  it('one replaced after it was measured is not taken in: the attempt ends unreadable-result, and nothing outside is read', async () => {
    let done = false;
    swap.afterLstat = (file) => {
      if (done || !file.endsWith('/work/author-1/out/index.html')) return;
      done = true;
      relocate(dirname(dirname(file)));
    };
    const run = await runIntake();
    expect(done).toBe(true);
    // Intake finds out/ is not where the run made it and reads none of it; the attempt is recorded as one whose result could not
    // be read, and the run goes on to its stop (the #1228 review's N2).
    expect(run.status).toBe(0);
    const record = readJson(join(run.out, 'run-record.json'));
    expect((record['attempts'] as Record<string, unknown>[]).map((entry) => entry['end'])).toEqual(['unreadable-result']);
    expect((record['stop'] as Record<string, unknown>)['detail']).toBe('no candidate was published: the author attempt ended unreadable-result (its out/ is not where the run made it), so its result is no candidate');
    expect(record['redactions']).toEqual([]);
    expect(existsSync(join(run.out, 'candidates'))).toBe(false);
    expect(existsSync(join(run.out, 'work'))).toBe(false);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });
});

describe("the send's entries are hashed from the file the walk saw, where it saw it (syzygy-x0j4.32, item 4)", () => {
  it('a source/ directory swapped for a link to identical bytes after the walk saw a file in it: the file is other, and the send is refused', async () => {
    // After the walk's lstat of source/README.md, the directory holding it is swapped: the walk holds it, so the hash is read
    // from the file it saw, which is no longer where it saw it. Read again by its path, it would be the identical copy outside.
    let done = false;
    swap.afterLstat = (file) => {
      if (done || !file.endsWith('/work/author-1/source/README.md')) return;
      done = true;
      // The copy outside is the whole of source/, byte for byte: read by its path, every entry would pass the check.
      swapDirectory(file, 'README.md', 'fixture subject\n');
      mkdirSync(join(dirname(file), 'src'));
      writeFileSync(join(dirname(file), 'src', 'main.py'), "print('fixture')\n");
    };
    const run = await runIntake();
    expect(done).toBe(true);
    const sends = readJson(join(run.out, 'run-record.json'))['sends'] as Record<string, unknown>[];
    // Two entries are other: the file, and source/src/, which the held source/ no longer holds where the walk meant it.
    expect(sends.map((entry) => [entry['outcome'], entry['reason']])).toEqual([
      ['refused', 'the working directory holds content that did not pass the check: an entry that is not a regular file (2)'],
    ]);
  });
});
