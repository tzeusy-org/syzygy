import { describe, expect, it } from 'vitest';
import { carriesUserInformation, deriveIdentity, isNormalisedLocator, normaliseIdentityOption, normaliseUrl, readLocator } from './launch-identity.js';

/** REQ-polaris-generation-046, line 15: the identity proposal rule. Expected values are literals written from the clause, never computed
 * by the module under test. */

describe('normalisation (line 15: scheme, user information, port, leading www., trailing / then .git, case folding)', () => {
  it.each([
    ['https://github.com/Redis/Redis.git', 'github.com/redis/redis'],
    ['http://www.GitHub.com/redis/redis/', 'github.com/redis/redis'],
    ['ssh://git@github.com:22/redis/redis.git', 'github.com/redis/redis'],
    ['git://example.org:9418/a/b/c.git', 'example.org/a/b/c'],
    ['git@github.com:tzeusy-org/syzygy.git', 'github.com/tzeusy-org/syzygy'],
    ['https://user:pw@gitlab.example.com:8443/Group/Sub/Name.git/', 'gitlab.example.com/group/sub/name'],
  ])('%s normalises to %s', (input, expected) => {
    expect(normaliseUrl(input)?.url).toBe(expected);
  });

  it('removes the trailing / before the trailing .git, in that order', () => {
    expect(normaliseUrl('https://h.example/a/b.git/')?.url).toBe('h.example/a/b');
    expect(normaliseUrl('https://h.example/a/b/.git')).toBe(null);   // "b/.git" loses ".git" and leaves an empty segment: no URL
  });

  it.each(['/srv/repo', 'file:///srv/repo', 'ftp://h/a/b', ''])('%s is not a form the rule normalises', input => {
    expect(normaliseUrl(input)).toBe(null);
  });
});

const FORM = 'it is not in an admitted locator form (https://, http://, git:// or ssh:// with a host and a path, or the scp form [user@]host:path); file URLs, other transports and local paths are not admitted';
const QUERY = 'it carries a query or a fragment';
const PERCENT = 'its user information or host holds a percent-encoded character';
const CREDENTIALS = 'an https://, http:// or git:// locator carries no user information';
const COLON = 'its user information holds a ":"';
const HOST_RULE = 'its host is empty, or is neither a host name (ASCII letters, digits, ".", "-" and "_", once IDNA has mapped it) nor a bracketed IPv6 address literal. This is narrower than REQ-polaris-generation-046 states, which says only "a host": a host name holding "~" or a sub-delimiter ("!", "$", "&", "\'", "(", ")", "*", "+", ",", ";" or "="), an IPvFuture literal such as [v1.x], and a non-ASCII label that IDNA maps to nothing or cannot map, are refused';
const PORT = 'its port is not a decimal number';
const PATH_RULE = 'it names no path, or its path has an empty segment once normalised';
const SCP_PATH = 'its scp-form path begins with "//"';
const SCP_HOST = 'its scp-form host is a bracketed address: an scp-form host holds no ":" (046, line 17), so an IPv6 literal is admitted only in an https://, http://, git:// or ssh:// URL';
const TRANSPORT = 'it is in Git\'s <transport>::<address> form (an scp-form path beginning with ":"), which names another transport';

