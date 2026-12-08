// The core's screening, classification, egress and disclosure decisions, row by row, over stand-in detectors and rules written
// here (inputs only); every expected value is a literal. The conformance tests of PEX-REQ-002 to 004 drive the same decisions
// through the command under the declared policy.
import { describe, expect, it } from 'vitest';
import { classifyPath, type ClassificationRules } from './classification.js';
import { decideSend, providersLeft, withdrawnBetween, type SendQuestion } from './egress.js';
import { discloseRawRead } from './disclosure.js';
import { screenGenerated, sourceScreen, type DeclaredPolicy, type SecretDetector } from './screening.js';

const RULES: ClassificationRules = {
  governanceTextPaths: ['security.md', 'policy.py'],
  sourceExtensions: ['.py', '.ts'],
  rootStems: ['readme', 'license'],
  rootStemNumericPrefix: { digitCount: 2, digits: '0123456789', separator: '-' },
  documentSuffixes: ['', '.md', '.txt'],
  docTreeRoots: ['docs'],
  docTreeExtensions: ['.md', '.txt'],
  docExcludedTokens: ['design', 'security'],
  docTokenSeparators: '-_. ',
  docTxtExcludedNames: ['robots.txt'],
  docTxtExcludedPrefixes: ['requirements'],
  licenseTreeRoots: ['licenses'],
  licenseTreeSuffixes: ['.txt'],
};

/** A literal detector over one word, placing every occurrence. */
const word = (id: string, value: string): SecretDetector => ({
  id,
  matches: (text) => text.includes(value),
  ranges: (text) => {
    const found: [number, number][] = [];
    for (let at = text.indexOf(value); at !== -1; at = text.indexOf(value, at + 1)) found.push([at, at + value.length]);
    return found;
  },
});

const policy = (detectors: readonly SecretDetector[], overrides: Partial<DeclaredPolicy> = {}): DeclaredPolicy => ({
  identity: 'unit-policy',
  detectors,
  wholeArtifact: { detectorIds: ['key'], line: (line) => line.startsWith('-----BEGIN'), fragments: ['LS0tLS1'] },
  deniedPath: (path) => (path.endsWith('.env') ? 'denied-suffix' : undefined),
  classification: RULES,
  ...overrides,
});

const SECRETX = word('secretx', 'SECRETX');
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('classifyPath places a path in exactly one class, or none', () => {
  it.each([
    ['README.md', 'project-documentation'],
    ['01-readme.md', 'project-documentation'],
    ['LICENSE', 'project-documentation'],
    ['docs/guide.md', 'project-documentation'],
    ['licenses/MIT.txt', 'project-documentation'],
    ['SECURITY.md', 'governance-text'],
    ['src/main.py', 'code-content'],
    ['docs/tool.py', 'code-content'],
    ['docs/design/notes.md', { unknown: 'no rule of the classification policy places the path' }],
    ['docs/security-guide.md', { unknown: 'no rule of the classification policy places the path' }],
    ['docs/requirements-dev.txt', { unknown: 'no rule of the classification policy places the path' }],
    ['notes/ideas.txt', { unknown: 'no rule of the classification policy places the path' }],
    ['policy.py', { unknown: 'the classification policy places the path in two classes (governance-text, code-content)' }],
    ['src/../x.py', { unknown: 'the path is not a well-formed repository-relative path' }],
  ])('%s', (path, expected) => {
    expect(classifyPath(path, RULES)).toEqual(expected);
  });
});

