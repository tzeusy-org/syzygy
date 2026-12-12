// The declared policy as the command reads it (task 1.2): the file of this checkout, with every detector of the policy and of its
// public-source scope, or no policy at all. Expected values are literals; the policy digest is the checker's own.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { WITHHELD_LINE_MARKER, screenGenerated, sourceScreen } from '@syzygy/polaris-explanation';
import { readDeclaredPolicy } from './screening-policy.js';

const FILE = fileURLToPath(new URL('../../../../.syzygy/governance/policies/POLARIS-EXPLANATION-SECRET-CLASSIFICATION-POLICY-v1.json', import.meta.url));
const BYTES = readFileSync(FILE);

const mutatedPolicy = (mutate: (doc: Record<string, unknown>) => void): Uint8Array => {
  const doc = JSON.parse(BYTES.toString('utf8')) as Record<string, unknown>;
  mutate(doc);
  return new TextEncoder().encode(JSON.stringify(doc));
};

describe('readDeclaredPolicy', () => {
  it('reads the declared file whole: its digest as identity, all eight detectors, its denied paths, classification rules and secretRedaction', () => {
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
    expect(policy.secretRedaction?.redactedClasses).toEqual(['project-documentation', 'code-content']);
    expect(policy.secretRedaction?.wholeArtifactDetectors).toEqual([
      'private-key-material', 'known-token-formats', 'private-key-header', 'known-token-formats-extended',
    ]);
    expect(policy.secretRedaction?.guardLines).toBe(1);
    expect(policy.secretRedaction?.wholeArtifactFragments).toEqual(['-----BEGIN ', '---- BEGIN ', 'LS0tLS1CRUdJT', 'LS0tLSBCRUdJT']);
    expect(policy.secretRedaction?.wholeArtifactLineMatches('  ---- BEGIN PRIVATE')).toBe(true);
    expect(policy.secretRedaction?.wholeArtifactLineMatches('plain text')).toBe(false);
  });

  it('finds overlapping spans across both regular-expression and literal-fragment detectors and redacts source files fail-closed', () => {
    const policy = readDeclaredPolicy(BYTES);
    if ('fault' in policy) throw new Error(policy.fault);
    const assign = policy.detectors.find((detector) => detector.id === 'credential-assignment')!;
    const overlap = 'token=AAAAAAAApassword = hunter2hunter2';
    const spans = assign.findSpans!(overlap);
    // Match 1 starts at 0 (token=AAAAAAAApassword); match 2 starts inside it at 14 (password = hunter2hunter2).
    expect(spans.map((span) => [span.start, span.end])).toEqual([[0, 22], [14, 39]]);

    const overlapPrefix = 'see token=xxxxxxxxsecret: PEXSYNTHETICvalue999 here';
    const prefixSpans = assign.findSpans!(overlapPrefix);
    expect(prefixSpans.map((span) => [span.start, span.end])).toEqual([[4, 25], [18, 46]]);

    const screen = sourceScreen(policy);
    const py = screen.decide('src/settings.py', new TextEncoder().encode(`line 1\nguard before\n${overlap}\nguard after\nline 5\n`));
    expect(py.admit).toBe(true);
    if (!py.admit || py.redacted === undefined) throw new Error('expected redacted-span');
    expect(py.class).toBe('code-content');
    expect(py.redacted.detectors).toEqual(['credential-assignment']);
    expect(py.redacted.withheldLines).toEqual([2, 3, 4]);
    expect(new TextDecoder().decode(py.redacted.bytes)).toBe(`line 1\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}\nline 5\n`);

    // Literal-fragment whole-artifact detector matches and withholds the whole file.
    const key = policy.detectors.find((detector) => detector.id === 'private-key-material')!;
    expect(key.findSpans!('x -----BEGIN PRIVATE KEY----- y')).toEqual([{ start: 2, end: 29 }]);
    expect(screen.decide('src/key.py', new TextEncoder().encode('x\n-----BEGIN PRIVATE KEY-----\ny\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // governance-text is outside redactedClasses and stays withheld whole.
    expect(screen.decide('SECURITY.md', new TextEncoder().encode(`line 1\n${overlap}\nline 3\n`))).toEqual({ admit: false, class: 'excluded-artifact' });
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
    ['text that is not JSON', new TextEncoder().encode('not json'), 'the policy file is not UTF-8 JSON'],
    ['no public-source scope', new TextEncoder().encode('{"detectors":[]}'), 'policy.publicSourceScope is missing'],
    ['detectors that are not lists', new TextEncoder().encode('{"detectors":{},"publicSourceScope":{"scopeDetectors":{"detectors":[]}}}'), 'the policy detectors are not lists'],
    ['missing secretRedaction', mutatedPolicy((d) => { delete (d['publicSourceScope'] as Record<string, unknown>)['secretRedaction']; }), 'publicSourceScope.secretRedaction is missing'],
    ['wrong redactionClass', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['redactionClass'] = 'excluded-artifact'; }), "publicSourceScope.secretRedaction.redactionClass must be 'redacted-span'"],
    ['unknown redactedClasses member', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['redactedClasses'] = ['secrets']; }), 'publicSourceScope.secretRedaction.redactedClasses names unknown content class "secrets"'],
    ['undeclared wholeArtifactDetectors id', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['wholeArtifactDetectors'] = ['no-such-detector']; }), 'publicSourceScope.secretRedaction.wholeArtifactDetectors names undeclared detector "no-such-detector"'],
    ['uncompilable wholeArtifactLinePattern', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['wholeArtifactLinePattern'] = '[unclosed'; }), 'publicSourceScope.secretRedaction.wholeArtifactLinePattern does not compile: Invalid regular expression: /[unclosed/: Unterminated character class'],
    ['negative guardLines', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['guardLines'] = -1; }), 'publicSourceScope.secretRedaction.guardLines is not a non-negative integer'],
    ['non-integer guardLines', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['guardLines'] = 1.5; }), 'publicSourceScope.secretRedaction.guardLines is not a non-negative integer'],
    ['empty fragment in wholeArtifactFragments', mutatedPolicy((d) => { ((d['publicSourceScope'] as Record<string, Record<string, unknown>>)['secretRedaction']!)['wholeArtifactFragments'] = ['']; }), 'publicSourceScope.secretRedaction.wholeArtifactFragments holds an empty string'],
    ['detector using sticky flag y', mutatedPolicy((d) => { (d['detectors'] as Record<string, unknown>[])[1]!['flags'] = 'gy'; }), "detector known-token-formats uses sticky flag 'y', which cannot scan all offsets"],
  ])('is no policy for %s', (_case, bytes, fault) => {
    expect(readDeclaredPolicy(bytes)).toEqual({ fault });
  });
});
