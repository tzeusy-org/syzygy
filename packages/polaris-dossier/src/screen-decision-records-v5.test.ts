import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

import type { VerifiedBlob } from './git-object-reader.js';
import { deriveHarvests, type DecisionRecordHarvest } from './harvests.js';
import { DOSSIER_POLICY_PATH, DOSSIER_POLICY_VERSION, isEarlierPolicy } from './policy-snapshot.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';
import type { ShapePack } from './shape-packs.js';

// syzygy-3efd.102: the declared-source policy 5.0.0 (REQ-polaris-generation-046 from specification version 2.112). The owner ruled on
// 2026-12-07 "Stop withholding them": decision and decisions leave withheldTokens, decision leaves withheldStems, and both words join
// governanceTextTokens (they stay in docExcludedTokens), so a decision-record tree is governance-text. Every expected class, outcome and
// card below is a literal written from the two policy texts, path by path and body by body, never computed by the screen under test, and
// cross-checked against a run of the version-3.0.0 screen. Planted values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICIES = '.syzygy/governance/policies';
const read = (name: string): string => readFileSync(path.join(ROOT, POLICIES, name), 'utf8');
const V3_TEXT = read('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json');
const V4_TEXT = read('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json');
const V5_TEXT = read('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json');
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const screenOf = (text: string, visibility: 'public' | 'private' = 'public'): DossierScreen => {
  const load = buildDossierScreen(new TextEncoder().encode(text), true, SUBJECT, visibility);
  if (!load.ok) throw new Error(load.why);
  return load.screen;
};
const outcomeOf = (screen: DossierScreen, repositoryPath: string): string => screen.screenPath(repositoryPath) ?? `${screen.contentClass(repositoryPath)}/${screen.stageOf(repositoryPath)}`;
const IND = 'unknown-extraction-class';
type Json = Record<string, any>;
const parse = (text: string): Json => JSON.parse(text) as Json;
const byName = (policy: Json): Json => (policy['publicSourceScope']['contentClassification']['rules'] as Json[]).find(rule => rule['id'] === 'governance-text-by-name')!;
const docsRule = (policy: Json): Json => (policy['publicSourceScope']['contentClassification']['rules'] as Json[]).find(rule => Object.hasOwn(rule, 'docExcludedTokens'))!;

