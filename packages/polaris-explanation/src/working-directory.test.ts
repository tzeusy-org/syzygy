// The working-directory checker (syzygy-x0j4.14): one row per finding it can make, each from a listing that differs from a clean
// one in that respect alone, and the clean listing itself, which yields none. The hand-over's rows run for every role, held to what
// the run recorded it built (the #1231 review's S1). Expected findings and digests are literals.
import { describe, expect, it } from 'vitest';
import type { AttemptRecord } from './session.js';
import { authorExpectation, attemptDirectoryFindings, workingDirectoryFindings, type ListedEntry, type WorkingDirectoryRecord } from './working-directory.js';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);
const ADMITTED = [{ path: 'README.md', sha256: A }];
const BUILT = [{ path: 'handover.md', sha256: B }, { path: 'recipe/author.md', sha256: C }];

const CLEAN: readonly ListedEntry[] = [
  { path: 'handover.md', kind: 'file', size: 10, sha256: B },
  { path: 'out', kind: 'directory' },
  { path: 'recipe', kind: 'directory' },
  { path: 'recipe/author.md', kind: 'file', size: 3, sha256: C },
  { path: 'source', kind: 'directory' },
  { path: 'source/README.md', kind: 'file', size: 16, sha256: A },
];
const RESULT: ListedEntry = { path: 'out/index.html', kind: 'file', size: 4, sha256: 'd'.repeat(64) };

/** An attempt whose working directory is listed as given; every other field is the fixture's. */
function attempt(workingDirectory: WorkingDirectoryRecord, role: AttemptRecord['role'] = 'author'): AttemptRecord {
  const why = { unknown: 'fixture' };
  return {
    attempt: `${role}-1`, role, provider: 'fixture-provider', launch: { mode: 'stand-in', from: `${role}/` },
    limits: { wallClockSeconds: 60, maxTurns: 5 }, ceiling: { measure: 'output-tokens', amount: 1 }, started: 't0', ended: 't1', end: 'completed',
    exit: why, models: why, usage: { 'input-tokens': why, 'output-tokens': why, 'cache-creation-input-tokens': why, 'cache-read-input-tokens': why },
    turns: why, outputBytes: why, costUsd: why, charged: { measure: 'output-tokens', amount: 1, basis: 'ceiling' }, resultTaken: true, workingDirectory,
  };
}

const findings = (
  handedOver: WorkingDirectoryRecord['handedOver'],
  atEnd: WorkingDirectoryRecord['atEnd'] = [...CLEAN, RESULT],
  role: AttemptRecord['role'] = 'author',
): readonly string[] => attemptDirectoryFindings(attempt({ built: BUILT, handedOver, atEnd }, role), ADMITTED);
const ROLES = ['author', 'repair', 'coach', 'escalation'] as const;
const without = (path: string): ListedEntry[] => CLEAN.filter((entry) => entry.path !== path);
const replaced = (path: string, entry: ListedEntry): ListedEntry[] => CLEAN.map((each) => (each.path === path ? entry : each));

describe('the checker finds nothing in a working directory that held what it should', () => {
  it('a hand-over of the admitted set, the built files and an empty out/, and an end that differs only under out/', () => {
    expect(findings(CLEAN)).toEqual([]);
  });
});

