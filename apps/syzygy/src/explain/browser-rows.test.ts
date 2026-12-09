// The browser rows fail closed on CI: a missing browser there is a failed row, never a skip (syzygy-x0j4.21, the #1235 review N6).
import { describe, expect, it } from 'vitest';
import { onCi } from './site-browser.testkit.js';

describe('browserForRows reads CI as a CI run for any value but none, empty or false', () => {
  it.each([
    ['true', true], ['1', true], ['yes', true], ['TRUE', true],
    [undefined, false], ['', false], ['false', false], ['FALSE', false],
  ] as const)('CI=%s is CI: %s', (value, expected) => {
    expect(onCi(value)).toBe(expected);
  });
});
