import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { changelogTimelineUnknown, deriveChangelogTimeline, type ChangelogTimeline } from './changelog-timeline.js';
import { GitObjectReadRefusal, type VerifiedBlob } from './git-object-reader.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

// syzygy-5dhm.47 (REQ-polaris-generation-034 version 2.61): the changelogTimeline member from a tree listing, the bound policy's screen
// and a reader double that fails the test on any path the stated dispositions do not read. Expected members, counts and entries are
// literals written from the fixture before the driver ran. Planted secret values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICY_V2 = new Uint8Array(readFileSync(path.join(ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v2.json')));
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const SECRET_NAME = ['gh', 'p_', 'k'.repeat(36)].join('');

let V2: DossierScreen;
beforeAll(() => {
  const load = buildDossierScreen(POLICY_V2, true, SUBJECT, 'public');
  if (!load.ok) throw new Error(load.why);
  V2 = load.screen;
});

const idOf = (p: string): string => createHash('sha1').update(p).digest('hex');
type Tree = Record<string, string | { readonly mode: string } | Uint8Array>;
function fixture(tree: Tree, mayRead: readonly string[], refuse: readonly string[] = []) {
  const asked: string[] = [];
  const entries = Object.entries(tree).map(([p, v]) => ({ path: p, mode: typeof v === 'object' && !(v instanceof Uint8Array) ? v.mode : '100644', id: idOf(p) }));
  const read = async (p: string): Promise<VerifiedBlob> => {
    asked.push(p);
    if (!mayRead.includes(p)) throw new Error(`the reader double was asked for ${JSON.stringify(p)}, which the dispositions do not read`);
    if (refuse.includes(p)) throw new GitObjectReadRefusal('corrupt-object', 'refused by the double');
    const v = tree[p]!;
    return { path: p, mode: '100644', id: idOf(p), bytes: v instanceof Uint8Array ? v : new TextEncoder().encode(v as string) };
  };
  return { entries, read, asked };
}
// A run whose statement lists project documentation, the class the policy admits these files under.
const CONSENTED = ['code-content', 'project-documentation'];
const derive = (f: ReturnType<typeof fixture>, consented: readonly string[] | null = CONSENTED): Promise<ChangelogTimeline> =>
  deriveChangelogTimeline({ entries: f.entries, screen: V2, consented, read: f.read });
const derived = (m: ChangelogTimeline) => { if (m.state !== 'derived') throw new Error('expected a derived member'); return m; };
const observedFile = (p: string, form: string, entries: number, valuesLeftOut = 0) => ({ path: p, form, epistemic: 'observed', unknownReason: null, entries, valuesLeftOut });
const unknownFile = (p: string, form: string, unknownReason: string) => ({ path: p, form, epistemic: 'unknown', unknownReason, entries: null, valuesLeftOut: null });

const TREE: Tree = {
  'CHANGELOG.md': '# Changelog\n\n## [Unreleased]\n\n## [1.1.0] - 2019-02-15\n- Fixed 1.0.1 regression\n\n## [1.0.0] - 2017-06-20\n',
  'docs/HISTORY.rst': 'History\n=======\n\n2.0 (June 3, 2010)\n------------------\n\n1.9 (2009-13-01)\n----------------\n',
  'NEWS': 'Version 3.1\n  * Fixed 3.0.2 bug\n3.0.2 / 2021-03-04\n',
  'pkg/a/CHANGES.txt': 'Nothing has been released yet.\n',
  'README.md': '## 9.9.9 - 2020-01-01\n',
};
const READ = ['CHANGELOG.md', 'NEWS', 'docs/HISTORY.rst', 'pkg/a/CHANGES.txt'];

