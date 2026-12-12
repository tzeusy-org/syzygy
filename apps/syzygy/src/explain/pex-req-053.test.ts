// PEX-REQ-053 — A new source commit starts a new lineage and inherits no assessment (syzygy-x0j4.6.2, tasks.md "What \"0.2.0
// achieved\" means" row A: "a fixture subject with two commits, a fixture candidate and a stand-in coach at each").
//
// Case: a run at R1 (the fixture subject's first commit) that stops ready within inspected scope, then a run at R2 (its second)
// on the same clone, with a stand-in coach that returns nothing. Observable: the second run's record and site. Oracle: the
// second record names R2 and holds no assessment and no check result carrying a candidate identity from the first; its
// candidate's dimensions read unobserved, and it does not stop ready; the second site states R2, and no file in it states R1.
// The first run's identities are read from its record by the checker and searched for in the second, as text.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { asText, wellFormed } from './assessment-fixtures.testkit.js';
import { runCoached, type CoachedRun } from './coach-fixtures.testkit.js';
import { checkerGit } from './fixtures.testkit.js';
import { readHtml, textUnder } from './publication-fixtures.testkit.js';

const ROUTE_SCOPE = { pages: ['evidence.html', 'pages/index.html', 'pages/journey.html'], captures: [] };

/** Every regular file under `directory`, by its path there, as text. */
function texts(directory: string, prefix = ''): Record<string, string> {
  const found: Record<string, string> = {};
  for (const name of readdirSync(directory)) {
    const file = join(directory, name);
    if (statSync(file).isDirectory()) Object.assign(found, texts(file, `${prefix}${name}/`));
    else found[`${prefix}${name}`] = readFileSync(file, 'utf8');
  }
  return found;
}

describe('PEX-REQ-053: a new source commit starts a new lineage and inherits no assessment', () => {
  let first: CoachedRun;
  let second: CoachedRun;
  let r1: string;
  let r2: string;
  let firstIdentities: string[];
  beforeAll(async () => {
    first = await runCoached({ coach: asText({ ...wellFormed(), scope: ROUTE_SCOPE }) });
    second = await runCoached({ coach: null, subject: first.subject, commit: 'HEAD' });
    r1 = checkerGit(first.subject, 'rev-parse', 'HEAD~1');
    r2 = checkerGit(first.subject, 'rev-parse', 'HEAD');
    firstIdentities = (first.record['candidates'] as { identity: string }[]).map((entry) => entry.identity);
  });

  it('runs first at R1 and stops ready within inspected scope', () => {
    expect([(first.record['subject'] as { commit: string }).commit, (first.record['stop'] as { reason: string }).reason]).toEqual([r1, 'ready within inspected scope']);
    expect(firstIdentities).toHaveLength(1);
    expect(r2).not.toBe(r1);
  });

  it('names R2 in the second record, which holds no identity of the first lineage anywhere', () => {
    expect((second.record['subject'] as { commit: string }).commit).toBe(r2);
    const record = readFileSync(join(second.out, 'run-record.json'), 'utf8');
    for (const identity of firstIdentities) expect(record.includes(identity)).toBe(false);
    expect(record.includes(r1)).toBe(false);
    const candidate = (second.record['candidates'] as { identity: string }[]).map((entry) => entry.identity);
    expect(candidate).toHaveLength(1);
    expect((second.record['checks'] as { candidate: string }[]).every((check) => check.candidate === candidate[0])).toBe(true);
    expect((second.record['assessments'] as { candidate: string }[]).map((entry) => entry.candidate)).toEqual(candidate);
  });

  it('shows the second candidate\'s dimensions unobserved and does not stop ready', () => {
    const [candidate] = second.record['candidates'] as { dimensions: { score: unknown; reason?: string }[] }[];
    expect(candidate!.dimensions.map((entry) => [entry.score, entry.reason])).toEqual(Array.from({ length: 6 }, () => [null, 'unobserved']));
    const [assessment] = second.record['assessments'] as { valid: boolean; dimensions: { score: unknown; reason?: string }[] }[];
    expect(assessment!.valid).toBe(false);
    expect(assessment!.dimensions.map((entry) => [entry.score, entry.reason])).toEqual(Array.from({ length: 6 }, () => [null, 'unobserved']));
    expect((second.record['stop'] as { reason: string }).reason).toBe('recipe defect');
    expect(second.record['rounds']).toEqual([]);
  });

  it('states R2 in the second site, and no file of it states R1 or a first-lineage identity', () => {
    const site = texts(second.site);
    expect(textUnder(readHtml(site['source.html']!))).toContain(r2);
    const manifest = readFileSync(join(second.out, 'manifest.json'), 'utf8');
    for (const [name, text] of Object.entries({ ...site, 'manifest.json': manifest })) {
      // Check both raw files and joined page text so a soft wrap cannot hide a stale identity.
      const forms = name.endsWith('.html') ? [text, textUnder(readHtml(text))] : [text];
      for (const form of forms) {
        expect(form, name).not.toContain(r1);
        for (const identity of firstIdentities) expect(form, name).not.toContain(identity);
      }
    }
  });
});
