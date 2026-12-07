import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

import { readSourceVisibility } from '@syzygy/polaris-generation-core/live';
import { DOSSIER_POLICY_PATH, DOSSIER_POLICY_PATHS, DOSSIER_POLICY_VERSION, isEarlierPolicy } from './policy-snapshot.js';
import { buildDossierScreen, type DossierScreen } from './screen.js';

// syzygy-bvtl: the declared-source policy 6.0.0 (REQ-polaris-generation-046 from specification version 2.113). Version 2.112 says the
// policy that lands with the F-3 delivery of the raw-read disclosure combines version 4.0.0's D11 texts with version 5.0.0's lists; this
// is it. Every expected class and outcome below is a literal written from the policy texts, path by path and body by body, never computed
// by the screen under test; the version-5.0.0 screen is run beside it as the cross-check. Planted values are fake and assembled from pieces.

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const POLICIES = '.syzygy/governance/policies';
const bytesOf = (name: string): Buffer => readFileSync(path.join(ROOT, POLICIES, name));
const V4_TEXT = bytesOf('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v4.json').toString('utf8');
const V5_TEXT = bytesOf('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json').toString('utf8');
const V6_TEXT = bytesOf('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json').toString('utf8');
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
type Json = Record<string, any>;
const parse = (text: string): Json => JSON.parse(text) as Json;
const SUBJECT = { repository: 'repository:o-r', commit: 'a'.repeat(40) };
const screenOf = (text: string, visibility: 'public' | 'private' = 'public'): DossierScreen => {
  const load = buildDossierScreen(new TextEncoder().encode(text), true, SUBJECT, visibility);
  if (!load.ok) throw new Error(load.why);
  return load.screen;
};
const IND = 'unknown-extraction-class';
const outcomeOf = (screen: DossierScreen, repositoryPath: string): string => screen.screenPath(repositoryPath) ?? `${screen.contentClass(repositoryPath)}/${screen.stageOf(repositoryPath)}`;

describe('policy 6.0.0 is version 5.0.0 with version 4.0.0\'s two D11 texts', () => {
  it('binds new runs; 5.0.0 and the earlier bound versions stay exact bindings, and 4.0.0 is none', () => {
    expect([DOSSIER_POLICY_PATH, DOSSIER_POLICY_VERSION]).toEqual([`${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v6.json`, 'dossier-declared-source/6.0.0']);
    expect(DOSSIER_POLICY_PATHS).toEqual([6, 5, 3, 2, 1].map(v => `${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v${v}.json`));
    expect([6, 5, 4, 3].map(v => isEarlierPolicy(`${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v${v}.json`))).toEqual([false, true, false, true]);
    expect(parse(V6_TEXT)['policyVersion']).toBe('dossier-declared-source/6.0.0');
  });

  it('names version 5.0.0 with its digest as its predecessor', () => {
    const predecessor = parse(V6_TEXT)['successor']['predecessor'];
    expect([predecessor['path'], predecessor['sha256'], predecessor['policyVersion']]).toEqual([
      `${POLICIES}/POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v5.json`, '0f52bfba629662a9d996fb996219c0a56ecca24c2d146a903a5f4509e8d3ad90', 'dossier-declared-source/5.0.0']);
    expect(sha(V5_TEXT)).toBe('0f52bfba629662a9d996fb996219c0a56ecca24c2d146a903a5f4509e8d3ad90');
  });

  it('carries version 4.0.0\'s agentSessions and rawBodyHandling rule byte for byte', () => {
    const v4 = parse(V4_TEXT)['publicSourceScope'], v6 = parse(V6_TEXT)['publicSourceScope'];
    expect(v6['sourceVisibility']['agentSessions']).toBe(v4['sourceVisibility']['agentSessions']);
    expect(v6['rawBodyHandling']['rule']).toBe(v4['rawBodyHandling']['rule']);
    expect([sha(v6['sourceVisibility']['agentSessions']), sha(v6['rawBodyHandling']['rule'])]).toEqual([
      '050d78a2d1fdb01b5be4d81b326c52079c9fd656514b48c33c94ed96a1565eca', 'c1a482e147502fec66f1d88afb385e01484ec9d47eb223196979f022356c9e19']);
    expect(v6['sourceVisibility']['agentSessions']).toContain('own reads use the raw clone unscreened');
  });

  // The policy-level differential: with those two texts, the version and the predecessor record set back to version 5.0.0's, version 6.0.0
  // is version 5.0.0, member for member, so every detector, scope detector, configuration detector, denied path, active-content rule,
  // exemption, unclassifiable exclusion, redaction, classification list and private-metadata rule is the same text and the same list.
  it('equals version 5.0.0 once those fields are restored', () => {
    const v5 = parse(V5_TEXT);
    const restored = parse(V6_TEXT);
    restored['policyVersion'] = v5['policyVersion'];
    restored['successor']['predecessor'] = v5['successor']['predecessor'];
    restored['publicSourceScope']['sourceVisibility']['agentSessions'] = v5['publicSourceScope']['sourceVisibility']['agentSessions'];
    restored['publicSourceScope']['rawBodyHandling']['rule'] = v5['publicSourceScope']['rawBodyHandling']['rule'];
    expect(restored).toEqual(v5);
    expect(JSON.stringify(restored)).toBe(JSON.stringify(v5));
  });
});

