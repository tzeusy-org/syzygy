import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from '@syzygy/test-kit';
import { briefStandardsOf, buildDesignPacket, standardsInput } from './design-review.js';
import { composeReaderStandards } from './reader-standards.js';
import { CLI_PACK, composeDimensions, composePagePlan, DEFAULT_PACK, encodeShapePack, LIBRARY_PACK, selectShapePacks, SERVER_PACK, shapePackRefusal, SHIPPED_PACKS } from './shape-packs.js';

// REQ-polaris-generation-034 version 2.4 (syzygy-3efd.43): the shape packs, their selection and composition, and the design packet's
// recomposition. Expected values are literals (CC-TEST-3); digests were computed outside the module under test.
const sha = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
const DEFAULT_PACK_SHA = 'c39168876618f95c57c5cf3f638e8e3b30ab2d8fe546b7ed156bf375df2eb59a';
const SERVER_PACK_SHA = 'f45ae36cd165439b78d59b906ac78d3b6c1f6cd15b77d7e18629fb03f71baa76';
const V1_SHA = 'ede073f11ee7eaf5832cba4b8c7addd0bb9ae1cb3b058b7f0ef502aefb7e9555';
const DEFAULT_COMPOSED_SHA = '623c8b83e2c2573502e15a02b33347c7f3f886da09b2e6356e65558ea480f2b4';
const packFile = (name: string): string => fs.readFileSync(new URL(`./shape-packs/${name}.json`, import.meta.url), 'utf8');

describe('shape packs: the shipped data', () => {
  it('each pack file is its pack\'s encoding byte for byte, and its digest is the literal', () => {
    expect(packFile('default')).toBe(encodeShapePack(DEFAULT_PACK));
    expect(packFile('server')).toBe(encodeShapePack(SERVER_PACK));
    expect([sha(packFile('default')), sha(packFile('server'))]).toEqual([DEFAULT_PACK_SHA, SERVER_PACK_SHA]);
    expect([...SHIPPED_PACKS.keys()]).toEqual(['default@1', 'server@1', 'cli@1', 'library@1']);
  });

  it('holds the dimensions the requirement names, with their orders', () => {
    const shape = (text: string) => (JSON.parse(text) as { id: string; version: number; selectedBy: unknown; dimensions: { id: string; order: number }[] });
    const d = shape(packFile('default')), s = shape(packFile('server'));
    expect([d.id, d.version, d.selectedBy, d.dimensions.map((x) => [x.id, x.order])]).toEqual(['default', 1, null,
      [['language-and-runtime', 10], ['architecture', 20], ['interfaces', 60], ['platforms-and-dependencies', 70]]]);
    expect([s.id, s.version, s.selectedBy, s.dimensions.map((x) => [x.id, x.order])]).toEqual(['server', 1, { trait: 'server-entry' },
      [['architecture', 20], ['networking', 30], ['state-and-persistence', 40], ['concurrency', 50]]]);
  });

  it('refuses a document that is not a pack of this format', () => {
    const good = (): Record<string, unknown> => JSON.parse(packFile('server'));
    const mutate = (edit: (doc: Record<string, unknown>) => void): string | undefined => { const doc = good(); edit(doc); return shapePackRefusal(doc); };
    expect(shapePackRefusal(good())).toBeUndefined();
    expect(shapePackRefusal([])).toBe('a shape pack is a JSON object');
    expect(mutate((doc) => { doc['extra'] = 1; })).toBe('a shape pack has exactly the members format, id, version, selectedBy, dimensions, in that order');
    expect(mutate((doc) => { doc['format'] = 'polaris-dossier-shape-pack/5'; })).toBe('a shape pack\'s format is polaris-dossier-shape-pack/1, polaris-dossier-shape-pack/2, polaris-dossier-shape-pack/3 or polaris-dossier-shape-pack/4');
    expect(mutate((doc) => { doc['format'] = 'polaris-dossier-shape-pack/4'; })).toBe('a shape pack of format polaris-dossier-shape-pack/4 has exactly the members format, id, version, selectedBy, dimensions, pagePlan, recognizers, harvesters, in that order');
    expect(mutate((doc) => { doc['format'] = 'polaris-dossier-shape-pack/3'; })).toBe('a shape pack of format polaris-dossier-shape-pack/3 has exactly the members format, id, version, selectedBy, dimensions, pagePlan, recognizers, in that order');
    expect(mutate((doc) => { doc['format'] = 'polaris-dossier-shape-pack/2'; })).toBe('a shape pack of format polaris-dossier-shape-pack/2 has exactly the members format, id, version, selectedBy, dimensions, pagePlan, in that order');
    expect(mutate((doc) => { doc['id'] = 'Server'; })).toBe('a shape pack\'s id is lower-case letters, digits and hyphens, starting with a letter');
    expect(mutate((doc) => { doc['version'] = 0; })).toBe('a shape pack\'s version is a positive integer');
    expect(mutate((doc) => { doc['version'] = 1.5; })).toBe('a shape pack\'s version is a positive integer');
    expect(mutate((doc) => { doc['selectedBy'] = { trait: 'server-entry', also: 1 }; })).toBe('a shape pack\'s selectedBy is null or {"trait": <trait id>}');
    expect(mutate((doc) => { doc['dimensions'] = []; })).toBe('a shape pack holds at least one dimension');
    const dims = (edit: (d: Record<string, unknown>[]) => void) => mutate((doc) => edit(doc['dimensions'] as Record<string, unknown>[]));
    expect(dims((d) => { d[1]!['id'] = 'architecture'; })).toBe('dimension 1\'s id is a unique identity of lower-case letters, digits and hyphens');
    expect(dims((d) => { d[0]!['order'] = -1; })).toBe('dimension 0\'s order is a positive integer');
    expect(dims((d) => { delete d[0]!['lines']; })).toBe('dimension 0 has exactly the members id, order, lines, in that order');
    expect(dims((d) => { d[0]!['lines'] = ['- Architecture: no indent']; })).toBe('dimension 0\'s lines are one RS-11 bullet: a first line opening "  - " and continuation lines indented four spaces');
    expect(dims((d) => { d[0]!['lines'] = ['  - Architecture: x', '  continued at two spaces']; })).toBe('dimension 0\'s lines are one RS-11 bullet: a first line opening "  - " and continuation lines indented four spaces');
  });
});