describe('policy 5.0.0 is version 3.0.0 with only the ruled lists changed', () => {
  it('stays an exact binding of the runs that bound it, and its lists are exactly the ruled ones', () => {
    // From specification version 2.114 (syzygy-bvtl) new runs bind 6.0.0, and 5.0.0 is an earlier version.
    expect([DOSSIER_POLICY_PATH, DOSSIER_POLICY_VERSION]).toEqual([`${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json`, 'dossier-declared-source/6.0.0']);
    expect([`${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v3.json`, `${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json`].map(isEarlierPolicy)).toEqual([true, true]);
    const v5 = parse(V5_TEXT);
    const classification = v5['publicSourceScope']['contentClassification'];
    expect(v5['policyVersion']).toBe('dossier-declared-source/5.0.0');
    expect(byName(v5)['governanceTextTokens']).toEqual(['adr', 'adrs', 'decision', 'decisions', 'rfc', 'rfcs', 'spec', 'specs', 'specification', 'specifications',
      'design', 'designs', 'architecture', 'architectures', 'manifesto', 'manifestos']);
    expect(classification['withheldTokens']).toEqual(['governance', 'policy', 'policies', 'security', 'conduct', 'doctrine', 'doctrines', 'principle', 'principles']);
    expect(classification['withheldStems']).toEqual(['governance', 'polic', 'security', 'conduct', 'doctrine', 'principle', 'report', 'benchmark']);
    expect(docsRule(v5)['docExcludedTokens']).toEqual(['adr', 'adrs', 'decision', 'decisions', 'rfc', 'rfcs', 'spec', 'specs', 'specification', 'specifications',
      'design', 'designs', 'governance', 'policy', 'policies', 'security', 'conduct', 'doctrine', 'doctrines', 'principle', 'principles', 'architecture',
      'architectures', 'manifesto', 'manifestos']);
    expect(v5['successor']['predecessor']).toMatchObject({
      path: `${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json`, policyVersion: 'dossier-declared-source/4.0.0',
      sha256: createHash('sha256').update(V4_TEXT).digest('hex'),
    });
    expect(v5['successor']['decisionRecords']['ownerRuling']).toBe('Stop withholding them');
    // Every withheld word of 5.0.0 (and of 3.0.0) contains a withheld stem, so the token refusal never decides a path the stem refusal
    // leaves: the mutation run records disabling it in code as an equivalent mutant over these lists.
    expect((classification['withheldTokens'] as string[]).filter(word => !(classification['withheldStems'] as string[]).some(stem => word.includes(stem)))).toEqual([]);
  });

  // The policy-level differential: with the ruled fields set back to version 3.0.0's values, version 5.0.0 is version 3.0.0, member for
  // member, so every detector, scope detector, configuration detector, denied path, active-content rule, exemption, unclassifiable
  // exclusion, redaction, raw-body and private-metadata rule is the same text and the same list.
  it('equals version 3.0.0 once the ruled fields are restored', () => {
    const v3 = parse(V3_TEXT);
    const v5 = parse(V5_TEXT);
    const restored = parse(V5_TEXT);
    restored['policyVersion'] = v3['policyVersion'];
    restored['successor']['predecessor'] = v3['successor']['predecessor'];
    delete restored['successor']['decisionRecords'];
    byName(restored)['governanceTextTokens'] = byName(v3)['governanceTextTokens'];
    for (const field of ['withheldTokens', 'withheldStems', 'indeterminate']) {
      restored['publicSourceScope']['contentClassification'][field] = v3['publicSourceScope']['contentClassification'][field];
    }
    expect(restored).toEqual(v3);
    expect(JSON.stringify(restored['detectors'])).toBe(JSON.stringify(v5['detectors']));
    // Version 4.0.0 keeps version 3.0.0's classification and detectors exactly (it changed only D11 texts), so 3.0.0's screen stands for
    // the specification predecessor's outcomes.
    const v4 = parse(V4_TEXT);
    for (const field of ['contentClassification', 'configurationDetectors', 'scopeDetectors', 'secretRedaction', 'activeContent']) {
      expect([field, v4['publicSourceScope'][field]]).toEqual([field, v3['publicSourceScope'][field]]);
    }
    for (const field of ['detectors', 'activeContentClassification', 'matchAction', 'unclassifiableExclusion', 'accessBoundary', 'sourceAdmission']) {
      expect([field, v4[field]]).toEqual([field, v3[field]]);
    }
  });
});

// [path, version 3.0.0's outcome (and 4.0.0's), version 5.0.0's outcome]
const TREE: readonly (readonly [string, string, string])[] = [
  // Decision-record trees and names: governance-text from 5.0.0.
  ['docs/decisions/0001-use-postgres.md', IND, 'governance-text/2'],
  ['docs/decisions/README.md', IND, 'governance-text/2'],
  ['docs/adr/0001-record-architecture-decisions.md', IND, 'governance-text/2'],
  ['doc/adr/0002-record-architecture-decisions.md', IND, 'governance-text/2'],
  ['decisions/0003-use-kafka.rst', IND, 'governance-text/2'],
  ['docs/architecture/decisions/0004-x.adoc', IND, 'governance-text/2'],
  ['ARCHITECTURE-DECISIONS.md', IND, 'governance-text/2'],
  // The decision stem no longer refuses: a run-on name and a code or configuration path are placed by their own rules.
  ['pkg/decisionlog.md', IND, 'project-documentation/2'],
  ['pkg/DecisionMaking.md', IND, 'project-documentation/2'],
  ['config/decisions.yaml', IND, 'code-content/2'],
  ['src/app/decision.scala', IND, 'code-content/2'],
  // Every other refusal still holds.
  ['docs/decisions/0005-x.txt', IND, IND],
  ['docs/decisions/0006-x.ipynb', IND, IND],
  ['node_modules/pkg/docs/decisions/0001-x.md', IND, IND],
  ['vendor/x/decisions/0001-x.md', IND, IND],
  ['governance/decisions.json', IND, IND],
  ['docs/security/decisions.md', IND, IND],
  ['docs/adr/0007-security-decisions.md', IND, IND],
  ['docs/decisions-policy.md', IND, IND],
  ['docs/decision-log.md', IND, IND],
  ['reports/decision-report.md', IND, IND],
  ['decisions/benchmark-results.json', IND, IND],
  ['GOVERNANCE.md', IND, IND],
  // Stage 1 is unchanged: docExcludedTokens is unchanged.
  ['docs/DecisionRecords.md', 'project-documentation/1', 'project-documentation/1'],
  ['src/decision.ts', 'code-content/1', 'code-content/1'],
  ['src/decisions/engine.py', 'code-content/1', 'code-content/1'],
  ['README.md', 'project-documentation/1', 'project-documentation/1'],
  ['docs/guide.md', 'project-documentation/1', 'project-documentation/1'],
  ['docs/adr/0001-use-postgres.md', 'governance-text/2', 'governance-text/2'],
  ['design/storage.rst', 'governance-text/2', 'governance-text/2'],
  ['config/app.json', 'code-content/2', 'code-content/2'],
  ['packages/api/README.md', 'project-documentation/2', 'project-documentation/2'],
  // Denied paths stay denied.
  ['.env', 'denied-path', 'denied-path'],
  ['.ssh/decisions.md', 'denied-path', 'denied-path'],
  ['decisions/.npmrc', 'denied-path', 'denied-path'],
  ['docs/decisions/terraform.tfstate', 'denied-path', 'denied-path'],
];
// The paths whose outcome 5.0.0 changes, in TREE order: exactly the ones whose path carries the word or stem decision.
const CHANGED = [
  'docs/decisions/0001-use-postgres.md', 'docs/decisions/README.md', 'docs/adr/0001-record-architecture-decisions.md', 'doc/adr/0002-record-architecture-decisions.md',
  'decisions/0003-use-kafka.rst', 'docs/architecture/decisions/0004-x.adoc', 'ARCHITECTURE-DECISIONS.md', 'pkg/decisionlog.md', 'pkg/DecisionMaking.md',
  'config/decisions.yaml', 'src/app/decision.scala',
];