describe.each(ROLES)('the hand-over of a %s attempt, held to what the run recorded it built', (role) => {
  it.each([
    ['not listed', { unknown: 'the working directory was not listed at the hand-over: it was gone' }, ['author-1: the working directory was not listed at the hand-over: it was gone']],
    ['a withheld name', [...CLEAN, { path: '[withheld]', kind: 'file', size: 1, sha256: A, nameWithheld: true } as const], [
      'author-1: the hand-over held an entry whose name the screen withheld ([withheld] (file, 1 bytes, sha256 ' + A + '))',
      'author-1: the hand-over held [withheld] (file, 1 bytes, sha256 ' + A + '), which is neither admitted nor one the run builds',
    ]],
    ['an entry neither a file nor a directory', [...CLEAN, { path: 'link', kind: 'other' } as const], ['author-1: the hand-over held link (other), which is neither a file nor a directory']],
    ['source/ lacking an admitted file', without('source/README.md'), ['author-1: the hand-over\'s source/ lacks the admitted file README.md']],
    ['source/ holding an admitted path with other bytes', replaced('source/README.md', { path: 'source/README.md', kind: 'file', size: 16, sha256: C }), [
      `author-1: the hand-over's source/README.md differs from the admitted file (sha256 ${C}, admitted ${A})`,
    ]],
    ['source/ holding a file not admitted', [...CLEAN, { path: 'source/extra.md', kind: 'file', size: 2, sha256: C } as const], [
      `author-1: the hand-over's source/ holds source/extra.md (file, 2 bytes, sha256 ${C}), which is not a file of the admitted set`,
    ]],
    ['no out/', without('out'), ['author-1: the hand-over held no out/ directory']],
    ['an out/ already holding a file', [...CLEAN, RESULT], [`author-1: the hand-over's out/ was not empty: it held out/index.html (file, 4 bytes, sha256 ${'d'.repeat(64)})`]],
    ['a file the run does not build', [...CLEAN, { path: 'notes.md', kind: 'file', size: 2, sha256: C } as const], [
      `author-1: the hand-over held notes.md (file, 2 bytes, sha256 ${C}), which is neither admitted nor one the run builds`,
    ]],
    ['a built file with other bytes', replaced('handover.md', { path: 'handover.md', kind: 'file', size: 10, sha256: C }), [
      `author-1: the hand-over's handover.md differs from the one the run builds (sha256 ${C}, expected ${B})`,
    ]],
    ['a built file missing', without('recipe/author.md'), ['author-1: the hand-over lacks recipe/author.md, which the run builds']],
    ['a directory the run does not build', [...CLEAN, { path: 'scratch', kind: 'directory' } as const], ['author-1: the hand-over held the directory scratch, which the run does not build']],
    // The review's planted pair: a stray copy beside the built files and an empty directory under source/.
    ['a stray file and an empty directory under source/', [...CLEAN, { path: 'source/empty', kind: 'directory' } as const, { path: 'stray-secret-copy.env', kind: 'file', size: 5, sha256: C } as const], [
      `author-1: the hand-over held stray-secret-copy.env (file, 5 bytes, sha256 ${C}), which is neither admitted nor one the run builds`,
      'author-1: the hand-over held the directory source/empty, which the run does not build',
    ]],
  ] as const)('names %s', (_name, handedOver, expected) => {
    // The end differs from the hand-over only under out/, so only the hand-over's finding is made.
    const atEnd = 'unknown' in handedOver ? [...CLEAN, RESULT] : [...handedOver.filter((entry) => !entry.path.startsWith('out')), { path: 'out', kind: 'directory' } as const, RESULT];
    expect(findings(handedOver, atEnd, role)).toEqual(expected.map((finding) => finding.replace(/^author-1: /u, `${role}-1: `)));
  });

  it('names what the run built as Unknown, since the files beside source/ and out/ cannot then be checked', () => {
    const stray = [...CLEAN, { path: 'stray-secret-copy.env', kind: 'file', size: 5, sha256: C } as const];
    expect(attemptDirectoryFindings(attempt({ built: { unknown: 'fixture' }, handedOver: stray, atEnd: stray }, role), ADMITTED)).toEqual([
      `${role}-1: what the run built for the ${role} is Unknown (fixture), so the hand-over's files outside source/ and out/ cannot be checked`,
    ]);
  });
});

describe('the admitted set', () => {
  it('names an admitted set that is Unknown, since source/ cannot then be checked', () => {
    expect(attemptDirectoryFindings(attempt({ built: BUILT, handedOver: CLEAN, atEnd: CLEAN }), { unknown: 'fixture' })).toEqual([
      'author-1: the admitted set is Unknown (fixture), so source/ cannot be checked',
      'author-1: the hand-over held the directory source, which the run does not build',
    ]);
  });
});

describe("the step's end", () => {
  it.each([
    ['not listed', { unknown: "the working directory was not listed at the step's end: it is not a directory where the run made it" }, [
      "author-1: the working directory was not listed at the step's end: it is not a directory where the run made it",
    ]],
    ['a handed-over file gone', without('handover.md'), ["author-1: at the step's end handover.md was gone"]],
    ['a handed-over file changed', replaced('source/README.md', { path: 'source/README.md', kind: 'file', size: 17, sha256: C }), [
      `author-1: at the step's end source/README.md had changed: source/README.md (file, 17 bytes, sha256 ${C}), handed over as source/README.md (file, 16 bytes, sha256 ${A})`,
    ]],
    ['a file added beside out/', [...CLEAN, { path: 'notes.md', kind: 'file', size: 2, sha256: C } as const], [
      `author-1: at the step's end the working directory held notes.md (file, 2 bytes, sha256 ${C}) outside out/, which was not handed over`,
    ]],
    ['out/ no longer a directory', replaced('out', { path: 'out', kind: 'other' }), [
      "author-1: at the step's end out/ was no longer a directory",
    ]],
  ] as const)('names %s', (_name, atEnd, expected) => {
    expect(findings(CLEAN, atEnd)).toEqual(expected);
  });
});

