/** The repository identity a launch proposes (REQ-polaris-generation-046, line 15), by its one rule and never another.
 *
 * "The derived identity is taken from the URL of the clone's remote whose default reference REQ-polaris-generation-047 reads, or else the
 * remote named `origin`, or else the clone's only remote, normalised by removing the scheme (`https`, `http`, `ssh`, `git` or the scp form
 * `user@host:path`), the user information, any port and a leading `www.` from the host, then a trailing `/` and then a trailing `.git`,
 * and case-folding the host and the path; the identity is `repository:` followed by the last two path segments of the normalised URL
 * joined by `-`, with every character outside `a` to `z`, `0` to `9`, `.`, `_` and `-` replaced by `-`."
 *
 * "The proposed identity SHALL be: the identity the operator gives as an option, where given; otherwise, where every matching record
 * carries one and the same identity, that identity …; otherwise, where no record matches, the derived identity. Where matching records
 * carry more than one identity and the operator gives none, Syzygy SHALL propose none and SHALL refuse before asking". The identity and
 * the URL are Inferred; the URL is a locator hint and never the identity. */

import { domainToASCII } from 'node:url';

export interface NormalisedUrl { readonly url: string; readonly host: string; readonly segments: readonly string[] }

// 046 line 15's grammar exactly: `repository:` and one or more of a-z, 0-9, '.', '_' and '-', whatever the first (the owner's ruling of
// 2026-11-14, "Widen to all" and "Widen all readers now"). Every reader of an identity Syzygy writes accepts this grammar.
const IDENTITY = /^repository:[a-z0-9._-]+$/;
/** Why an identity option names no identity: only an option that is empty once normalised (R-PDJA-33-SLICE-C-1 finding 5). */
export const IDENTITY_RULE = 'an identity is "repository:" followed by one or more characters, once case-folded and every character outside a to z, 0 to 9, ".", "_" and "-" replaced by "-" (REQ-polaris-generation-046, line 15), and the option names none';

/** Which reading a URL gets (046, line 17): one the operator gives (`--url`, `--upstream`), which carries no credentials, or one read
 * from the clone's remote configuration, whose user information is removed, whatever it holds, before anything is derived from it. */
export type LocatorKind = 'operator' | 'remote';

/** A locator, or the rule it fails. The rule is printed; the URL never is (046, line 17: "SHALL NOT print, store or record that URL"). */
export type LocatorRead =
  | { readonly ok: true; readonly url: NormalisedUrl; readonly userInformation: boolean }
  | { readonly ok: false; readonly rule: string };

/** The rules a URL may fail, in the words the refusal and the launch output print. */
const RULE = {
  form: 'it is not in an admitted locator form (https://, http://, git:// or ssh:// with a host and a path, or the scp form [user@]host:path); file URLs, other transports and local paths are not admitted',
  queryOrFragment: 'it carries a query or a fragment',
  percent: 'its user information or host holds a percent-encoded character',
  credentials: 'an https://, http:// or git:// locator carries no user information',
  colon: 'its user information holds a ":"',
  emptyUser: 'it has an "@" with no user name before it',
  // The port rule is 046's ("an optional port", any decimal, empty included). The host grammar is still narrower than 046's "a host" after
  // the owner's widening of 2026-11-14, and its refusal names what it refuses (R-PDJA-33-SLICE-C-1 finding 4; R-PDJA-33-RULINGS-1 finding 3).
  host: 'its host is empty, or is neither a host name (ASCII letters, digits, ".", "-" and "_", once IDNA has mapped it) nor a bracketed IPv6 address literal. This is narrower than REQ-polaris-generation-046 states, which says only "a host": a host name holding "~" or a sub-delimiter ("!", "$", "&", "\'", "(", ")", "*", "+", ",", ";" or "="), an IPvFuture literal such as [v1.x], and a non-ASCII label that IDNA maps to nothing or cannot map, are refused',
  port: 'its port is not a decimal number',
  path: 'it names no path, or its path has an empty segment once normalised',
  scpPath: 'its scp-form path begins with "//"',
  transport: 'it is in Git\'s <transport>::<address> form (an scp-form path beginning with ":"), which names another transport',
  scpHost: 'its scp-form host is a bracketed address: an scp-form host holds no ":" (046, line 17), so an IPv6 literal is admitted only in an https://, http://, git:// or ssh:// URL',
} as const;

const HOST = /^[A-Za-z0-9._-]+$/;
const LOCATOR_SCHEME = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/(.*)$/s;
/** The scp form: an optional user name and `@`, a host holding no `/` or `:`, then `:`, then a path. */
const SCP_FORM = /^(?:([^@/]*)@)?([^/:@]*):(.*)$/s;
/** An scp-form text whose host is bracketed: an optional user name and `@`, then `[`, with a ":" before any "/" (a local path holds a "/"
 * first). 046's scp host holds no ":", so this is refused by name rather than read as the host "[" (R-PDJA-33-RULINGS-1 finding 1). */
