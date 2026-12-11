// The quotation rule of PEX-REQ-020 (syzygy-x0j4.4.4), at the module: whitespace runs fold to one space, the ends are trimmed,
// and an elision `[\u2026]` splits the quotation into parts that occur in order, the first at the start of the cited lines and
// the last at their end. PEX-REQ-020's conformance test observes the published files and the run record; these elision cases
// are the module's own. Expected values are literals.
import { describe, expect, it } from 'vitest';
import { parseReference, quotationMatches, resolveReference } from './evidence.js';
import { WITHHELD_LINE_MARKER } from './screening.js';

describe('the quotation rule', () => {
  it('matches an elided quotation part by part, in order, and nothing that differs by more than whitespace', () => {
    const lines = 'The tool starts in one command\nand needs no setup.';
    expect(quotationMatches('The tool starts [\u2026] no setup.', lines)).toBe(true);
    expect(quotationMatches('[\u2026] one command [\u2026]', lines)).toBe(true);
    expect(quotationMatches('no setup. [\u2026] The tool starts', lines)).toBe(false);
    expect(quotationMatches('tool starts [\u2026] no setup.', lines)).toBe(false);
    expect(quotationMatches('The tool starts [\u2026] no setup', lines)).toBe(false);
    expect(quotationMatches('the tool starts in one command and needs no setup.', lines)).toBe(false);
    expect(quotationMatches('  The tool starts in one\tcommand and needs no setup.  ', lines)).toBe(true);
  });

  it('meets an elision between words, never inside one, and matches nothing with an elision alone (#1205 review S2)', () => {
    const lines = 'This is nothing but safe.';
    expect(quotationMatches('This is not [\u2026] safe.', lines)).toBe(false);
    expect(quotationMatches('This is [\u2026] safe.', lines)).toBe(true);
    expect(quotationMatches('This is [\u2026]afe.', lines)).toBe(false);
    expect(quotationMatches('This is [\u2026] but [\u2026] safe.', lines)).toBe(true);
    expect(quotationMatches('This is [\u2026] ut [\u2026] safe.', lines)).toBe(false);
    expect(quotationMatches('[\u2026]', lines)).toBe(false);
    expect(quotationMatches('[\u2026] [\u2026]', lines)).toBe(false);
  });

  it('does not let the last part overlap a part before it (#1205 review N6, E1)', () => {
    expect(quotationMatches('one two [\u2026] two', 'one two')).toBe(false);
    expect(quotationMatches('one [\u2026] two', 'one two')).toBe(true);
  });

  it('cites a line of a CRLF file without its carriage return (#1205 review N6, E9)', () => {
    const source = { admitted: new Map([['a.py', new TextEncoder().encode('first line\r\nsecond line\r\n')]]), excluded: new Set<string>() };
    expect(resolveReference('a.py#L1-L2', null, source)).toEqual({ result: 'resolves', path: 'a.py', start: 1, end: 2, cited: 'first line\nsecond line' });
  });

  it('reads a reference only in the conventions\' form', () => {
    expect(parseReference('src/a.py#L3')).toEqual({ path: 'src/a.py', start: 3, end: 3 });
    expect(parseReference('src/a.py#L3-L5')).toEqual({ path: 'src/a.py', start: 3, end: 5 });
    expect(parseReference('src/a.py#L5-L3')).toBeUndefined();
    expect(parseReference('src/a.py#L0')).toBeUndefined();
    expect(parseReference('src/a.py')).toBeUndefined();
  });
});

