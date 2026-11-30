import type { LocalAtlas, LocalAtlasCard, LocalAtlasNameState } from '@syzygy/polaris-generation-core/live';
import { escapeHtml as escape } from './draft-preview.js';

/** The atlas pages (REQ-polaris-generation-034 version 2.73, syzygy-3efd.48): an index and one page per 50 cards of each domain, each card
 * one manifest unit the authoring session reports it read nowhere in depth, holding only what Syzygy derives: its path, its rule, the name
 * a listed fact declares (or Unknown, or withheld) and a floor of its dependents (or Unknown). No card holds a size; no page holds a
 * figure or a script. The size and coverage page states the atlas in one line, in every state. Pure. */

export const ATLAS_PAGE = { path: 'atlas/index.html', title: 'Atlas' } as const;

type Derived = Extract<LocalAtlas, { state: 'derived' }>;

const UNKNOWN_REASON = 'missing-evidence';
const CONDITION_WORDS = { tier: 'tier condition', units: 'unit condition', manifest: 'manifest condition' } as const;

const held = (trigger: Derived['trigger']): string =>
  (['tier', 'units', 'manifest'] as const).filter((c) => trigger.conditions[c] === 'holds').map((c) => CONDITION_WORDS[c]).join(' and ');

/** The size and coverage page's atlas line, in each of the member's three states. */
export function atlasLine(member: LocalAtlas): string {
  if (member.state === 'derived') return `<p class="atlas-state">${escape(`Atlas: published, by the ${held(member.trigger)} of rule atlas-trigger version 1.`)}</p>`;
  if (member.state === 'not-triggered') return '<p class="atlas-state">Atlas: not published, since every condition of rule atlas-trigger version 1 is false.</p>';
  return `<p class="atlas-state" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">${escape(`Atlas: Unknown, so not published: ${member.why}.`)}</p>`;
}

const SPLIT_SENTENCE = `<p class="atlas-split" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">Read in depth: Unknown, since the draft holds no readable discovery account, so every unit is carded.</p>`;

/** A page path as linked from another atlas page: they share one directory. */
const sibling = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

const nameText = (name: string | null, state: LocalAtlasNameState): string => (state === 'declared' && name !== null ? name : state === 'withheld' ? '(name withheld)' : '(name Unknown)');

/** The atlas index's main content. */
export function atlasIndexPage(member: Derived, revision: string): string {
  const rules = member.rules.map((r) => `${r.rule} version ${r.ruleVersion}`).join(' and ');
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the tree at revision ${revision}, by rules ${rules}, with no model and nothing fetched. `
    + 'Units are found by their manifest paths alone. Each card holds only what Syzygy derives, with no prose but a declared name and no size. '
    + 'A unit read in depth is one the authoring session reports it inspected, and is Inferred. A count of dependents is a floor read from TypeScript imports alone.')}</p>`;
  const trigger = `<p class="atlas-trigger">Trigger: <code>${escape(member.trigger.words)}</code> ${escape(`Held by the ${held(member.trigger)}.`)}</p>`;
  const c = member.counts;
  const read = c.readInDepth === null ? '' : `Read in depth, as the authoring session reports: ${c.readInDepth}. `;
  const coverage = `<p class="atlas-coverage" data-epistemic="inferred">${escape(`Manifest units: ${c.units}. ${read}Carded: ${c.cards}, ${member.cardsNotListed} of them counted and not listed; names Unknown on ${c.namesUnknown} cards and withheld on ${c.namesWithheld}. Left out and not named, because a secret detector matches their path: ${c.leftOut}.`)}</p>`;
  const split = member.split === 'unknown' ? SPLIT_SENTENCE : '';
  const rows = member.domains.map((d) => {
    const pages = d.pages.length === 0 ? 'None' : d.pages.map((p, i) => `<a href="${escape(sibling(p))}">${i + 1}</a>`).join(' ');
    return `<tr><th scope="row">${escape(d.domain)}</th><td>${d.cards}</td><td>${d.cardsNotListed}</td><td>${pages}</td></tr>`;
  }).join('');
  const domains = `<h2>Domains</h2><div class="table-scroll"><table class="atlas-domains"><thead><tr><th scope="col">Domain</th><th scope="col">Cards</th><th scope="col">Not listed</th><th scope="col">Pages</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  const readList = member.split === 'unknown' ? '' : `<h2>Read in depth</h2><ul class="atlas-read">${member.readInDepth.map((u) => `<li data-provenance="derived" data-epistemic="inferred"><code>${escape(u.path)}</code> ${escape(nameText(u.name, u.nameState))}</li>`).join('')}`
    + `${member.readInDepthNotListed === 0 ? '' : `<li>${member.readInDepthNotListed} more are counted and not listed.</li>`}</ul>`;
  return `<section id="atlas" data-reading-level="1" data-topics=""><h1>${ATLAS_PAGE.title}</h1>${note}${trigger}${coverage}${split}${domains}${readList}</section>`;
}

function card(c: LocalAtlasCard): string {
  const name = c.nameState === 'declared' && c.name !== null
    ? `<span class="atlas-name" data-provenance="derived" data-epistemic="inferred">${escape(c.name)}</span>`
    : `<span class="atlas-name" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">${c.nameState === 'withheld' ? 'Name: withheld.' : 'Name: Unknown.'}</span>`;
  const dependents = c.dependents === null
    ? `<span class="atlas-dependents" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">Dependents: Unknown.</span>`
    : `<span class="atlas-dependents" data-provenance="derived" data-epistemic="inferred">Dependents: at least ${c.dependents}.</span>`;
  return `<li class="atlas-card" data-atlas-id="${escape(c.id)}" data-provenance="derived" data-epistemic="inferred"><code class="atlas-path" data-provenance="derived">${escape(c.path)}</code> ${name} `
    + `<span class="atlas-rule" data-provenance="derived">${escape(`Declared by rule ${c.rule} version 1.`)}</span> ${dependents}</li>`;
}

/** Each domain page: its path, its title and its main content, in the member's page order. */
export function atlasDomainPages(member: Derived): { readonly path: string; readonly title: string; readonly main: string }[] {
  const out: { path: string; title: string; main: string }[] = [];
  for (const domain of member.domains) {
    domain.pages.forEach((path, i) => {
      const title = `Atlas: ${domain.domain}, page ${i + 1} of ${domain.pages.length}`;
      const links = [`<a href="index.html">${ATLAS_PAGE.title}</a>`,
        ...(i === 0 ? [] : [`<a href="${escape(sibling(domain.pages[i - 1]!))}">Previous page</a>`]),
        ...(i === domain.pages.length - 1 ? [] : [`<a href="${escape(sibling(domain.pages[i + 1]!))}">Next page</a>`])].join(' · ');
      const cards = member.cards.filter((c) => c.page === path).map(card).join('');
      out.push({ path, title, main: `<section id="atlas-domain" data-reading-level="1" data-topics=""><h1>${escape(title)}</h1><p class="atlas-pager">${links}</p>${member.split === 'unknown' ? SPLIT_SENTENCE : ''}<ul class="atlas-cards">${cards}</ul></section>` });
    });
  }
  return out;
}

/** `machine.json`'s `atlas` member: the member exactly, whatever its state. */
export const atlasMachine = (member: LocalAtlas): unknown => member;
