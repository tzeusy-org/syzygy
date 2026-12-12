// The core's screening, classification, egress and disclosure decisions, row by row, over stand-in detectors and rules written
// here (inputs only); every expected value is a literal. The conformance tests of PEX-REQ-002 to 004 drive the same decisions
// through the command under the declared policy.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { classifyPath, type ClassificationRules } from './classification.js';
import { decideSend, providersLeft, withdrawnBetween, type SendQuestion } from './egress.js';
import { discloseRawRead } from './disclosure.js';
import {
  WITHHELD_LINE_MARKER,
  screenGenerated,
  screenGeneratedBytes,
  sourceScreen,
  type DeclaredPolicy,
  type SecretDetector,
  type SecretRedactionPolicy,
  type SpanMatch,
} from './screening.js';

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

/** A literal detector over one word. */
const word = (id: string, value: string): SecretDetector => ({ id, matches: (text) => text.includes(value) });

const policy = (detectors: readonly SecretDetector[], overrides: Partial<DeclaredPolicy> = {}): DeclaredPolicy => ({
  identity: 'unit-policy',
  detectors,
  deniedPath: (path) => (path.endsWith('.env') ? 'denied-suffix' : undefined),
  classification: RULES,
  ...overrides,
});

const SECRETX = word('secretx', 'SECRETX');
/** The checker's own digest of a whole text. */
const sha256Of = (text: string): string => createHash('sha256').update(text).digest('hex');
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
    const throwing: SecretDetector = { id: 'broken', matches: () => { throw new Error('broken'); } };
    expect(sourceScreen(policy([throwing])).decide('README.md', bytes('plain\n'))).toEqual({ admit: false, class: 'unclassifiable-excluded' });
  });

  it('withholds a recorded path whole where the policy matches it, the overlapping case included', () => {
    expect(screen.redactPath?.('dir/SECRETX.md')).toBe('[withheld: this content matched the secret-detection policy]');
    const overlapping = sourceScreen(policy([word('token', 'token=AAAAAAAApass'), word('password', 'password = hunter2hunter2')]));
    expect(overlapping.redactPath?.('token=AAAAAAAApassword = hunter2hunter2.md')).toBe('[withheld: this content matched the secret-detection policy]');
    expect(screen.redactPath?.('dir/plain.md')).toBe('dir/plain.md');
  });
});

/** A literal detector over one word, with overlapping span finder. */
const wordSpans = (id: string, value: string): SecretDetector => ({
  id,
  matches: (text) => text.includes(value),
  findSpans: (text) => {
    const spans: SpanMatch[] = [];
    let from = 0;
    while (from <= text.length - value.length) {
      const at = text.indexOf(value, from);
      if (at < 0) break;
      spans.push({ start: at, end: at + value.length });
      from = at + 1;
    }
    return spans;
  },
});

const REDACTION: SecretRedactionPolicy = {
  redactedClasses: ['project-documentation', 'code-content'],
  wholeArtifactDetectors: ['whole-key'],
  wholeArtifactLineMatches: (line) => /^[ \t]*-{4,}[ \t]*BEGIN/.test(line),
  wholeArtifactFragments: ['-----BEGIN ', 'LS0tLS1CRUdJT'],
  guardLines: 1,
};

