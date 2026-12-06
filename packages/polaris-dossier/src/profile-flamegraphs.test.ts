import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PROFILE_FLAMEGRAPH_RULE, PROFILE_LABEL_LIMIT, PROFILE_MAX_BYTES, PROFILE_MAX_DEPTH, PROFILE_MAX_FIGURES, PROFILE_MAX_FRAMES,
  PROFILE_MAX_LINES, PROFILE_READ_LIMIT, type QuantitativeEvaluation,
} from '@syzygy/polaris-generation-core/live';
import { GitObjectReadRefusal, type TreeEntry, type VerifiedBlob } from './git-object-reader.js';
import { deriveProfileFlamegraphs, hasReadableProfileCandidates, profileFlamegraphsUnreadable } from './profile-flamegraphs.js';
import { moduleOfFrame, parseCollapsedStacks, parsePprofText, parseSpeedscopeJson, profileFormatOf } from './profile-parse.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

const REAL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const V3_POLICY_BYTES = new Uint8Array(fs.readFileSync(path.join(REAL_ROOT, '.syzygy/governance/policies/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json')));

function v3Screen(visibility: 'public' | 'private' = 'public'): DossierScreen {
  const loaded = buildDossierScreen(V3_POLICY_BYTES, true, null, visibility);
  if (!loaded.ok) throw new Error(loaded.why);
  return loaded.screen;
}

const EVAL: QuantitativeEvaluation = {
  run: 'run-profile-test',
  repositoryId: 'example-repo',
  pin: 'a'.repeat(40),
  draftSha256: 'b'.repeat(64),
  asOf: '2026-12-06T12:00:00.000Z',
};
const HOME = { kind: 'section', target: 'perf' } as const;

const COLLAPSED_VALID = [
  'main;net/http.Serve;encoding/json.Marshal 30',
  'main;net/http.Serve;runtime.mallocgc 20',
  'main;db.Query;sql.Exec 50',
].join('\n') + '\n';

const PPROF_VALID = [
  'Type: cpu',
  'Time: 2026-11-20 10:00:00 UTC',
  'Duration: 30.00s, Total samples = 1.20s (4.00%)',
  'Showing top 20 nodes out of 150',
  'Showing nodes accounting for 1200ms, 100% of 1200ms total',
  '      flat  flat%   sum%        cum   cum%',
  '     500ms 41.67% 41.67%      800ms 66.67%  net/http.(*Server).Serve',
  '     0.40s 33.33% 75.00%      400ms 33.33%  runtime.mallocgc',
  '     300ms 25.00% 100.00%     300ms 25.00%  encoding/json.Marshal',
  '       0ms  0.00% 100.00%      800ms 66.67%  main.main',
].join('\n') + '\n';

const SPEEDSCOPE_SAMPLED = JSON.stringify({
  $schema: 'https://www.speedscope.app/file-format-schema.json',
  version: '0.0.1',
  shared: {
    frames: [
      { name: 'handleRequest', file: 'packages/http/src/server.ts' },
      { name: 'encodeReply', file: 'packages/codec/src/json.ts' },
      { name: 'queryRows', file: 'packages/db/src/pool.ts' },
    ],
  },
  profiles: [{
    type: 'sampled',
    name: 'CPU',
    unit: 'milliseconds',
    startValue: 0,
    endValue: 100,
    samples: [[0, 1], [0, 2], [0]],
    weights: [40, 50, 10],
  }],
});

const SPEEDSCOPE_EVENTED = JSON.stringify({
  version: '0.0.1',
  shared: {
    frames: [
      { name: 'worker::run' },
      { name: 'parser::lex' },
      { name: 'storage::flush' },
    ],
  },
  profiles: [{
    type: 'evented',
    name: 'Trace',
    unit: 'microseconds',
    startValue: 0,
    endValue: 100,
    events: [
      { type: 'O', frame: 0, at: 0 },
      { type: 'O', frame: 1, at: 10 },
      { type: 'C', frame: 1, at: 60 },
      { type: 'O', frame: 2, at: 60 },
      { type: 'C', frame: 2, at: 90 },
      { type: 'C', frame: 0, at: 100 },
    ],
  }],
});

