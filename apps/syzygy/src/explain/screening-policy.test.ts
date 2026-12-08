// The declared policy as the command reads it (task 1.2): the file of this checkout, with every detector of the policy and of its
// public-source scope, or no policy at all. Expected values are literals; the policy digest is the checker's own.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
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
    expect(policy.wholeArtifact.detectorIds).toEqual(['private-key-material', 'known-token-formats', 'private-key-header', 'known-token-formats-extended']);
    expect(policy.deniedPath('deploy/id_rsa')).toBe('denied-basename');
    expect(policy.deniedPath('src/main.py')).toBe(undefined);
    expect(policy.classification.sourceExtensions).toContain('.py');
  });

  it('places a match of each detector it compiled', () => {
    const policy = readDeclaredPolicy(BYTES);
    if ('fault' in policy) throw new Error(policy.fault);
    const assignment = policy.detectors.find((detector) => detector.id === 'credential-assignment')!;
    expect(assignment.ranges('x password = PEXSYNTHETICnotasecret0001 y')).toEqual([[2, 39]]);
    const material = policy.detectors.find((detector) => detector.id === 'private-key-material')!;
    expect(material.ranges('a -----BEGIN PRIVATE KEY----- b')).toEqual([[2, 29]]);
  });

  it.each([
    ['text that is not JSON', 'not json', 'the policy file is not UTF-8 JSON'],
    ['no public-source scope', '{"detectors":[]}', 'policy.publicSourceScope is missing'],
    ['detectors that are not lists', '{"detectors":{},"publicSourceScope":{"scopeDetectors":{"detectors":[]}}}', 'the policy detectors are not lists'],
  ])('is no policy for %s', (_case, text, fault) => {
    expect(readDeclaredPolicy(new TextEncoder().encode(text))).toEqual({ fault });
  });
});
