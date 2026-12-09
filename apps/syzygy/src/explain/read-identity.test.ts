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
import { mkdirSync, readFileSync, realpathSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { CANDIDATE, asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { filesUnder, makeRepository, readJson, runExplain, writeDeclaration } from './fixtures.testkit.js';
import { declaredDependencies, writeSessionRecipe } from './sessions.testkit.js';
import { authorStep, type SessionLauncher } from './session-runner.js';
import { readBounded } from './publish-step.js';

const swap = vi.hoisted(() => ({
  at: undefined as ((file: string) => void) | undefined,
  atLstat: undefined as ((file: string) => void) | undefined,
  stat: undefined as ((stats: Stats) => Stats) | undefined,
}));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  const open: typeof actual.open = async (file, ...rest) => {
    swap.at?.(String(file));
    const handle = await actual.open(file, ...rest);
    const rewrite = swap.stat;
    if (rewrite === undefined) return handle;
    const stat = handle.stat.bind(handle);
    return Object.assign(handle, { stat: async (...options: Parameters<typeof handle.stat>) => rewrite(await stat(...options) as Stats) });
  };
  const lstat = (async (file: Parameters<typeof actual.lstat>[0], ...rest: unknown[]) => {
    swap.atLstat?.(String(file));
    return (actual.lstat as (...args: unknown[]) => unknown)(file, ...rest);
  }) as typeof actual.lstat;
  return { ...actual, open, lstat, default: { ...actual, open, lstat } };
});

afterEach(() => {
  swap.at = undefined;
  swap.atLstat = undefined;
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

/** Arms the swap: when a reader opens a file whose path ends with `suffix`, the directory holding it is swapped. Once. */
function swapAt(suffix: string, name: string, text: string): { readonly done: () => boolean } {
  let done = false;
  swap.at = (file) => {
    if (done || !file.endsWith(suffix)) return;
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

/** Where a race swaps the directory: at the reader's open (the #1215 review's S2), or before the walk's own lstat of the file
 * (the #1226 review's S2), at the lstat call `nth` counts from the run's first lstat of that path (a measurement walks first). */
type Arm = (suffix: string, name: string, text: string, nth: number) => { readonly done: () => boolean };
const ARMS: readonly [string, Arm][] = [
  ['at the open', (suffix, name, text) => swapAt(suffix, name, text)],
  ["before the walk's lstat of the file", (suffix, name, text, nth) => swapAtLstat(suffix, nth, name, text)],
];

/** Which lstat of the file is its walk's: the author's result and an attempt's out/ are measured (`measureOut`) before they are
 * walked, so their walk's is the second; the coach's assessment is lstat'd once. At one fewer, the swap lands before the
 * measurement and the walk sees a link; at one more, it never lands before the open: both rows then fail (measured). */
const [NTH_AUTHOR, NTH_INTAKE, NTH_COACH] = [2, 2, 1];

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
      { attempt: 'author-1', file: 'd/page.html', item: 'body', class: 'unclassifiable-excluded', sha256: '', detectors: [], unread: 'not-a-regular-file' },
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
});
