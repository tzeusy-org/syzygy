// The raw-read disclosure (PEX-REQ-004; SEC-2, SEC-5 and its D11 exception). Every run record states whether a session of the
// run was given the unscreened clone. Since polaris-explanation 0.2.10 a live author is, as PEX-REQ-003's author's view, unless
// the operator passes `--admitted-only` (`design.md`, "The author's view"); a stand-in author is configured with the read by its
// own configuration (task 1.4). A run so configured records that an author session read the raw clone unscreened and that a
// secret in it may have reached each provider the run names, in doctrine's words though the view is narrower; a run that gives
// none records that. The same statement is on the site's disclosure page, which every page links to, and in every page's
// machine-readable form (the route's `data-pex-disclosure` attribute). This module binds the disclosure. It grants no read.
import { escapeHtml, SHELL_STYLESHEET, wrappingText } from './shell-markup.js';
import type { Declaration } from './declaration.js';
import { isUnknown, type Unknown } from './vocabulary.js';

/** Where the disclosure page sits under `site/`. */
export const DISCLOSURE_PAGE = 'disclosure.html';

/** The shell-only attribute under which each page carries the statement in its machine-readable form, on the route's element. */
export const DISCLOSURE_ATTRIBUTE = 'data-pex-disclosure';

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

/** The route every page carries to the disclosure page, which carries the statement in its machine-readable form too: one shell
 * mark (`data-pex-shell`, so a reader removing the shell gets an authored page back) whose `data-pex-disclosure` attribute is the
 * statement and whose link resolves to the disclosure page. `toSite` is the path from the page to the site's top (`../` from
 * `pages/`). Both attributes are on the recipe's shell-only list, so no authored page can forge either. */
export function disclosureRoute(disclosure: Disclosure, toSite = '', current = false): string {
  // On the disclosure page itself the route's link is to the current page, and says so (syzygy-x0j4.24).
  return `<nav data-pex-shell="disclosure" ${DISCLOSURE_ATTRIBUTE}="${escapeHtml(disclosure.statement)}"><a href="${toSite}${DISCLOSURE_PAGE}"${current ? ' aria-current="page"' : ''}>About this run: providers and disclosure</a></nav>`;
}

/** The disclosure page: the statement, and every provider the run declared (PEX-REQ-003 asks the site to name each). */
export function renderDisclosurePage(
  disclosure: Disclosure,
  declaration: Declaration | Unknown,
  policyIdentity: string | Unknown,
  /** The authorship statement, when the run published a candidate: this page is then one of its site's pages (PEX-REQ-033). */
  authorship?: string,
): string {
  const providers = isUnknown(declaration)
    ? `<p data-pex="providers"><span data-pex-unknown="">Unknown: ${escapeHtml(declaration.unknown)}</span></p>`
    : declaration.providers.length === 0
      ? '<p data-pex="providers">The run declares no provider.</p>'
      : `<ul data-pex="providers">${declaration.providers
          .map((provider) => `<li><span data-pex-provider="${escapeHtml(provider.name)}">${escapeHtml(provider.name)}</span>: ${escapeHtml(provider.classes.join(', '))}</li>`)
          .join('')}</ul>`;
  const policy = isUnknown(policyIdentity)
    ? `<span data-pex-unknown="">Unknown: ${escapeHtml(policyIdentity.unknown)}</span>`
    : `<code>${authorship === undefined ? escapeHtml(policyIdentity) : wrappingText(policyIdentity)}</code>`;
  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<title>About this run: providers and disclosure</title>',
    ...(authorship === undefined ? [] : [`<link rel="stylesheet" href="${SHELL_STYLESHEET}">`]),
    '</head>',
    '<body>',
    disclosureRoute(disclosure, '', true),
    ...(authorship === undefined ? [] : [authorship]),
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
