import * as fs from 'node:fs';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { READABILITY_GUIDANCE, READABILITY_GUIDANCE_V6, VOICE_RULES } from './brief.js';
import { encodeHouseStyle, HOUSE_STYLE, type HouseStyle, houseStyleSha256, renderHouseStyle } from './house-style.js';

/** The house style (REQ-polaris-generation-034 version 2.104, syzygy-5dhm.36): twelve weak-and-strong pairs over a made-up project,
 * the versioned data brief v40 carries in place of the voice rules and the readability rules they overlap. */

const ROOT = path.resolve(import.meta.dirname, '../../..');
const FILE = fs.readFileSync(new URL('./house-style/v1.json', import.meta.url), 'utf8');
const words = (text: string): number => text.split(/\s+/u).filter((word) => word !== '').length;
/** Lower-cased, every run of characters outside `a-z0-9` one space, padded: a name is found as whole words in order. */
const normal = (text: string): string => ` ${text.toLowerCase().replace(/[^a-z0-9]+/gu, ' ').trim()} `;
const textsOf = (style: HouseStyle): string[] => [style.project, style.lead, ...style.pairs.flatMap((pair) => [pair.id, pair.habit, pair.weak, pair.strong])];

/** The registered repository names: every repository the owner's list names, and every `github.com/<owner>/<name>` the dossier
 * package's sources and the pursuit reports name, less the one-word placeholders of fixtures (a name shorter than four characters,
 * `name` and `other`), with Syzygy's own product names. A pair that names any of them is refused. */
function registeredNames(): string[] {
  const texts = [fs.readFileSync(path.join(ROOT, '.syzygy/governance/decisions/OWNED-REPOSITORIES.md'), 'utf8')];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(rel);
      else if (/\.(?:ts|md|json)$/u.test(entry.name)) texts.push(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    }
  };
  walk('packages/polaris-dossier/src');
  walk('docs/pursuits');
  const names = new Set(['syzygy', 'polaris', 'butlers']);
  for (const text of texts) {
    for (const match of text.matchAll(/github\.com\/[A-Za-z0-9_.-]+\/([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)/gu)) {
      const name = match[1]!.replace(/\.git$/u, '').toLowerCase();
      if (name.length >= 4 && name !== 'name' && name !== 'other') names.add(name);
    }
  }
  return [...names].sort();
}
const namedIn = (style: HouseStyle, names: readonly string[]): string[] => {
  const haystack = textsOf(style).map(normal).join('');
  return names.filter((name) => haystack.includes(normal(name)));
};

