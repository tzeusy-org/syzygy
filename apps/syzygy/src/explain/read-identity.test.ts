// The result readers read only the file a walk saw (syzygy-x0j4.22, the #1215 review's S2). `O_NOFOLLOW` refuses a link in a
// path's last component only: a directory the walk saw may be swapped for a link to another directory before the file under it
// is opened, and the open follows that link. So each reader passes what its walk's `lstat` saw, and `readBounded` refuses a file
// opened by another device or inode.
//
// The swap is a race no real process holds still, so the checker holds it: `open` from node:fs/promises is wrapped so that, at
// the moment a reader opens the one file named, the directory above it becomes a link to a directory outside, holding a file of
// the same name with a synthetic canary. Every other call goes to node unchanged. Observable: the run record, every file under
// the output directory, and what `readBounded` returns. The three readers that walk before they read: the stand-in author's
// result (readAuthorOut), an attempt's out/ at intake (egress), and the stand-in coach's assessment (the command).
import { mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { CANDIDATE, asText, runAssessed, wellFormed } from './assessment-fixtures.testkit.js';
import { filesUnder, makeRepository, readJson, runExplain, writeDeclaration } from './fixtures.testkit.js';
import { declaredDependencies, writeSessionRecipe } from './sessions.testkit.js';
import { authorStep, type SessionLauncher } from './session-runner.js';
import { readBounded } from './publish-step.js';

const swap = vi.hoisted(() => ({ at: undefined as ((file: string) => void) | undefined }));

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  const open: typeof actual.open = async (file, ...rest) => {
    swap.at?.(String(file));
    return actual.open(file, ...rest);
  };
  return { ...actual, open, default: { ...actual, open } };
});

afterEach(() => {
  swap.at = undefined;
});

/** A synthetic canary, never a secret: a byte of it in any output means a file outside was read in. */
const OUTSIDE = 'PEX_SYNTHETIC_OUTSIDE_c0a7';

/** Arms the swap: when a reader opens a file whose path ends with `suffix`, the directory holding it is moved aside and a link to
 * a directory outside, holding `name` with `text`, takes its place. Once. */
function swapAt(suffix: string, name: string, text: string): { readonly done: () => boolean } {
  let done = false;
  swap.at = (file) => {
    if (done || !file.endsWith(suffix)) return;
    done = true;
    const directory = dirname(file);
    const outside = `${directory}-outside`;
    mkdirSync(outside);
    writeFileSync(join(outside, name), text);
    renameSync(directory, `${directory}-seen`);
    symlinkSync(outside, directory);
  };
  return { done: () => done };
}

const holdersOf = (out: string, marker: string): string[] => filesUnder(out).filter((file) => readFileSync(join(out, file), 'utf8').includes(marker));

describe('readBounded: the file opened must be the one the walk saw (x0j4.22, review S2)', () => {
  it('reads through a directory swapped for a link when given nothing to compare, and refuses the file when given what lstat saw', async () => {
    const scratch = tempDir('pex-s2-');
    mkdirSync(join(scratch, 'out', 'd'), { recursive: true });
    writeFileSync(join(scratch, 'out', 'd', 'page.html'), '<p>inside</p>\n');
    const file = join(scratch, 'out', 'd', 'page.html');
    const seen = await lstat(file);
    // The hazard: with the parent swapped, the open follows it, and without an identity the outside file is read.
    swapAt('/out/d/page.html', 'page.html', `${OUTSIDE}\n`);
    expect(new TextDecoder().decode(await readBounded(file, 100) as Uint8Array)).toBe(`${OUTSIDE}\n`);
    // With what the walk saw, the file opened is another, and is not read.
    expect(await readBounded(file, 100, seen)).toBe('not-a-file');
    // The file the walk saw, still where the swap moved it, reads with its own identity.
    expect(new TextDecoder().decode(await readBounded(join(scratch, 'out', 'd-seen', 'page.html'), 100, seen) as Uint8Array)).toBe('<p>inside</p>\n');
  });
});

describe('each reader that walks passes what it saw, so a swapped directory is not read through (x0j4.22, review S2)', () => {
  it("the stand-in author's result: a file under a swapped directory is a fault, and nothing outside is read", async () => {
    const swapped = swapAt('/author/out/d/page.html', 'page.html', `<p>${OUTSIDE}</p>\n`);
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
    const swapped = swapAt('/out/d/page.html', 'page.html', `<p>${OUTSIDE}</p>\n`);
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
    const swapped = swapAt('/coach/out/assessment.json', 'assessment.json', asText(outside));
    const run = await runAssessed(asText(wellFormed()));
    expect(swapped.done()).toBe(true);
    const assessments = run.record['assessments'] as Record<string, unknown>[];
    expect(assessments.map((entry) => [entry['valid'], entry['reasons']])).toEqual([
      [false, ["no assessment was read: the stand-in's recorded out/assessment.json is not a regular file"]],
    ]);
    expect(holdersOf(run.out, OUTSIDE)).toEqual([]);
  });
});