describe('citations into a redacted-span source file (PEX-REQ-020, 0.2.13)', () => {
  const redactedBody = ['safe line 1', WITHHELD_LINE_MARKER, WITHHELD_LINE_MARKER, WITHHELD_LINE_MARKER, 'safe line 5', 'safe line 6'].join('\n') + '\n';
  const baseSource = () => ({
    admitted: new Map([['src/a.py', new TextEncoder().encode(redactedBody)]]),
    excluded: new Set<string>(),
    withheldLines: new Map<string, ReadonlySet<number>>([['src/a.py', new Set([2, 3, 4])]]),
    screenText: (text: string) => !text.includes('DETECTOR_HIT'),
  });

  it('resolves non-withheld lines with redactedLines disclosed and verifies quotations against them', () => {
    expect(resolveReference('src/a.py#L1', 'safe line 1', baseSource())).toEqual({
      result: 'resolves', path: 'src/a.py', start: 1, end: 1, cited: 'safe line 1', redactedLines: 3,
    });
    expect(resolveReference('src/a.py#L5-L6', 'safe line 5 safe line 6', baseSource())).toEqual({
      result: 'resolves', path: 'src/a.py', start: 5, end: 6, cited: 'safe line 5\nsafe line 6', redactedLines: 3,
    });
  });

  it.each([
    ['a single withheld line', 'src/a.py#L3', null, 'src/a.py lines 3-3 include a line withheld by secret screening'],
    ['a guard line before', 'src/a.py#L2', WITHHELD_LINE_MARKER, 'src/a.py lines 2-2 include a line withheld by secret screening'],
    ['a range starting before and entering withheld lines', 'src/a.py#L1-L2', 'anything', 'src/a.py lines 1-2 include a line withheld by secret screening'],
    ['a range spanning across withheld lines', 'src/a.py#L1-L6', 'anything', 'src/a.py lines 1-6 include a line withheld by secret screening'],
    ['a range starting on a guard line after', 'src/a.py#L4-L5', null, 'src/a.py lines 4-5 include a line withheld by secret screening'],
  ])('fails with excluded-content (never quotation-mismatch) for %s', (_case, ref, quotation, detail) => {
    expect(resolveReference(ref, quotation, baseSource())).toEqual({ result: 'fails', reason: 'excluded-content', detail });
  });

  it('fails closed with excluded-content by withheld line number even when the admitted line holds empty text without the marker', () => {
    const emptyWithheld = {
      admitted: new Map([['src/empty.py', new TextEncoder().encode('line 1\n\nline 3\n')]]),
      excluded: new Set<string>(),
      withheldLines: new Map<string, ReadonlySet<number>>([['src/empty.py', new Set([2])]]),
    };
    expect(resolveReference('src/empty.py#L2', null, emptyWithheld)).toEqual({
      result: 'fails', reason: 'excluded-content', detail: 'src/empty.py lines 2-2 include a line withheld by secret screening',
    });
  });

  it('fails closed with excluded-content when bare-CR line splitting places a redaction marker inside the cited slice', () => {
    const bareCrSource = {
      admitted: new Map([['src/cr.py', new TextEncoder().encode(`line 1\r${WITHHELD_LINE_MARKER}\rline 3`)]]),
      excluded: new Set<string>(),
      withheldLines: new Map<string, ReadonlySet<number>>([['src/cr.py', new Set([2])]]),
    };
    expect(resolveReference('src/cr.py#L1', null, bareCrSource)).toEqual({
      result: 'fails', reason: 'excluded-content', detail: 'src/cr.py lines 1-1 include a line withheld by secret screening',
    });
  });

  it('re-screens the cited text via screenText and fails closed with excluded-content on a match or fault', () => {
    const withHit = {
      admitted: new Map([['src/a.py', new TextEncoder().encode('DETECTOR_HIT\n')]]),
      excluded: new Set<string>(),
      screenText: (text: string) => !text.includes('DETECTOR_HIT'),
    };
    expect(resolveReference('src/a.py#L1', 'wrong quote', withHit)).toEqual({
      result: 'fails', reason: 'excluded-content', detail: 'the cited text of src/a.py matched the secret-detection policy',
    });
    const throwing = {
      admitted: new Map([['src/a.py', new TextEncoder().encode('plain\n')]]),
      excluded: new Set<string>(),
      screenText: () => { throw new Error('broken'); },
    };
    expect(resolveReference('src/a.py#L1', 'plain', throwing)).toEqual({
      result: 'fails', reason: 'excluded-content', detail: 'the cited text of src/a.py matched the secret-detection policy',
    });
  });
});