describe('committed profile path and module recognition', () => {
  it('recognizes collapsed stacks, pprof text, and speedscope JSON suffixes', () => {
    expect(profileFormatOf('docs/profiles/cpu.folded.txt')).toBe('collapsed-stacks');
    expect(profileFormatOf('docs/profiles/cpu.collapsed.txt')).toBe('collapsed-stacks');
    expect(profileFormatOf('docs/profiles/cpu.stacks.txt')).toBe('collapsed-stacks');
    expect(profileFormatOf('profiles/cpu.folded')).toBe('collapsed-stacks');
    expect(profileFormatOf('docs/profiles/cpu.pprof.txt')).toBe('pprof-text');
    expect(profileFormatOf('profiles/cpu.pprof')).toBe('pprof-text');
    expect(profileFormatOf('profiles/cpu.speedscope.json')).toBe('speedscope-json');
    expect(profileFormatOf('docs/notes.txt')).toBeUndefined();
    expect(profileFormatOf('package.json')).toBeUndefined();
    expect(profileFormatOf('.folded')).toBeUndefined();
  });

  it('derives deterministic module identities across Go, Rust, dotted and file-backed frames', () => {
    expect(moduleOfFrame('net/http.(*Server).Serve')).toBe('net/http');
    expect(moduleOfFrame('net/http.(*conn).readRequest')).toBe('net/http');
    expect(moduleOfFrame('encoding/json.Marshal')).toBe('encoding/json');
    expect(moduleOfFrame('parser::ast::expr')).toBe('parser');
    expect(moduleOfFrame('runtime.mallocgc')).toBe('runtime');
    expect(moduleOfFrame('main')).toBe('main');
    expect(moduleOfFrame('encodeReply', 'packages/codec/src/json.ts')).toBe('packages/codec');
  });
});

