// The raw-read disclosure (PEX-REQ-004; SEC-2, SEC-5 and its D11 exception). Every run record states whether a session of the
// run was given the unscreened clone. This version gives none: no input of the command hands a session started on a provider the
// clone (`design.md`, "The command"), so a run records that it gave none. A run is configured with such a read only by a
// stand-in author (task 1.4), and then the record states that the session read the raw clone unscreened and that a secret in it
// may have reached each provider the run names; the same statement is on the site's disclosure page, which every page links to,
// and in every page's machine-readable form. This module binds the disclosure. It grants no read.
import type { Declaration } from './declaration.js';
import { isUnknown, type Unknown } from './vocabulary.js';

/** Where the disclosure page sits under `site/`. */
export const DISCLOSURE_PAGE = 'disclosure.html';

/** The `<meta>` name under which each page carries the statement in its machine-readable form. */
export const DISCLOSURE_META = 'polaris-explanation-disclosure';

export interface Disclosure {
  /** Whether the run's recorded configuration gave an author session the unscreened clone. */
  readonly unscreenedCloneRead: boolean;
  /** The providers such a read may have reached; for a run that gave none, the declared providers all the same. */
  readonly providers: readonly string[] | Unknown;
  readonly statement: string;
}

const NONE_GIVEN =
  'No session of this run was given the unscreened clone: a session reads only the screened working directory the command builds for it.';

/** The disclosure of a run, from its configuration and its declaration as read (Unknown before it is read). */
export function discloseRawRead(unscreenedCloneRead: boolean, declaration: Declaration | Unknown): Disclosure {
  const providers = isUnknown(declaration) ? declaration : declaration.providers.map((provider) => provider.name);
  if (!unscreenedCloneRead) return { unscreenedCloneRead, providers, statement: NONE_GIVEN };
  const reached = isUnknown(providers)
    ? `the run's providers, which are Unknown (${providers.unknown})`
    : providers.length === 0
      ? 'no provider, since the run declares none'
      : `each provider it names: ${providers.join(', ')}`;
  return {
    unscreenedCloneRead,
    providers,
    statement: `An author session of this run read the raw clone unscreened. A secret in the clone may have reached ${reached}.`,
  };
}

const escapeHtml = (text: string): string =>
  text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;').replace(/"/gu, '&quot;').replace(/'/gu, '&#39;');

/** The `<meta>` element that carries the statement in a page's machine-readable form. */
export function disclosureMeta(disclosure: Disclosure): string {
  return `<meta name="${DISCLOSURE_META}" content="${escapeHtml(disclosure.statement)}">`;
}

/** The route every page carries to the disclosure page. */
export const DISCLOSURE_LINK = `<nav data-pex="disclosure-route"><a href="${DISCLOSURE_PAGE}">About this run: providers and disclosure</a></nav>`;

/** The disclosure page: the statement, and every provider the run declared (PEX-REQ-003 asks the site to name each). */
export function renderDisclosurePage(disclosure: Disclosure, declaration: Declaration | Unknown, policyIdentity: string | Unknown): string {
  const providers = isUnknown(declaration)
    ? `<p data-pex="providers"><span data-pex-unknown="">Unknown: ${escapeHtml(declaration.unknown)}</span></p>`
    : declaration.providers.length === 0
      ? '<p data-pex="providers">The run declares no provider.</p>'
      : `<ul data-pex="providers">${declaration.providers
          .map((provider) => `<li><span data-pex-provider="${escapeHtml(provider.name)}">${escapeHtml(provider.name)}</span>: ${escapeHtml(provider.classes.join(', '))}</li>`)
          .join('')}</ul>`;
  const policy = isUnknown(policyIdentity)
    ? `<span data-pex-unknown="">Unknown: ${escapeHtml(policyIdentity.unknown)}</span>`
    : `<code>${escapeHtml(policyIdentity)}</code>`;
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    disclosureMeta(disclosure),
    '<title>About this run: providers and disclosure</title>',
    '</head>',
    '<body>',
    DISCLOSURE_LINK,
    '<main>',
    '<h1>About this run: providers and disclosure</h1>',
    `<p data-pex="disclosure">${escapeHtml(disclosure.statement)}</p>`,
    '<h2>Providers declared for the run</h2>',
    providers,
    `<p>Secret-detection policy, by the SHA-256 of its file: <span data-pex="screening-policy">${policy}</span></p>`,
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