describe('the source screen withholds every file it cannot pass, and classes the rest', () => {
  const screen = sourceScreen(policy([SECRETX]));
  it.each([
    ['README.md', 'plain\n', 'file', { admit: true, class: 'project-documentation' }],
    ['config/.env', 'plain\n', 'file', { admit: false, class: 'excluded-artifact' }],
    ['SECRETX.md', 'plain\n', 'file', { admit: false, class: 'excluded-artifact' }],
    ['README.md', 'a SECRETX b\n', 'file', { admit: false, class: 'excluded-artifact' }],
    ['README.md', 'nul\u0000\n', 'file', { admit: false, class: 'unclassifiable-excluded' }],
    ['notes/ideas.txt', 'plain\n', 'file', { admit: false, class: 'unclassifiable-excluded' }],
    ['README.md', 'plain\n', 'symlink', { admit: false, class: 'unclassifiable-excluded' }],
  ] as const)('%s %j (%s)', (path, body, kind, expected) => {
    expect(screen.decide(path, bytes(body), kind)).toEqual(expected);
  });

  it('withholds a body that is not strict UTF-8, under a policy with no detector, and when a detector throws', () => {
    expect(screen.decide('README.md', new Uint8Array([0xc3, 0x28]))).toEqual({ admit: false, class: 'unclassifiable-excluded' });
    expect(sourceScreen(policy([])).decide('README.md', bytes('plain\n'))).toEqual({ admit: false, class: 'unclassifiable-excluded' });
    const throwing: SecretDetector = { id: 'broken', matches: () => { throw new Error('broken'); }, ranges: () => [] };
    expect(sourceScreen(policy([throwing])).decide('README.md', bytes('plain\n'))).toEqual({ admit: false, class: 'unclassifiable-excluded' });
  });

  it('redacts a recorded path where the policy matches it', () => {
    expect(screen.redactPath?.('dir/SECRETX.md')).toBe('dir/[withheld: this content matched the secret-detection policy].md');
  });
});

describe('screenGenerated redacts a placed match in place, and withholds what a span cannot hold', () => {
  const screen = (text: string, detectors: readonly SecretDetector[] = [SECRETX], overrides: Partial<DeclaredPolicy> = {}) =>
    screenGenerated(policy(detectors, overrides), text);

  it('passes a clean text unchanged', () => {
    expect(screen('nothing here\n')).toEqual({ kind: 'clean', text: 'nothing here\n' });
  });

  it('replaces each placed span with the marker and names it by line, column and digest', () => {
    expect(screen('one\r\ntwo SECRETX three\rfour SECRETX\n')).toEqual({
      kind: 'redacted',
      text: 'one\r\ntwo [withheld: this content matched the secret-detection policy] three\rfour [withheld: this content matched the secret-detection policy]\n',
      spans: [
        { line: 2, column: 5, sha256: 'a3b58ff1c1b74d871af43da6c1163f782e4af57090948a209de8dcc80476d1eb' },
        { line: 3, column: 6, sha256: 'a3b58ff1c1b74d871af43da6c1163f782e4af57090948a209de8dcc80476d1eb' },
      ],
    });
  });

  it.each([
    ['a whole-artifact detector matches', 'x KEY y', [word('key', 'KEY')], 'excluded-artifact'],
    ['a key-block line is present', '-----BEGIN THING\nSECRETX', [SECRETX], 'excluded-artifact'],
    ['a whole-artifact fragment is present', 'LS0tLS1 SECRETX', [SECRETX], 'excluded-artifact'],
    ['the detector cannot place its match', 'SECRETX', [{ ...SECRETX, ranges: () => [] }], 'excluded-artifact'],
    ['a match is left after redaction', 'SECRETX SECRETX', [{ ...SECRETX, ranges: () => [[0, 7]] as [number, number][] }], 'excluded-artifact'],
    ['a detector throws', 'SECRETX', [{ ...SECRETX, matches: () => { throw new Error('broken'); } }], 'unclassifiable-excluded'],
    ['the policy has no detector', 'SECRETX', [], 'unclassifiable-excluded'],
  ] as const)('withholds the whole text when %s', (_case, text, detectors, withheldAs) => {
    expect(screen(text, detectors as readonly SecretDetector[])).toEqual({ kind: 'withheld', class: withheldAs, sha256: expect.stringMatching(/^[0-9a-f]{64}$/u) });
  });
});