describe('changelogTimeline: changelog-heading v1 under declared-source policy 2.0.0', () => {
  it('admits the fixture paths (precondition)', () => {
    for (const p of READ) expect(V2.screenPath(p), p).toBeUndefined();
  });

  it('derives one timeline per file in each of the three forms, and states a file with no version heading Unknown', async () => {
    const f = fixture(TREE, READ);
    const m = derived(await derive(f));
    expect([...f.asked].sort()).toEqual(READ);
    expect(m.format).toBe('polaris-dossier-changelog-timeline/1');
    const r = m.recognizer;
    expect([r.rule, r.ruleVersion, r.label, r.candidates, r.secretPathsLeftOut, r.setApart, r.observed, r.unknown, r.valuesLeftOut, r.entries])
      .toEqual(['changelog-heading', 1, 'observed', 4, 0, 0, 3, 1, 0, 6]);
    expect(r.files).toEqual([
      observedFile('CHANGELOG.md', 'markdown', 2), observedFile('NEWS', 'text', 2), observedFile('docs/HISTORY.rst', 'rst', 2),
      unknownFile('pkg/a/CHANGES.txt', 'text', 'no-version-heading'),
    ]);
    expect(m.timelines.map((t) => [t.path, t.form, t.blob, t.entries, t.dated, t.earliest, t.latest, t.entriesNotListed])).toEqual([
      ['CHANGELOG.md', 'markdown', idOf('CHANGELOG.md'), 2, 2, '2017-06-20', '2019-02-15', 0],
      ['NEWS', 'text', idOf('NEWS'), 2, 1, '2021-03-04', '2021-03-04', 0],
      ['docs/HISTORY.rst', 'rst', idOf('docs/HISTORY.rst'), 2, 1, '2010-06-03', '2010-06-03', 0],
    ]);
    expect(m.timelines.flatMap((t) => t.listed).map((e) => [e.id, e.version, e.writtenDate, e.date, e.line, e.quote, e.epistemic])).toEqual([
      ['_release-1', '1.1.0', '2019-02-15', '2019-02-15', 5, '## [1.1.0] - 2019-02-15', 'observed'],
      ['_release-2', '1.0.0', '2017-06-20', '2017-06-20', 8, '## [1.0.0] - 2017-06-20', 'observed'],
      ['_release-3', '3.1', null, null, 1, 'Version 3.1', 'observed'],
      ['_release-4', '3.0.2', '2021-03-04', '2021-03-04', 3, '3.0.2 / 2021-03-04', 'observed'],
      ['_release-5', '2.0', 'June 3, 2010', '2010-06-03', 4, '2.0 (June 3, 2010)', 'observed'],
      ['_release-6', '1.9', '2009-13-01', null, 7, '1.9 (2009-13-01)', 'observed'],
    ]);
    const text = JSON.stringify(m);
    for (const word of ['README', '9.9.9', 'Unreleased', '1.0.1', '3.0.2 bug']) expect(text).not.toContain(word);
  });

  it('leaves a secret path out unnamed, sets apart vendored and generated paths, and names the rest Unknown with their reasons', async () => {
    const secret = `keys/${SECRET_NAME}/CHANGELOG.md`;
    const tree: Tree = {
      [secret]: '## 1.0.0\n', 'node_modules/x/CHANGELOG.md': '## 1.0.0\n', 'dist/NEWS': '1.0.0\n',
      'lib/CHANGELOG.md': { mode: '120000' }, 'src/refused/NEWS.txt': '1.0.0\n', 'src/bytes/NEWS.txt': new Uint8Array([0xff]),
      'src/secret/NEWS.txt': `1.0.0\ntoken ${SECRET_NAME}\n`, 'web/NEWS': '1.0.0\n',
    };
    const f = fixture(tree, ['src/bytes/NEWS.txt', 'src/refused/NEWS.txt', 'src/secret/NEWS.txt'], ['src/refused/NEWS.txt']);
    const m = derived(await derive(f));
    const r = m.recognizer;
    expect([r.candidates, r.secretPathsLeftOut, r.setApart, r.observed, r.unknown, r.entries]).toEqual([8, 1, 2, 0, 5, 0]);
    expect(r.files).toEqual([
      unknownFile('src/bytes/NEWS.txt', 'text', 'not-utf8-text'), unknownFile('src/refused/NEWS.txt', 'text', 'object-read-refused'),
      unknownFile('src/secret/NEWS.txt', 'text', 'secret-detector-match'), unknownFile('lib/CHANGELOG.md', 'markdown', 'symbolic-link'), unknownFile('web/NEWS', 'text', 'unknown-extraction-class'),
    ]);
    expect(m.timelines).toEqual([]);
    const text = JSON.stringify(m);
    for (const word of [SECRET_NAME, 'keys', 'node_modules', 'dist/']) expect(text).not.toContain(word);
  });

  it('leaves out an entry whose heading the value checks refuse, and counts it on its file', async () => {
    const long = `## [1.0.0](https://example.invalid/${'a'.repeat(300)}) (2020-01-01)`;
    const tree: Tree = { 'CHANGELOG.md': `${long}\n\n## 2.0.0\n`, 'NEWS': '1.0.0\t(2020-01-01)\n' };
    const m = derived(await derive(fixture(tree, ['CHANGELOG.md', 'NEWS'])));
    expect(m.recognizer.files).toEqual([observedFile('CHANGELOG.md', 'markdown', 1, 1), observedFile('NEWS', 'text', 0, 1)]);
    expect([m.recognizer.observed, m.recognizer.unknown, m.recognizer.valuesLeftOut, m.recognizer.entries]).toEqual([2, 0, 2, 1]);
    expect(m.timelines.map((t) => [t.path, t.entries, t.valuesLeftOut, t.listed.map((e) => e.version)])).toEqual([['CHANGELOG.md', 1, 1, ['2.0.0']]]);
  });

  it('states a body a screen double retains with lines withheld Unknown, redacted-body, and reads no heading from it', async () => {
    const retaining: DossierScreen = { ...V2, screenTargetBody: () => ({ kind: 'redacted', retained: '## 1.0.0\n', retainedLines: ['## 1.0.0'], lineByteOffsets: [0], originalBytes: 9, contentSha256: '0'.repeat(64), withheld: [2], detectorIds: ['x'] }) };
    const f = fixture({ 'CHANGELOG.md': '## 1.0.0\n' }, ['CHANGELOG.md']);
    const m = derived(await deriveChangelogTimeline({ entries: f.entries, screen: retaining, consented: CONSENTED, read: f.read }));
    expect(m.recognizer.files).toEqual([unknownFile('CHANGELOG.md', 'markdown', 'redacted-body')]);
    expect(m.timelines).toEqual([]);
  });

  it('leaves out a heading a secret detector matches although the whole body passed, as a screen double makes it', async () => {
    // The real screen excludes such a body whole first; a double that admits the body isolates the check on each quote.
    const quoteMatching: DossierScreen = { ...V2, screenTargetBody: () => ({ kind: 'admitted' }), screenBody: (value: string) => (value.includes('7.7.7') ? 'secret-detector-match' : V2.screenBody(value)) };
    const f = fixture({ 'CHANGELOG.md': '## 7.7.7\n\n## 1.0.0\n' }, ['CHANGELOG.md']);
    const m = derived(await deriveChangelogTimeline({ entries: f.entries, screen: quoteMatching, consented: CONSENTED, read: f.read }));
    expect(m.recognizer.files).toEqual([observedFile('CHANGELOG.md', 'markdown', 1, 1)]);
    expect(m.timelines.map((t) => [t.path, t.valuesLeftOut, t.listed.map((e) => e.version)])).toEqual([['CHANGELOG.md', 1, ['1.0.0']]]);
    expect(JSON.stringify(m)).not.toContain('7.7.7');
  });

  it('withholds a file whose class the statement does not list, or that no statement lists, unread', async () => {
    for (const consented of [['code-content'], null]) {
      const m = derived(await derive(fixture({ 'CHANGELOG.md': '## 1.0.0\n' }, []), consented));
      expect(m.recognizer.files).toEqual([unknownFile('CHANGELOG.md', 'markdown', 'class-not-consented')]);
    }
  });

  it('reads at most 200 files and lists at most 2000 entries, counting the rest', async () => {
    const tree: Tree = {};
    for (let i = 0; i < 201; i++) tree[`p${String(i).padStart(3, '0')}/CHANGES.txt`] = '1.0.0\n';
    tree['a/CHANGES.txt'] = Array.from({ length: 2001 }, (_, i) => `1.${i}.0`).join('\n');
    const reads = Object.keys(tree).sort().slice(0, 200);
    const m = derived(await derive(fixture(tree, reads)));
    const r = m.recognizer;
    expect([r.candidates, r.observed, r.unknown, r.entries, r.files.length, r.filesNotListed]).toEqual([202, 200, 2, 2200, 200, 2]);
    const a = m.timelines[0]!;
    expect([a.path, a.entries, a.listed.length, a.entriesNotListed, a.listed.at(-1)!.id]).toEqual(['a/CHANGES.txt', 2001, 2000, 1, '_release-2000']);
    expect(m.timelines.slice(1).every((t) => t.listed.length === 0 && t.entriesNotListed === 1)).toBe(true);
  });

  it('is Unknown with the reader refusal when the tree cannot be listed', () => {
    expect(changelogTimelineUnknown('corrupt-object')).toEqual({ format: 'polaris-dossier-changelog-timeline/1', state: 'unknown', why: 'the pinned tree could not be listed (corrupt-object)' });
  });

  it('extracts dated rationale cards under dated version headings, skips undated/fenced lines, and withholds secret-matching lines fail-closed (version 2.110)', async () => {
    const changelog = [
      '# Changelog',
      '',
      '## [2.1.0] - 2026-04-12',
      '- Why: switched to bounded queues to prevent memory exhaustion',
      '- Added retry jitter because synchronized retries caused thundering herds',
      '- Plain feature line with no reason',
      '```md',
      'Why: inside a fenced code block so never extracted',
      '```',
      '',
      '## [2.0.0]',
      '- Why: undated heading never produces a dated rationale card',
      '',
      '## [1.9.0] - 2025-11-01',
      '- Rationale: dropped legacy parser due to quadratic backtracking',
      '- Swapped queue backend (reason: bounded tail latency)',
      '- Disabled auto-flush; rationale: too slow on cold disks',
      '- Trailing bare reason:',
    ].join('\n');
    const f = fixture({ 'CHANGELOG.md': changelog }, ['CHANGELOG.md']);
    const m = derived(await derive(f));
    expect(m.rationaleCards).toEqual([
      {
        id: '_rationale-1', releaseId: '_release-1', version: '2.1.0', date: '2026-04-12',
        path: 'CHANGELOG.md', line: 4, blob: idOf('CHANGELOG.md'),
        quote: 'Why: switched to bounded queues to prevent memory exhaustion', epistemic: 'observed',
      },
      {
        id: '_rationale-2', releaseId: '_release-1', version: '2.1.0', date: '2026-04-12',
        path: 'CHANGELOG.md', line: 5, blob: idOf('CHANGELOG.md'),
        quote: 'Added retry jitter because synchronized retries caused thundering herds', epistemic: 'observed',
      },
      {
        id: '_rationale-3', releaseId: '_release-3', version: '1.9.0', date: '2025-11-01',
        path: 'CHANGELOG.md', line: 15, blob: idOf('CHANGELOG.md'),
        quote: 'Rationale: dropped legacy parser due to quadratic backtracking', epistemic: 'observed',
      },
      {
        id: '_rationale-4', releaseId: '_release-3', version: '1.9.0', date: '2025-11-01',
        path: 'CHANGELOG.md', line: 16, blob: idOf('CHANGELOG.md'),
        quote: 'Swapped queue backend (reason: bounded tail latency)', epistemic: 'observed',
      },
      {
        id: '_rationale-5', releaseId: '_release-3', version: '1.9.0', date: '2025-11-01',
        path: 'CHANGELOG.md', line: 17, blob: idOf('CHANGELOG.md'),
        quote: 'Disabled auto-flush; rationale: too slow on cold disks', epistemic: 'observed',
      },
    ]);
    expect(m.rationaleValuesLeftOut).toBeUndefined();
    expect(m.recognizer.valuesLeftOut).toBe(0);

    // Secret-matching rationale line is withheld fail-closed and counted separately in rationaleValuesLeftOut (NOT heading valuesLeftOut);
    // a rationale under a refused heading is neither admitted nor counted in rationaleValuesLeftOut.
    const quoteMatching: DossierScreen = {
      ...V2,
      screenTargetBody: () => ({ kind: 'admitted' }),
      screenBody: (value: string) => (value.includes('SECRET_VAL') || value.includes('9.9.9') ? 'secret-detector-match' : V2.screenBody(value)),
    };
    const fSec = fixture({
      'CHANGELOG.md': [
        '## [9.9.9] - 2025-02-01',
        '- Why: under a refused heading with SECRET_VAL',
        '',
        '## [1.0.0] - 2025-01-01',
        '- Why: leaked SECRET_VAL here',
        `- Why: ${'x'.repeat(300)}`,
        '- Why: safe reason',
      ].join('\n'),
    }, ['CHANGELOG.md']);
    const mSec = derived(await deriveChangelogTimeline({ entries: fSec.entries, screen: quoteMatching, consented: CONSENTED, read: fSec.read }));
    expect(mSec.rationaleCards?.map(c => c.quote)).toEqual(['Why: safe reason']);
    expect(mSec.recognizer.valuesLeftOut).toBe(1); // strictly the 1 refused version heading (9.9.9)
    expect(mSec.timelines[0]!.valuesLeftOut).toBe(1);
    expect(mSec.rationaleValuesLeftOut).toBe(2); // secret-matching + >200-char rationale lines under admitted 1.0.0
    expect(JSON.stringify(mSec)).not.toContain('SECRET_VAL');
  });
});