describe('bounded profile parsers', () => {
  it('parses valid collapsed stacks into a left-heavy icicle with module colour slots', () => {
    const parsed = parseCollapsedStacks(COLLAPSED_VALID, 'flamegraph-1');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { profile } = parsed;
    expect(profile.format).toBe('collapsed-stacks');
    expect(profile.unit).toBe('samples');
    expect(profile.totalWeight).toBe(100);
    expect(profile.maxDepth).toBe(3);
    expect(profile.frameCount).toBe(6);
    expect(profile.frames[0]).toMatchObject({ id: 'flamegraph-1-frame-1', name: 'main', depth: 1, startFraction: 0, widthFraction: 1, totalWeight: 100, sharePercent: '100.0' });
    // Children of `main` sort descending by totalWeight (50 vs 50 -> alphabetical tie-break: `db.Query` before `net/http.Serve`).
    const depth2 = profile.frames.filter((frame) => frame.depth === 2);
    expect(depth2.map((frame) => [frame.name, frame.startFraction, frame.widthFraction])).toEqual([
      ['db.Query', 0, 0.5],
      ['net/http.Serve', 0.5, 0.5],
    ]);
    // Every module colour slot maps uniquely to one module, ranked by selfWeight.
    expect(profile.modules.map((m) => [m.slot, m.module, m.selfWeight, m.sharePercent])).toEqual([
      [1, 'sql', 50, '50.0'],
      [2, 'encoding/json', 30, '30.0'],
      [3, 'runtime', 20, '20.0'],
      [4, 'main', 0, '0.0'],
      [5, 'db', 0, '0.0'],
      [6, 'net/http', 0, '0.0'],
    ]);
    expect(profile.modules.every((m) => m.otherModules === undefined)).toBe(true);
  });

  it('folds overflow modules beyond six into slot 6 as Other modules so each colour has one meaning', () => {
    const lines = Array.from({ length: 8 }, (_, i) => `mod${i + 1}.fn ${100 - i * 10}`).join('\n');
    const parsed = parseCollapsedStacks(lines);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.profile.modules).toHaveLength(6);
    expect(parsed.profile.modules[5]).toMatchObject({ slot: 6, module: 'Other modules', selfWeight: 120, otherModules: 3 });
    expect(parsed.profile.frames.filter((f) => f.slot === 6)).toHaveLength(3);
  });

  it('parses valid pprof text output with mixed time scales and ignores zero-flat rows', () => {
    const parsed = parsePprofText(PPROF_VALID, 'flamegraph-1');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.profile.format).toBe('pprof-text');
    expect(parsed.profile.unit).toBe('milliseconds');
    expect(parsed.profile.totalWeight).toBe(1200);
    expect(parsed.profile.maxDepth).toBe(1);
    expect(parsed.profile.frames.map((frame) => [frame.name, frame.totalWeight, frame.module])).toEqual([
      ['net/http.(*Server).Serve', 500, 'net/http'],
      ['runtime.mallocgc', 400, 'runtime'],
      ['encoding/json.Marshal', 300, 'encoding/json'],
    ]);
  });

  it('parses valid sampled and evented speedscope JSON', () => {
    const sampled = parseSpeedscopeJson(SPEEDSCOPE_SAMPLED, 'flamegraph-1');
    expect(sampled.ok).toBe(true);
    if (sampled.ok) {
      expect(sampled.profile.unit).toBe('milliseconds');
      expect(sampled.profile.totalWeight).toBe(100);
      expect(sampled.profile.maxDepth).toBe(2);
      expect(sampled.profile.modules.map((m) => m.module)).toEqual(['packages/db', 'packages/codec', 'packages/http']);
    }
    const evented = parseSpeedscopeJson(SPEEDSCOPE_EVENTED, 'flamegraph-2');
    expect(evented.ok).toBe(true);
    if (evented.ok) {
      expect(evented.profile.unit).toBe('microseconds');
      expect(evented.profile.totalWeight).toBe(100);
      expect(evented.profile.maxDepth).toBe(2);
      const children = evented.profile.frames.filter((f) => f.depth === 2);
      expect(children.map((f) => [f.name, f.totalWeight])).toEqual([['parser::lex', 50], ['storage::flush', 30]]);
    }
  });

  it('refuses oversize input across byte cap and line cap', () => {
    const oversizeCollapsed = 'a;b 1\n'.repeat(Math.ceil((PROFILE_MAX_BYTES + 64) / 6));
    expect(parseCollapsedStacks(oversizeCollapsed)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining(String(PROFILE_MAX_BYTES)) });

    const tooManyLines = 'a;b 1\n'.repeat(PROFILE_MAX_LINES + 1);
    expect(parseCollapsedStacks(tooManyLines)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining(String(PROFILE_MAX_LINES)) });

    const oversizeSpeedscope = JSON.stringify({ shared: { frames: [{ name: 'a' }] }, profiles: [], pad: 'x'.repeat(PROFILE_MAX_BYTES) });
    expect(parseSpeedscopeJson(oversizeSpeedscope)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining(String(PROFILE_MAX_BYTES)) });
  });

  it('refuses inputs exceeding the frame count cap, stack depth cap, or JSON depth/node limits as oversize-input', () => {
    const tooManyFrames = Array.from({ length: PROFILE_MAX_FRAMES + 1 }, (_, i) => `mod.fn${i} 1`).join('\n');
    expect(parseCollapsedStacks(tooManyFrames)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining(String(PROFILE_MAX_FRAMES)) });

    const tooDeep = `${Array.from({ length: PROFILE_MAX_DEPTH + 1 }, (_, i) => `f${i}`).join(';')} 5\n`;
    expect(parseCollapsedStacks(tooDeep)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining(String(PROFILE_MAX_DEPTH)) });

    const tooManySpeedscopeFrames = JSON.stringify({
      shared: { frames: Array.from({ length: PROFILE_MAX_FRAMES + 1 }, (_, i) => ({ name: `f${i}` })) },
      profiles: [{ type: 'sampled', unit: 'none', samples: [[0]], weights: [1] }],
    });
    expect(parseSpeedscopeJson(tooManySpeedscopeFrames)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining(String(PROFILE_MAX_FRAMES)) });

    // JSON nesting past maxDepth (16) and JSON node count past maxNodes (50,000) both refuse as oversize-input.
    const deeplyNested = '{"a":'.repeat(20) + '1' + '}'.repeat(20);
    expect(parseSpeedscopeJson(deeplyNested)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining('JSON depth') });

    const manyNodes = '[' + '0,'.repeat(50_005) + '0]';
    expect(parseSpeedscopeJson(manyNodes)).toEqual({ ok: false, reason: 'oversize-input', detail: expect.stringContaining('JSON node') });
  });

  it('refuses sub-microsecond weights that quantize to zero and admits the 1e-6 boundary cleanly', () => {
    const tinySampled = JSON.stringify({
      version: '0.0.1',
      shared: { frames: [{ name: 'worker.run' }] },
      profiles: [{ type: 'sampled', unit: 'seconds', samples: [[0]], weights: [4e-7] }],
    });
    expect(parseSpeedscopeJson(tinySampled)).toEqual({ ok: false, reason: 'malformed-input', detail: expect.stringContaining('rounds to zero') });

    const tinyEvented = JSON.stringify({
      version: '0.0.1',
      shared: { frames: [{ name: 'worker.run' }] },
      profiles: [{ type: 'evented', unit: 'seconds', events: [{ type: 'O', frame: 0, at: 0 }, { type: 'C', frame: 0, at: 1e-9 }] }],
    });
    expect(parseSpeedscopeJson(tinyEvented)).toEqual({ ok: false, reason: 'malformed-input', detail: expect.stringContaining('rounds to zero') });

    const boundarySampled = JSON.stringify({
      version: '0.0.1',
      shared: { frames: [{ name: 'worker.run' }] },
      profiles: [{ type: 'sampled', unit: 'seconds', samples: [[0]], weights: [1e-6] }],
    });
    const ok = parseSpeedscopeJson(boundarySampled);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.profile.totalWeight).toBe(0.000001);
      expect(ok.profile.frames[0]!.totalWeight).toBe(0.000001);
    }
  });

  it('counts frame label length by Unicode code points rather than UTF-16 code units', () => {
    const emoji200 = '\u{1F525}'.repeat(PROFILE_LABEL_LIMIT);
    expect(emoji200.length).toBe(PROFILE_LABEL_LIMIT * 2);
    const valid = parseCollapsedStacks(`${emoji200} 10\n`);
    expect(valid.ok).toBe(true);
    const emoji201 = '\u{1F525}'.repeat(PROFILE_LABEL_LIMIT + 1);
    expect(parseCollapsedStacks(`${emoji201} 10\n`)).toEqual({ ok: false, reason: 'malformed-input', detail: expect.stringContaining(`over ${PROFILE_LABEL_LIMIT} code points`) });
  });

  it.each([
    ['missing weight separator', 'main;worker\n', 'expected "<frames> <positive-integer>"'],
    ['zero weight', 'main;worker 0\n', 'positive base-10 integer'],
    ['negative weight', 'main;worker -5\n', 'positive base-10 integer'],
    ['decimal weight', 'main;worker 1.5\n', 'positive base-10 integer'],
    ['empty frame segment', 'main;;worker 10\n', 'frame label is empty'],
    ['control byte in frame', 'main;work\u0007er 10\n', 'control bytes'],
    ['over-long frame label', `${'x'.repeat(PROFILE_LABEL_LIMIT + 1)} 10\n`, `over ${PROFILE_LABEL_LIMIT}`],
    ['empty input', '\n\n', 'empty profile'],
  ] as const)('refuses malformed collapsed stacks (%s) with a reason', (_label, raw, detail) => {
    expect(parseCollapsedStacks(raw)).toEqual({ ok: false, reason: 'malformed-input', detail: expect.stringContaining(detail) });
  });

  it.each([
    ['missing column header', 'Type: cpu\n\n', 'missing pprof column header'],
    ['unexpected preamble line', 'Type: cpu\n500ms 50% 50% 500ms 50% main.run\n', 'unexpected line before pprof column header'],
    ['malformed row', 'flat flat% sum% cum cum%\nnot-a-valid-pprof-row\n', 'malformed pprof row'],
    ['mixed unit families', 'flat flat% sum% cum cum%\n100ms 50% 50% 100ms 50% a.fn\n10MB 50% 100% 10MB 50% b.fn\n', 'mixed pprof unit families'],
    ['unrecognized unit', 'flat flat% sum% cum cum%\n100widgets 100% 100% 100widgets 100% a.fn\n', 'unrecognized pprof unit'],
  ] as const)('refuses malformed pprof text (%s) with a reason', (_label, raw, detail) => {
    expect(parsePprofText(raw)).toEqual({ ok: false, reason: 'malformed-input', detail: expect.stringContaining(detail) });
  });

  it.each([
    ['invalid JSON', '{not json', 'not bounded JSON'],
    ['__proto__ key', '{"__proto__":{"polluted":true},"shared":{"frames":[{"name":"a"}]},"profiles":[]}', 'not bounded JSON'],
    ['NaN literal', '{"shared":{"frames":[{"name":"a"}]},"profiles":[{"type":"sampled","unit":"none","samples":[[0]],"weights":[NaN]}]}', 'not bounded JSON'],
    ['out-of-range frame index', JSON.stringify({ shared: { frames: [{ name: 'a' }] }, profiles: [{ type: 'sampled', unit: 'none', samples: [[5]], weights: [1] }] }), 'out-of-range frame index'],
    ['unbalanced evented close', JSON.stringify({ shared: { frames: [{ name: 'a' }, { name: 'b' }] }, profiles: [{ type: 'evented', unit: 'milliseconds', events: [{ type: 'O', frame: 0, at: 0 }, { type: 'C', frame: 1, at: 10 }] }] }), 'closes a frame that is not open'],
    ['backward evented timestamp', JSON.stringify({ shared: { frames: [{ name: 'a' }] }, profiles: [{ type: 'evented', unit: 'milliseconds', events: [{ type: 'O', frame: 0, at: 10 }, { type: 'C', frame: 0, at: 5 }] }] }), 'backwards in time'],
  ] as const)('refuses malformed speedscope JSON (%s) with a reason', (_label, raw, detail) => {
    expect(parseSpeedscopeJson(raw)).toEqual({ ok: false, reason: 'malformed-input', detail: expect.stringContaining(detail) });
  });
});

