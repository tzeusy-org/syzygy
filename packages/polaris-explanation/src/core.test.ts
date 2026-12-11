// Unit rows for the core's own arms that the conformance tests (apps/syzygy/src/explain/pex-req-*.test.ts) reach only through a
// real subject: the fail-closed reading of a screening decision, the strict declaration, the recipe identity and the stop table
// of a run with no loop. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { exclusionCounts, prepareSource, type SourceFile, type SourceScreen } from './source-preparation.js';
import { readDeclaration } from './declaration.js';
import { recipeIdentity } from './recipe-identity.js';
import { stopWithoutLoop } from './stop.js';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const file = (path: string, text: string, extra: Partial<SourceFile> = {}): SourceFile => ({ path, pathIsUtf8: true, kind: 'file', bytes: bytes(text), ...extra });
const admitAll: SourceScreen = { policyIdentity: 'unit-policy', decide: () => ({ admit: true }) };
// sha256 of "a\n" and of "b\n".
const A = '87428fc522803d31065e7bce3cf03fe475096631e5e07bbd7a0fde60c4cf25c7';
const B = '0263829989b6fd954f72baaf2fc64bc2e2f01d692d4de72986ea808f6e99813f';
// sha256 of "ok\n[withheld: line redacted by screening policy]\n".
const REDACTED = 'f1030e72d4c4165f82d1570cdc294b7ba9b76001b232d2e017073fe555f3837c';
// sha256 of "ok\nsecret\n".
const RAW_WITH_SECRET = '1644cd6ccd0f8b1062c786db3735f974baef9fa0fcc25c5722e84432feb7ca2a';

describe('prepareSource', () => {
  it('admits what the policy admits and sorts both lists by path', () => {
    const prepared = prepareSource([file('b.txt', 'b\n'), file('a.txt', 'a\n')], admitAll);
    expect(prepared.admitted).toEqual([{ path: 'a.txt', sha256: A }, { path: 'b.txt', sha256: B }]);
    expect(prepared.excluded).toEqual([]);
    expect(new TextDecoder().decode(prepared.admittedBytes.get('a.txt'))).toBe('a\n');
    expect(new TextDecoder().decode(prepared.admittedBytes.get('b.txt'))).toBe('b\n');
    expect([...prepared.withheldLines.entries()]).toEqual([]);
  });

  it('admits a redacted-span file with redacted bytes and records its raw digest, detectors and withheld lines in excluded', () => {
    const redactedText = 'ok\n[withheld: line redacted by screening policy]\n';
    const raw = file('src/a.py', 'ok\nsecret\n');
    const prepared = prepareSource([raw], {
      policyIdentity: 'unit-policy',
      decide: () => ({
        admit: true,
        class: 'code-content',
        redacted: { bytes: bytes(redactedText), detectors: ['credential-assignment'], withheldLines: [2] },
      }),
    });
    expect(prepared.admitted).toEqual([
      { path: 'src/a.py', sha256: REDACTED, class: 'code-content', redactedLines: 1 },
    ]);
    expect(prepared.excluded).toEqual([
      { path: 'src/a.py', sha256: RAW_WITH_SECRET, policy: 'unit-policy', class: 'redacted-span', detectors: ['credential-assignment'], withheldLines: [2] },
    ]);
    expect(new TextDecoder().decode(prepared.admittedBytes.get('src/a.py'))).toBe(redactedText);
    expect(prepared.withheldLines.get('src/a.py')).toEqual([2]);
  });

  it.each<[string, SourceFile, SourceScreen['decide']]>([
    ['a decision that throws', file('a.txt', 'a\n'), () => { throw new Error('no'); }],
    ['a decision that is not an object', file('a.txt', 'a\n'), () => 'admit' as never],
    ['a decision with no admit', file('a.txt', 'a\n'), () => ({}) as never],
    ['a withholding decision with no class', file('a.txt', 'a\n'), () => ({ admit: false }) as never],
    ['a withholding decision naming redacted-span', file('a.txt', 'a\n'), () => ({ admit: false, class: 'redacted-span' }) as never],
    ['a withholding decision naming a class outside the three', file('a.txt', 'a\n'), () => ({ admit: false, class: 'withheld' }) as never],
    ['a redacted-span decision with NUL bytes', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: bytes('a\u0000\n'), detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision with invalid UTF-8 bytes', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: new Uint8Array([0xc3, 0x28]), detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision with an ArrayBuffer instead of Uint8Array', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: new ArrayBuffer(2) as never, detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision with an empty ArrayBuffer instead of Uint8Array', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: new ArrayBuffer(0) as never, detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision with an empty Uint16Array instead of Uint8Array', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: new Uint16Array(0) as never, detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision with a Uint16Array smuggling a mod-256 NUL byte', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: new Uint16Array([0x0100]) as never, detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision with a byte-like object smuggling a mod-256 NUL byte', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: { BYTES_PER_ELEMENT: 1, byteLength: 1, byteOffset: 0, length: 1, 0: 0x0100 } as never, detectors: ['d'], withheldLines: [1] } })],
    ['a redacted-span decision whose redacted.bytes getter throws', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { get bytes(): Uint8Array { throw new Error('boom'); }, detectors: ['d'], withheldLines: [1] } })],
    ['a decision whose redacted getter throws', file('a.txt', 'a\n'), () => ({ admit: true, get redacted() { throw new Error('boom'); } } as never)],
    ['a redacted-span decision with no detectors', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: bytes('a\n'), detectors: [], withheldLines: [1] } })],
    ['a redacted-span decision with no withheld lines', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: bytes('a\n'), detectors: ['d'], withheldLines: [] } })],
    ['a redacted-span decision with non-ascending withheld lines', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: bytes('a\n'), detectors: ['d'], withheldLines: [2, 1] } })],
    ['a redacted-span decision with a zero line number', file('a.txt', 'a\n'), () => ({ admit: true, redacted: { bytes: bytes('a\n'), detectors: ['d'], withheldLines: [0] } })],
    ['a path that is not UTF-8, whatever the policy says', file('a\\xff', 'a\n', { pathIsUtf8: false }), () => ({ admit: true })],
    ['a submodule, whose content is not in the clone', file('a.txt', 'a\n', { kind: 'submodule' }), () => ({ admit: true })],
  ])('withholds %s as unclassifiable-excluded', (_case, source, decide) => {
    const prepared = prepareSource([source], { policyIdentity: 'unit-policy', decide });
    expect(prepared.admitted).toEqual([]);
    expect(prepared.excluded).toEqual([{ path: source.path, sha256: A, policy: 'unit-policy', class: 'unclassifiable-excluded' }]);
    expect([...prepared.admittedBytes.entries()]).toEqual([]);
    expect([...prepared.withheldLines.entries()]).toEqual([]);
  });

  it('counts each of the three classes, zero included, in the clause order', () => {
    expect(exclusionCounts([{ class: 'unclassifiable-excluded' }, { class: 'excluded-artifact' }, { class: 'redacted-span' }, { class: 'unclassifiable-excluded' }]))
      .toEqual({ 'excluded-artifact': 1, 'unclassifiable-excluded': 2, 'redacted-span': 1 });
    expect(Object.keys(exclusionCounts([]))).toEqual(['excluded-artifact', 'unclassifiable-excluded', 'redacted-span']);
  });
});

