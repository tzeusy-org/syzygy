import type { DraftParagraph, LocalSubsystem, LocalSubsystemCards, LocalSubsystemPartition } from '@syzygy/polaris-generation-core/live';
import { escapeHtml as escape } from './draft-preview.js';

/** The subsystems page (REQ-polaris-generation-034 version 2.99, syzygy-fnry.10 with syzygy-3efd.49): one item per subsystem of the
 * partition the render derived itself, in rank order (partition order where the ranking is Unknown), each with its path, a floor of the
 * other subsystems that import it, and the authoring session's card, rendered as a section paragraph's claim blocks are, or the deferral
 * line. No figure, no script, no collapsible section. Pure, but for the block renderer the site passes in. */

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

/** The page's main content. A subsystem with no card renders the deferral line: a draft that renders passed check, whose coverage rule
 * gives every subsystem of the same partition a card or a deferral. */
export function subsystemsPage(partition: Derived, cards: LocalSubsystemCards, revision: string, block: SubsystemBlock): string {
  const rules = partition.rules.map((r) => `${r.rule} version ${r.ruleVersion}`).join(' and ');
  const note = `<p class="map-note">${escape(`Computed by Syzygy at this render from the tree at revision ${revision}, by rules ${rules}, on the ${partition.basis} basis, with no model and nothing fetched. `
    + 'The partition rests on paths and import facts alone. Each card is the authoring session\'s cited account of its subsystem, rendered as its claims are. '
    + 'A subsystem deferred by budget is one no reading in this run covered.')}</p>`;
  const words = `<p class="subsystem-partition">Partition: <code>${escape(partition.words)}</code></p>`;
  const carded = partition.subsystems.filter((s) => cards.cards.has(s.id)).length;
  const coverage = `<p class="subsystem-coverage" data-epistemic="inferred">${escape(`Subsystems: ${partition.subsystems.length}. Carded: ${carded}. Deferred by budget: ${partition.subsystems.length - carded}.`)}</p>`;
  const ranking = partition.ranking === 'unknown' ? RANKING_UNKNOWN : '';
  const items = inReadingOrder(partition).map((s) => {
    const card = cards.cards.get(s.id);
    const body = card === undefined ? DEFERRED
      : `${block(card.summary, 'p')}<ul class="subsystem-responsibilities">${card.responsibilities.map((p) => block(p, 'li')).join('')}</ul>`;
    return `<li class="subsystem" id="${escape(s.id)}" data-provenance="derived"><code class="subsystem-path" data-provenance="derived">${escape(s.path)}</code> ${centrality(s)}${body}</li>`;
  }).join('');
  return `<section id="subsystems" data-reading-level="1" data-topics=""><h1>${SUBSYSTEMS_PAGE.title}</h1>${note}${words}${coverage}${ranking}<ol class="subsystems">${items}</ol></section>`;
}

/** The `machine.json` member: the partition in the check member's form. */
export const subsystemsMachine = (partition: LocalSubsystemPartition): LocalSubsystemPartition => partition;