describe.each(['public', 'private'] as const)('classification under %s visibility', visibility => {
  let v3: DossierScreen, v5: DossierScreen;
  beforeAll(() => { v3 = screenOf(V3_TEXT, visibility); v5 = screenOf(V5_TEXT, visibility); });
  it('the literals written for version 3.0.0 agree with a run of its screen', () => {
    expect(TREE.map(([p]) => [p, outcomeOf(v3, p)])).toEqual(TREE.map(([p, before]) => [p, before]));
  });
  it('version 5.0.0 places each path as written', () => {
    expect(TREE.map(([p]) => [p, outcomeOf(v5, p)])).toEqual(TREE.map(([p, , after]) => [p, after]));
  });
  it('changes only the decision paths, and only from indeterminate', () => {
    expect(TREE.filter(([p]) => outcomeOf(v3, p) !== outcomeOf(v5, p)).map(([p]) => p)).toEqual(CHANGED);
    for (const p of CHANGED) expect([p, outcomeOf(v3, p)]).toEqual([p, IND]);
  });
  it('keeps every screen property but the ruled lists', () => {
    const facts = (s: DossierScreen) => [s.policyId, s.projectDocumentation, s.codeContentExemption, s.governanceText, s.twoStage, s.configurationDetectors,
      s.documentationExemption, s.scopeDetectors, s.secretRedaction, s.visibility];
    expect(facts(v5)).toEqual(facts(v3));
    expect([v3.policyVersion, v5.policyVersion]).toEqual(['dossier-declared-source/3.0.0', 'dossier-declared-source/5.0.0']);
  });
});