describe('a Unicode host normalises by IDNA to its punycode form, so every spelling of one host matches (owner ruling 2026-11-14)', () => {
  it('upper or lower case, composed or decomposed, or already punycode: one normalised URL', () => {
    const urls = ['https://B\u00dcCHER.de/a/b', 'https://b\u00fccher.de/a/b', 'https://bu\u0308cher.de/a/b', 'https://xn--bcher-kva.de/a/b', 'https://www.b\u00fccher.de:/a/b']
      .map(u => readLocator(u, 'operator')).map(r => (r.ok ? r.url.url : r.rule));
    expect(urls).toEqual(['xn--bcher-kva.de/a/b', 'xn--bcher-kva.de/a/b', 'xn--bcher-kva.de/a/b', 'xn--bcher-kva.de/a/b', 'xn--bcher-kva.de/a/b']);
    expect(normaliseUrl('git@b\u00fccher.de:a/b')?.url).toBe('xn--bcher-kva.de/a/b');
    expect(isNormalisedLocator('xn--bcher-kva.de/a/b')).toBe(true);
    expect(isNormalisedLocator('[::1]/a/b')).toBe(true);
    expect(isNormalisedLocator('b\u00fccher.de/a/b')).toBe(false);   // a stored URL is the normalised (punycode) form
    expect(isNormalisedLocator('[0::1]/a/b')).toBe(false);
  });

  it('one rule for every label (R-PDJA-33-RULINGS-2 finding 2): IDNA maps each label and lower-cases it, and does nothing else', () => {
    const read = (u: string) => { const r = readLocator(u, 'operator'); return r.ok ? r.url.url : r.rule; };
    // No IPv4 reading: a numeric-looking name keeps the spelling main gave it, and its fullwidth spelling maps to the same text.
    expect(['https://0x7f.1/a/b', 'https://０x7f.1/a/b', 'git@1.2.3:a/b', 'https://123/a/b', 'https://0177.0.0.1/a/b', 'https://127.0.0.1/a/b'].map(read))
      .toEqual(['0x7f.1/a/b', '0x7f.1/a/b', '1.2.3/a/b', '123/a/b', '0177.0.0.1/a/b', '127.0.0.1/a/b']);
    expect(['https://１．２．３/a/b', 'https://１.2.3/a/b'].map(read)).toEqual(['1.2.3/a/b', '1.2.3/a/b']);
    // Hosts main admitted stay admitted, with main's lower-cased form: no xn-- validation, no numeric-label rule.
    expect(['https://foo.123/a/b', 'https://git.example.09/a/b', 'https://foo.0/a/b', 'host.0x10:a/b', 'https://xn--zz.de/a/b', 'https://999.1.1.1/a/b', 'https://XN--ZZ.De/a/b'].map(read))
      .toEqual(['foo.123/a/b', 'git.example.09/a/b', 'foo.0/a/b', 'host.0x10/a/b', 'xn--zz.de/a/b', '999.1.1.1/a/b', 'xn--zz.de/a/b']);
    // A Unicode label is mapped to punycode beside an ASCII label left as it is.
    expect(['https://ü.xn--zz/a/b', 'https://Ü.Example/a/b', 'https://a。b.de/a/b'].map(read)).toEqual(['xn--tda.xn--zz/a/b', 'xn--tda.example/a/b', 'a.b.de/a/b']);
    // A Unicode label IDNA maps to nothing is refused by the host rule, which names it.
    expect(['https://­.de/a/b', 'https://xn--zz。ü.de/a/b'].map(read)).toEqual([HOST_RULE, HOST_RULE]);
    expect(HOST_RULE).toContain('a non-ASCII label that IDNA maps to nothing or cannot map');
    // Plain ASCII names keep their spelling, case-folded; an underscore stays.
    expect(['https://GitHub.COM/a/b', 'https://my_host.example/a/b', 'git@GitLab.Example.co.uk:a/b'].map(read)).toEqual(['github.com/a/b', 'my_host.example/a/b', 'gitlab.example.co.uk/a/b']);
    for (const stored of ['0x7f.1/a/b', '1.2.3/a/b', 'foo.123/a/b', 'xn--zz.de/a/b']) expect(isNormalisedLocator(stored)).toBe(true);
    expect(isNormalisedLocator('127.0.0.1/a/b')).toBe(true);
  });

  it('a host\'s normalisation never changes the identity: it is derived from the path alone', () => {
    for (const host of ['0x7f.1', '127.0.0.1', 'b\u00fccher.de', 'GitHub.com']) {
      const url = normaliseUrl(`https://${host}/Redis/Redis.git`);
      expect(url === null ? null : deriveIdentity(url)).toBe('repository:redis-redis');
    }
  });
});