describe('decideSend permits only a declared, not withdrawn provider, for a directory of admitted and built files it is declared for', () => {
  const base: SendQuestion = {
    declaration: { providers: [{ name: 'p', classes: ['code-content', 'derived-composites'] }, { name: 'q', classes: ['code-content'] }] },
    withdrawn: [],
    provider: 'p',
    entries: [
      { path: 'source/src/a.py', kind: 'file', sha256: 'aa' },
      { path: 'recipe/author.md', kind: 'file', sha256: 'bb' },
    ],
    admitted: [{ path: 'src/a.py', sha256: 'aa', class: 'code-content' }, { path: 'src/b.py', sha256: 'cc' }],
    built: [{ path: 'recipe/author.md', sha256: 'bb', class: 'derived-composites' }],
  };

  it('permits the send and names its classes in the clause order', () => {
    expect(decideSend(base)).toEqual({ permit: true, classes: ['code-content', 'derived-composites'] });
  });

  it.each([
    ['an unreadable declaration', { declaration: { unknown: 'gone' } }, 'the declaration cannot be read, so no provider is declared (gone)', []],
    ['a withdrawn provider', { withdrawn: ['p'] }, 'the provider p was withdrawn from the declaration earlier in the run', []],
    ['an undeclared provider', { provider: 'r' }, 'the provider r is not declared for the run', []],
    ['an Unknown admitted set', { admitted: { unknown: 'not read' } }, 'the admitted set is Unknown (not read)', []],
    ['a provider not declared for a class', { provider: 'q' }, 'the provider q is not declared for derived-composites', ['code-content', 'derived-composites']],
    ['an entry that is not a file', { entries: [...base.entries, { path: 'link', kind: 'other', sha256: '' }] },
      'the working directory holds content that did not pass the check: an entry that is not a regular file (1)', ['code-content', 'derived-composites']],
    ['a source file the run did not admit', { entries: [...base.entries, { path: 'source/x.txt', kind: 'file', sha256: 'dd' }] },
      'the working directory holds content that did not pass the check: a file under source/ that is not a file of the admitted set (1)', ['code-content', 'derived-composites']],
    ['an admitted path with other bytes', { entries: [{ path: 'source/src/a.py', kind: 'file', sha256: 'zz' }] },
      'the working directory holds content that did not pass the check: a file under source/ that is not a file of the admitted set (1)', []],
    ['an admitted file with no class', { entries: [{ path: 'source/src/b.py', kind: 'file', sha256: 'cc' }] },
      'the working directory holds content that did not pass the check: an admitted file with no content class (1)', []],
    ['a file neither admitted nor built', { entries: [{ path: 'brief.md', kind: 'file', sha256: 'ee' }] },
      'the working directory holds content that did not pass the check: a file the run neither admitted nor built (1)', []],
  ] as const)('refuses %s', (_case, change, reason, classes) => {
    expect(decideSend({ ...base, ...(change as Partial<SendQuestion>) })).toEqual({ permit: false, reason, classes });
  });

  it('names the providers withdrawn between two readings, all of them when the later one cannot be read', () => {
    const before = { providers: [{ name: 'p', classes: [] }, { name: 'q', classes: [] }] };
    expect(withdrawnBetween(before, { providers: [{ name: 'q', classes: [] }] })).toEqual(['p']);
    expect(withdrawnBetween(before, { unknown: 'gone' })).toEqual(['p', 'q']);
    expect(withdrawnBetween({ unknown: 'never read' }, before)).toEqual([]);
    expect(providersLeft(before, ['p'])).toEqual(['q']);
    expect(providersLeft({ unknown: 'gone' }, [])).toEqual([]);
  });
});

describe('discloseRawRead states the read, or that none was given, and names the providers', () => {
  it.each([
    [true, { providers: [{ name: 'p', classes: [] }, { name: 'q', classes: [] }] }, {
      unscreenedCloneRead: true, providers: ['p', 'q'],
      statement: 'An author session of this run read the raw clone unscreened. A secret in the clone may have reached each provider it names: p, q.',
    }],
    [true, { unknown: 'unread' }, {
      unscreenedCloneRead: true, providers: { unknown: 'unread' },
      statement: "An author session of this run read the raw clone unscreened. A secret in the clone may have reached the run's providers, which are Unknown (unread).",
    }],
    [false, { providers: [] }, {
      unscreenedCloneRead: false, providers: [],
      statement: 'No session of this run was given the unscreened clone: a session reads only the screened working directory the command builds for it.',
    }],
  ] as const)('configured %s', (configured, declaration, expected) => {
    expect(discloseRawRead(configured, declaration as never)).toEqual(expected);
  });
});
