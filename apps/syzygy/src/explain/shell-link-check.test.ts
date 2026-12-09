// PEX-REQ-021: a link of the source or disclosure page is recorded as the record's link checks are, and one that does not
// resolve is recorded failed, with why (the #1235 review N2).
import { describe, expect, it } from 'vitest';
import { shellLinkCheck } from './command.js';

describe('PEX-REQ-021: a shell page\'s link is recorded passed, external or failed (syzygy-x0j4.21)', () => {
  const link = (result: 'resolves' | 'fails' | 'external', detail: string) => ({ page: 'source.html', href: 'pages/gone.html', result, detail, at: 0 });

  it.each([
    ['resolves', 'resolves to pages/gone.html', 'passed', 'resolves to pages/gone.html'],
    ['external', 'an address outside the site', 'external', 'an address outside the site'],
    ['fails', 'no such file', 'failed', 'the link to pages/gone.html does not resolve: no such file'],
  ] as const)('a link that %s is recorded %s', (result, detail, recorded, said) => {
    expect(shellLinkCheck('c-1', link(result, detail))).toEqual({
      candidate: 'c-1', check: 'link', subject: 'source.html: pages/gone.html', result: recorded, detail: said,
    });
  });
});
