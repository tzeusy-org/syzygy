import { describe, expect, it } from 'vitest';
import type { PartitionScreen } from './subsystem-partition.js';
import { namedSubsystems, subsystemPartitionOfRecord } from './subsystem-record.js';

// syzygy-fnry.10 (REQ-polaris-generation-034 version 2.102, review R-SUBSYS-SPEC-1 note 5): the render reads check's partition from the
// record under its closed form, re-screens its paths, and matches the draft's entries; every other case is Unknown with a fixed why.
// Every expected value is a literal.

const WORDS = 'manifest: 2 to 500 outer unit directories; top-level: otherwise, more than 2000 blobs and 2 to 500 top-level directories; whole: otherwise';
const RULES = [{ rule: 'subsystem-partition', ruleVersion: 1 }, { rule: 'subsystem-centrality', ruleVersion: 1 }];
const ADMIT: PartitionScreen = { isSecretPath: () => false, screenPath: () => undefined };
const ENTRIES = ['README.md', 'libs/cli/package.json', 'libs/core/package.json', 'libs/core/src/a.ts'].map((path) => ({ path, mode: '100644' }));
const MEMBER = {
  format: 'polaris-dossier-subsystem-partition/1', state: 'derived', rules: RULES, label: 'inferred', basis: 'manifest', words: WORDS, leftOut: 0, ranking: 'derived',
  subsystems: [
    { id: 'subsystem-1', path: '.', rules: [], centrality: 0, rank: 2 },
    { id: 'subsystem-2', path: 'libs/cli', rules: ['npm-package-manifest'], centrality: 0, rank: 3 },
    { id: 'subsystem-3', path: 'libs/core', rules: ['npm-package-manifest'], centrality: 1, rank: 1 },
  ],
};
const DRAFTED = { cards: [{ subsystem: 'subsystem-3' }], deferred: [{ subsystem: 'subsystem-1' }, { subsystem: 'subsystem-2' }] };
const why = (member: unknown, entries = ENTRIES as readonly { path: string; mode: string }[] | null, screen = ADMIT, drafted: unknown = DRAFTED): string | null => {
  const p = subsystemPartitionOfRecord(member, entries, screen, drafted);
  return p.state === 'unknown' ? p.why : null;
};
const withRow = (k: number, row: Record<string, unknown>) => ({ ...MEMBER, subsystems: MEMBER.subsystems.map((s, i) => (i === k ? { ...s, ...row } : s)) });

describe('subsystemPartitionOfRecord', () => {
  it('reads a well-formed member back as check wrote it', () => {
    expect(subsystemPartitionOfRecord(JSON.parse(JSON.stringify(MEMBER)), ENTRIES, ADMIT, DRAFTED)).toEqual(MEMBER);
  });

  it('is Unknown where the record holds no member, or holds the Unknown form', () => {
    expect(why(undefined)).toBe('the check record holds no subsystem partition');
    expect(why({ format: 'polaris-dossier-subsystem-partition/1', state: 'unknown', rules: RULES, why: 'anything' })).toBe('the check record holds the subsystem partition in its Unknown form');
  });

  it('is Unknown, never shown, for any member out of its closed form', () => {
    const malformed = 'the check record\'s subsystem partition does not hold its closed form';
    const cases: unknown[] = [
      null, [], { ...MEMBER, extra: 1 }, { ...MEMBER, words: 'other' }, { ...MEMBER, label: 'observed' }, { ...MEMBER, basis: 'flat' },
      { ...MEMBER, ranking: 'maybe' }, { ...MEMBER, leftOut: -1 }, { ...MEMBER, leftOut: 1.5 }, { ...MEMBER, rules: [RULES[0]] }, { ...MEMBER, subsystems: [] },
      withRow(1, { id: 'subsystem-9' }), withRow(1, { path: 'libs/core' }), withRow(1, { path: '.' }), withRow(1, { rules: ['made-up'] }),
      withRow(1, { rules: ['npm-package-manifest', 'npm-package-manifest'] }), withRow(1, { rank: 1 }), withRow(1, { rank: 4 }), withRow(1, { centrality: null }),
      { ...MEMBER, ranking: 'unknown' }, withRow(1, { note: 'x' }),
      // `.` second, with no `.` first: only the root-first rule refuses it.
      { ...MEMBER, subsystems: [{ ...MEMBER.subsystems[1], id: 'subsystem-1' }, { ...MEMBER.subsystems[0], id: 'subsystem-2' }, MEMBER.subsystems[2]] },
    ];
    expect(cases.map((member) => why(member))).toEqual(cases.map(() => malformed));
  });

  it('is Unknown where a path is not a directory of this render\'s listing, or the screen withholds it', () => {
    const withheld = 'the check record\'s subsystem partition names a path the run\'s screen does not admit';
    expect(why(withRow(1, { path: 'libs/gone' }))).toBe(withheld);
    expect(why(MEMBER, ENTRIES, { isSecretPath: (path) => path === 'libs/cli', screenPath: () => undefined })).toBe(withheld);
    expect(why(MEMBER, ENTRIES, { isSecretPath: () => false, screenPath: (path) => (path.startsWith('libs/cli/') ? 'denied-path' : undefined) })).toBe(withheld);
    expect(why(MEMBER, null)).toBe('the pinned tree could not be listed at this render');
  });

  it('is Unknown where the draft\'s entries do not name exactly the member\'s subsystems', () => {
    const mismatch = 'the draft\'s subsystems entries do not match the check record\'s subsystem partition';
    expect(why(MEMBER, ENTRIES, ADMIT, { cards: [{ subsystem: 'subsystem-3' }], deferred: [{ subsystem: 'subsystem-1' }] })).toBe(mismatch);
    expect(why(MEMBER, ENTRIES, ADMIT, { ...DRAFTED, deferred: [...DRAFTED.deferred, { subsystem: 'subsystem-4' }] })).toBe(mismatch);
    expect(why(MEMBER, ENTRIES, ADMIT, null)).toBe(mismatch);
  });

  it('reads an unranked member with null centralities and ranks', () => {
    const unranked = { ...MEMBER, ranking: 'unknown', subsystems: MEMBER.subsystems.map((s) => ({ ...s, centrality: null, rank: null })) };
    expect(subsystemPartitionOfRecord(unranked, ENTRIES, ADMIT, DRAFTED)).toEqual(unranked);
  });
});

describe('namedSubsystems', () => {
  it('names each identity once, cards first, each list in array order', () => {
    expect(namedSubsystems({ cards: [{ subsystem: 'b' }, { subsystem: 'a' }, 7], deferred: [{ subsystem: 'a' }, { subsystem: 'c' }, { subsystem: 1 }] })).toEqual(['b', 'a', 'c']);
    expect(namedSubsystems('x')).toEqual([]);
  });
});