describe('the house style', () => {
  it('is the file house-style/v1.json byte for byte, under its digest', () => {
    expect(FILE).toBe(encodeHouseStyle(HOUSE_STYLE));
    expect(houseStyleSha256(HOUSE_STYLE)).toBe('2c24593d612f5fc088b6c249ff51b17d7e2f21415f01dd018a0b3b885a38e8f4');
    expect(createHash('sha256').update(FILE).digest('hex')).toBe('2c24593d612f5fc088b6c249ff51b17d7e2f21415f01dd018a0b3b885a38e8f4');
    expect(HOUSE_STYLE.format).toBe('polaris-dossier-house-style/1');
    expect(HOUSE_STYLE.version).toBe('polaris-dossier-house-style-v1');
  });

  it('holds twelve pairs, each a habit tag, a short label, a weak paragraph and a different strong one', () => {
    expect(HOUSE_STYLE.pairs).toHaveLength(12);
    expect(new Set(HOUSE_STYLE.pairs.map((pair) => pair.id)).size).toBe(12);
    for (const pair of HOUSE_STYLE.pairs) {
      expect(pair.id).toMatch(/^[a-z]+(?:-[a-z0-9]+)*$/u);
      expect(pair.habit).toMatch(/^[A-Z][^\n]*\.$/u);
      expect(words(pair.habit)).toBeLessThanOrEqual(4);
      expect(pair.weak).not.toBe(pair.strong);
      for (const text of [pair.weak, pair.strong]) expect(text).toMatch(/^\S[^\n]*\S$/u);
    }
  });

  it('prints as the brief carries it: a heading naming its version, its lead, and one numbered line per pair', () => {
    const lines = renderHouseStyle(HOUSE_STYLE).split('\n');
    expect(lines.slice(0, 4)).toEqual([
      '## House style (`polaris-dossier-house-style-v1`)', '',
      'Each pair is weak, then strong, about a made-up job runner, Brindle. Write like the strong; every other rule here holds.', '',
    ]);
    expect(lines).toHaveLength(16);
    expect(lines[4]).toBe('1. Category first. Weak: Brindle\'s dispatcher coordinates job lifecycle state. Strong: Brindle is a job queue: programs hand it work to run later.');
    expect(lines[15]).toBe('12. Name the gap. Weak: Like most queues, Brindle probably scales across hosts. Strong: Whether Brindle runs on several hosts is not stated.');
  });

  it('names no registered repository, and refuses a pair that does', () => {
    const names = registeredNames();
    for (const name of ['syzygy', 'butlers', 'redis', 'kestrel']) expect(names).toContain(name);
    expect(namedIn(HOUSE_STYLE, names)).toEqual([]);
    for (const name of ['Redis', 'Butlers', 'Syzygy']) {
      const [first, ...rest] = HOUSE_STYLE.pairs;
      const mutated = { ...HOUSE_STYLE, pairs: [{ ...first!, strong: `${first!.strong} Like ${name}, it keeps jobs in memory.` }, ...rest] };
      expect(namedIn(mutated, names)).toEqual([name.toLowerCase()]);
    }
  });

  it('stands for every rule it replaces, and names only rules the brief has', () => {
    const replaced = ['voice-1', 'voice-2', 'voice-3', 'voice-5', 'readability-1', 'readability-4', 'readability-7-titles'];
    const illustrated = ['reading-depth', 'dossier-rule-7'];
    const named = HOUSE_STYLE.pairs.flatMap((pair) => pair.replaces);
    for (const rule of replaced) expect(named).toContain(rule);
    expect(named.filter((rule) => !replaced.includes(rule) && !illustrated.includes(rule))).toEqual([]);
  });

  it('is shorter than the rules brief v40 drops for it, with the words its folded list rule and audience sentence add', () => {
    const voice = VOICE_RULES.split('\n');
    const readabilityV6 = READABILITY_GUIDANCE_V6.split('\n');
    expect(voice).toHaveLength(5);
    const intro = 'These rules shape how the dossier sounds. No check enforces them; the rendered-design review asks whether each page reads as a person explaining the project.';
    expect(fs.readFileSync(new URL('./brief.ts', import.meta.url), 'utf8')).toContain(`'${intro}'`);
    const titles = 'Title a section entry or a deep dive by what it explains to the reader (How a write reaches the replicas), never by a function, type or file name (Inside handleRequest); the identifiers belong in the text, in backticks.';
    expect(readabilityV6[6]).toContain(titles);
    expect(readabilityV6[0]).toMatch(/^1\. Reader\. /u);
    expect(readabilityV6[2]).toMatch(/^3\. Lists\. /u);
    expect(readabilityV6[3]).toMatch(/^4\. Code\. /u);
    const dropped = words(['## Voice', intro, ...voice, readabilityV6[0], readabilityV6[2], readabilityV6[3], titles].join('\n'));
    // Readability rule 6 takes the list rule's remedy ("steps or a diagram" -> "steps, a diagram or a short lead block with one
    // child block per item (at most twelve; group more under several lead blocks)", 19 words more). The audience sentence's
    // "its readability and voice rules" becomes "its readability guidance and house style", 1 word more.
    const listFoldDelta = words(READABILITY_GUIDANCE) - (words(READABILITY_GUIDANCE_V6) - words([readabilityV6[0], readabilityV6[2], readabilityV6[3], titles].join('\n')));
    expect(listFoldDelta).toBe(19);
    const added = words(renderHouseStyle(HOUSE_STYLE)) + listFoldDelta + 1;
    expect(dropped).toBe(358);
    expect(added).toBe(327);
    expect(added).toBeLessThan(dropped);
    expect(dropped - added).toBe(31);
  });
});
