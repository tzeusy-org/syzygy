import type { RegistryCurrency } from './body-read-authority.js';

/** Synthetic effective registry rows used by project-shape tests. */
export const FIXTURE_CURRENCY: Extract<RegistryCurrency, { kind: 'effective' }> = {
  kind: 'effective',
  bounds: [
    { claimClass: 'project-account-section', maxAgeMs: 31536000000 },
    { claimClass: 'principle', maxAgeMs: 31536000000 },
    { claimClass: 'success-criterion', maxAgeMs: 31536000000 },
    { claimClass: 'catalog-entry', maxAgeMs: 7776000000 },
    { claimClass: 'design-contract', maxAgeMs: 15552000000 },
    { claimClass: 'baseline-spec', maxAgeMs: 15552000000 },
    { claimClass: 'topology-component', maxAgeMs: 7776000000 },
    { claimClass: 'craft-policy', maxAgeMs: 15552000000 },
    { claimClass: 'roster-identity', maxAgeMs: 2592000000 },
    { claimClass: 'project-fact-declaration', maxAgeMs: 7776000000 },
    { claimClass: 'project-account-statement', maxAgeMs: 31536000000 },
    { claimClass: 'source-coverage', maxAgeMs: 7776000000 },
    { claimClass: 'project-shape', maxAgeMs: 2592000000 },
  ],
  semantics: {
    measuredFrom: 'committer instant',
    measuredTo: 'evaluation as-of',
    claimClassAssignment: 'exact claim identity',
    undeclaredClass: 'Unknown',
    outOfBoundResult: 'stale',
    outsideTheseBounds: 'currency probe',
    boundChange: 'registry act',
  },
};
