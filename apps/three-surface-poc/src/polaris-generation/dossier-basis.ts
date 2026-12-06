import { escapeHtml as escape } from './draft-preview.js';

/** The basis of a computed count (REQ-polaris-generation-034 version 2.101, syzygy-5dhm.146). Every count a computed page states rests on
 * Syzygy's own rules over the pinned commit, never on the authoring session; but a row read alone, away from its table's note, lost what it
 * was counted over, and a reader holding the screened copy of the clone could not confirm a count taken over the whole tree (the
 * syzygy-5dhm.143 calibration, traced in `docs/evidence/syzygy-5dhm-146/`). So each table or list of computed counts carries one basis note,
 * with an identifier, naming its rules and their versions, the revision and the population counted, and each row or item ends with a
 * compact basis marker linking to it: the rules, the short revision and the population in a few words. Pure; no script. */

/** What a count is counted over. The populations are fixed: a page names one, never its own words. */
export type BasisPopulation = 'tree' | 'first-party' | 'first-party-parts' | 'read' | 'docs' | 'salience';

const POPULATION: Readonly<Record<BasisPopulation, { readonly short: string; readonly long: string }>> = {
  tree: {
    short: 'every file listed',
    long: 'every file the pinned tree lists, read from its paths and modes alone; files the run\'s screen withholds are counted, so a copy of the tree without them holds fewer, and a path a secret detector matches is counted apart and named nowhere',
  },
  'first-party': {
    short: 'first-party files listed',
    long: 'every first-party file the pinned tree lists, read from its paths and modes, files the run\'s screen withholds included; bytes are each blob\'s size as the object store\'s header records it, and no body is read',
  },
  'first-party-parts': {
    short: 'first-party files listed',
    long: 'every first-party file the pinned tree lists, read from its paths and modes, files the run\'s screen withholds included in the file counts; bytes are each blob\'s size as the object store\'s header records it, a withheld file\'s size left out',
  },
  read: {
    short: 'admitted files read',
    long: 'only the files the run\'s screen admits and the rule read whole, within its read limit; a withheld, secret, vendored or generated file, or one past the limit, is not read and adds nothing',
  },
  docs: {
    short: 'admitted documents read',
    long: 'only the documents the run\'s screen admits and the rule read whole; a path they name is resolved against every path the pinned tree lists, files the run\'s screen withholds included, and an identifier against the code files read',
  },
  salience: {
    short: 'files listed; tests and imports read',
    long: 'file counts over every file the pinned tree lists, files the run\'s screen withholds included; test-name and inbound counts over only the files the run\'s screen admits and the rules read',
  },
};

export interface BasisRule { readonly rule: string; readonly ruleVersion: number }

/** One table's or list's basis: the fragment identifier its note takes, the rules, the revision and the population. `name`, where given,
 * stands for the rules in each marker, for a basis of more rules than a marker can carry. */
export interface Basis {
  readonly id: string;
  readonly rules: readonly BasisRule[];
  readonly revision: string;
  readonly population: BasisPopulation;
  readonly name?: string;
}

const ruleWords = (rules: readonly BasisRule[]): string => {
  if (rules.length === 0) throw new Error('basis requires at least one rule');
  return rules.map((r) => `${r.rule} version ${r.ruleVersion}`).join(', ');
};
/** Escaped fragment identifier for a basis note or its enclosing `<details>` element. */
export const basisAnchor = (basis: Basis): string => escape(`basis-${basis.id}`);

/** The marker's words: the rules (or the basis's name), the first seven characters of the revision, and the population in a few words. */
export function basisLabel(basis: Basis): string {
  if (basis.rules.length === 0) throw new Error('basis requires at least one rule');
  const rules = basis.name ?? basis.rules.map((r) => `${r.rule} ${r.ruleVersion}`).join(', ');
  return `${rules} · ${basis.revision.slice(0, 7)} · ${POPULATION[basis.population].short}`;
}

/** The basis note, placed once before the table or list it describes; its identifier is the target of every marker unless `includeId` is false (when an enclosing `<details>` carries `basisAnchor(basis)` so no fragment target lies inside a collapsible section). */
export function basisNote(basis: Basis, includeId = true): string {
  const words = ruleWords(basis.rules);
  const rules = basis.rules.length === 1 ? `rule ${words}` : `rules ${words}`;
  return `<p class="basis-note"${includeId ? ` id="${basisAnchor(basis)}"` : ''} data-basis-population="${basis.population}">${escape(
    `Basis of each count below: computed by Syzygy by ${rules}, at revision ${basis.revision}, over ${POPULATION[basis.population].long}.`)}</p>`;
}

/** The column heading a table of computed counts ends its head with. */
export const BASIS_HEAD = '<th scope="col">Basis</th>';

/** A table row's last cell: the marker, linking to the note. */
export const basisCell = (basis: Basis): string => `<td class="row-basis"><a href="#${basisAnchor(basis)}">${escape(basisLabel(basis))}</a></td>`;

/** A list item's marker, after its words: the same link, in brackets. */
export const basisMark = (basis: Basis): string => ` <a class="row-basis" href="#${basisAnchor(basis)}">${escape(`(basis: ${basisLabel(basis)})`)}</a>`;