describe('shape packs: selection and composition', () => {
  it('selects the default pack, then server where its trait holds, and the default alone for an unknown profile', () => {
    const ids = (traits: Parameters<typeof selectShapePacks>[0]) => selectShapePacks(traits).map((pack) => `${pack.id}@${pack.version}`);
    const only = (trait: 'serverEntry' | 'cliEntry' | 'libraryEntry' | null) => ({ serverEntry: trait === 'serverEntry', cliEntry: trait === 'cliEntry', libraryEntry: trait === 'libraryEntry' });
    expect(ids(only('serverEntry'))).toEqual(['default@1', 'server@1']);
    expect(ids(only(null))).toEqual(['default@1']);
    expect(ids(null)).toEqual(['default@1']);
    expect(ids(only('serverEntry'))).toEqual(ids(only('serverEntry')));
  });

  it('composes by order then id, a later pack replacing a dimension of the same id', () => {
    expect(composeDimensions([DEFAULT_PACK, SERVER_PACK]).map((d) => d.id)).toEqual(['language-and-runtime', 'architecture', 'networking', 'state-and-persistence', 'concurrency', 'interfaces', 'platforms-and-dependencies']);
    expect(composeDimensions([DEFAULT_PACK, SERVER_PACK])[1]!.lines[0]).toBe('  - Architecture: how the product is deployed and divided (server and');
    expect(composeDimensions([DEFAULT_PACK])[1]!.lines[0]).toBe('  - Architecture: how the product is divided into parts (modules,');
    const tie = { ...DEFAULT_PACK, id: 'tie', dimensions: [{ id: 'b-dim', order: 5, lines: ['  - B.'] }, { id: 'a-dim', order: 5, lines: ['  - A.'] }] };
    expect(composeDimensions([tie]).map((d) => d.id)).toEqual(['a-dim', 'b-dim']);
  });

  it('default@1 with server@1 composes version 1 itself; default@1 alone composes a text with its own version line and digest', () => {
    const both = composeReaderStandards([DEFAULT_PACK, SERVER_PACK]);
    expect([both.sha256, both.packs, sha(both.text)]).toEqual([V1_SHA, null, V1_SHA]);
    const alone = composeReaderStandards([DEFAULT_PACK]);
    expect([alone.sha256, alone.packs, sha(alone.text)]).toEqual([DEFAULT_COMPOSED_SHA, ['default@1'], DEFAULT_COMPOSED_SHA]);
    expect(alone.text).toContain('Version: `polaris-reader-standards-v1`, technology dimensions from shape packs `default@1`\n');
    expect(alone.text.endsWith('\n') && !alone.text.endsWith('\n\n')).toBe(true);
    for (const absent of ['Networking:', 'State and persistence:', 'Concurrency:', 'deployed and divided', '(server and']) expect(alone.text).not.toContain(absent);
  });
});