describe('readDeclaration', () => {
  it('reads providers and their classes', () => {
    expect(readDeclaration('{"providers":[{"name":"p-1","classes":["code-content","project-documentation"]}]}'))
      .toEqual({ declaration: { providers: [{ name: 'p-1', classes: ['code-content', 'project-documentation'] }] } });
    expect(readDeclaration('{"providers":[]}')).toEqual({ declaration: { providers: [] } });
  });

  it.each([
    ['not json', 'the declaration is not JSON'],
    ['[]', 'the declaration is not a JSON object'],
    ['{}', 'the declaration has no providers list'],
    ['{"providers":[],"extra":1}', 'the declaration has a key the declaration does not define: extra'],
    ['{"providers":[{"name":"p","classes":[],"x":1}]}', 'provider 1 has a key the declaration does not define: x'],
    ['{"providers":[{"name":"P","classes":[]}]}', "provider 1 has no name of lowercase letters, digits, '.', '_' or '-'"],
    ['{"providers":[{"name":"p","classes":[]},{"name":"p","classes":[]}]}', 'provider p is declared twice'],
    ['{"providers":[{"name":"p","classes":["secrets"]}]}', 'provider p names a content class outside the seven of RFC5-14'],
    ['{"providers":[{"name":"p","classes":["code-content","code-content"]}]}', 'provider p names a content class twice'],
  ])('refuses %j', (text, fault) => {
    expect(readDeclaration(text)).toEqual({ fault });
  });
});

describe('recipeIdentity', () => {
  it('is one digest over the sorted files, and Unknown with no file', () => {
    // sha256 of "<sha256 of 'a\n'>  a.md\n<sha256 of 'b\n'>  b.md\n", in either input order.
    const expected = '61725e02d7eabcaaff99beecf13cf5ec0afeae16e6e25b7f7377eb7edbfdbf70';
    expect(recipeIdentity([{ path: 'b.md', bytes: bytes('b\n') }, { path: 'a.md', bytes: bytes('a\n') }])).toBe(expected);
    expect(recipeIdentity([{ path: 'a.md', bytes: bytes('a\n') }, { path: 'b.md', bytes: bytes('b\n') }])).toBe(expected);
    expect(recipeIdentity([])).toEqual({ unknown: 'the recipe directory holds no file' });
  });
});

describe('stopWithoutLoop', () => {
  it('stops a blocked run evidence or access blocked, and any other run of this version recipe defect', () => {
    expect(stopWithoutLoop('the policy is missing')).toEqual({ reason: 'evidence or access blocked', detail: 'the policy is missing' });
    expect(stopWithoutLoop(undefined).reason).toBe('recipe defect');
  });

  // syzygy-x0j4.11: a published candidate with no coach to assess it is a run that lacked an input, not a recipe defect; a coach
  // step that could start no attempt because the recipe's settings could not be read stays a recipe defect.
  it('stops a run that had no coach evidence or access blocked, and one whose coach step could not start recipe defect', () => {
    expect(stopWithoutLoop(undefined, { candidate: 'c1', noCoach: 'the command was given no session launcher' })).toEqual({
      reason: 'evidence or access blocked',
      detail: 'candidate c1 was published, and the run had no coach to assess it: the command was given no session launcher; an assessment needs a coach, so the run could not go on',
    });
    expect(stopWithoutLoop(undefined, { candidate: 'c1', unassessed: 'no coach attempt was started: the recipe holds no settings.json' })).toEqual({
      reason: 'recipe defect',
      detail: 'candidate c1 was published, but no coach assessed it: no coach attempt was started: the recipe holds no settings.json, so no candidate has a valid assessment',
    });
  });
});