describe('span-level redaction (redacted-span) for source files (0.2.13)', () => {
  const assign = wordSpans('assign', 'SECRETX');
  const url = wordSpans('url', 'URLSECRET');
  const wholeKey = wordSpans('whole-key', 'WHOLEKEY');
  const basePolicy = (overrides: Partial<DeclaredPolicy> = {}): DeclaredPolicy =>
    policy([wholeKey, assign, url], { secretRedaction: REDACTION, ...overrides });

  it('redacts matched line plus one guard line before and after in code-content and project-documentation, preserving 1-to-1 line numbering and line endings', () => {
    const screen = sourceScreen(basePolicy());
    const pyBody = ['line 1', 'guard before', 'x = SECRETX', 'guard after', 'line 5', 'line 6'].join('\n') + '\n';
    const py = screen.decide('src/app.py', bytes(pyBody));
    expect(py.admit).toBe(true);
    if (!py.admit || py.redacted === undefined) throw new Error('expected redacted-span');
    expect(py.class).toBe('code-content');
    expect(py.redacted.detectors).toEqual(['assign']);
    expect(py.redacted.withheldLines).toEqual([2, 3, 4]);
    const expectedPy = ['line 1', WITHHELD_LINE_MARKER, WITHHELD_LINE_MARKER, WITHHELD_LINE_MARKER, 'line 5', 'line 6'].join('\n') + '\n';
    expect(new TextDecoder().decode(py.redacted.bytes)).toBe(expectedPy);

    // CRLF and bare CR terminators are preserved 1-to-1, and guard lines clamp at line 1 and the last line.
    const docBody = 'SECRETX on line 1\r\nguard 2\rkeep 3\r\nguard 4\nURLSECRET on line 5';
    const doc = screen.decide('docs/guide.md', bytes(docBody));
    expect(doc.admit).toBe(true);
    if (!doc.admit || doc.redacted === undefined) throw new Error('expected redacted-span');
    expect(doc.class).toBe('project-documentation');
    expect(doc.redacted.detectors).toEqual(['assign', 'url']);
    expect(doc.redacted.withheldLines).toEqual([1, 2, 4, 5]);
    const expectedDoc = `${WITHHELD_LINE_MARKER}\r\n${WITHHELD_LINE_MARKER}\rkeep 3\r\n${WITHHELD_LINE_MARKER}\n${WITHHELD_LINE_MARKER}`;
    expect(new TextDecoder().decode(doc.redacted.bytes)).toBe(expectedDoc);
  });

  it('withholds every line spanned by a multi-line match plus guard lines and respects guardLines = 0', () => {
    const multi: SecretDetector = {
      id: 'multi',
      matches: (text) => text.includes('secret =\nval'),
      findSpans: (text) => {
        const at = text.indexOf('secret =\nval');
        return at < 0 ? [] : [{ start: at, end: at + 'secret =\nval'.length }];
      },
    };
    const body = ['l1', 'l2', 'secret =', 'val', 'l5', 'l6'].join('\n') + '\n';
    const withGuard = sourceScreen(policy([multi], { secretRedaction: REDACTION })).decide('src/a.py', bytes(body));
    expect(withGuard.admit && withGuard.redacted?.withheldLines).toEqual([2, 3, 4, 5]);

    const zeroGuard = sourceScreen(policy([multi], { secretRedaction: { ...REDACTION, guardLines: 0 } })).decide('src/a.py', bytes(body));
    expect(zeroGuard.admit && zeroGuard.redacted?.withheldLines).toEqual([3, 4]);
  });

  it('fails closed to whole-file excluded-artifact on wholeArtifactDetectors, wholeArtifactLinePattern, wholeArtifactFragments, non-redacted classes, and unknown classes', () => {
    const screen = sourceScreen(basePolicy());
    // wholeArtifactDetectors wins even when a non-whole detector also matches.
    expect(screen.decide('src/a.py', bytes('ok\nSECRETX\nWHOLEKEY\nok\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // wholeArtifactLinePattern on any line withholds whole.
    expect(screen.decide('src/a.py', bytes('  ---- BEGIN CERT\nok\nSECRETX\nok\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // wholeArtifactFragments is exact and case-sensitive.
    expect(screen.decide('src/a.py', bytes('LS0tLS1CRUdJT\nok\nSECRETX\nok\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    const lowerFrag = screen.decide('src/a.py', bytes('ls0tLS1CRUdJT\nok\nSECRETX\nok\n'));
    expect(lowerFrag.admit && lowerFrag.redacted?.withheldLines).toEqual([2, 3, 4]);
    // governance-text is outside redactedClasses -> excluded whole.
    expect(screen.decide('SECURITY.md', bytes('ok\nSECRETX\nok\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // Unclassifiable path with a body secret -> excluded-artifact whole (never redacted-span, never unclassifiable-excluded).
    expect(screen.decide('notes/ideas.txt', bytes('ok\nSECRETX\nok\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
  });

  it('fails closed to whole-file excluded-artifact when span placement or re-screening fails', () => {
    // Missing findSpans on a matching detector.
    expect(sourceScreen(policy([SECRETX], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // findSpans returns empty despite matches() === true (both alone and beside another matching detector whose spans would cover the line).
    const emptySpans: SecretDetector = { id: 'empty-spans', matches: (t) => t.includes('SECRETX'), findSpans: () => [] };
    expect(sourceScreen(policy([emptySpans], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    expect(sourceScreen(policy([assign, emptySpans], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // findSpans throws.
    const throwsSpans: SecretDetector = { id: 'assign', matches: (t) => t.includes('SECRETX'), findSpans: () => { throw new Error('boom'); } };
    expect(sourceScreen(policy([throwsSpans], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // Out-of-bounds or zero-length span.
    const badSpan: SecretDetector = { id: 'assign', matches: (t) => t.includes('SECRETX'), findSpans: () => [{ start: 3, end: 3 }] };
    expect(sourceScreen(policy([badSpan], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // findSpans disagrees with matches() on a non-matching detector.
    const disagree: SecretDetector = { id: 'other', matches: () => false, findSpans: () => [{ start: 0, end: 1 }] };
    expect(sourceScreen(policy([assign, disagree], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // wholeArtifactLineMatches throws.
    expect(sourceScreen(basePolicy({ secretRedaction: { ...REDACTION, wholeArtifactLineMatches: () => { throw new Error('boom'); } } })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // Negative guardLines.
    expect(sourceScreen(basePolicy({ secretRedaction: { ...REDACTION, guardLines: -1 } })).decide('src/a.py', bytes('a\nSECRETX\nb\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // Re-screen catches a match in emptyRetained (e.g. a detector matching across the emptied lines).
    const rescreenEmptyCatch: SecretDetector = {
      id: 'assign',
      matches: (t) => t.includes('SECRETX') || t.includes('a\n\n\n\ne'),
      findSpans: (t) => {
        const at = t.indexOf('SECRETX');
        return at < 0 ? [] : [{ start: at, end: at + 'SECRETX'.length }];
      },
    };
    expect(sourceScreen(policy([rescreenEmptyCatch], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nb\nSECRETX\nd\ne\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
    // Re-screen catches a match in markedRetained (e.g. a detector matching the redaction marker itself).
    const rescreenMarkedCatch: SecretDetector = {
      id: 'marker-hit',
      matches: (t) => t.includes(WITHHELD_LINE_MARKER),
      findSpans: () => [],
    };
    expect(sourceScreen(policy([assign, rescreenMarkedCatch], { secretRedaction: REDACTION })).decide('src/a.py', bytes('a\nb\nSECRETX\nd\ne\n'))).toEqual({ admit: false, class: 'excluded-artifact' });
  });

  it('always withholds generated text and generated bytes whole even when secretRedaction is configured', () => {
    const p = basePolicy();
    const text = 'line 1\nline 2\nSECRETX\nline 4\nline 5\n';
    expect(screenGenerated(p, text)).toEqual({ kind: 'withheld', class: 'excluded-artifact', sha256: sha256Of(text), detectors: ['assign'] });
    expect(screenGeneratedBytes(p, bytes(text))).toEqual({ kind: 'withheld', class: 'excluded-artifact', sha256: sha256Of(text), detectors: ['assign'] });
  });
});

describe('screenGenerated withholds a generated item whole on any match, and makes no span or partial digest', () => {
  const screen = (text: string, detectors: readonly SecretDetector[] = [SECRETX]) => screenGenerated(policy(detectors), text);

  it('passes a clean text unchanged', () => {
    expect(screen('nothing here\n')).toEqual({ kind: 'clean', text: 'nothing here\n' });
  });

  it.each([
    ['one match', 'two SECRETX three\n', [SECRETX], 'excluded-artifact', ['secretx']],
    ['two matches on two lines', 'one\r\ntwo SECRETX three\rfour SECRETX\n', [SECRETX], 'excluded-artifact', ['secretx']],
    ['a detector throws', 'SECRETX', [{ ...SECRETX, matches: () => { throw new Error('broken'); } }], 'unclassifiable-excluded', []],
    ['the policy has no detector', 'plain', [], 'unclassifiable-excluded', []],
  ] as const)('withholds the whole text when %s, with the whole text\'s digest and the detectors that matched', (_case, text, detectors, withheldAs, matched) => {
    expect(screen(text, detectors as readonly SecretDetector[])).toEqual({ kind: 'withheld', class: withheldAs, sha256: sha256Of(text), detectors: matched });
  });

  it('withholds overlapping matches whole: no remainder of either survives (review B1 probes)', () => {
    // Two detectors whose matches overlap: one ends inside the other's start. A left-to-right, non-overlapping scan of the
    // first leaves the second's value behind; a whole-item screen keeps neither.
    const token = word('token', 'token=AAAAAAAApass');
    const password = word('password', 'password = hunter2hunter2');
    expect(screen('token=AAAAAAAApassword = hunter2hunter2', [token, password]).kind).toBe('withheld');
    const secret = word('secret', 'secret: PEXSYNTHETICvalue999');
    const tokenX = word('token-x', 'token=xxxxxxxxsecret');
    const screened = screen('see token=xxxxxxxxsecret: PEXSYNTHETICvalue999 here', [tokenX, secret]);
    expect(screened.kind).toBe('withheld');
    expect(JSON.stringify(screened)).not.toContain('PEXSYNTHETICvalue999');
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