// Version 2.69 (syzygy-3efd.44): the command-line and library packs, their page plans and their composition. The digests were computed
// outside the module, by a script that composes the skill's reference file from the four pack files.
const CLI_PACK_SHA = '4f311dcded52f47c39e2a5fd156fa2fae06d06c7bcf68d8d3c1acc57e3dc7d9e';
const LIBRARY_PACK_SHA = 'e3c06e363a65e25906ebd5d34d633f0daaff937fc3e4d15bba95497100c638bb';
const CLI_COMPOSED_SHA = '3033d6090e8982256f29c12284665bc9b9443e1b65fba3716ec1467c54d49adf';
const CLI_SERVER_COMPOSED_SHA = '11c91cd9de056c3e7a2a140aa44e8d9aef47836e9b8aead861b1671f77bb3b99';
const LIBRARY_COMPOSED_SHA = '535e96be397f12916d83e9e95ee47230d6315636e958e30d92234f3998a5b2ab';
const BOTH_COMPOSED_SHA = '9fd5ac566963c6c1ff27f6a8d0aad430a2e4804edc4b359b5bc42ee1d5866ab3';
const ALL_COMPOSED_SHA = '74c1e04a78d57dfa3cb221bfb67a4b36e067e137e39465cd0f4deec6c48478f9';
const PLAN_HEAD = [
  '- **A page plan for this shape.** The shape packs suggest these pages or',
  '  sections, in this order, where the sources support them; leave out any the',
  '  sources cannot support. Advice, not counted.',
];
const SERVER_ONLY = ['Networking:', 'State and persistence:', 'Concurrency:', 'deployed and divided', '(server and'];

