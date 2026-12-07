import { QUESTION_FILE, questionFileBinding, type QuestionFile, type QuestionFileBinding } from '@syzygy/polaris-generation-core/live';
import { deepFreeze } from '@syzygy/support';

/** The ordered reader questions and display titles adopted for operator-agent dossiers. */
export const PILLARS = deepFreeze([
  { id: 'purpose', title: 'Purpose, users and non-goals', question: 'What problem does the product address, for whom, and what does it leave out?' },
  { id: 'system-map', title: 'System map', question: 'Which moving parts exist, and how do they fit together?' },
  { id: 'domain-model', title: 'Core concepts and domain model', question: 'Which concepts and domain relationships does a reader need to understand?' },
  { id: 'lifecycles-and-flows', title: 'Lifecycles and request flows', question: 'How does work move from entry to completion or failure?' },
  { id: 'feature-verticals', title: 'Feature verticals', question: 'How do the major capabilities work end to end?' },
  { id: 'data', title: 'Data', question: 'What does the product store, transform, migrate and retain?' },
  { id: 'interfaces', title: 'Interfaces', question: 'How do clients, operators and extensions interact with it?' },
  { id: 'runtime-and-operations', title: 'Runtime and operations', question: 'What runs where, and how is it configured, operated and diagnosed?' },
  { id: 'security-and-trust', title: 'Security and trust', question: 'Where are the trust boundaries, and which controls and limitations matter?' },
  { id: 'performance-and-cost', title: 'Performance and cost', question: 'Which resources, limits and cost drivers are supported by evidence?' },
  { id: 'engineering-quality', title: 'Engineering quality and Tech Standards Critique', question: 'Which engineering practices and trade-offs can a reader verify or judge?' },
  { id: 'history-and-decisions', title: 'History, decisions and open questions', question: 'Which past choices explain the current shape, and what remains unresolved?' },
  { id: 'how-to-change-it', title: 'How to change it', question: 'Where should a maintainer start and how can they verify a change?' },
] as const);

export type PillarId = (typeof PILLARS)[number]['id'];
export const PILLARS_FIELD = 'pillars';
export const PILLAR_BRIEF_VERSION = 'polaris-dossier-brief-v36';
export const ARCHITECTURE_BRIEF_VERSION = 'polaris-dossier-brief-v37';
export const QUANTITATIVE_BRIEF_VERSION = 'polaris-dossier-brief-v38';
/** Brief v39 (REQ-polaris-generation-034 version 2.102, syzygy-fnry.10): brief v38 issuing draft schema v31, with the subsystem paragraph. */
export const SUBSYSTEM_BRIEF_VERSION = 'polaris-dossier-brief-v39';
/** Brief v40 (REQ-polaris-generation-034 version 2.104, syzygy-5dhm.36): brief v39 issuing draft schema v31, with house style v1 and readability v7. */
export const HOUSE_STYLE_BRIEF_VERSION = 'polaris-dossier-brief-v40';
/** Brief v41 (REQ-polaris-generation-034 version 2.110, syzygy-5dhm.48): brief v40 issuing draft schema v32, with the derived-row citation paragraph. */
export const DERIVED_ROW_CITATION_BRIEF_VERSION = 'polaris-dossier-brief-v41';
/** Brief v42 (REQ-polaris-generation-034 version 2.121, syzygy-5dhm.150): brief v41 with the purpose-and-limits paragraph. */
export const PURPOSE_LIMITS_BRIEF_VERSION = 'polaris-dossier-brief-v42';

/** Version 2 changes the operator's public brief questions. The provider and evaluator keep version 1's inputs. */
export const PILLAR_QUESTION_FILE: QuestionFile = deepFreeze({
  ...QUESTION_FILE,
  version: 2,
  public: {
    ...QUESTION_FILE.public,
    briefTopics: PILLARS.map(({ id, question }) => ({ id, text: question })),
  },
});
export const PILLAR_QUESTION_BINDING = questionFileBinding(PILLAR_QUESTION_FILE);
export const HISTORICAL_QUESTION_BINDING = questionFileBinding();

export function sameQuestionFile(binding: QuestionFileBinding | null, expected: QuestionFileBinding): boolean {
  return binding !== null && binding.format === expected.format && binding.version === expected.version && binding.sha256 === expected.sha256;
}