describe('the admitted locator forms (046, line 17): what an operator may give', () => {
  it.each([
    ['https://git.example.org/a/b', 'git.example.org/a/b'],
    ['HTTPS://Git.Example.org:8443/A/B.git', 'git.example.org/a/b'],
    ['http://git.example.org/a/b', 'git.example.org/a/b'],
    ['git://git.example.org/a/b.git', 'git.example.org/a/b'],
    ['ssh://git.example.org/team/sub/tool.git', 'git.example.org/team/sub/tool'],
    ['ssh://git@git.example.org:2222/team/sub/tool.git', 'git.example.org/team/sub/tool'],
    ['git@git.example.org:team/sub/tool.git', 'git.example.org/team/sub/tool'],
    ['git.example.org:c/d', 'git.example.org/c/d'],
    ['https://www.github.com/redis/redis/', 'github.com/redis/redis'],
    // Widened by the owner, 2026-11-14: an empty port, a bracketed IPv6 literal (canonical form), a Unicode host (IDNA, to punycode).
    ['https://github.com:/a/b', 'github.com/a/b'],
    ['https://[::1]/a/b', '[::1]/a/b'],
    ['ssh://git@[0:0:0::1]:22/a/b', '[::1]/a/b'],
    ['https://[2001:DB8::0:1]:/a/b', '[2001:db8::1]/a/b'],
    ['https://b\u00fccher.de/a/b', 'xn--bcher-kva.de/a/b'],
  ])('admits %s, normalised to %s', (input, url) => {
    expect(readLocator(input, 'operator')).toEqual({ ok: true, url: { url, host: url.split('/')[0], segments: url.split('/').slice(1) }, userInformation: input.includes('@') });
  });

  it.each([
    ['https://user@git.example.org/a/b', CREDENTIALS],
    ['http://user:token@git.example.org/a/b', CREDENTIALS],
    ['git://u@git.example.org/a/b', CREDENTIALS],
    ['ssh://git:secret@git.example.org/a/b', COLON],
    ['ssh://git%40x@git.example.org/a/b', PERCENT],
    ['https://git%2eexample.org/a/b', PERCENT],
    ['https://git.example.org/a/b?private_token=x', QUERY],
    ['https://git.example.org/a/b#frag', QUERY],
    ['file:///srv/repo', FORM],
    ['ftp://h/a/b', FORM],
    ['ext::ssh h', FORM],
    ['/srv/repo', FORM],
    ['./repo', FORM],
    ['~/repo', FORM],
    ['', FORM],
    ['https://git.example.org/a b', FORM],
    ['https://git.example.org', PATH_RULE],
    ['https://git.example.org/a//b', PATH_RULE],
    ['https://git.example.org//a/b', PATH_RULE],
    ['ssh://git@git.example.org:22//a/b', PATH_RULE],
    ['git@h:/a/b', 'admitted'],
    ['https://git.example.org:x/a/b', PORT],
    ['https://[::1/a/b', HOST_RULE],
    ['https://[zz::1]/a/b', HOST_RULE],
    ['https://[]/a/b', HOST_RULE],
    ['https://[::1]x/a/b', PORT],
    ['https://[::1]:x/a/b', PORT],
    // 046's scp host holds no ":": a bracketed scp host is refused by name, with or without a user, an IPv6 literal or not.
    ['git@[::1]:a/b', SCP_HOST],
    ['[::1]:a/b', SCP_HOST],
    ['git@[::1]::x', SCP_HOST],
    ['[github.com]:a/b', SCP_HOST],
    ['[a]/b:c', FORM],                      // a "/" before the ":": a local path
    ['https://b\u00fc_cher\u2603\u0000.de/a/b', FORM],
    ['https://xn--zz\u00fc.de/a/b', HOST_RULE],   // IDNA maps it to no name
    ['https://\u00fc:1:2/a/b', HOST_RULE],      // the name before the port holds a ':'
    ['ssh://\u00fc]x/a/b', HOST_RULE],
    ['https://\u00fc!.de/a/b', HOST_RULE],       // IDNA maps it to xn--!-dha.de, which is no host name
    ['https://\u00fc%2ecom/a/b', PERCENT],
    ['https://a~b.example/a/b', HOST_RULE],      // narrower than 046: '~' and the sub-delimiters
    ['https://a$b.example/a/b', HOST_RULE],
    ['https://[v1.x]/a/b', HOST_RULE],           // narrower than 046: an IPvFuture literal       // refused before IDNA, which would percent-decode it to xn--tda.com
    ['https://xn--bcher-kva.de/a/b', 'admitted'],
    ['h:/a', 'admitted'],
    ['.h:a/b', 'admitted'],
    ['./x:y/z', FORM],
    ['/srv/x:y', FORM],
    ['h://a/b', FORM],
    ['git@h://a/b', SCP_PATH],
    ['ext::x/a/b', TRANSPORT],
    ['fd::3/a/b', TRANSPORT],
    ['persistent-https::h/a/b', TRANSPORT],
    ['testgit::/a/b', TRANSPORT],
  ])('%s is not admitted: %s', (input, rule) => {
    if (rule === 'admitted') { expect(readLocator(input, 'operator').ok).toBe(true); return; }
    expect(readLocator(input, 'operator')).toEqual({ ok: false, rule });
  });
});