describe('shape packs: the command-line and library packs (version 2.69)', () => {
  it('ships each as its file byte for byte, of format 2, with the dimensions and page plan the requirement names', () => {
    expect(packFile('cli')).toBe(encodeShapePack(CLI_PACK));
    expect(packFile('library')).toBe(encodeShapePack(LIBRARY_PACK));
    expect([sha(packFile('cli')), sha(packFile('library'))]).toEqual([CLI_PACK_SHA, LIBRARY_PACK_SHA]);
    const shape = (text: string) => JSON.parse(text) as { format: string; selectedBy: unknown; dimensions: { id: string; order: number }[]; pagePlan: { id: string; order: number }[] };
    const c = shape(packFile('cli')), l = shape(packFile('library'));
    expect([c.format, c.selectedBy, c.dimensions.map((x) => [x.id, x.order]), c.pagePlan.map((x) => [x.id, x.order])]).toEqual(['polaris-dossier-shape-pack/2', { trait: 'cli-entry' },
      [['command-line', 61], ['configuration', 65]], [['first-run', 10], ['commands', 20], ['arguments-to-output', 30]]]);
    expect([l.format, l.selectedBy, l.dimensions.map((x) => [x.id, x.order]), l.pagePlan.map((x) => [x.id, x.order])]).toEqual(['polaris-dossier-shape-pack/2', { trait: 'library-entry' },
      [['public-api', 62], ['embedding', 66]], [['first-use', 15], ['concepts', 25], ['extension-points', 35]]]);
    // The default and server packs keep format 1: no pagePlan member, and their digests are 2.4's.
    expect(Object.keys(JSON.parse(packFile('server')))).toEqual(['format', 'id', 'version', 'selectedBy', 'dimensions']);
  });

  it('refuses a format-2 document without a page plan, with an empty one, or with an entry out of the bullet form', () => {
    const good = (): Record<string, unknown> => JSON.parse(packFile('cli'));
    const mutate = (edit: (doc: Record<string, unknown>) => void): string | undefined => { const doc = good(); edit(doc); return shapePackRefusal(doc); };
    expect(shapePackRefusal(good())).toBeUndefined();
    expect(mutate((doc) => { delete doc['pagePlan']; })).toBe('a shape pack of format polaris-dossier-shape-pack/2 has exactly the members format, id, version, selectedBy, dimensions, pagePlan, in that order');
    expect(mutate((doc) => { doc['format'] = 'polaris-dossier-shape-pack/1'; })).toBe('a shape pack has exactly the members format, id, version, selectedBy, dimensions, in that order');
    expect(mutate((doc) => { doc['pagePlan'] = []; })).toBe('a shape pack holds at least one page-plan entry');
    const plan = (edit: (d: Record<string, unknown>[]) => void) => mutate((doc) => edit(doc['pagePlan'] as Record<string, unknown>[]));
    expect(plan((d) => { d[2]!['id'] = 'first-run'; })).toBe('page-plan entry 2\'s id is a unique identity of lower-case letters, digits and hyphens');
    expect(plan((d) => { d[0]!['order'] = 0; })).toBe('page-plan entry 0\'s order is a positive integer');
    expect(plan((d) => { d[1]!['lines'] = ['  - The commands', '  flag.']; })).toBe('page-plan entry 1\'s lines are one RS-11 bullet: a first line opening "  - " and continuation lines indented four spaces');
    expect(mutate((doc) => { (doc['dimensions'] as unknown[]).length = 0; })).toBe('a shape pack holds at least one dimension');
  });

  it('selects each where its trait holds, all in identity code-unit order after the default', () => {
    const ids = (cliEntry: boolean, libraryEntry: boolean, serverEntry: boolean) => selectShapePacks({ cliEntry, libraryEntry, serverEntry }).map((pack) => `${pack.id}@${pack.version}`);
    expect(ids(true, false, false)).toEqual(['default@1', 'cli@1']);
    expect(ids(false, true, false)).toEqual(['default@1', 'library@1']);
    expect(ids(true, true, false)).toEqual(['default@1', 'cli@1', 'library@1']);
    expect(ids(true, true, true)).toEqual(['default@1', 'cli@1', 'library@1', 'server@1']);
  });

  it('composes the command-line pack: the default\'s interfaces kept, the command line and configuration after it, and its page plan', () => {
    const cli = composeReaderStandards([DEFAULT_PACK, CLI_PACK]);
    expect([cli.sha256, cli.packs, sha(cli.text)]).toEqual([CLI_COMPOSED_SHA, ['default@1', 'cli@1'], CLI_COMPOSED_SHA]);
    expect(cli.text).toContain([
      '  - Architecture: how the product is divided into parts (modules,',
      '    packages, commands or processes), and which part holds what.',
      '  - Interfaces: how people and programs reach it (CLI, API, SDK, protocol)',
      '    and which of these are stable.',
      '  - The command line: the commands and subcommands, their flags and',
      '    arguments, what each reads and writes (files, standard input and',
      '    output), its exit codes, and which of these are stable.',
      '  - Configuration: configuration files, environment variables and their',
      '    defaults, and which one overrides which.',
      '  - Platforms and dependencies: supported systems and hardware, and the',
    ].join('\n'));
    expect(cli.text).toContain([
      '  None reads as a renamed source heading or a standalone summary.',
      ...PLAN_HEAD,
      '  - A first run: installing the tool, then one command from start to',
      '    finish, with what it prints.',
      '  - The commands, grouped by the task each serves, never one section per',
      '    flag.',
      '  - From arguments to output: how one command\'s arguments travel through',
      '    the code to what it writes.',
      '- Source: REQ-002; REQ-004.',
      '',
      '## Show, then tell',
    ].join('\n'));
    for (const absent of [...SERVER_ONLY, 'Public API:', 'A first use:']) expect(cli.text).not.toContain(absent);
  });

  it('composes the library pack: the default\'s interfaces kept, public API and embedding added, and its page plan', () => {
    const library = composeReaderStandards([DEFAULT_PACK, LIBRARY_PACK]);
    expect([library.sha256, library.packs]).toEqual([LIBRARY_COMPOSED_SHA, ['default@1', 'library@1']]);
    expect(library.text).toContain([
      '  - Interfaces: how people and programs reach it (CLI, API, SDK, protocol)',
      '    and which of these are stable.',
      '  - Public API: the modules, types and functions it exports, which of them',
      '    are stable, and how its version number signals a breaking change.',
      '  - Embedding: what a program using it must set up or provide, and what it',
      '    does on its own (threads, input and output, global state).',
      '  - Platforms and dependencies: supported systems and hardware, and the',
    ].join('\n'));
    expect(library.text).toContain([
      ...PLAN_HEAD,
      '  - A first use: installing the library, then one call from start to',
      '    finish, with what it returns.',
      '  - The core concepts: the types a caller works with and how they relate,',
      '    before any one function.',
      '  - Extension points: where a caller plugs in its own code, and what each',
      '    one promises.',
      '- Source: REQ-002; REQ-004.',
    ].join('\n'));
    for (const absent of [...SERVER_ONLY, 'Configuration:', 'The command line:', 'A first run:']) expect(library.text).not.toContain(absent);
  });

  it('composes two packs into one plan with no repeated topic: a first run and a first use, each once, in its own pack\'s words', () => {
    expect(composePagePlan([DEFAULT_PACK, CLI_PACK, LIBRARY_PACK]).map((entry) => entry.id)).toEqual(['first-run', 'first-use', 'commands', 'concepts', 'arguments-to-output', 'extension-points']);
    expect(composeDimensions([DEFAULT_PACK, CLI_PACK, LIBRARY_PACK]).map((d) => d.id)).toEqual(['language-and-runtime', 'architecture', 'interfaces', 'command-line', 'public-api', 'configuration', 'embedding', 'platforms-and-dependencies']);
    const both = composeReaderStandards([DEFAULT_PACK, CLI_PACK, LIBRARY_PACK]);
    expect([both.sha256, both.packs]).toEqual([BOTH_COMPOSED_SHA, ['default@1', 'cli@1', 'library@1']]);
    expect(both.text).toContain('Version: `polaris-reader-standards-v1`, technology dimensions from shape packs `default@1`, `cli@1`, `library@1`\n');
    for (const once of ['  - Interfaces: how people and programs reach it', '  - The command line:', '- **A page plan for this shape.**', '  - A first run:', '  - A first use:']) expect(both.text.split(once).length - 1, once).toBe(1);
    expect(both.text.indexOf('  - A first run:')).toBeLessThan(both.text.indexOf('  - A first use:'));
    expect(composeReaderStandards([DEFAULT_PACK, CLI_PACK, LIBRARY_PACK, SERVER_PACK]).sha256).toBe(ALL_COMPOSED_SHA);
    // A plan entry of one id from a later pack replaces the earlier one: the mechanism the shipped packs no longer exercise.
    const echo = { ...LIBRARY_PACK, id: 'echo', pagePlan: [{ ...LIBRARY_PACK.pagePlan![0]!, id: 'first-run' }] };
    expect(composePagePlan([DEFAULT_PACK, CLI_PACK, echo]).filter((entry) => entry.id === 'first-run').map((entry) => entry.lines[0])).toEqual(['  - A first use: installing the library, then one call from start to']);
    // With no page plan, the server selection is still version 1 itself.
    expect(composePagePlan([DEFAULT_PACK, SERVER_PACK])).toEqual([]);
    // A format-1 pack contributes no entry even when its object carries a plan: its encoding drops the plan, so its digest
    // could not cover one (R44-CODE-REVIEW finding 1).
    const sneaky = { ...SERVER_PACK, id: 'sneaky', pagePlan: CLI_PACK.pagePlan };
    expect(encodeShapePack(sneaky)).not.toContain('pagePlan');
    expect(composePagePlan([DEFAULT_PACK, sneaky])).toEqual([]);
    expect(composePagePlan([DEFAULT_PACK, sneaky, LIBRARY_PACK]).map((entry) => entry.id)).toEqual(['first-use', 'concepts', 'extension-points']);
  });

  it('keeps every server dimension and the default interfaces when the command-line pack is selected beside the server pack', () => {
    expect(composeDimensions([DEFAULT_PACK, CLI_PACK, SERVER_PACK]).map((d) => d.id)).toEqual(['language-and-runtime', 'architecture', 'networking', 'state-and-persistence',
      'concurrency', 'interfaces', 'command-line', 'configuration', 'platforms-and-dependencies']);
    const service = composeReaderStandards([DEFAULT_PACK, CLI_PACK, SERVER_PACK]);
    expect([service.sha256, service.packs]).toEqual([CLI_SERVER_COMPOSED_SHA, ['default@1', 'cli@1', 'server@1']]);
    for (const present of [...SERVER_ONLY, '  - Interfaces: how people and programs reach it', '  - The command line:', '  - A first run:']) expect(service.text).toContain(present);
  });

  it('gives a composed text, never version 1, where the dimensions are version 1\'s but a page plan is composed', () => {
    // A pack whose one dimension repeats the default's bytes and which adds a plan: the dimensions compose to version 1's own lines.
    const planOnly = { ...CLI_PACK, id: 'plan-only', selectedBy: null, dimensions: [DEFAULT_PACK.dimensions[0]!] };
    const composed = composeReaderStandards([DEFAULT_PACK, SERVER_PACK, planOnly]);
    expect(composed.packs).toEqual(['default@1', 'server@1', 'plan-only@1']);
    expect(composed.sha256).not.toBe(V1_SHA);
    expect(composed.text).toContain('- **A page plan for this shape.**');
  });
});

