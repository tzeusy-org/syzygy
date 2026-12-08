// The declared policy as the command reads it (task 1.2): the file of this checkout, with every detector of the policy and of its
// public-source scope, or no policy at all. Expected values are literals; the policy digest is the checker's own.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { screenGenerated, sourceScreen } from '@syzygy/polaris-explanation';
import { readDeclaredPolicy } from './screening-policy.js';

const FILE = fileURLToPath(new URL('../../../../.syzygy/governance/policies/POLARIS-BUTLERS-SECRET-CLASSIFICATION-POLICY-CANDIDATE.json', import.meta.url));
const BYTES = readFileSync(FILE);

describe('readDeclaredPolicy', () => {
  it('reads the declared file whole: its digest as identity, all eight detectors, its denied paths and its rules', () => {
    const policy = readDeclaredPolicy(BYTES);
    if ('fault' in policy) throw new Error(policy.fault);
    expect(policy.identity).toBe(createHash('sha256').update(BYTES).digest('hex'));
    expect(policy.detectors.map((detector) => detector.id)).toEqual([
      'private-key-material', 'known-token-formats', 'credential-assignment', 'credential-bearing-url',
      'private-key-header', 'credential-url-any-scheme', 'known-token-formats-extended', 'config-secret-directive',
    ]);
    expect(policy.deniedPath('deploy/id_rsa')).toBe('denied-basename');
    expect(policy.deniedPath('src/main.py')).toBe(undefined);
    expect(policy.classification.sourceExtensions).toContain('.py');
  });

  // Synthetic probes (AC-8): shaped so the declared detectors match, not credentials, granting nothing. The first two are the
  // review's overlap probes (PR #1204, B1): a match that ends inside another's start.
  const SYNTHETIC_KEY_HEADER = 'a -----BEGIN PRIVATE KEY----- b';
  it.each([
    ['an overlapping assignment', 'token=AAAAAAAApassword = hunter2hunter2', 'hunter2hunter2', ['credential-assignment']],
    ['a value after an overlapping prefix', 'see token=xxxxxxxxsecret: PEXSYNTHETICvalue999 here', 'PEXSYNTHETICvalue999', ['credential-assignment']],
    ['an assignment', 'x password = PEXSYNTHETICnotasecret0001 y', 'PEXSYNTHETICnotasecret0001', ['credential-assignment']],
    ['a key header', SYNTHETIC_KEY_HEADER, 'PRIVATE KEY', ['private-key-material', 'private-key-header']],
  ])('withholds %s whole as generated text and as a recorded path, keeping no part of it, naming the detectors', (_case, text, value, detectors) => {
    const policy = readDeclaredPolicy(BYTES);
    if ('fault' in policy) throw new Error(policy.fault);
    const screened = screenGenerated(policy, text);
    expect(screened).toEqual({ kind: 'withheld', class: 'excluded-artifact', sha256: createHash('sha256').update(text).digest('hex'), detectors });
    const recorded = sourceScreen(policy).redactPath!(`docs/${text}.md`);
    expect(recorded).toBe('[withheld: this content matched the secret-detection policy]');
    expect(recorded).not.toContain(value);
  });

  it.each([
    ['text that is not JSON', 'not json', 'the policy file is not UTF-8 JSON'],
    ['no public-source scope', '{"detectors":[]}', 'policy.publicSourceScope is missing'],
    ['detectors that are not lists', '{"detectors":{},"publicSourceScope":{"scopeDetectors":{"detectors":[]}}}', 'the policy detectors are not lists'],
  ])('is no policy for %s', (_case, text, fault) => {
    expect(readDeclaredPolicy(new TextEncoder().encode(text))).toEqual({ fault });
  });
});