describe('the remote-locator forms (046, line 17): what a remote URL may be', () => {
  it('removes the user information, whatever it holds, and says it was there', () => {
    expect(readLocator('https://user:token@git.example.org/a/b', 'remote')).toEqual({ ok: true, url: { url: 'git.example.org/a/b', host: 'git.example.org', segments: ['a', 'b'] }, userInformation: true });
    expect(readLocator('ssh://git:pw@git.example.org/a/b', 'remote')).toMatchObject({ ok: true, userInformation: true });
    expect(readLocator('https://git.example.org/a/b', 'remote')).toMatchObject({ ok: true, userInformation: false });
  });

  it('is never a locator with a query, a fragment, a percent-encoded user or host, another transport or a local path', () => {
    expect(readLocator('https://git.example.org/a/b?private_token=x', 'remote')).toEqual({ ok: false, rule: QUERY });
    expect(readLocator('https://u%3Ap@git.example.org/a/b', 'remote')).toEqual({ ok: false, rule: PERCENT });
    expect(readLocator('file:///srv/repo', 'remote')).toEqual({ ok: false, rule: FORM });
    expect(readLocator('/srv/repo', 'remote')).toEqual({ ok: false, rule: FORM });
    // Git's <transport>::<address> form (R-PDJA-33-SLICE-C-1 finding 1), user name or none.
    for (const input of ['ext::x/a/b', 'fd::3/a/b', 'persistent-https::h/a/b', 'testgit::/a/b', 'git@ext::x/a/b']) expect(readLocator(input, 'remote')).toEqual({ ok: false, rule: TRANSPORT });
  });
});

describe('the two-segment floor (046, line 15)', () => {
  it('a normalised path of one segment derives no identity, on any host', () => {
    expect(deriveIdentity(normaliseUrl('https://github.com/redis')!)).toBe(null);
    expect(deriveIdentity(normaliseUrl('git@git.example.org:tool.git')!)).toBe(null);
  });
});

describe('derivation', () => {
  it.each([
    ['https://github.com/redis/redis', 'repository:redis-redis'],
    ['https://github.com/tzeusy-org/syzygy.git', 'repository:tzeusy-org-syzygy'],
    ['https://gitlab.example.com/x/sub/name', 'repository:sub-name'],
    ['https://h.example/Owner/Repo+Plus%20x', 'repository:owner-repo-plus-20x'],
    ['https://h.example/o/foo_bar.js', 'repository:o-foo_bar.js'],
  ])('%s derives %s', (url, identity) => {
    expect(deriveIdentity(normaliseUrl(url)!)).toBe(identity);
  });

  it('derives nothing from a URL with one path segment', () => {
    expect(deriveIdentity(normaliseUrl('https://h.example/only')!)).toBe(null);
  });

  it('two repositories sharing their last two segments derive one identity (the third residual)', () => {
    expect(deriveIdentity(normaliseUrl('https://h/x/sub/name')!)).toBe('repository:sub-name');
    expect(deriveIdentity(normaliseUrl('https://h/y/sub/name')!)).toBe('repository:sub-name');
  });

  it('normalises the identity option the same way', () => {
    expect(normaliseIdentityOption('Repository:My Repo')).toBe('repository:my-repo');
    expect(normaliseIdentityOption('owner-name')).toBe('repository:owner-name');
    // 046's grammar, whatever the first character (the owner's ruling of 2026-11-14); only an empty identity is none.
    expect(normaliseIdentityOption('-x')).toBe('repository:-x');
    expect(normaliseIdentityOption('_A.b')).toBe('repository:_a.b');
    expect(normaliseIdentityOption('.')).toBe('repository:.');
    for (const empty of ['', '   ', 'repository:', 'Repository:']) expect(normaliseIdentityOption(empty)).toBe(null);
  });
});
