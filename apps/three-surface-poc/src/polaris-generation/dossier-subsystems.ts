import type { DraftParagraph, LocalSubsystem, LocalSubsystemCards, LocalSubsystemPartition } from '@syzygy/polaris-generation-core/live';
import { escapeHtml as escape } from './draft-preview.js';

/** The subsystems page (REQ-polaris-generation-034 version 2.100, syzygy-fnry.10 with syzygy-3efd.49): one item per subsystem of check's
 * partition, read back from the check record, in rank order (partition order where the ranking is Unknown), each with its path, a floor of
 * the other subsystems that import it, and the authoring session's card, rendered as a section paragraph's claim blocks are, or the
 * deferral line. Where that partition is Unknown the page is still published, so no card is dropped: one item per identity the draft
 * names, its path Unknown. No figure, no script, no collapsible section. Pure, but for the block renderer the site passes in. */

export const SUBSYSTEMS_PAGE = { path: 'atlas/subsystems.html', title: 'Subsystems' } as const;

type Derived = Extract<LocalSubsystemPartition, { state: 'derived' }>;
/** Renders one claim block as a section paragraph's is, in the element `tag`, for this page. */
export type SubsystemBlock = (p: DraftParagraph, tag: string) => string;

const UNKNOWN_REASON = 'missing-evidence';
const DEFERRED = '<p class="subsystem-deferred">Deferred by budget: no reading in this run covered this subsystem.</p>';
const RANKING_UNKNOWN = `<p class="subsystem-ranking" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">Ranking: Unknown, since no import facts were read, so subsystems are listed by path.</p>`;

/** The subsystems in reading order: rank order where the ranking is derived, partition order otherwise. */
const inReadingOrder = (partition: Derived): readonly LocalSubsystem[] =>
  partition.ranking === 'derived' ? [...partition.subsystems].sort((a, b) => a.rank! - b.rank!) : partition.subsystems;

function centrality(s: LocalSubsystem): string {
  return s.centrality === null
    ? `<span class="subsystem-centrality" data-provenance="derived" data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}">Dependents: Unknown.</span>`
    : `<span class="subsystem-centrality" data-provenance="derived" data-epistemic="inferred">Depended on by at least ${s.centrality} other subsystems.</span>`;
}

const UNKNOWN_ATTRS = `data-epistemic="unknown" data-unknown-reason="${UNKNOWN_REASON}"`;

/** A card, its summary as a paragraph and its responsibilities as a list, or the deferral line. */
function cardOrDeferral(id: string, cards: LocalSubsystemCards, block: SubsystemBlock): string {
  const card = cards.cards.get(id);
  return card === undefined ? DEFERRED
    : `${block(card.summary, 'p')}<ul class="subsystem-responsibilities">${card.responsibilities.map((p) => block(p, 'li')).join('')}</ul>`;
}

/** The page's main content. Where the partition is derived, a subsystem with no card renders the deferral line: the render read the
 * partition only where the draft's entries name exactly its subsystems, as the coverage rule that check passed reads them. */
export function subsystemsPage(partition: LocalSubsystemPartition, cards: LocalSubsystemCards, revision: string, block: SubsystemBlock): string {
  const rules = partition.rules.map((r) => `${r.rule} version ${r.ruleVersion}`).join(' and ');
  const basis = partition.state === 'derived' ? `, on the ${partition.basis} basis` : '';
  const note = `<p class="map-note">${escape(`Derived by syzygy dossier check from the tree at revision ${revision}, by rules ${rules}${basis}, with no model and nothing fetched, and read back from its check record. `
    + 'The partition rests on paths and import facts alone. Each card is the authoring session\'s cited account of its subsystem, rendered as its claims are. '
    + 'A subsystem deferred by budget is one no reading in this run covered.')}</p>`;
  const head = `<h1>${SUBSYSTEMS_PAGE.title}</h1>${note}`;
  if (partition.state === 'unknown') {
    // Every identity the draft names, once, cards first, each in array order: the coverage rule's reading order.
    const named = [...cards.cards.keys(), ...[...cards.deferred].filter((id) => !cards.cards.has(id))];
    const items = named.map((id) => `<li class="subsystem" id="${escape(id)}"><span class="subsystem-path" ${UNKNOWN_ATTRS}>Path: Unknown.</span>${cardOrDeferral(id, cards, block)}</li>`).join('');
    return `<section id="subsystems" data-reading-level="1" data-topics="">${head}`
      + `<p class="subsystem-partition" ${UNKNOWN_ATTRS}>${escape(`Partition: Unknown, since ${partition.why}.`)}</p>`
      + `<p class="subsystem-coverage" ${UNKNOWN_ATTRS}>${escape(`Coverage: Unknown. Cards: ${cards.cards.size}. Deferred by budget: ${named.length - cards.cards.size}.`)}</p>`
      + `<ol class="subsystems">${items}</ol></section>`;
  }
  const words = `<p class="subsystem-partition">Partition: <code>${escape(partition.words)}</code></p>`;
  const carded = partition.subsystems.filter((s) => cards.cards.has(s.id)).length;
  const coverage = `<p class="subsystem-coverage" data-epistemic="inferred">${escape(`Subsystems: ${partition.subsystems.length}. Carded: ${carded}. Deferred by budget: ${partition.subsystems.length - carded}.`)}</p>`;
  const ranking = partition.ranking === 'unknown' ? RANKING_UNKNOWN : '';
  const items = inReadingOrder(partition).map((s) =>
    `<li class="subsystem" id="${escape(s.id)}" data-provenance="derived"><code class="subsystem-path" data-provenance="derived">${escape(s.path)}</code> ${centrality(s)}${cardOrDeferral(s.id, cards, block)}</li>`).join('');
  return `<section id="subsystems" data-reading-level="1" data-topics="">${head}${words}${coverage}${ranking}<ol class="subsystems">${items}</ol></section>`;
}

/** The `machine.json` member: the partition in the check member's form. */
export const subsystemsMachine = (partition: LocalSubsystemPartition): LocalSubsystemPartition => partition;