describe('the design packet carries the standards the brief carried', () => {
  const input = { run: '/runs/run-x', runId: 'run-x', pinnedRevision: 'a'.repeat(40), audience: 'an operator', files: new Map([['machine.json', `${JSON.stringify({ reviewStatus: [] }, null, 2)}\n`]]) };
  const criteriaOf = (standards?: { sha256?: unknown; packs?: unknown }) => {
    const built = buildDesignPacket({ ...input, ...(standards === undefined ? {} : { standards }) });
    if (!built.ok) throw new Error(built.reason);
    return (JSON.parse(built.bytes).criteria as string[]).join('\n');
  };

  it('carries version 1 when the brief record names no packs, and the composed text, named by packs and digest, when it does', () => {
    expect(criteriaOf()).toContain('(polaris-reader-standards-v1, sha256 ede073f11ee7eaf5832cba4b8c7addd0bb9ae1cb3b058b7f0ef502aefb7e9555)');
    expect(criteriaOf({ sha256: V1_SHA })).toBe(criteriaOf());
    const composed = criteriaOf({ sha256: DEFAULT_COMPOSED_SHA, packs: ['default@1'] });
    expect(composed).toContain('(polaris-reader-standards-v1, technology dimensions from shape packs default@1, sha256 623c8b83e2c2573502e15a02b33347c7f3f886da09b2e6356e65558ea480f2b4)');
    expect(composed).toContain('Version: `polaris-reader-standards-v1`, technology dimensions from shape packs `default@1`');
    expect(composed).not.toContain('Networking:');
  });

  it('recomposes a two-pack text, page plan included, and confirms its digest (version 2.69)', () => {
    const both = criteriaOf({ sha256: BOTH_COMPOSED_SHA, packs: ['default@1', 'cli@1', 'library@1'] });
    expect(both).toContain(`(polaris-reader-standards-v1, technology dimensions from shape packs default@1, cli@1, library@1, sha256 ${BOTH_COMPOSED_SHA})`);
    expect(both).toContain('  - A first use: installing the library, then one call from start to');
    expect(buildDesignPacket({ ...input, standards: { sha256: CLI_COMPOSED_SHA, packs: ['default@1', 'cli@1', 'library@1'] } })).toEqual({ ok: false, stage: 'standards', reason: 'the reader standards the brief carried cannot be recomposed (the recomposed digest differs from the brief record\'s)' });
  });

  it('refuses, never falling back to version 1, a pack this Syzygy does not ship or a digest the recomposed text does not have', () => {
    const refusal = (standards: { sha256?: unknown; packs?: unknown }) => buildDesignPacket({ ...input, standards });
    expect(refusal({ sha256: DEFAULT_COMPOSED_SHA, packs: ['default@1', 'gpu@1'] })).toEqual({ ok: false, stage: 'standards', reason: 'the reader standards the brief carried cannot be recomposed (gpu@1 is not shipped)' });
    expect(refusal({ sha256: V1_SHA, packs: ['default@1'] })).toEqual({ ok: false, stage: 'standards', reason: 'the reader standards the brief carried cannot be recomposed (the recomposed digest differs from the brief record\'s)' });
    expect(refusal({ sha256: DEFAULT_COMPOSED_SHA, packs: [] })).toEqual({ ok: false, stage: 'standards', reason: 'the reader standards the brief carried cannot be recomposed (the recomposed digest differs from the brief record\'s)' });
  });
});