describe('screened committed-profile derivation (SEC-5)', () => {
  const blobEntry = (filePath: string, id = '1'.repeat(40), mode: TreeEntry['mode'] = '100644'): TreeEntry => ({ path: filePath, id, mode });
  const blobOf = (filePath: string, content: string, id = '1'.repeat(40)): VerifiedBlob => ({
    path: filePath, id, mode: '100644', bytes: new Uint8Array(Buffer.from(content, 'utf8')),
  });

  it('admits valid collapsed stacks, pprof text, and speedscope JSON under committed v3 policy with Inferred label and committed path caption', async () => {
    const bodies = new Map<string, string>([
      ['docs/profiles/cpu.folded.txt', COLLAPSED_VALID],
      ['docs/profiles/cpu.pprof.txt', PPROF_VALID],
      ['profiles/cpu.speedscope.json', SPEEDSCOPE_SAMPLED],
    ]);
    const entries = [...bodies.keys()].map((p, i) => blobEntry(p, String(i + 1).repeat(40)));
    const result = await deriveProfileFlamegraphs({
      entries,
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => blobOf(p, bodies.get(p)!, String([...bodies.keys()].indexOf(p) + 1).repeat(40)),
    });
    expect(result.rule).toEqual(PROFILE_FLAMEGRAPH_RULE);
    expect(result.rule).toEqual({ id: 'committed-profile', version: 1 });
    expect(result.state).toBe('drawn');
    expect(result.omissionReason).toBeNull();
    expect(result.figures).toHaveLength(3);
    expect(result.figures.map((f) => [f.id, f.path, f.format, f.label, f.caption])).toEqual([
      ['flamegraph-1', 'docs/profiles/cpu.folded.txt', 'collapsed-stacks', 'inferred', 'profile as committed in docs/profiles/cpu.folded.txt'],
      ['flamegraph-2', 'docs/profiles/cpu.pprof.txt', 'pprof-text', 'inferred', 'profile as committed in docs/profiles/cpu.pprof.txt'],
      ['flamegraph-3', 'profiles/cpu.speedscope.json', 'speedscope-json', 'inferred', 'profile as committed in profiles/cpu.speedscope.json'],
    ]);
    expect(result.figures.every((f) => typeof f.objectId === 'string')).toBe(true);

    // Private repository redacts objectId to null on admitted figures.
    const privateResult = await deriveProfileFlamegraphs({
      entries,
      screen: v3Screen('private'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => blobOf(p, bodies.get(p)!, String([...bodies.keys()].indexOf(p) + 1).repeat(40)),
    });
    expect(privateResult.state).toBe('drawn');
    expect(privateResult.figures.every((f) => f.objectId === null)).toBe(true);
  });

  it('sets apart vendored, generated, and test directories and emits no-profile-data when only set-apart candidates exist', async () => {
    const entries = [
      blobEntry('vendor/profiles/cpu.folded.txt', '1'.repeat(40)),
      blobEntry('dist/profiles/cpu.pprof.txt', '2'.repeat(40)),
      blobEntry('tests/fixtures/cpu.folded.txt', '3'.repeat(40)),
      blobEntry('src/__tests__/cpu.speedscope.json', '4'.repeat(40)),
    ];
    expect(hasReadableProfileCandidates(entries, v3Screen('public'), ['code-content', 'project-documentation'])).toBe(false);
    const result = await deriveProfileFlamegraphs({
      entries,
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async () => { throw new Error('must not read set-apart profile fixtures'); },
    });
    expect(result.state).toBe('omitted');
    expect(result.omissionReason).toBe('no-profile-data');
    expect(result.candidates).toBe(4);
    expect(result.setApart).toBe(4);
    expect(result.secretPathsLeftOut).toBe(0);
    expect(result.figures).toEqual([]);
  });

  it('treats non-UTF-8 profile blobs as withheld-by-screening and unreadable trees as read-unavailable', async () => {
    const badUtf8 = await deriveProfileFlamegraphs({
      entries: [blobEntry('docs/profiles/binary.folded.txt')],
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => ({ path: p, id: '1'.repeat(40), mode: '100644', bytes: new Uint8Array([0xff, 0xfe, 0x80]) }),
    });
    expect(badUtf8.state).toBe('omitted');
    expect(badUtf8.omissionReason).toBe('withheld-by-screening');
    expect(badUtf8.files[0]).toMatchObject({ path: 'docs/profiles/binary.folded.txt', outcome: 'withheld', reason: 'not-utf8-text' });

    const treeUnreadable = profileFlamegraphsUnreadable(EVAL, HOME, 'git-failed');
    expect(treeUnreadable.state).toBe('omitted');
    expect(treeUnreadable.omissionReason).toBe('read-unavailable');
    expect(treeUnreadable.omissionDetail).toContain('git-failed');
  });

  it('enforces PROFILE_MAX_FIGURES (6) and PROFILE_READ_LIMIT (50) bounds cleanly', async () => {
    const entries = Array.from({ length: PROFILE_READ_LIMIT + 1 }, (_, i) =>
      blobEntry(`docs/profiles/p${String(i + 1).padStart(2, '0')}.folded.txt`, String((i % 9) + 1).repeat(40)));
    const readPaths: string[] = [];
    const result = await deriveProfileFlamegraphs({
      entries,
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => { readPaths.push(p); return blobOf(p, COLLAPSED_VALID); },
    });
    expect(readPaths).toHaveLength(PROFILE_READ_LIMIT);
    expect(result.state).toBe('drawn');
    expect(result.figures).toHaveLength(PROFILE_MAX_FIGURES);
    expect(result.files).toHaveLength(PROFILE_READ_LIMIT);
    expect(result.filesNotListed).toBe(1);
    expect(result.files.filter((f) => f.outcome === 'drawn')).toHaveLength(PROFILE_MAX_FIGURES);
    expect(result.files.filter((f) => f.reason === 'over-figure-limit')).toHaveLength(PROFILE_READ_LIMIT - PROFILE_MAX_FIGURES);
  });

  it('omits with no-profile-data when the pinned tree holds no profile files', async () => {
    const result = await deriveProfileFlamegraphs({
      entries: [blobEntry('README.md'), blobEntry('src/app.ts')],
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async () => { throw new Error('must not read non-profile files'); },
    });
    expect(result.state).toBe('omitted');
    expect(result.omissionReason).toBe('no-profile-data');
    expect(result.figures).toEqual([]);
  });

  it('withholds profile blobs failing SEC-5 (secret body, redacted body, active content, secret path, denied path, unclassified extension) and yields no figure', async () => {
    const secretToken = ['gh', 'p_', 'z'.repeat(36)].join('');
    const secretPath = `docs/${secretToken}/cpu.folded.txt`;
    const secretBody = `main;auth.init(${secretToken}) 50\n`;
    const activeBody = 'main;<script>alert(1)</script> 50\n';

    // 1. Secret in body under BOTH public (redacted-body) and private (secret-detector-match) visibilities yields NO figure and ZERO leaked bytes.
    for (const visibility of ['public', 'private'] as const) {
      const result = await deriveProfileFlamegraphs({
        entries: [blobEntry('docs/profiles/leaked.folded.txt')],
        screen: v3Screen(visibility),
        consented: ['code-content', 'project-documentation'],
        evaluation: EVAL,
        home: HOME,
        read: async (p) => blobOf(p, secretBody),
      });
      expect(result.state, visibility).toBe('omitted');
      expect(result.omissionReason, visibility).toBe('withheld-by-screening');
      expect(result.figures, visibility).toEqual([]);
      expect(JSON.stringify(result), visibility).not.toContain(secretToken);
    }

    // 2. Active content in a frame label under Stage-1 docs-tree exemption is still caught by re-screening and yields NO figure.
    const activeResult = await deriveProfileFlamegraphs({
      entries: [blobEntry('docs/profiles/xss.folded.txt')],
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => blobOf(p, activeBody),
    });
    expect(activeResult.state).toBe('omitted');
    expect(activeResult.omissionReason).toBe('withheld-by-screening');
    expect(activeResult.figures).toEqual([]);

    // 3. Secret path, denied path, and unclassified extension (.folded outside docs/) are NEVER read and yield NO figure.
    const reads: string[] = [];
    const pathResult = await deriveProfileFlamegraphs({
      entries: [
        blobEntry(secretPath),
        blobEntry('.env.speedscope.json'),
        blobEntry('profiles/raw.folded'),
      ],
      screen: v3Screen('private'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => { reads.push(p); return blobOf(p, COLLAPSED_VALID); },
    });
    expect(reads).toEqual([]);
    expect(pathResult.state).toBe('omitted');
    expect(pathResult.omissionReason).toBe('withheld-by-screening');
    expect(pathResult.secretPathsLeftOut).toBe(1);
    expect(pathResult.figures).toEqual([]);
    expect(JSON.stringify(pathResult)).not.toContain(secretToken);
  });

  it('refuses reader overBound blobs as oversize-input and malformed committed files as refused-malformed', async () => {
    const id = '9'.repeat(40);
    const overBound = await deriveProfileFlamegraphs({
      entries: [blobEntry('docs/profiles/huge.folded.txt', id)],
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async () => { throw new GitObjectReadRefusal('budget-exceeded', 'blob exceeds limit', id, 'docs/profiles/huge.folded.txt', true); },
    });
    expect(overBound.state).toBe('omitted');
    expect(overBound.omissionReason).toBe('refused-oversize');
    expect(overBound.files[0]).toMatchObject({ path: 'docs/profiles/huge.folded.txt', outcome: 'refused', reason: 'oversize-input' });

    const malformed = await deriveProfileFlamegraphs({
      entries: [blobEntry('docs/profiles/bad.folded.txt')],
      screen: v3Screen('public'),
      consented: ['code-content', 'project-documentation'],
      evaluation: EVAL,
      home: HOME,
      read: async (p) => blobOf(p, 'main;broken_line_without_count\n'),
    });
    expect(malformed.state).toBe('omitted');
    expect(malformed.omissionReason).toBe('refused-malformed');
    expect(malformed.files[0]).toMatchObject({ path: 'docs/profiles/bad.folded.txt', outcome: 'refused', reason: 'malformed-input', detail: expect.stringContaining('line 1') });
  });
});
