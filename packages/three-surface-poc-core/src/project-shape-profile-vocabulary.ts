// Shared internally by the built-in readers and their profile.
import { deepFreeze } from '@syzygy/support';

// PWB-REQ-002 compares grammar literals in NFC.
export function normalizeGrammarLiteral(value: string): string {
  return value.normalize('NFC');
}

export const PILLAR_LABELS = {
  'heart-and-soul': 'Heart and Soul',
  'legends-and-lore': 'Legends and Lore',
  'spec-and-spine': 'Spec and Spine',
  'lay-and-land': 'Lay and Land',
  'craft-and-care': 'Craft and Care',
} as const;

// Byte-equal to the adopted policy's `sourceAdmission.phaseA.fixedSeedPaths`;
// `project-shape-manifest.test.ts` proves both against the act-bound JSON.
export const PWB_ROOT_INDEX_PATH = 'about/README.md';

// Root index → pillar index → named file.
export const PWB_INDEX_DEPTH = 3;

export const PILLAR_KEYS = ['heart-and-soul', 'legends-and-lore', 'spec-and-spine', 'lay-and-land', 'craft-and-care'] as const;
export type PillarKey = (typeof PILLAR_KEYS)[number];

// The built-in descriptors used by discovery and by the full grammar.
export const BUILT_IN_PROJECT_SHAPE_DISCOVERY = deepFreeze({
  rootIndex: PWB_ROOT_INDEX_PATH,
  indexDepth: PWB_INDEX_DEPTH,
  pillars: PILLAR_KEYS.map(key => ({ key, label: PILLAR_LABELS[key] })),
});

export const EXTRACTION_CLASSES = [
  'project-account-section',
  'principle',
  'success-criterion',
  'catalog-entry',
  'design-contract',
  'baseline-spec',
  'topology-component',
  'craft-policy',
  'roster-identity',
] as const;
export type ExtractionClass = (typeof EXTRACTION_CLASSES)[number];

export const SOURCE_RULES = ['root-index', 'pillar-index', 'pillar-named-file', 'baseline-spec-tree', 'roster-tree'] as const;
export type SourceRule = (typeof SOURCE_RULES)[number];

// PWB-REQ-002 (class-granular extraction amendment): each rule declares
// whether it needs the root index read. The flag belongs to the rule. Rules 1
// and 2 are named by the root index; rules 3 and 4 write their own path
// patterns in the reader definitions, so Git-tree metadata alone admits them.
export const SOURCE_RULE_NEEDS_ROOT_INDEX: Readonly<Record<SourceRule, boolean>> = {
  'root-index': true,
  'pillar-index': true,
  'pillar-named-file': true,
  'baseline-spec-tree': false,
  'roster-tree': false,
};

export const ROOT_SUMMARY_HEADING = 'Key Architectural Facts';
export const PRECEDENCE_HEADING = 'Precedence Order When Layers Disagree';
export const PRECEDENCE_COLUMNS = ['#', 'Layer', 'Owns', 'Home'] as const;
export const STATED_COUNT_FACTS = ['catalog-count:Staffers', 'catalog-count:Butlers'] as const;