describe('the source-visibility screen reads the D11 agentSessions text beside the two-stage class decision only', () => {
  const scopeOf = (text: string): Json => parse(text)['publicSourceScope'];
  it('loads 6.0.0 and 5.0.0, and 4.0.0 whose texts are the same', () => {
    for (const text of [V6_TEXT, V5_TEXT, V4_TEXT]) expect(readSourceVisibility(scopeOf(text), true)).toEqual({ ok: true, declared: true, admitsPrivate: true });
  });
  it('refuses any other agentSessions text, and the D11 text without the two-stage class decision', () => {
    const changed = scopeOf(V6_TEXT);
    changed['sourceVisibility']['agentSessions'] += ' ';
    expect(readSourceVisibility(changed, true)).toEqual({ ok: false, why: 'its source visibility agentSessions is not the text this screen implements' });
    // The one-stage declared-source policy 1.0.0 loads as written, and refuses with the D11 text in place of its own.
    const v1 = scopeOf(bytesOf('POLARIS-DOSSIER-DECLARED-SOURCE-POLICY-v1.json').toString('utf8'));
    expect(readSourceVisibility(v1, false)).toEqual({ ok: true, declared: true, admitsPrivate: true });
    v1['sourceVisibility']['agentSessions'] = scopeOf(V6_TEXT)['sourceVisibility']['agentSessions'];
    expect(readSourceVisibility(v1, false)).toEqual({ ok: false, why: 'its source visibility agentSessions is not the text this screen implements' });
  });
  it('still pins every other text: the D11 text in another member refuses', () => {
    const moved = scopeOf(V6_TEXT);
    moved['sourceVisibility']['consequence'] = moved['sourceVisibility']['agentSessions'];
    expect(readSourceVisibility(moved, true)).toEqual({ ok: false, why: 'its source visibility consequence is not the text this screen implements' });
  });
});

// [path, version 5.0.0's and 6.0.0's outcome], written from the two policy texts.
const TREE: readonly (readonly [string, string])[] = [
  ['docs/decisions/0001-use-postgres.md', 'governance-text/2'],
  ['docs/adr/0001-record-architecture-decisions.md', 'governance-text/2'],
  ['pkg/decisionlog.md', 'project-documentation/2'],
  ['config/decisions.yaml', 'code-content/2'],
  ['docs/decisions/0006-x.ipynb', IND],
  ['node_modules/pkg/docs/decisions/0001-x.md', IND],
  ['governance/decisions.json', IND],
  ['docs/security/decisions.md', IND],
  ['GOVERNANCE.md', IND],
  ['README.md', 'project-documentation/1'],
  ['src/a.c', 'code-content/1'],
  ['design/storage.rst', 'governance-text/2'],
  ['config/app.json', 'code-content/2'],
  ['.env', 'denied-path'],
  ['.ssh/id_rsa', 'denied-path'],
  ['decisions/.npmrc', 'denied-path'],
  ['terraform.tfstate', 'denied-path'],
  ['env/prod.tfvars', 'denied-path'],
  ['kubeconfig', 'denied-path'],
];