// The secret differential. Each body is screened at a path both versions admit, and at a decision path 5.0.0 newly admits beside a twin
// path of the same class and stage that both versions admit: every detector, the configuration detectors, the redaction and the
// active-content scan give 5.0.0 the answers 3.0.0 gives, and the newly admitted path gets its twin's answer.
const PW = ['pass', 'word'].join('');
const VALUE = ['hunter2', 'hunter2'].join('');
const LONG = ['abcdef', '0123456789'].join('');
const AWS = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
const KEY_HEAD = ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' ');
const BODIES: readonly (readonly [string, string])[] = [
  ['inert record', '# 1. Use PostgreSQL\n\n## Status\n\nAccepted\n'],
  ['credential assignment', `# Setup\n\n${PW} = "${VALUE}"\n\nEnd.\n`],
  ['json credential', `{"${PW}": "${VALUE}"}\n`],
  ['config credential key', `db_${PW}: ${LONG}\n`],
  ['kubernetes secret kind', 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: app\n'],
  ['private key', `${KEY_HEAD}\nabc\n`],
  ['cloud access key', `key: ${AWS}\n`],
  ['authorization header', `Authorization: Bearer ${LONG}\n`],
  ['netrc', `machine example.invalid login u ${PW} ${VALUE}\n`],
  ['script', '# R\n\n<script>alert(1)</script>\n'],
  ['image badge', '# R\n\n<img src="badge.svg" alt="build">\n'],
];
// [path 5.0.0 newly admits, its twin both admit]
const TWINS: readonly (readonly [string, string])[] = [
  ['docs/decisions/0001-use-postgres.md', 'docs/adr/0001-use-postgres.md'],
  ['docs/adr/0001-record-architecture-decisions.md', 'docs/adr/0002-use-kafka.md'],
  ['decisions/0003-use-kafka.rst', 'design/storage.rst'],
  ['pkg/decisionlog.md', 'pkg/guide.md'],
  ['config/decisions.yaml', 'config/app.yaml'],
];
const BOTH = ['docs/adr/0001-use-postgres.md', 'design/storage.rst', 'config/app.yaml', 'pkg/guide.md', 'docs/guide.md', 'README.md', 'src/a.c'];
const QUOTED = [`${['aws', 'secret', 'access', 'key'].join('_')} = AbCdEfGhIjKlMn`, `  "${PW}": "${VALUE}",\n`, `${PW} = "${VALUE}"`, 'We chose PostgreSQL.'];

describe.each(['public', 'private'] as const)('secret differential under %s visibility', visibility => {
  let v3: DossierScreen, v5: DossierScreen;
  beforeAll(() => { v3 = screenOf(V3_TEXT, visibility); v5 = screenOf(V5_TEXT, visibility); });
  const answers = (s: DossierScreen, p: string, body: string) => [s.screenTargetBody(body, p), s.screenBody(body, p) ?? null, s.scannedAsBefore(body, p)];
  it.each(BOTH)('at %s, which both admit, every body gets the same answers', p => {
    expect(BODIES.map(([id, body]) => [id, answers(v5, p, body)])).toEqual(BODIES.map(([id, body]) => [id, answers(v3, p, body)]));
  });
  it.each(TWINS)('at %s, newly admitted, every body gets the answers 3.0.0 gives its twin %s', (p, twin) => {
    expect(outcomeOf(v5, p)).toBe(outcomeOf(v3, twin));
    expect(BODIES.map(([id, body]) => [id, answers(v5, p, body)])).toEqual(BODIES.map(([id, body]) => [id, answers(v3, twin, body)]));
  });
  it('excludes each secret-shaped body at a newly admitted decision record whole, as written', () => {
    const p = 'docs/decisions/0001-use-postgres.md';
    expect(BODIES.map(([id, body]) => [id, v5.screenTargetBody(body, p)])).toEqual([
      ['inert record', { kind: 'admitted' }],
      ['credential assignment', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['json credential', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['config credential key', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['kubernetes secret kind', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['private key', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['cloud access key', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['authorization header', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['netrc', { kind: 'excluded', outcome: 'secret-detector-match' }],
      ['script', { kind: 'excluded', outcome: 'active-content' }],
      ['image badge', { kind: 'excluded', outcome: 'active-content' }],
    ]);
  });
  it('screens agent text and cited spans without a path exactly as 3.0.0 does', () => {
    expect(QUOTED.map(text => v5.screenBody(text) ?? null)).toEqual(QUOTED.map(text => v3.screenBody(text) ?? null));
    expect(QUOTED.map(text => v5.screenBody(text) ?? null)).toEqual(['secret-detector-match', 'secret-detector-match', 'secret-detector-match', null]);
    expect(QUOTED.map(text => v5.activeContentAsBefore(text))).toEqual(QUOTED.map(text => v3.activeContentAsBefore(text)));
  });
  it('answers a secret-shaped path as 3.0.0 does', () => {
    const paths = [`docs/decisions/${AWS}.md`, 'docs/decisions/id_rsa', 'decisions/.env', 'docs/decisions/credentials.json', 'docs/decisions/0001-x.md'];
    expect(paths.map(p => [p, outcomeOf(v5, p)])).toEqual(paths.map(p => [p, outcomeOf(v3, p)]).map(([p, o]) => [p, p === 'docs/decisions/0001-x.md' ? 'governance-text/2' : o]));
    expect(outcomeOf(v3, 'docs/decisions/0001-x.md')).toBe(IND);
  });
});

// The decision-record harvester (REQ-polaris-generation-034 version 2.75) over an ADR tree under the screen new runs bind: the MADR and
// Nygard records now yield cards; under 3.0.0 they stay withheld and unread.
type Tree = Record<string, string>;
function fixture(tree: Tree, mayRead: readonly string[]) {
  const asked: string[] = [];
  const entries = Object.keys(tree).map(p => ({ path: p, mode: '100644', id: createHash('sha1').update(p).digest('hex') }));
  const reader = async (p: string): Promise<VerifiedBlob> => {
    asked.push(p);
    if (!mayRead.includes(p)) throw new Error(`the reader double was asked for ${JSON.stringify(p)}, which the dispositions do not read`);
    return { path: p, mode: '100644', id: '0'.repeat(40), bytes: new TextEncoder().encode(tree[p]!) };
  };
  return { entries, read: reader, asked };
}
const PACK: ShapePack = {
  format: 'polaris-dossier-shape-pack/4', id: 'adr', version: 1, selectedBy: { trait: 'server-entry' },
  dimensions: [{ id: 'decisions', order: 64, lines: ['  - Decisions: what the records decide.'] }],
  pagePlan: [{ id: 'decisions-page', order: 41, lines: ['  - A decisions page.'] }],
  recognizers: [], harvesters: [{ id: 'decisions', kind: 'decision-records', path: 'docs/*/*.md' }],
};
const ADR_TREE: Tree = {
  'docs/decisions/0001-use-postgres.md': '# 1. Use PostgreSQL\n\n## Status\n\nAccepted\n',
  'docs/decisions/0002-cache-reads.md': '# 2. Cache reads\n',
  'docs/decisions/README.md': '# Decisions\n\nOne file per decision.\n',
  'docs/adr/0001-record-architecture-decisions.md': '# 1. Record architecture decisions\n\n## Status\n\nAccepted\n',
  'docs/adr/0003-security-decisions.md': '# 3. Security decisions\n',
  'src/server.c': 'int main;\n',
};
const harvestUnder = async (text: string, mayRead: readonly string[]) => {
  const screen = screenOf(text);
  const f = fixture(ADR_TREE, mayRead);
  const harvests = await deriveHarvests([PACK], { entries: f.entries, screen, consented: ['code-content', 'governance-text', 'project-documentation'], read: f.read }, 0);
  if (harvests === undefined) throw new Error('expected harvests');
  return { h: harvests.harvests[0] as DecisionRecordHarvest, asked: f.asked, screen };
};
const card = (p: string, title: string, status: string | null) => ({
  path: p, class: 'governance-text', label: 'inferred', title: { role: 'quoted-data', text: title, line: 1 },
  status: status === null ? null : { role: 'quoted-data', text: status, line: 5 },
});
const READ_UNDER_V5 = ['docs/adr/0001-record-architecture-decisions.md', 'docs/decisions/0001-use-postgres.md', 'docs/decisions/0002-cache-reads.md', 'docs/decisions/README.md'];

describe('the decision-record harvester over an ADR tree', () => {
  it('yields cards for the MADR and Nygard records under 5.0.0, and still withholds a security-decisions record', async () => {
    const { h, asked } = await harvestUnder(V5_TEXT, READ_UNDER_V5);
    expect([h.candidates, h.withheld, h.otherClass, h.secretPathsLeftOut, h.inferred, h.unknown]).toEqual([5, 1, 0, 0, 4, 0]);
    expect(h.cards).toEqual([
      card('docs/adr/0001-record-architecture-decisions.md', '1. Record architecture decisions', 'Accepted'),
      card('docs/decisions/0001-use-postgres.md', '1. Use PostgreSQL', 'Accepted'),
      card('docs/decisions/0002-cache-reads.md', '2. Cache reads', null),
      card('docs/decisions/README.md', 'Decisions', null),
    ]);
    expect(asked).toEqual(READ_UNDER_V5);
    expect(JSON.stringify(h)).not.toContain('0003-security');
  });
  it('under 3.0.0 counts all five withheld and reads none', async () => {
    const { h, asked } = await harvestUnder(V3_TEXT, []);
    expect([h.candidates, h.withheld, h.inferred, h.unknown, h.cards]).toEqual([5, 5, 0, 0, []]);
    expect(asked).toEqual([]);
  });
});
