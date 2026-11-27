import { assessCurrency, type CurrencyAssessment, type EpistemicState, type UnknownReason } from '@syzygy/cap1-core';

import type { RegistryCurrency } from './body-read-authority.js';
import { CATALOG_HEADINGS, PROJECT_ACCOUNT_KEYS } from './project-shape-extraction.js';
import { EXTRACTION_CLASSES } from './project-shape-manifest.js';

const classes = new Set<string>(EXTRACTION_CLASSES);
const accounts = new Set<string>(PROJECT_ACCOUNT_KEYS);
const catalog = new Set<string>(CATALOG_HEADINGS);

// The complete identities in currencyBoundSemantics.claimClassAssignment.
// An item key may itself contain colons (for example, a success criterion).
// Match the family and class before treating that remaining key as opaque.
function claimClass(claimId: string): string | undefined {
  if (claimId === 'claim:project-shape') return 'project-shape';
  const item = /^claim:(?:fact:)?item:([^:]+):([^\r\n\0]+)$/u.exec(claimId);
  if (item?.[1] !== undefined && classes.has(item[1]) && item[0] === claimId) return item[1];
  const [prefix, family, ...rest] = claimId.split(':');
  if (prefix !== 'claim') return undefined;
  const key = rest.join(':');
  if (family === 'class' && classes.has(key)) return key;
  if (family === 'project-account' && accounts.has(key)) return 'project-account-statement';
  if (family === 'source' && !key.includes('\0') && key.split('/').every((part) => part !== '' && part !== '.' && part !== '..')) return 'source-coverage';
  if (family !== 'fact') return undefined;
  const [factFamily, ...factParts] = rest;
  const factKey = factParts.join(':');
  if ((factFamily === 'count' && classes.has(factKey)) ||
    (factFamily === 'catalog-count' && catalog.has(factKey)) ||
    (factFamily === 'project-account' && accounts.has(factKey))) return 'project-fact-declaration';
  return undefined;
}

export type ClaimCurrency =
  | { readonly state: 'stale'; readonly basis: Extract<CurrencyAssessment, { state: 'stale' }>['basis'] }
  | {
      readonly state: 'no-bound-declared';
      readonly contradiction?: {
        readonly clause: 'RFC2-9';
        readonly actor: 'owner';
        readonly route: 'Record an effective currency-bound declaration in quality policy';
      };
    };

interface CurrencyJudgment {
  readonly epistemic: EpistemicState;
  readonly currency?: ClaimCurrency;
}

export type ProjectShapeCurrencyJudge = (
  claimId: string,
  prior: EpistemicState,
  explicitClass?: 'governing-intent-relation',
) => CurrencyJudgment;

const UNBOUNDED = 'no-currency-bound-declared' as const;

export function projectShapeCurrencyJudge(
  registry: RegistryCurrency | undefined,
  evidenceInstant: string | undefined,
  asOf: string,
): ProjectShapeCurrencyJudge {
  const bounds = registry?.kind === 'effective' ? registry.bounds : [];
  const evidence = { observedAt: evidenceInstant ?? '' };
  const assessments = new Map<string, CurrencyAssessment>();
  return (claimId, prior, explicitClass) => {
    if (claimId === 'claim:currency-probe') return { epistemic: prior };
    const assignment = explicitClass ?? claimClass(claimId);
    let result = assessments.get(claimId);
    if (result === undefined && assignment !== undefined) {
      result = assessCurrency(assignment, evidence, bounds, asOf);
      assessments.set(claimId, result);
    }
    if (result?.state === 'current') return { epistemic: { ...prior, freshness: result.freshness } };

    const reasons: readonly UnknownReason[] = 'reasons' in prior ? [prior.reasons.primary, ...prior.reasons.secondary] : [];
    const tier = prior.label === 'Unknown' ? prior.tier : undefined;
    const unknown = { label: 'Unknown' as const, ...(tier === undefined ? {} : { tier }) };
    if (result?.state === 'stale') {
      const [primary = result.reason, ...secondary] = reasons;
      return {
        epistemic: {
          ...unknown,
          reasons: { primary, secondary: primary === result.reason || secondary.includes(result.reason) ? secondary : [...secondary, result.reason] },
          freshness: result.freshness,
        },
        currency: { state: 'stale', basis: result.basis },
      };
    }

    const declaredWithoutEffectiveAct = assignment !== undefined && registry?.kind === 'ineffective' && registry.declaredClasses.includes(assignment);
    return {
      epistemic: {
        ...unknown,
        reasons: {
          primary: UNBOUNDED,
          secondary: reasons.filter((reason) => reason !== UNBOUNDED &&
            !(explicitClass === 'governing-intent-relation' && reason === 'missing-declaration')),
        },
      },
      currency: {
        state: 'no-bound-declared',
        ...(declaredWithoutEffectiveAct ? {
          contradiction: { clause: 'RFC2-9', actor: 'owner', route: 'Record an effective currency-bound declaration in quality policy' },
        } : {}),
      },
    };
  };
}

export interface CurrencyCounts {
  readonly membership: number;
  readonly fresh: number;
  readonly stale: number;
  readonly broken: 0;
  readonly superseded: 0;
  readonly unreachable: readonly ['broken', 'superseded'];
  readonly unbounded: number;
}

export function countCurrency(members: readonly CurrencyJudgment[]): CurrencyCounts {
  let fresh = 0;
  let stale = 0;
  let unbounded = 0;
  for (const member of members) {
    if (member.epistemic.freshness === 'fresh') fresh++;
    else if (member.epistemic.freshness === 'stale') stale++;
    else if (member.currency?.state === 'no-bound-declared') unbounded++;
    else throw new Error('Currency aggregate contains an unjudged member');
  }
  return { membership: members.length, fresh, stale, broken: 0, superseded: 0, unreachable: ['broken', 'superseded'], unbounded };
}