describe('what the run builds for an author attempt, as the checker derives it', () => {
  it('is each recipe file under recipe/, by its digest, and the hand-over the run writes for the attempt', () => {
    expect(authorExpectation('author-1', [{ path: 'author.md', bytes: new TextEncoder().encode('fixture author instructions\n') }])).toEqual([
      { path: 'recipe/author.md', sha256: '111b38e1fc03b2f385ba08abd96c0dfd4949b57de2689d2a8b5aaca1627c765c' },
      { path: 'handover.md', sha256: 'c10a6cda18b1e4d434514f2753cf43838c72c83ba5f54018dc25dd628aa0a6e6' },
    ]);
  });

  it("gives the hand-over of the author's view to an attempt given the view (polaris-explanation 0.2.10)", () => {
    expect(authorExpectation('author-1', [{ path: 'author.md', bytes: new TextEncoder().encode('fixture author instructions\n') }], true)).toEqual([
      { path: 'recipe/author.md', sha256: '111b38e1fc03b2f385ba08abd96c0dfd4949b57de2689d2a8b5aaca1627c765c' },
      { path: 'handover.md', sha256: '2ea24b02c65f59ddd24f79c4445f48aded00765231db625a6ef8542bcd48f929' },
    ]);
  });

  it("holds an author attempt whose send carried the view to the view's hand-over, and one whose send did not to the other", () => {
    const recipe = [{ path: 'author.md', bytes: new TextEncoder().encode('fixture author instructions\n') }];
    const send = (authorView: boolean) => ({ attempt: 'author-1', provider: 'p', classes: [], instant: 'i', outcome: 'sent' as const, authorView });
    const record = (authorView: boolean) => ({ admitted: ADMITTED, attempts: [attempt({ built: BUILT, handedOver: CLEAN, atEnd: CLEAN })], sends: [send(authorView)] });
    const handover = (findings: readonly string[]): string | undefined => findings.find((finding) => finding.includes('holds handover.md'));
    expect(handover(workingDirectoryFindings(record(true), recipe))).toContain('give 2ea24b02c65f59ddd24f79c4445f48aded00765231db625a6ef8542bcd48f929');
    expect(handover(workingDirectoryFindings(record(false), recipe))).toContain('give c10a6cda18b1e4d434514f2753cf43838c72c83ba5f54018dc25dd628aa0a6e6');
  });

  it("holds an author attempt's record of what the run built to it, and every other role's hand-over to that record alone", () => {
    const recipe = [{ path: 'author.md', bytes: new TextEncoder().encode('fixture author instructions\n') }];
    const record = (role: AttemptRecord['role']) => ({ admitted: ADMITTED, attempts: [attempt({ built: BUILT, handedOver: CLEAN, atEnd: CLEAN }, role)], sends: [] });
    // BUILT carries the fixture's digests, not the recipe's: an author attempt's record of it is held to the recipe.
    expect(workingDirectoryFindings(record('author'), recipe)).toEqual([
      `author-1: the run's record of what it built holds recipe/author.md as sha256 ${C}, where the recipe and hand-over give 111b38e1fc03b2f385ba08abd96c0dfd4949b57de2689d2a8b5aaca1627c765c`,
      `author-1: the run's record of what it built holds handover.md as sha256 ${B}, where the recipe and hand-over give c10a6cda18b1e4d434514f2753cf43838c72c83ba5f54018dc25dd628aa0a6e6`,
    ]);
    for (const role of ['repair', 'coach', 'escalation'] as const) expect(workingDirectoryFindings(record(role), recipe)).toEqual([]);
  });

  it("names a file the author's derived set gives that the run's record lacks, and one the record holds that it does not give", () => {
    const derived = [{ path: 'handover.md', sha256: B }, { path: 'recipe/settings.json', sha256: A }];
    expect(attemptDirectoryFindings(attempt({ built: BUILT, handedOver: CLEAN, atEnd: CLEAN }), ADMITTED, derived)).toEqual([
      "author-1: the run's record of what it built lacks recipe/settings.json, which the recipe and hand-over give",
      "author-1: the run's record of what it built holds recipe/author.md, which the recipe and hand-over do not give",
    ]);
  });
});