const PW = ['pass', 'word'].join('');
const VALUE = ['hunter2', 'hunter2'].join('');
const LONG = ['abcdef', '0123456789'].join('');
const AWS = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
const KEY_HEAD = ['-----BEGIN', 'RSA', 'PRIVATE', 'KEY-----'].join(' ');
// [id, body, the outcome screenTargetBody gives at docs/decisions/0001-use-postgres.md under 5.0.0 and 6.0.0]
const BODIES: readonly (readonly [string, string, Json])[] = [
  ['inert record', '# 1. Use PostgreSQL\n\n## Status\n\nAccepted\n', { kind: 'admitted' }],
  ['credential assignment', `# Setup\n\n${PW} = "${VALUE}"\n\nEnd.\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['json credential', `{"${PW}": "${VALUE}"}\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['config credential key', `db_${PW}: ${LONG}\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['kubernetes secret kind', 'apiVersion: v1\nkind: Secret\nmetadata:\n  name: app\n', { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['private key', `${KEY_HEAD}\nabc\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['cloud access key', `key: ${AWS}\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['authorization header', `Authorization: Bearer ${LONG}\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['netrc', `machine example.invalid login u ${PW} ${VALUE}\n`, { kind: 'excluded', outcome: 'secret-detector-match' }],
  ['script', '# R\n\n<script>alert(1)</script>\n', { kind: 'excluded', outcome: 'active-content' }],
  ['image badge', '# R\n\n<img src="badge.svg" alt="build">\n', { kind: 'excluded', outcome: 'active-content' }],
];
const AT = ['docs/decisions/0001-use-postgres.md', 'README.md', 'src/a.c', 'config/app.json', 'design/storage.rst', 'pkg/decisionlog.md'];
const QUOTED: readonly (readonly [string, string | null])[] = [
  [`${['aws', 'secret', 'access', 'key'].join('_')} = AbCdEfGhIjKlMn`, 'secret-detector-match'],
  [`  "${PW}": "${VALUE}",\n`, 'secret-detector-match'],
  [`${PW} = "${VALUE}"`, 'secret-detector-match'],
  ['We chose PostgreSQL.', null],
];

describe.each(['public', 'private'] as const)('screening differential, 5.0.0 against 6.0.0, under %s visibility', visibility => {
  let v5: DossierScreen, v6: DossierScreen;
  beforeAll(() => { v5 = screenOf(V5_TEXT, visibility); v6 = screenOf(V6_TEXT, visibility); });
  it('places every path as written, under both', () => {
    expect(TREE.map(([p]) => [p, outcomeOf(v6, p)])).toEqual(TREE.map(([p, out]) => [p, out]));
    expect(TREE.map(([p]) => [p, outcomeOf(v5, p)])).toEqual(TREE.map(([p, out]) => [p, out]));
  });
  it('excludes each secret-shaped, active or undecodable body at a decision record whole, as written, under both', () => {
    const p = 'docs/decisions/0001-use-postgres.md';
    for (const screen of [v6, v5]) expect(BODIES.map(([id, body]) => [id, screen.screenTargetBody(body, p)])).toEqual(BODIES.map(([id, , out]) => [id, out]));
  });
  it.each(AT)('at %s every body gets the answers 5.0.0 gives it: detectors, configuration detectors, redaction and active content', p => {
    const answers = (s: DossierScreen, body: string) => [s.screenTargetBody(body, p), s.screenBody(body, p) ?? null, s.scannedAsBefore(body, p), s.activeContentAsBefore(body)];
    expect(BODIES.map(([id, body]) => [id, answers(v6, body)])).toEqual(BODIES.map(([id, body]) => [id, answers(v5, body)]));
  });
  it('refuses agent text quoting a secret exactly as written, under both', () => {
    for (const screen of [v6, v5]) expect(QUOTED.map(([text]) => screen.screenBody(text) ?? null)).toEqual(QUOTED.map(([, out]) => out));
  });
  it('keeps the screen\'s own identity apart from 5.0.0\'s', () => {
    expect([v6.policyVersion, v5.policyVersion]).toEqual(['dossier-declared-source/6.0.0', 'dossier-declared-source/5.0.0']);
    expect(v6.policySha256).toBe(sha(V6_TEXT));
  });
});