const SCP_BRACKETED = /^(?:[^@/]*@)?\[[^/]*:/s;

/** A host name, case-folded (046, line 15), by one rule for every label (R-PDJA-33-RULINGS-1 finding 2; R-PDJA-33-RULINGS-2 finding 2):
 * each '.'-separated label is IDNA-mapped (UTS 46, as WHATWG URL hosts are) to its ASCII form, which for an ASCII label is its lower-case
 * spelling and for any other label is its punycode form, case-folded and normalised. Nothing else is done: no label is validated as an
 * `xn--` label and no name is read as an IPv4 address, so `1.2.3`, `0x7f.1`, `foo.123` and `xn--zz.de` keep the spelling `main` gave them
 * (lower-cased), and the fullwidth spelling of `0x7f.1` is `0x7f.1`. A non-ASCII label is mapped with a trailing `.x` label, which no IPv4 reading
 * admits, and the `.x` is then removed. The result must still be a host name by `HOST`: null where it is not, or where IDNA maps a
 * non-ASCII label to nothing or cannot map it (a forbidden host code point such as ':', '@', '[' or ']'). A '%', which IDNA would
 * percent-decode, and a '/', at which it would stop, never reach here: the percent rule refuses the first, and the authority or scp host
 * ends before the second. The identity is derived from the path alone, so no host this admits changes an identity; a host this refuses
 * derives no identity at all, and the operator gives `--identity`. */
function hostName(name: string): string | null {
  const labels = name.split('.').map(label => {
    if (/^[\x00-\x7f]*$/.test(label)) return label.toLowerCase();
    const mapped = domainToASCII(`${label}.x`);
    return mapped.endsWith('.x') && mapped.length > 2 ? mapped.slice(0, -2) : null;
  });
  if (labels.includes(null)) return null;
  const ascii = labels.join('.');
  return HOST.test(ascii) ? ascii : null;
}

/** A bracketed IPv6 literal in its canonical form (lower case, the longest run of zero groups compressed), brackets kept; null where the
 * text between the brackets is not an IPv6 address. */
function ipv6Literal(inner: string): string | null {
  try { return new URL(`http://[${inner}]/`).hostname; } catch { return null; }
}

/** Whether a URL holds user information before its host, in either shape, whether or not it is otherwise admitted as a locator: an `@` in a
 * scheme URL's authority (which ends at the first `/`, `?` or `#`), or a user name before an scp-form host. Read for every url line at the
 * clone step, so the launch says a URL carried user information however that URL later fares, without printing it (046, line 17;
 * R-PDJA-33-SLICE-CD-3 findings 1 and 4). */
export function carriesUserInformation(input: string): boolean {
  const schemed = LOCATOR_SCHEME.exec(input);
  if (schemed !== null) {
    const body = schemed[2]!, end = body.search(/[/?#]/);
    return (end < 0 ? body : body.slice(0, end)).includes('@');
  }
  const scp = SCP_FORM.exec(input);
  return scp !== null && scp[1] !== undefined;
}

/** Read a URL as a locator by REQ-polaris-generation-046's line 17, then normalise it by line 15: scheme, user information, port and a
 * leading `www.` removed, then a trailing `/` and then a trailing `.git`, host and path case-folded. Nothing is fetched, resolved or
 * rewritten (no Git `insteadOf`, no SSH host alias): an alias is the host it names. */
export function readLocator(input: string, kind: LocatorKind): LocatorRead {
  if (/[\s\u0000-\u001f\u007f]/.test(input) || input === '') return { ok: false, rule: RULE.form };
  if (input.includes('?') || input.includes('#')) return { ok: false, rule: RULE.queryOrFragment };
  let user: string | null, hostPort: string, rest: string, scheme: string;
  const schemed = LOCATOR_SCHEME.exec(input);
  if (schemed !== null) {
    scheme = schemed[1]!.toLowerCase();
    if (!['https', 'http', 'git', 'ssh'].includes(scheme)) return { ok: false, rule: RULE.form };
    const body = schemed[2]!;
    const slash = body.indexOf('/');
    const authority = slash < 0 ? body : body.slice(0, slash);
    rest = slash < 0 ? '' : body.slice(slash + 1);
    const at = authority.lastIndexOf('@');
    user = at < 0 ? null : authority.slice(0, at);
    hostPort = at < 0 ? authority : authority.slice(at + 1);
  } else {
    // A local path holds a "/" before any ":" (or no ":"), so the scp form below never reads one: its host holds no "/" or ":".
    if (SCP_BRACKETED.test(input)) return { ok: false, rule: RULE.scpHost };
    const scp = SCP_FORM.exec(input);
    if (scp === null) return { ok: false, rule: RULE.form };
    scheme = 'scp';
    user = scp[1] ?? null; hostPort = scp[2]!; rest = scp[3]!;
    if (rest.startsWith('//')) return { ok: false, rule: RULE.scpPath };
    // `ext::…`, `fd::…`, `testgit::…`: Git reads a host followed by `::` as a transport, which 046 neither admits nor reads as a remote
    // locator (R-PDJA-33-SLICE-C-1 finding 1).
    if (rest.startsWith(':')) return { ok: false, rule: RULE.transport };
  }
  if ((user ?? '').includes('%') || hostPort.includes('%')) return { ok: false, rule: RULE.percent };
  if (user !== null && kind === 'operator') {
    if (scheme === 'https' || scheme === 'http' || scheme === 'git') return { ok: false, rule: RULE.credentials };
    if (user.includes(':')) return { ok: false, rule: RULE.colon };
    if (user === '') return { ok: false, rule: RULE.emptyUser };
  }
  // The owner widened the host and port rules on 2026-11-14, within what 046 states: a bracketed IPv6 literal (in a URL form; an scp-form host
  // holds no ":"), a Unicode host name and an empty port are admitted. The host grammar is still narrower than 046 (RULE.host says how).
  // The port, empty or not, is removed.
  let host: string | null;
  if (hostPort.startsWith('[')) {
    const close = hostPort.indexOf(']');
    const after = close < 0 ? '' : hostPort.slice(close + 1);
    if (close < 0) return { ok: false, rule: RULE.host };
    if (after !== '' && !/^:\d*$/.test(after)) return { ok: false, rule: RULE.port };
    host = ipv6Literal(hostPort.slice(1, close));
  } else {
    let name = hostPort;
    if (scheme !== 'scp') {
      const colon = hostPort.lastIndexOf(':');
      if (colon >= 0) {
        if (!/^\d*$/.test(hostPort.slice(colon + 1))) return { ok: false, rule: RULE.port };
        name = hostPort.slice(0, colon);
      }
    }
    host = hostName(name);
  }
  if (host === null) return { ok: false, rule: RULE.host };
  host = host.replace(/^www\./, '');
  // No slash is collapsed: a URL's path begins after the authority's one '/', so a leading empty segment (https://h//a/b) is refused as
  // an inner one is; an scp-form path may begin with one '/' (h:/a/b), its second already refused (R-PDJA-33-SLICE-C-1 finding 2).
  let pathPart = scheme === 'scp' ? rest.replace(/^\//, '') : rest;
  if (pathPart.endsWith('/')) pathPart = pathPart.slice(0, -1);
  if (pathPart.endsWith('.git')) pathPart = pathPart.slice(0, -4);
  pathPart = pathPart.toLowerCase();
  const segments = pathPart.split('/');
  if (host === '' || pathPart === '' || segments.some(seg => seg === '')) return { ok: false, rule: host === '' ? RULE.host : RULE.path };
  return { ok: true, url: { url: `${host}/${pathPart}`, host, segments }, userInformation: user !== null };
}

/** The URL as a remote locator, normalised, or null when it is not one (a local path, `file://`, another scheme, a query, …). */
export function normaliseUrl(input: string): NormalisedUrl | null {
  const read = readLocator(input, 'remote');
  return read.ok ? read.url : null;
}

/** The locator an operator gives a dossier command (`--url`, the preflight argument), normalised: the URL every run record and page
 * carries, for every host (046, line 17). Refused by its rule, never quoted. */
export function dossierLocator(input: string, option = '--url'): { readonly ok: true; readonly url: string } | { readonly ok: false; readonly reason: string } {
  const read = readLocator(input, 'operator');
  return read.ok ? { ok: true, url: read.url.url } : { ok: false, reason: `the ${option} URL is not admitted: ${read.rule}; it is not printed, stored or recorded` };
}

/** Whether `text` is a locator in the normalised form the rule writes (`host/path`, case-folded, no `www.`, no trailing `/` or `.git`):
 * the form a run record carries. */
export function isNormalisedLocator(text: string): boolean {
  const read = readLocator(`https://${text}`, 'operator');
  return read.ok && read.url.url === text;
}

/** `repository:` and the last two path segments joined by `-`, every other character replaced; null for fewer than two segments. */
export function deriveIdentity(url: NormalisedUrl): string | null {
  if (url.segments.length < 2) return null;
  const tail = url.segments.slice(-2).join('-').replace(/[^a-z0-9._-]/g, '-');
  const identity = `repository:${tail}`;
  return IDENTITY.test(identity) ? identity : null;
}

/** The operator's identity option, normalised the same way (case-folded, every other character replaced), or null when it cannot name
 * one (it is empty once normalised). */
export function normaliseIdentityOption(input: string): string | null {
  const bare = input.trim().toLowerCase().replace(/^repository:/, '').replace(/[^a-z0-9._-]/g, '-');
  const identity = `repository:${bare}`;
  return IDENTITY.test(identity) ? identity : null;
}