describe('the brief record\'s standards: named, absent, or unreadable', () => {
  /** A run directory holding brief.json with these bytes, or none. */
  const runWith = (bytes?: string): string => {
    const run = tempDir('brief-standards-');
    if (bytes !== undefined) fs.writeFileSync(path.join(run, 'brief.json'), bytes);
    return run;
  };

  it('reads the readerStandards member, and gives version 1 only where the record has no such member', () => {
    expect(briefStandardsOf(runWith(JSON.stringify({ readerStandards: { sha256: V1_SHA, packs: ['default@1'] } })))).toEqual({ ok: true, standards: { sha256: V1_SHA, packs: ['default@1'] } });
    expect(briefStandardsOf(runWith(JSON.stringify({ briefVersion: 'v9' })))).toEqual({ ok: true });
    expect(standardsInput({ ok: true })).toEqual({});
  });

  it('is unreadable, never version 1, where the record is missing, not bounded JSON, not an object, or its member is not an object', () => {
    expect(briefStandardsOf(runWith())).toEqual({ ok: false, reason: 'brief.json cannot be read (ENOENT)' });
    expect(briefStandardsOf(runWith('{ not json'))).toEqual({ ok: false, reason: 'brief.json is not JSON within its bounds' });
    expect(briefStandardsOf(runWith(`{"x":"${'a'.repeat(262_200)}"}`))).toEqual({ ok: false, reason: 'brief.json is not JSON within its bounds' });
    expect(briefStandardsOf(runWith('[1]'))).toEqual({ ok: false, reason: 'brief.json is not a JSON object' });
    for (const member of ['"default@1"', 'null', '[]']) {
      expect(briefStandardsOf(runWith(`{"readerStandards":${member}}`)), member).toEqual({ ok: false, reason: 'brief.json has a readerStandards member that is not an object' });
    }
  });

  it('refuses the design packet at the standards stage when the record is unreadable, rather than carrying version 1', () => {
    const input = { run: '/runs/run-x', runId: 'run-x', pinnedRevision: 'a'.repeat(40), audience: 'an operator', files: new Map([['machine.json', `${JSON.stringify({ reviewStatus: [] }, null, 2)}\n`]]) };
    expect(buildDesignPacket({ ...input, ...standardsInput({ ok: false, reason: 'brief.json is not a JSON object' }) })).toEqual({
      ok: false, stage: 'standards', reason: 'the reader standards the brief carried cannot be recomposed (brief.json is not a JSON object)',
    });
  });
});
