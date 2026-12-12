// Each session attempt's working directory, listed by the command at the hand-over and at the step's end, and the checker of
// those listings (syzygy-x0j4.14: `tasks.md` milestone 1's acceptance, "whose working directory, listed by the checker, holds no
// file outside the admitted set and the recipe"; PEX-REQ-003's oracle, "every file in every working directory is either a file of
// the admitted set, equal to it by digest, or one the capability built"; PEX-REQ-002 for the names the listings keep).
//
// Observable: the run record's attempt entries, and the checker's findings over them. Expected listings are literals: each path,
// kind, size and digest written out here (the digests are sha256 of the literal bytes the fixture writes, worked out outside the
// command). The sessions are the checker's own launchers, which write what the case needs where it needs it.
import { mkdirSync, readFileSync, renameSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { WITHHELD_LINE_MARKER, workingDirectoryFindings, type ListedEntry, type RecipeFile, type WorkingDirectoryRecord } from '@syzygy/polaris-explanation';
import { makeRepository, readJson, runExplain, sha256Hex, writeDeclaration } from './fixtures.testkit.js';
import { PLANTED_ASSIGNMENT, declaredDependencies, writeSessionRecipe } from './sessions.testkit.js';
import { authorStep, type LaunchRequest, type SessionLauncher } from './session-runner.js';
import type { PreparedRun } from './egress.js';
import { checkWorkingDirectories } from './working-directory-check.js';

const WIDE = '{"providers":[{"name":"fixture-provider","classes":["code-content","project-documentation","derived-composites"]}]}\n';
const MARKER = '[withheld: this content matched the secret-detection policy]';

/** The author attempt's working directory as handed over, entry by entry, in the walk's order (name order, depth first). */
const HANDED_OVER = [
  { path: 'handover.md', kind: 'file', size: 954, sha256: 'c10a6cda18b1e4d434514f2753cf43838c72c83ba5f54018dc25dd628aa0a6e6' },
  { path: 'out', kind: 'directory' },
  { path: 'recipe', kind: 'directory' },
  { path: 'recipe/author.md', kind: 'file', size: 28, sha256: '111b38e1fc03b2f385ba08abd96c0dfd4949b57de2689d2a8b5aaca1627c765c' },
  { path: 'recipe/settings.json', kind: 'file', size: 823, sha256: 'fda486010760e32c2269e6e1ffdfd2275f52194aa63c2aebb8155935cc077723' },
  { path: 'source', kind: 'directory' },
  { path: 'source/README.md', kind: 'file', size: 16, sha256: '328778ee8d1006e901d91fb65179b56b9f8c6adf508dfcbab1340f8ab3a5d7ed' },
  { path: 'source/src', kind: 'directory' },
  { path: 'source/src/main.py', kind: 'file', size: 17, sha256: 'b4d390126af96556abed81ca184c65fc40637fabc2f37b14857671e5c1616207' },
];

/** What the run built for the author attempt, in the order it built them. */
const BUILT = [
  { path: 'recipe/author.md', sha256: '111b38e1fc03b2f385ba08abd96c0dfd4949b57de2689d2a8b5aaca1627c765c' },
  { path: 'recipe/settings.json', sha256: 'fda486010760e32c2269e6e1ffdfd2275f52194aa63c2aebb8155935cc077723' },
  { path: 'handover.md', sha256: 'c10a6cda18b1e4d434514f2753cf43838c72c83ba5f54018dc25dd628aa0a6e6' },
];

/** A launcher standing in for a session: `act` does to the working directory what the case needs, and the attempt completes. */
function acting(act: (directory: string) => void): SessionLauncher {
  return {
    provider: undefined,
    origin: 'stand-in',
    async launch(request: LaunchRequest) {
      act(request.directory);
      return {
        launch: { mode: 'stand-in', from: 'author/' }, started: request.now(), ended: request.now(),
        exit: { unknown: 'a stand-in attempt has no process' },
        report: { end: 'completed', models: { unknown: 'x' }, usage: { 'input-tokens': 1, 'output-tokens': 2, 'cache-creation-input-tokens': 3, 'cache-read-input-tokens': 4 }, turns: 1, costUsd: { unknown: 'x' } },
      };
    },
  };
}

const writeAt = (directory: string, relative: string, text: string): void => {
  mkdirSync(dirname(join(directory, relative)), { recursive: true });
  writeFileSync(join(directory, relative), text);
};

/** One author run with the given session; answers the record and the recipe's files as the checker reads them. */
async function authorRun(act: (directory: string) => void): Promise<{ readonly record: Record<string, unknown>; readonly recipe: RecipeFile[]; readonly text: string; readonly out: string; readonly scratch: string }> {
  const scratch = tempDir('pex-wd-');
  const subject = join(scratch, 'subject');
  makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
  const out = join(scratch, 'out');
  const recipeDirectory = writeSessionRecipe(scratch);
  const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', recipeDirectory];
  const run = await runExplain(args, declaredDependencies(authorStep(acting(act))));
  expect(run.status).toBe(0);
  const recipe = ['author.md', 'settings.json'].map((path) => ({ path, bytes: readFileSync(join(recipeDirectory, path)) }));
  const text = readFileSync(join(out, 'run-record.json'), 'utf8');
  return { record: JSON.parse(text) as Record<string, unknown>, recipe, text, out, scratch };
}

const attemptOf = (record: Record<string, unknown>): Record<string, unknown> => (record['attempts'] as Record<string, unknown>[])[0]!;

describe("the run record lists each attempt's working directory at the hand-over and at the step's end (syzygy-x0j4.14)", () => {
  it('lists the author\'s hand-over as the admitted set, the recipe, the hand-over and an empty out/, and the end with what out/ came to hold', async () => {
    const { record } = await authorRun((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n'));
    expect(attemptOf(record)['workingDirectory']).toEqual({
      // What the run built: the hand-over's files beside source/ and out/, by path and digest.
      built: BUILT,
      handedOver: HANDED_OVER,
      atEnd: [
        ...HANDED_OVER.slice(0, 2),
        { path: 'out/index.html', kind: 'file', size: 19, sha256: '9a6f3de1eb38cf869dded8d82ad250a4800bf5e4dc2943f16fbacbe6bc13d8db' },
        ...HANDED_OVER.slice(2),
      ],
    });
  });

  it('keeps every name it lists screened: a name the policy matches is the withheld marker, flagged, and its value is in no record', async () => {
    const secretName = `out/${PLANTED_ASSIGNMENT}.html`;
    const { record, text } = await authorRun((directory) => writeAt(directory, secretName, '<p>named badly</p>\n'));
    const atEnd = (attemptOf(record)['workingDirectory'] as { atEnd: Record<string, unknown>[] }).atEnd;
    expect(atEnd.filter((entry) => String(entry['path']).startsWith('out/'))).toEqual([
      { path: `out/${MARKER}`, kind: 'file', size: 19, sha256: '10a14adcf7d1c3a00ea5b34df44f15dcd0321797eb0448b2f4b3bc039c77b32a', nameWithheld: true },
    ]);
    expect(text).not.toContain(PLANTED_ASSIGNMENT);
  });

  it("says Unknown, with why, for a working directory that came to hold more than the hand-over and out/'s limits allow", async () => {
    // 1,001 entries under out/ beside the 9 handed over: past the bound of 9 + 1,000 entries, so the listing is not taken whole.
    const { record } = await authorRun((directory) => {
      for (let at = 0; at < 1001; at += 1) writeFileSync(join(directory, 'out', `f${at}.txt`), '');
    });
    expect((attemptOf(record)['workingDirectory'] as { atEnd: unknown }).atEnd).toEqual({
      unknown: "the working directory was not listed at the step's end: it held more than 1009 entries, or files of more than 33556270 bytes, so it was not listed whole",
    });
  });

  it("says Unknown, with why, for a working directory whose files came to more bytes than the hand-over and out/'s limit allow", async () => {
    // One sparse file of 33 MiB and a byte under out/: past the bound of the 1,838 bytes handed over and out/'s 32 MiB, so the
    // listing stops before reading it, and the attempt's result, past out/'s limit, is not read either.
    const { record } = await authorRun((directory) => {
      writeFileSync(join(directory, 'out', 'large.bin'), '');
      truncateSync(join(directory, 'out', 'large.bin'), 33 * 1024 * 1024 + 1);
    });
    expect(attemptOf(record)['end']).toBe('unreadable-result');
    expect((attemptOf(record)['workingDirectory'] as { atEnd: unknown }).atEnd).toEqual({
      unknown: "the working directory was not listed at the step's end: it held more than 1009 entries, or files of more than 33556270 bytes, so it was not listed whole",
    });
  });

  it("says Unknown, with why, for a working directory the attempt replaced with a link, and lists nothing through it", async () => {
    const { record, text } = await authorRun((directory) => {
      const elsewhere = `${directory}-elsewhere`;
      renameSync(directory, elsewhere);
      writeFileSync(join(elsewhere, 'out', 'index.html'), '<p>PEX_SYNTHETIC_ELSEWHERE_77</p>\n');
      symlinkSync(elsewhere, directory);
    });
    const listed = attemptOf(record)['workingDirectory'] as { handedOver: unknown; atEnd: unknown };
    expect(listed.handedOver).toEqual(HANDED_OVER);
    expect(listed.atEnd).toEqual({ unknown: "the working directory was not listed at the step's end: it is not a directory where the run made it" });
    expect(text).not.toContain('PEX_SYNTHETIC_ELSEWHERE_77');
  });
});

describe('the hand-over listing is screened as the end listing is (the #1231 review\'s N1)', () => {
  it('records a name the policy matches, planted before the send, as the withheld marker, flagged, and its value nowhere', async () => {
    const scratch = tempDir('pex-wd-');
    const subject = join(scratch, 'subject');
    makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const out = join(scratch, 'out');
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', writeSessionRecipe(scratch)];
    let listed: WorkingDirectoryRecord | undefined;
    const sessions = async (run: PreparedRun) => {
      await run.workingDirectory('author-1');
      // The checker knows the layout: a file whose name the policy matches, beside out/ before the send is judged.
      writeFileSync(join(out, 'work', 'author-1', `${PLANTED_ASSIGNMENT}.txt`), 'planted\n');
      expect(await run.send('author-1', 'fixture-provider', async () => undefined)).toEqual({
        refused: expect.stringMatching(/^the working directory holds content that did not pass the check/u),
      });
      listed = await run.listing('author-1');
      return undefined;
    };
    expect((await runExplain(args, declaredDependencies(sessions))).status).toBe(0);
    const handedOver = listed!.handedOver as readonly ListedEntry[];
    expect(handedOver.filter((entry) => entry.nameWithheld === true)).toEqual([
      { path: MARKER, kind: 'file', size: 8, sha256: '60f97c7b5bf55c5f186c5d1c79c8e3b6929c83bf2766434df9f1e1b9069db73a', nameWithheld: true },
    ]);
    expect(JSON.stringify(listed)).not.toContain(PLANTED_ASSIGNMENT);
  });
});

describe('the checker: the working directory holds the admitted set, the recipe, the hand-over and out/, and nothing else (task 1.18)', () => {
  it('finds nothing in a run whose session wrote only under out/', async () => {
    const { record, recipe } = await authorRun((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n'));
    expect(workingDirectoryFindings(record as never, recipe)).toEqual([]);
  });

  it('names a file the session wrote beside out/, a source file it changed and one it removed', async () => {
    const { record, recipe } = await authorRun((directory) => {
      writeAt(directory, 'out/index.html', '<p>handed back</p>\n');
      writeAt(directory, 'notes.md', 'a note beside out/\n');
      writeFileSync(join(directory, 'source', 'README.md'), 'fixture subject, changed\n');
      renameSync(join(directory, 'source', 'src', 'main.py'), join(directory, 'out', 'main.py'));
    });
    expect(workingDirectoryFindings(record as never, recipe)).toEqual([
      'author-1: at the step\'s end source/README.md had changed: source/README.md (file, 25 bytes, sha256 199662b32860adbf0ddc7bbf5b2cd9285b4e91b1de98c497dab22acbe8dcfbbb), handed over as source/README.md (file, 16 bytes, sha256 328778ee8d1006e901d91fb65179b56b9f8c6adf508dfcbab1340f8ab3a5d7ed)',
      "author-1: at the step's end source/src/main.py was gone",
      "author-1: at the step's end the working directory held notes.md (file, 19 bytes, sha256 11e46a35cf4cf8655fae21fc6097979950e69fad3669e3421fae5ad570229e27) outside out/, which was not handed over",
    ]);
  });

  it('names a working directory not listed at the end, never reading it as clean', async () => {
    const { record, recipe } = await authorRun((directory) => {
      const elsewhere = `${directory}-elsewhere`;
      renameSync(directory, elsewhere);
      symlinkSync(elsewhere, directory);
    });
    expect(workingDirectoryFindings(record as never, recipe)).toEqual([
      "author-1: the working directory was not listed at the step's end: it is not a directory where the run made it",
    ]);
  });
});

describe("the checker over a run's files: the record, and the recipe read from its own directory", () => {
  it('finds nothing for a clean run, reading the recipe from the path the record names', async () => {
    const { out } = await authorRun((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n'));
    expect(await checkWorkingDirectories(join(out, 'run-record.json'))).toEqual([]);
  });

  it('names a recipe directory whose files are not the ones the run used, and holds the author attempt to them', async () => {
    const { out, scratch } = await authorRun((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n'));
    const other = join(scratch, 'other-recipe');
    mkdirSync(other);
    writeFileSync(join(other, 'author.md'), 'other instructions\n');
    const found = await checkWorkingDirectories(join(out, 'run-record.json'), other);
    expect(found[0]).toMatch(/^the recipe read from .*other-recipe \(identity [0-9a-f]{64}\) is not the one the run used \(identity [0-9a-f]{64}\)$/u);
    expect(found.slice(1)).toEqual([
      "author-1: the run's record of what it built holds recipe/author.md as sha256 111b38e1fc03b2f385ba08abd96c0dfd4949b57de2689d2a8b5aaca1627c765c, where the recipe and hand-over give bf0e44b416006848e1e8bdf57dde3cb8da125f7a73598709f7757eea0f494dce",
      "author-1: the run's record of what it built holds recipe/settings.json, which the recipe and hand-over do not give",
    ]);
  });

  it('finds nothing for a clean run whose author was given the author\'s view, and names a mismatched hand-over digest (polaris-explanation 0.2.10)', async () => {
    const scratch = tempDir('pex-wd-view-');
    const subject = join(scratch, 'subject');
    makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/main.py': "print('fixture')\n" });
    const standIn = join(scratch, 'stand-in');
    mkdirSync(standIn);
    writeFileSync(join(standIn, 'configuration.json'), '{"authorReadsUnscreenedClone": true}\n');
    const out = join(scratch, 'out');
    const recipeDirectory = writeSessionRecipe(scratch);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', recipeDirectory, '--stand-in', standIn];
    const run = await runExplain(args, declaredDependencies(authorStep(acting((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n')))));
    expect(run.status).toBe(0);
    const recordFile = join(out, 'run-record.json');
    expect((readJson(recordFile)['sends'] as { authorView: boolean }[]).map((send) => send.authorView)).toEqual([true]);
    expect(await checkWorkingDirectories(recordFile)).toEqual([]);
    // Flipping authorView to false in a copy of the record makes the checker hold author-1 to the non-view hand-over and flag the mismatch.
    const tampered = readJson(recordFile);
    (tampered['sends'] as { authorView: boolean }[])[0]!.authorView = false;
    const tamperedFile = join(scratch, 'tampered-record.json');
    writeFileSync(tamperedFile, JSON.stringify(tampered));
    expect(await checkWorkingDirectories(tamperedFile)).toEqual([
      "author-1: the run's record of what it built holds handover.md as sha256 2ea24b02c65f59ddd24f79c4445f48aded00765231db625a6ef8542bcd48f929, where the recipe and hand-over give c10a6cda18b1e4d434514f2753cf43838c72c83ba5f54018dc25dd628aa0a6e6",
    ]);
  });

  it('names each attempt of a record written before the listings, never reading it as clean', async () => {
    const { out, scratch } = await authorRun((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n'));
    const record = readJson(join(out, 'run-record.json'));
    for (const entry of record['attempts'] as Record<string, unknown>[]) delete entry['workingDirectory'];
    const older = join(scratch, 'older-record.json');
    writeFileSync(older, JSON.stringify(record));
    expect(await checkWorkingDirectories(older)).toEqual(['author-1: the run record holds no listing of its working directory (a record written before syzygy-x0j4.14)']);
  });

  it('passes for a redacted-span file holding redacted bytes and flags a digest mismatch if raw unredacted bytes are substituted (0.2.13)', async () => {
    const scratch = tempDir('pex-wd-redacted-');
    const subject = join(scratch, 'subject');
    const rawSettings = `ok = 1\n# guard before\n${PLANTED_ASSIGNMENT}\n# guard after\nend = 2\n`;
    const redactedSettings = `ok = 1\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\nend = 2\n`;
    makeRepository(subject, { 'README.md': 'fixture subject\n', 'src/settings.py': rawSettings });
    const out = join(scratch, 'out');
    const recipeDirectory = writeSessionRecipe(scratch);
    const args = ['--repo', subject, '--commit', 'HEAD', '--out', out, '--declaration', writeDeclaration(scratch, WIDE), '--budget', '1000', '--recipe', recipeDirectory];
    const run = await runExplain(args, declaredDependencies(authorStep(acting((directory) => writeAt(directory, 'out/index.html', '<p>handed back</p>\n')))));
    expect(run.status).toBe(0);
    const recordFile = join(out, 'run-record.json');
    expect(await checkWorkingDirectories(recordFile)).toEqual([]);

    // Swapping source/src/settings.py's handedOver digest to the raw unredacted blob digest fails the checker.
    const tampered = readJson(recordFile);
    const attempts = tampered['attempts'] as { workingDirectory: { handedOver: { path: string; sha256?: string }[]; atEnd: { path: string; sha256?: string }[] } }[];
    const rawDigest = sha256Hex(rawSettings);
    const redactedDigest = sha256Hex(redactedSettings);
    for (const entry of attempts[0]!.workingDirectory.handedOver) {
      if (entry.path === 'source/src/settings.py') entry.sha256 = rawDigest;
    }
    for (const entry of attempts[0]!.workingDirectory.atEnd) {
      if (entry.path === 'source/src/settings.py') entry.sha256 = rawDigest;
    }
    const tamperedFile = join(scratch, 'tampered-redacted.json');
    writeFileSync(tamperedFile, JSON.stringify(tampered));
    expect(await checkWorkingDirectories(tamperedFile)).toEqual([
      `author-1: the hand-over's source/src/settings.py differs from the admitted file (sha256 ${rawDigest}, admitted ${redactedDigest})`,
    ]);
  });
});
