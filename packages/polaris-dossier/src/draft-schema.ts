import { UNKNOWN_REASONS } from '@syzygy/cap1-core';
import {
  CONTAINMENT_KIND, DIAGRAM_KINDS, FIGURE_KINDS, HTML_FIGURE_KINDS, QUOTE_LEAD_IN, STATE_KIND, checkShape, choice, handle, list, object, one, ref, refs, text, type Schema, type SchemaError, type SchemaWithDefs,
} from '@syzygy/polaris-generation-core/live';
import { isRecord } from '@syzygy/support';
import { EXECUTION_SCOPES } from './execution-flags.js';
import { RELATION_TYPES, UNIT_TEXT_LIMIT } from './relation-witness.js';
import { PILLARS, PILLARS_FIELD } from './pillars.js';
import { CHART_KINDS, CHART_MEMBERS, chartFigureSchema, isChartKind } from './chart-draft.js';

/** The local-agent draft schema (REQ-polaris-generation-034; design "The local-agent draft schema").
 *
 * The provider pipeline's draft (title, introduction, sections, diagrams, deep dives, unresolved) with the design's three changes:
 * every claim cites `{path, startLine, endLine}` at the pinned revision instead of a source id; every claim block carries a label
 * (`inferred`, `unknown` with an RFC2-24 reason, or `non-normative`) and the citations its label requires; and four new top-level
 * parts, `understanding`, `discovery`, `clarifications` and `executions`. A claim resting on the agent's building or running of the
 * observed project is `inferred` with `basis: execution` and names the executions it rests on. There is no `observed` label anywhere:
 * an agent cannot label its own claim Observed, and Observed is reserved for a quotation Syzygy verifies.
 *
 * One schema is written per run, because it carries the run's pinned revision and its clarification-question limit; its version is
 * fixed here. The schema checks shape only. Unique identities, resolving references, quotations, paths and ranges at the pinned
 * revision, and the execution marking against the executions list are `check`'s, over the frozen revision. */

/** v2: an execution's `workingDirectory` is optional and it may state its `scope` (v1.1, N6). */
export const LOCAL_DRAFT_SCHEMA_VERSION_V2 = 'polaris-dossier-local-draft-v2';
/** v3: a section's or deep dive's `paragraphs` may also hold the rich elements of v1.3 (tables, callouts, steps, definitions, cards and
 * collapsible details; syzygy-mea.10.5). A v2 draft still checks: v3 only adds forms. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V3 = 'polaris-dossier-local-draft-v3';
/** v4 (dossier spec v1.5): an Inferred block may carry `judgement: true`, and only so marked may it cite nothing; a list element (steps,
 * definitions or cards) may name, in `repeatsDiagram`, a diagram of its section that it repeats; and the draft may divide its sections
 * into `poles`, naming in `whySection` the section that answers why the project exists. A v2 or v3 draft still checks, and in one every
 * Inferred block still cites, since only v4 has the mark. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V4 = 'polaris-dossier-local-draft-v4';
/** v5 (syzygy-3efd.18): a diagram names its page in `home` (a section, a deep dive or the overview) in place of `sectionId`, so a figure
 * can sit on a deep dive or on the first page a reader sees. Everything else is v4; a v4 or earlier draft still checks and renders as
 * before, with `sectionId`. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V5 = 'polaris-dossier-local-draft-v5';
/** v6 (REQ-polaris-generation-034 version 2.4, syzygy-3efd.56): a required `thesisBasis` says what the introduction, the dossier's thesis,
 * rests on. Everything else is v5; a v5 or earlier draft still checks and renders as before, and a `thesisBasis` in one is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V6 = 'polaris-dossier-local-draft-v6';
/** v7 (REQ-polaris-generation-034 version 2.5, syzygy-3efd.30): a diagram's `kind` may also be `sequence` (`participants` and `messages`)
 * or `swimlane` (`lanes` and `steps`), each in place of `nodes` and `edges`. Everything else is v6; a v6 or earlier draft still checks and
 * renders as before, and the new kinds and members in one are field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V7 = 'polaris-dossier-local-draft-v7';
/** v8 (REQ-polaris-generation-034 version 2.16, syzygy-3efd.50): a section may carry `subsections`, two to twelve, each a short title, a
 * one-sentence answer and its paragraphs. Everything else is v7; a v7 or earlier draft still checks and renders as before, and
 * `subsections` in one is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V8 = 'polaris-dossier-local-draft-v8';
/** v9 (REQ-polaris-generation-034 version 2.19, syzygy-3efd.28): every edge of a graph diagram carries `relation`, one of the eleven
 * relation types, and a graph node may carry `unit`, one of the six unit forms. Everything else is v8; a v8 or earlier draft still checks and
 * renders as before, and `relation` or `unit` in one is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V9 = 'polaris-dossier-local-draft-v9';
/** v10 (REQ-polaris-generation-034 version 2.20): one overview hero figure or a reasoned omission. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V10 = 'polaris-dossier-local-draft-v10';
/** v11 (REQ-polaris-generation-034 version 2.23, syzygy-3efd.31): a diagram's `kind` may also be `containment`, whose `groups` (groups
 * nested in groups) take the place of `nodes` and `edges`. Everything else is v10; a v10 or earlier draft still checks and renders as
 * before, and the kind and `groups` in one are field-version. No brief issues v11: the brief issues v13 (version 2.26 descends from v10),
 * and the brief that issues a schema with containment is brief v22 (version 2.33, schema v14), which carries `CONTAINMENT_PARAGRAPH`
 * (brief.ts). */
export const LOCAL_DRAFT_SCHEMA_VERSION_V11 = 'polaris-dossier-local-draft-v11';
/** v12 (REQ-polaris-generation-034 version 2.24, syzygy-3efd.37): a schema-v11 draft that carries one system `model` (elements and
 * relationships), each graph and containment diagram carrying a `view` that selects from it in place of `nodes` and `edges` or `groups`.
 * Everything else is v11; a v11 or earlier draft still checks and renders as before, and `model` or `view` in one is field-version. No brief
 * issues v12, for the reason v11 has none: brief v18, which version 2.24 states, descends from brief v17; brief v22 (version 2.33, schema v14) is
 * the brief that issues a schema with the model, and carries `MODEL_PARAGRAPH` (brief.ts). */
export const LOCAL_DRAFT_SCHEMA_VERSION_V12 = 'polaris-dossier-local-draft-v12';
/** v13 (REQ-polaris-generation-034 version 2.26, syzygy-5dhm.41): an Inferred block may carry `worthKnowing: true`, the worth-knowing mark,
 * and a Pole may say in `worthKnowingNone` why it holds no block so marked. Everything else is v10; a v10 or earlier draft still checks and
 * renders as before, and either member in one is field-version. v13 descends from v10, not from v11: a v13 draft has no containment and a
 * v11 draft no worth-knowing mark, and a v13 draft has no system model either (v12 descends from v11). */
export const LOCAL_DRAFT_SCHEMA_VERSION_V13 = 'polaris-dossier-local-draft-v13';
/** v14 (REQ-polaris-generation-034 version 2.33, syzygy-3efd.84): joins the two schemas that descend from v10. A schema-v12 draft (the
 * containment kind, the system model and its views) that may also carry every member a v13 draft may (the worth-knowing mark,
 * `worthKnowingNone` and `questionKinds`), and that carries one member more, the required `figurePlan`, read by check alone. Brief v22
 * issues it. A v13 or earlier draft still checks and renders as before, and `figurePlan` in one is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V14 = 'polaris-dossier-local-draft-v14';
/** v15 (REQ-polaris-generation-034 version 2.35, syzygy-3efd.38): a schema-v14 draft in every respect but two. A graph or containment
 * `view` may carry `base`, which starts its figure from the directory map or the unit map (derived-base.ts), and a cited relationship's
 * `from` or `to` may be a base end `{"map", "path"}`. Brief v23 issues it. A v14 or earlier draft still checks and renders as before, and in
 * a v12 or v14 draft either member is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V15 = 'polaris-dossier-local-draft-v15';
/** v16 (REQ-polaris-generation-034 version 2.40, syzygy-3efd.88): a schema-v15 draft in every respect but one. A section or a deep dive may
 * carry `walk`, one reading path through one graph figure drawn there, in numbered steps (walk.ts). Brief v24 issues it. A v15 or earlier
 * draft still checks and renders as before, and `walk` in one is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V16 = 'polaris-dossier-local-draft-v16';
/** v17 (REQ-polaris-generation-034 version 2.50, syzygy-3efd.39): a schema-v16 draft in every respect but one. A graph or containment
 * `view` may carry `level` and `scope`, the two together or neither: its level of abstraction and the element it is about (view-level.ts).
 * Brief v25 issues it. A v16 or earlier draft still checks and renders as before, and in a v12, v14, v15 or v16 draft either member is
 * field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V17 = 'polaris-dossier-local-draft-v17';
/** v18 (REQ-polaris-generation-034 version 2.54, syzygy-3efd.33): a schema-v17 draft in every respect but one. A code excerpt may carry
 * `highlights`, ranges of its lines, and `notes`, each tying one of its lines to a cited paragraph of its place (code-marks.ts). Brief v26
 * issues it. A v17 or earlier draft still checks and renders as before, and in a v3 to v17 draft either member is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V18 = 'polaris-dossier-local-draft-v18';
/** v19 (REQ-polaris-generation-034 version 2.59, syzygy-3efd.61): a schema-v18 draft in every respect but one. The figure form of `hero`
 * may carry `regions`, each tying one node the hero draws to the Pole whose pages explain it, by the Pole's label (hero-regions.ts). Brief
 * v27 issues it. A v18 or earlier draft still checks and renders as before, and in a v10 to v18 draft the member is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V19 = 'polaris-dossier-local-draft-v19';
/** v20 (REQ-polaris-generation-034 version 2.64, syzygy-3efd.62): a schema-v19 draft in every respect but one. A diagram's `kind` may also
 * be one of the four HTML figure kinds, `record` (`fields`), `stack` (`layers`), `timeline` (`events`) and `matrix` (`columns` and `rows`),
 * rendered as page text (html-figures.ts). Brief v28 issues it. A v19 or earlier draft still checks and renders as before, and in one each
 * such kind and member is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V20 = 'polaris-dossier-local-draft-v20';
/** v21 (REQ-polaris-generation-034 version 2.65, syzygy-3efd.51): a schema-v20 draft in every respect. It adds no member; it opts a draft
 * into reading depth, each part of a produced section rendering at the depth its place and its rendered markings give it (dossier-site.ts),
 * and its check record's reading ledger carries `depths` (reading-ledger.ts). Brief v29 issues it. A v20 or earlier draft still checks and
 * renders as before. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V21 = 'polaris-dossier-local-draft-v21';
/** v22 (REQ-polaris-generation-034 version 2.66, syzygy-3efd.54): a schema-v21 draft that may also carry `example`, its running example
 * (running-example.ts), and the presentation element `analogy` among a section's, deep dive's or subsection's `paragraphs` and a
 * collapsible section's `elements`. Brief v30 issues it. A v21 or earlier draft still checks and renders as before. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V22 = 'polaris-dossier-local-draft-v22';
/** v23 (REQ-polaris-generation-034 version 2.67, syzygy-3efd.63): a schema-v22 draft whose diagram may also be a `state` figure, with
 * `states` and `transitions` in place of a graph kind's members. Brief v31 issues it. A v22 or earlier draft still checks and renders as
 * before, and `lifecycle` and `state-machine` stay graph kinds in every schema. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V23 = 'polaris-dossier-local-draft-v23';
/** v24 (REQ-polaris-generation-034 version 2.74, syzygy-3efd.41): a schema-v23 draft whose diagrams each carry `question`, printed in the
 * figure's caption, and whose sections and deep dives each carry `pageType` and may carry `viewOmitted`, read by check alone against
 * page-view table `polaris-dossier-page-views-v1` (page-views.ts). Brief v32 issues it. A v23 or earlier draft still checks and renders as
 * before, and in one each of the three members is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V24 = 'polaris-dossier-local-draft-v24';
/** v25 (REQ-polaris-generation-034 version 2.76, syzygy-ea4w.8): a schema-v24 draft whose terminology items carry `term`, the term as a
 * reader writes it, and may carry `aliases`; the `id` stays a handle (glossary-terms.ts). Brief v33 issues it. A v24 or earlier draft
 * still checks and renders as before, and in one `term` and `aliases` are field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V25 = 'polaris-dossier-local-draft-v25';
/** v26 (REQ-polaris-generation-034 version 2.77, syzygy-3efd.42): a schema-v25 draft in every respect, with no member added, removed or
 * changed. It is read against page-view table `polaris-dossier-page-views-v2`, and its render carries the deployment view of rule
 * `deployment-view` version 1 (deployment-view.ts). Brief v34 issues it. A v25 or earlier draft still checks and renders as before. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V26 = 'polaris-dossier-local-draft-v26';
/** v27 (REQ-polaris-generation-034 version 2.78, syzygy-3efd.52): a schema-v26 draft whose terminology items may carry `introducedIn`, the
 * `id` of the block that introduces the term, read by check alone (term-order.ts). Brief v35 issues it. A v26 or earlier draft still
 * checks and renders as before, and in one `introducedIn` is field-version. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V27 = 'polaris-dossier-local-draft-v27';
/** v28 (REQ-polaris-generation-034 version 2.88): the operator draft accounts for the thirteen reader questions. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V28 = 'polaris-dossier-local-draft-v28';
/** v29 (REQ-polaris-generation-034 version 2.89): the overview architecture map and its declaration accounting. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V29 = 'polaris-dossier-local-draft-v29';
/** v30 (REQ-polaris-generation-034 version 2.92): provenance-bound quantitative figures. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V30 = 'polaris-dossier-local-draft-v30';
/** v31 (REQ-polaris-generation-034 version 2.102, syzygy-fnry.10): a schema-v30 draft with the required `subsystems` member, a card or a
 * `deferred-by-budget` entry for each subsystem of check's partition (subsystem-coverage.ts). Brief v39 and v40 issue it. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V31 = 'polaris-dossier-local-draft-v31';
/** v32 (REQ-polaris-generation-034 version 2.110, syzygy-5dhm.48): a schema-v31 draft whose citation object admits an optional `derivedRow`
 * naming a listed derived row (`_test-name-<n>`, `_marker-<n>`, `_release-<n>`, `_rationale-<n>`). Brief v41 issues it; v2..v31 and the
 * inventory schemas stay byte-identical without `derivedRow`. */
export const LOCAL_DRAFT_SCHEMA_VERSION_V32 = 'polaris-dossier-local-draft-v32';
export const LOCAL_DRAFT_SCHEMA_VERSION = LOCAL_DRAFT_SCHEMA_VERSION_V32;
export { CONTAINMENT_KIND, STATE_KIND };
/** Every draft schema version `check` reads. */
export const LOCAL_DRAFT_SCHEMA_VERSIONS = Object.freeze([LOCAL_DRAFT_SCHEMA_VERSION_V2, LOCAL_DRAFT_SCHEMA_VERSION_V3, LOCAL_DRAFT_SCHEMA_VERSION_V4, LOCAL_DRAFT_SCHEMA_VERSION_V5, LOCAL_DRAFT_SCHEMA_VERSION_V6, LOCAL_DRAFT_SCHEMA_VERSION_V7, LOCAL_DRAFT_SCHEMA_VERSION_V8, LOCAL_DRAFT_SCHEMA_VERSION_V9, LOCAL_DRAFT_SCHEMA_VERSION_V10, LOCAL_DRAFT_SCHEMA_VERSION_V11, LOCAL_DRAFT_SCHEMA_VERSION_V12, LOCAL_DRAFT_SCHEMA_VERSION_V13, LOCAL_DRAFT_SCHEMA_VERSION_V14, LOCAL_DRAFT_SCHEMA_VERSION_V15, LOCAL_DRAFT_SCHEMA_VERSION_V16, LOCAL_DRAFT_SCHEMA_VERSION_V17, LOCAL_DRAFT_SCHEMA_VERSION_V18, LOCAL_DRAFT_SCHEMA_VERSION_V19, LOCAL_DRAFT_SCHEMA_VERSION_V20, LOCAL_DRAFT_SCHEMA_VERSION_V21, LOCAL_DRAFT_SCHEMA_VERSION_V22, LOCAL_DRAFT_SCHEMA_VERSION_V23, LOCAL_DRAFT_SCHEMA_VERSION_V24, LOCAL_DRAFT_SCHEMA_VERSION_V25, LOCAL_DRAFT_SCHEMA_VERSION_V26, LOCAL_DRAFT_SCHEMA_VERSION_V27, LOCAL_DRAFT_SCHEMA_VERSION_V28, LOCAL_DRAFT_SCHEMA_VERSION_V29, LOCAL_DRAFT_SCHEMA_VERSION_V30, LOCAL_DRAFT_SCHEMA_VERSION_V31, LOCAL_DRAFT_SCHEMA_VERSION_V32] as const);
/** The versions the schemas before v11 and v13's name in `schemaVersion`: all but v11 and v12, which no brief issues (see their
 * constants). The v11, v12 and v14 schemas name every version; only v14's is published. */
const LEGACY_SCHEMA_VERSIONS = Object.freeze(LOCAL_DRAFT_SCHEMA_VERSIONS.filter((version) => version !== LOCAL_DRAFT_SCHEMA_VERSION_V30 && version !== LOCAL_DRAFT_SCHEMA_VERSION_V31 && version !== LOCAL_DRAFT_SCHEMA_VERSION_V32));
const NAMED_SCHEMA_VERSIONS: readonly string[] = Object.freeze(LEGACY_SCHEMA_VERSIONS.filter((version) => version !== LOCAL_DRAFT_SCHEMA_VERSION_V11
  && version !== LOCAL_DRAFT_SCHEMA_VERSION_V12));
/** Whether a draft's version has the v4 forms: v4 and every later version. */
export const hasV4Forms = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V4 || hasHomeForm(version);
/** Whether a draft's version names a diagram's page in `home`: v5 and every later version. */
export const hasHomeForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V5 || hasThesisBasisForm(version);
/** Whether a draft's version carries the required `thesisBasis`: v6 and every later version. */
export const hasThesisBasisForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V6 || hasFigureKindForm(version);
/** Whether a draft's version has the figure kinds `sequence` and `swimlane`: v7 and every later version. */
export const hasFigureKindForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V7 || hasSubsectionForm(version);
/** Whether a draft's version lets a section carry `subsections`: v8 (version 2.16) and every later version. */
export const hasSubsectionForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V8 || hasRelationForm(version);
/** Whether a draft's graph edges carry `relation` and its graph nodes may carry `unit`: v9 (version 2.19). */
export const hasRelationForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V9 || hasHeroForm(version);
/** Whether a draft carries the overview `hero`: v10 (version 2.20) and every later version. */
export const hasHeroForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V10 || hasContainmentForm(version) || hasWorthKnowingForm(version);
/** Whether a draft's version has the containment figure kind: v11 (version 2.23), and v12 and v14, whose containment is a view. v13 has
 * none. */
export const hasContainmentForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V11 || hasModelForm(version);
/** Whether a draft carries the system model and draws its graph and containment figures as views of it: v12 (version 2.24) and v14
 * (version 2.33). */
export const hasModelForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V12 || version === LOCAL_DRAFT_SCHEMA_VERSION_V14
  || hasBaseForm(version);
/** Whether a draft's views may carry `base` and its cited relationships base ends: v15 (version 2.35), and v16 (version 2.40, which reads
 * every rule naming schema v15 as naming v16 too). */
export const hasBaseForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V15 || hasWalkForm(version);
/** Whether a section or deep dive may carry `walk`: v16 (version 2.40), and v17 (version 2.50, which reads every rule naming schema v16 as
 * naming v17 too). */
export const hasWalkForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V16 || hasLevelForm(version);
/** Whether a graph or containment view may carry `level` and `scope`: v17 (version 2.50), and v18 (version 2.54, which reads every rule
 * naming schema v17 as naming v18 too). */
export const hasLevelForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V17 || hasExcerptMarkForm(version);
/** Whether a code excerpt may carry `highlights` and `notes`, and a verified one renders with numbered lines: v18 (version 2.54), and v19
 * (version 2.59, which reads every rule naming schema v18 as naming v19 too). */
export const hasExcerptMarkForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V18 || hasHeroRegionForm(version);
/** Whether the figure form of `hero` may carry `regions`: v19 (version 2.59). */
export const hasHeroRegionForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V19 || hasHtmlFigureForm(version);
/** Whether a draft's diagrams may be of the four HTML figure kinds: v20 (version 2.64), and v21 (version 2.65, which reads every rule
 * naming schema v20 as naming v21 too). */
export const hasHtmlFigureForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V20 || hasDepthForm(version);
/** Whether a draft takes reading depth: v21 (version 2.65), and v22 (version 2.66, which reads every rule naming schema v21 as naming v22
 * too). */
export const hasDepthForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V21 || hasExampleForm(version);
/** Whether a draft may carry `example` and analogies: v22 (version 2.66), and v23 (version 2.67, which reads every rule naming schema v22
 * as naming v23 too). */
export const hasExampleForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V22 || hasStateForm(version);
/** Whether a draft's diagrams may be state figures: v23 (version 2.67), and v24 (version 2.74, which reads every rule naming schema v23 as
 * naming v24 too) and v25 (version 2.76, a v24 draft in every other respect). */
export const hasStateForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V23 || hasPageViewForm(version);
/** Whether a draft's diagrams carry `question` and its pages `pageType` and `viewOmitted`: v24 (version 2.74), v25 (version 2.76) and v26
 * (version 2.77, which reads every rule naming schema v25 as naming v26 too, but table v2 for table v1). */
export const hasPageViewForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V24 || hasTermForm(version);
/** Whether a draft's terminology items carry `term` and may carry `aliases`: v25 (version 2.76), v26 (version 2.77) and v27 (version 2.78). */
export const hasTermForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V25 || hasDeploymentViewForm(version);
/** Whether a draft is read against page-view table v2 and its render carries the deployment view: v26 (version 2.77), and v27 (version
 * 2.78, a v26 draft in every other respect). */
export const hasDeploymentViewForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V26 || hasIntroductionForm(version);
/** Whether a draft's terminology items may carry `introducedIn`: v27 (version 2.78). */
export const hasPillarForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V28 || hasArchitectureMapForm(version);
export const hasArchitectureMapForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V29 || hasChartForm(version);
export const hasChartForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V30 || hasSubsystemForm(version);
export const hasSubsystemForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V31 || hasDerivedRowCitationForm(version);
export const hasDerivedRowCitationForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V32;
export const hasIntroductionForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V27 || hasPillarForm(version);
/** Whether a draft carries `figurePlan`, read by check alone: v14 (version 2.33), v15 (version 2.35), v16 (version 2.40) and v17 (version 2.50). */
export const hasFigurePlanForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V14 || hasBaseForm(version);
/** Whether a draft is of a known version that has no system model and is not v13, so `model` or a diagram's `view` in it is field-version
 * (version 2.24, "a draft of schema v11 or earlier"). v13 is not one: it reports either as v13 did before. */
export const precedesModel = (version: unknown): boolean => !hasModelForm(version) && !hasWorthKnowingForm(version)
  && LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version);
/** Whether a draft is of a known version before v11 that has no containment, so a containment kind or `groups` in it is field-version
 * (version 2.23). v13 is not one: it reports either as v13 did before. */
export const precedesContainment = (version: unknown): boolean => !hasContainmentForm(version) && !hasWorthKnowingForm(version)
  && LOCAL_DRAFT_SCHEMA_VERSIONS.some((known) => known === version);
/** Whether a draft's version has the worth-knowing mark, a Pole's `worthKnowingNone` and `questionKinds`: v13 (version 2.26) and v14
 * (version 2.33, which reads every rule naming schema v13 alone as naming v13 or v14). */
export const hasWorthKnowingForm = (version: unknown): boolean => version === LOCAL_DRAFT_SCHEMA_VERSION_V13 || version === LOCAL_DRAFT_SCHEMA_VERSION_V14
  || hasBaseForm(version);
/** The v14 draft's figure plan (version 2.33): the authoring session's working record, read by check alone (figure-plan.ts). */
export const FIGURE_PLAN_FIELD = 'figurePlan';
export const FIGURE_PLAN_DESCRIPTION = 'Required. Your figure plan, written before the prose: one entry for the overview, each section and each deep dive, its `home` written as a diagram\'s `home` is. An entry is {"home", "question", "kind", "figure"}, the one question a picture there answers better than text, the figure kind it needs and the diagram, homed there and of that kind, that answers it; or {"home", "omitted"}, why the place has no planned figure. The plan is never rendered or published; `syzygy dossier check` reads it.';
/** The worth-knowing mark (v13) on a claim block, and the member in which a v13 Pole says why it holds no block so marked. */
export const WORTH_KNOWING_FIELD = 'worthKnowing';
export const WORTH_KNOWING_NONE_FIELD = 'worthKnowingNone';
/** The most worth-knowing blocks the brief asks of one Pole; a ceiling, never a quota. */
export const WORTH_KNOWING_CEILING = 3;
/** The mark's description in the schema, and so what `draft.schema.json` tells the authoring session. */
export const WORTH_KNOWING_DESCRIPTION = 'Set true on a cited Inferred block, one of a section\'s own paragraphs, that states a fact about this project an engineer new to it would not guess from the kind of project it is. Such a block cites at least one source and is never a judgement. Syzygy renders the marked blocks of a page in one callout near its top.';
/** The description of a v13 Pole's `worthKnowingNone`. */
export const WORTH_KNOWING_NONE_DESCRIPTION = 'Optional. Why no block of this Pole\'s sections carries the worth-knowing mark: no fact you found in them meets the test. Syzygy renders that none was found and never renders this reason; the fidelity reviewer reads it.';

/** The six kinds of newcomer question (REQ-polaris-generation-034 version 2.32, syzygy-5dhm.135), in the comprehension key's order and
 * spelling: what the project is for, how its parts fit, how it works, why it is built this way, where to change something, and what it
 * does not do or how it fails. */
export const QUESTION_KINDS = Object.freeze(['purpose', 'structure', 'mechanism', 'rationale', 'change', 'limits'] as const);
export type QuestionKind = (typeof QUESTION_KINDS)[number];
/** The v13 draft's top-level declaration of which question kinds its blocks answer (version 2.32). Inert, like `inventoryOmissions`: it
 * is optional, never rendered, and nothing but check's advice reads it, so it adds no schema version. */
export const QUESTION_KINDS_FIELD = 'questionKinds';
/** At most this many declaration rows. */
export const QUESTION_KINDS_ROWS = 2000;
export const QUESTION_KINDS_DESCRIPTION = 'Optional. Each row names, in `blockId`, the `id` of one claim block labelled Inferred, and lists in `kinds` the kinds of newcomer question that block answers: `purpose` (what the project is for), `structure` (how its parts fit), `mechanism` (how it works), `rationale` (why it is built this way), `change` (where to change something) or `limits` (what it does not do and how it fails). `syzygy dossier check` advises, for the whole repository and each major top-level directory, the kinds no block answers. The rows are your own report: they are never rendered and claim nothing about the project.';

/** Choose the v10 form without interpreting unchecked input or accepting extra members. */
export function heroOf(doc: Readonly<Record<string, unknown>>): { readonly form: 'figure' | 'omitted'; readonly value: unknown } | undefined {
  const hero = doc['hero'];
  if (!hasHeroForm(doc['schemaVersion']) || !isRecord(hero) || Object.keys(hero).length !== 1) return undefined;
  if (Object.hasOwn(hero, 'figure')) return { form: 'figure', value: hero['figure'] };
  if (Object.hasOwn(hero, 'omitted')) return { form: 'omitted', value: hero['omitted'] };
  return undefined;
}
/** A hero identity can reach a finding, the fidelity packet and both render forms. */
export function hasWithheldHeroIdentity(doc: Readonly<Record<string, unknown>>, matched: (id: string) => boolean): boolean {
  const hero = heroOf(doc);
  const id = hero?.form === 'figure' ? hero.value : isRecord(hero?.value) ? hero.value['id'] : undefined;
  return typeof id === 'string' && matched(id);
}
/** The members only a v9 graph diagram's edges and nodes carry, each a field-version finding in an earlier draft (version 2.19). */
export const RELATION_FIELD = 'relation';
export const UNIT_FIELD = 'unit';
/** The bounds of a v8 section's `subsections` and of one subsection's `paragraphs`. */
export const SUBSECTION_BOUNDS = Object.freeze({ subsections: [2, 12] as const, paragraphs: [0, 30] as const });
export const SUBSECTIONS_FIELD = 'subsections';
/** The members each diagram kind takes (v7): a graph kind `nodes` and `edges`, a sequence `participants` and `messages`, a swimlane
 * `lanes` and `steps`; every other diagram member is shared. */
export const FIGURE_MEMBERS = Object.freeze(['nodes', 'edges', 'participants', 'messages', 'lanes', 'steps'] as const);
/** The containment kind's one member (v11, version 2.23). */
export const GROUPS_FIELD = 'groups';
/** A v12 graph or containment diagram's one member (version 2.24), and the draft's system model. */
export const VIEW_FIELD = 'view';
export const MODEL_FIELD = 'model';
/** The four HTML figure kinds' members (v20, version 2.64), in the order a `field-version` finding names them. */
export const HTML_FIGURE_MEMBERS = Object.freeze(['fields', 'layers', 'events', 'columns', 'rows'] as const);
export type HtmlFigureMember = typeof HTML_FIGURE_MEMBERS[number];
/** The state kind's members (v23, version 2.67), in the order a `field-version` finding names them. */
export const STATE_MEMBERS = Object.freeze(['states', 'transitions'] as const);
export type StateMember = typeof STATE_MEMBERS[number];
type ChartMember = typeof CHART_MEMBERS[number];
export type FigureMember = typeof FIGURE_MEMBERS[number] | typeof GROUPS_FIELD | typeof VIEW_FIELD | HtmlFigureMember | StateMember | ChartMember;
/** The members a diagram of a draft's version may carry by its kind: v11 adds `groups` to v7's six, v12 adds `view`, v20 the HTML kinds'
 * and v23 the state kind's. */
export const figureMembersOf = (version: unknown): readonly FigureMember[] => (hasChartForm(version) ? [...FIGURE_MEMBERS, GROUPS_FIELD, VIEW_FIELD, ...HTML_FIGURE_MEMBERS, ...STATE_MEMBERS, ...CHART_MEMBERS]
  : hasStateForm(version) ? [...FIGURE_MEMBERS, GROUPS_FIELD, VIEW_FIELD, ...HTML_FIGURE_MEMBERS, ...STATE_MEMBERS]
  : hasHtmlFigureForm(version) ? [...FIGURE_MEMBERS, GROUPS_FIELD, VIEW_FIELD, ...HTML_FIGURE_MEMBERS]
  : hasModelForm(version) ? [...FIGURE_MEMBERS, GROUPS_FIELD, VIEW_FIELD]
  : hasContainmentForm(version) ? [...FIGURE_MEMBERS, GROUPS_FIELD] : FIGURE_MEMBERS);
/** The members each HTML figure kind takes (version 2.64). */
export const HTML_KIND_MEMBERS: Readonly<Record<typeof HTML_FIGURE_KINDS[number], readonly HtmlFigureMember[]>> = Object.freeze({
  record: ['fields'], stack: ['layers'], timeline: ['events'], matrix: ['columns', 'rows'],
});
/** Whether a kind is one of the four HTML figure kinds, whatever the draft's version. */
export const isHtmlFigureKind = (kind: unknown): kind is typeof HTML_FIGURE_KINDS[number] => (HTML_FIGURE_KINDS as readonly unknown[]).includes(kind);
/** The bounds of the HTML figure kinds' lists (version 2.64): `cells` is each matrix row's. */
export const HTML_FIGURE_BOUNDS = Object.freeze({ fields: [1, 32] as const, layers: [2, 12] as const, events: [2, 30] as const, columns: [2, 5] as const,
  rows: [1, 20] as const, cells: [2, 5] as const });
/** The members only a v7 draft's diagram may carry, each a field-version finding in an earlier draft. */
export const V7_FIGURE_MEMBERS = Object.freeze(['participants', 'messages', 'lanes', 'steps'] as const);
/** The members a kind takes at a draft's version: `containment` is a kind only in v11, so in any other version it takes nothing known. */
export const membersOfKind = (kind: unknown, version?: unknown): readonly FigureMember[] | undefined => (hasChartForm(version) && isChartKind(kind) ? CHART_MEMBERS
  : hasStateForm(version) && kind === STATE_KIND ? STATE_MEMBERS
  : hasHtmlFigureForm(version) && isHtmlFigureKind(kind) ? HTML_KIND_MEMBERS[kind]
  : kind === 'sequence' ? ['participants', 'messages']
  : kind === 'swimlane' ? ['lanes', 'steps']
  // A v12 graph kind and a v12 containment take `view` alone (version 2.24).
  : hasModelForm(version) && (kind === CONTAINMENT_KIND || (DIAGRAM_KINDS as readonly unknown[]).includes(kind)) ? [VIEW_FIELD]
  : kind === CONTAINMENT_KIND && hasContainmentForm(version) ? [GROUPS_FIELD]
  : (DIAGRAM_KINDS as readonly unknown[]).includes(kind) ? ['nodes', 'edges'] : undefined);
/** The bounds of a v11 containment (version 2.23): one to five top-level groups, zero to eight children of a group, at most 40 groups in
 * all and at most three levels. `children` is recursive in the schema with no bound on depth, so depth and the total are check's. */
export const CONTAINMENT_BOUNDS = Object.freeze({ groups: [1, 5] as const, children: [0, 8] as const, total: 40, levels: 3 });
/** The nine element types of a v12 model (version 2.24). */
export const ELEMENT_TYPES = Object.freeze(['system', 'directory', 'package', 'module', 'service', 'job', 'store', 'external', 'person'] as const);
export type ElementType = typeof ELEMENT_TYPES[number];
export const ARCHITECTURE_ELEMENT_TYPES = Object.freeze(['daemon', 'worker', 'cache', 'database', 'queue', 'bus', 'ingress', 'egress'] as const);
export const SYSTEM_MAP_DECLARATIONS = 'systemMapDeclarations';
/** The type each unit kind stands for (version 2.24); `module`, `store` and `person` have none. */
export const UNIT_KIND_TYPES: Readonly<Record<string, ElementType>> = Object.freeze({
  'repository-root': 'system', 'top-level-directory': 'directory', 'package-manifest': 'package', 'dependency-name': 'external', 'workflow-job': 'job',
  'compose-service': 'service',
});
/** The bounds of a v12 model and its views (version 2.24): zero to 200 elements and zero to 400 relationships; a graph view one to 40
 * elements and one to 80 relationships; a containment view two to 40 elements. */
export const MODEL_BOUNDS = Object.freeze({ elements: [0, 200] as const, relationships: [0, 400] as const, graphElements: [1, 40] as const,
  graphRelationships: [1, 80] as const, containmentElements: [2, 40] as const });
/** A v16 section's or deep dive's `walk` (version 2.40): the member, and the description the schema document gives it; the document admits
 * any value there, every failure of its form being a `walk` finding (walk.ts). */
export const WALK_FIELD = 'walk';
/** The seven presentation element kinds a `paragraphs` list may hold beside claim blocks: check's presentation-element paths (check-derive.ts)
 * and the blocks a walk's step may not name (walk.ts) read this one set. */
export const PRESENTATION_ELEMENT_KINDS: ReadonlySet<string> = new Set(['table', 'callout', 'steps', 'definitions', 'cards', 'details', 'code', 'analogy']);
export const WALK_DESCRIPTION = 'Optional. One reading path through one graph figure drawn in this place: {"figure": <that diagram\'s id>, "steps": [{"element", "block"}, ...]}, two to twelve steps in reading order, each naming one element the figure draws (a base element as {"map", "path"}) and one of this place\'s paragraphs that cites its sources. Syzygy numbers each step\'s element, lists the steps beside the figure and highlights an element when its step is chosen; the walk states nothing itself.';
/** A v15 view's `base` (version 2.35): the member, the two maps it may name, and its bounds. */
export const BASE_FIELD = 'base';
export const BASE_MAPS = Object.freeze(['directories', 'units'] as const);
export type BaseMapName = typeof BASE_MAPS[number];
export const BASE_BOUNDS = Object.freeze({ hide: [1, 20] as const, hidePaths: [1, 40] as const, select: [1, 40] as const, group: [1, 5] as const,
  groupPaths: [1, 8] as const, names: [1, 40] as const, reason: [1, 200] as const, viewElements: [0, 40] as const, viewRelationships: [0, 80] as const, boxes: 40 });
/** The bounds of the v7 figure kinds' lists. */
export const FIGURE_BOUNDS: Readonly<Record<Exclude<FigureMember, 'nodes' | 'edges' | 'groups' | 'view' | HtmlFigureMember | ChartMember>, readonly [number, number]>> = Object.freeze({
  participants: [2, 5], messages: [1, 30], lanes: [2, 5], steps: [2, 20], states: [2, 12], transitions: [1, 30],
});
/** What a v6 draft's introduction rests on. */
export const THESIS_BASES = Object.freeze(['stated', 'code-reading', 'none'] as const);
export type ThesisBasis = typeof THESIS_BASES[number];
/** The fields only a v4 or later draft may carry, each a finding in an earlier version. */
export const V4_FIELDS = Object.freeze(['judgement', 'repeatsDiagram', 'poles', 'whySection'] as const);
/** The draft schema versions before v5. `inventoryOmissions` (syzygy-5dhm.28, dossier spec 2.12) is a field of v5 and every later
 * version; in one of these it is a field-version finding. */
export const PRE_V5_SCHEMA_VERSIONS: readonly string[] = Object.freeze([LOCAL_DRAFT_SCHEMA_VERSION_V2, LOCAL_DRAFT_SCHEMA_VERSION_V3, LOCAL_DRAFT_SCHEMA_VERSION_V4]);
/** The first draft schema version that has `inventoryOmissions`. */
export const INVENTORY_OMISSIONS_SINCE = 'polaris-dossier-local-draft-v5';
/** The author's justified-omission record: what the schema says of it, and so what `draft.schema.json` tells the authoring session. */
export const INVENTORY_OMISSIONS_DESCRIPTION = 'Optional. Each entry records that this draft leaves out, on purpose, one entry of the independent inventory that `syzygy dossier check` listed as uncovered: `entryId` is the identifier check gave, and `reason` says in your own words why a reader of this dossier does not need it. An entry named here is not listed as uncovered again. The record is never rendered and claims nothing about the project; the fidelity reviewer reads it and still decides whether the omission is justified.';
/** The pages a v5 diagram may name as its home. */
export const DIAGRAM_HOME_KINDS = Object.freeze(['section', 'deep-dive', 'overview'] as const);
/** The tones a callout takes; each renders with its visible name. */
export const CALLOUT_TONES = Object.freeze(['note', 'tip', 'caution', 'important'] as const);

/** Task routes (the index-and-task-routes change): `taskRoutes`, an optional member of a v5 or later draft, holds the reader tasks the dossier
 * answers by a route. A draft that carries the member carries this many routes, each of this many steps. */
export const TASK_ROUTE_MIN = 8;
export const TASK_ROUTE_MAX = 15;
export const TASK_ROUTE_STEP_MAX = 8;
/** The pages of the dossier a route step may send its reader to. */
export const TASK_ROUTE_SEE_KINDS = Object.freeze(['section', 'deep-dive'] as const);
export const TASK_ROUTE_FIELD = 'taskRoutes';

/** The understanding record's items, in REQ-polaris-generation-002's order. */
export const UNDERSTANDING_ITEMS = Object.freeze([
  'purpose', 'beneficiary', 'proposition', 'capabilities', 'components', 'choices',
  'tradeOffs', 'limits', 'terminology', 'contradictions', 'openQuestions',
] as const);

export const CLARIFICATION_ANSWER_KINDS = Object.freeze(['free-text', 'selected-interpretation', 'leave-unknown', 'defer'] as const);

/** The schema form, written once in `@syzygy/polaris-generation-core`'s closed-schema module (syzygy-bpyt.8.5). */
export type DraftSchema = Schema;

/** The schema and the named definitions its `$ref`s point at. */
export type DraftSchemaWithDefs = SchemaWithDefs;

const COMMIT_IDENTIFIER = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
function requirePinnedRevision(pinnedRevision: string): void {
  if (!COMMIT_IDENTIFIER.test(pinnedRevision)) throw new Error('draft-schema: the pinned revision is not a commit identifier');
}

/** A schema as the JSON Schema document a brief or packet carries; `$defs` follows the root when there are any. */
function schemaDocument(version: string, title: string, { root, defs }: DraftSchemaWithDefs): Record<string, unknown> {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `urn:syzygy:polaris-dossier:${version}`,
    title: `${title} (${version})`,
    ...root,
    ...(Object.keys(defs).length > 0 ? { $defs: defs } : {}),
  };
}

/** A repository path as `git ls-tree` names it: relative, no NUL. Whether it names a blob is `check`'s. */
const repoPath: DraftSchema = { type: 'string', minLength: 1, maxLength: 1024, pattern: '^[^/\\u0000][^\\u0000]*$' };
const line: DraftSchema = { type: 'integer', minimum: 1, maximum: 10_000_000 };
const citations = (minItems: number): DraftSchema => list(ref('citation'), minItems, 50);
const reason = ref('unknownReason');
/** A short presentation label: a caption, column, title, term, card label or summary. */
const presentationLabel: DraftSchema = { type: 'string', minLength: 1, maxLength: 120 };
/** A unit's directory name, dependency name, job key or service key (v9). */
const unitText: DraftSchema = { type: 'string', minLength: 1, maxLength: UNIT_TEXT_LIMIT };

/** The one form a quotation takes, stated in a brief and in its schema's `quotations` description alike. `check` and `inventory-check`
 * count only this form; quoted text without the lead-in is the agent's prose. */
const quotationForm = (field: string, holder: string): string => `Write each quotation in ${holder}'s \`${field}\` with the lead-in and straight double quotes, exactly: ${QUOTE_LEAD_IN} "Each command runs to completion before the next one starts." The ${holder.replace(/^an? /u, '')}'s \`quotations\` names, in order, the citation each such quotation is taken from. Quoted text without the lead-in is your prose, not a quotation: Syzygy does not verify it and never renders it as Observed.`;
export const QUOTATION_FORM = quotationForm('text', 'a block');
export const INVENTORY_QUOTATION_FORM = quotationForm('statement', 'an entry');

/** A session's identifier, as that session declares it (REQ-polaris-generation-035): the draft, the inventory and each verdict carry
 * their own, and Syzygy compares them, never trusting any as observed. */
export const SESSION_ID_PATTERN = '^[A-Za-z0-9][A-Za-z0-9._:-]*$';
const sessionId: DraftSchema = { type: 'string', minLength: 1, maxLength: 200, pattern: SESSION_ID_PATTERN };
/** The brief's sentence on `sessionId`, for the draft and the inventory alike. */
export const SESSION_ID_RULE = (subject: 'draft' | 'inventory'): string => `Put this session's own identifier in \`sessionId\` (letters, digits and \`._:-\`, starting with a letter or digit): the identifier your agent tool gives this session, or, where it shows none, one you choose now and keep for every revision. ${subject === 'draft' ? 'The inventory and review sessions declare theirs, and Syzygy refuses one that equals yours' : 'Syzygy refuses an inventory whose identifier equals the authoring session\'s'}; every identifier is a session's own declaration, labelled Inferred.`;

const quotationRefs = (description: string): DraftSchema => ({ ...refs(0, 20), description });
const repeatsDiagram: DraftSchema = { ...handle, description: 'The id of a diagram in this list\'s own section that the list repeats in words; the list then renders collapsed under it. Omit it when the list adds what the diagram does not show.' };
const packetSha256: DraftSchema = { type: 'string', minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' };

/** The thesis basis (v6): the description the schema gives `thesisBasis`. */
export const THESIS_BASIS_DESCRIPTION = 'What the introduction, the dossier\'s thesis, rests on: stated (a statement of the project\'s purpose by its maintainers, which the introduction cites), code-reading (no source you found states the purpose; the introduction says what the code does, quotes nothing and cites at least two entry points) or none (the introduction is an unknown or non-normative block).';

const THESIS_BASIS: DraftSchema = { type: 'string', minLength: 1, maxLength: 12, enum: THESIS_BASES, description: THESIS_BASIS_DESCRIPTION };

/** The judgement mark (v4): the block is the authoring session's own assessment of the project and asserts no fact about it. */
export const JUDGEMENT_DESCRIPTION = 'Set true only on an Inferred block that is your own assessment of the project, such as that a design is sound or a trade-off is worth making, and asserts no fact about its rules, behaviour, structure, status, history or decisions. Only a block so marked may cite nothing; a fact with no citation is Unknown, never a judgement. A cited block may carry the mark too.';
const judgement: DraftSchema = { type: 'boolean', description: JUDGEMENT_DESCRIPTION };
const worthKnowing: DraftSchema = { type: 'boolean', description: WORTH_KNOWING_DESCRIPTION };

/** The four claim forms. `quotations` lists, in order, the citation each `The project states: "…"` span in `text` is taken from. An
 * Inferred form's citations may be empty in the schema: whether it must cite (every version but v4, and in v4 any block without the
 * judgement mark) is `check`'s, which names the rule. */
function claimForms(extra: Record<string, DraftSchema>, optional: readonly string[], marked = true): DraftSchema {
  const quotations = quotationRefs(QUOTATION_FORM);
  // The worth-knowing mark (v13) is a member of the two Inferred forms alone; an earlier version's forms have none.
  const mark: Record<string, DraftSchema> = marked ? { [WORTH_KNOWING_FIELD]: worthKnowing } : {};
  const markOptional = marked ? [WORTH_KNOWING_FIELD] : [];
  return { oneOf: [
    object({ id: handle, label: one('inferred'), basis: one('source'), text, citations: citations(0), quotations, judgement, ...mark, ...extra }, ['judgement', ...markOptional, ...optional]),
    object({ id: handle, label: one('inferred'), basis: one('execution'), executionIds: refs(1, 20), text, citations: citations(0), quotations, judgement, ...mark, ...extra }, ['judgement', ...markOptional, ...optional]),
    object({ id: handle, label: one('unknown'), reason, text, citations: citations(0), ...extra }, optional),
    object({ id: handle, label: one('non-normative'), text, ...extra }, optional),
  ] };
}
// One level of nesting, as in the provider draft: the parent summarizes its children.
const disposition: DraftSchema = { oneOf: [
  object({ kind: one('produced'), assetIds: refs(1, 50) }),
  object({ kind: one('omitted'), reason: text, citations: citations(0) }),
  object({ kind: one('unresolved'), reason: text, citations: citations(0) }),
] };
const epistemic = choice(['inferred', 'unknown']);
const understandingItem: DraftSchema = { oneOf: [
  object({ id: handle, label: one('inferred'), statement: text, scope: text, citations: citations(1) }),
  object({ id: handle, label: one('unknown'), reason, statement: text, scope: text, citations: citations(0) }),
] };
const pathReason = object({ path: repoPath, reason: text });

/** A base path (version 2.35): `.`, a top-level directory's path, a manifest file's path, or that path and `#<k>`. Whether it names an
 * element of the map is check's (derived-base.ts). */
const basePath: DraftSchema = { type: 'string', minLength: 1, maxLength: 1024 };
/** A `reason` or `restReason`: one to 200 characters of the draft's own words, at least one of them not white space. */
const baseReason: DraftSchema = { type: 'string', minLength: BASE_BOUNDS.reason[0], maxLength: BASE_BOUNDS.reason[1], pattern: '\\S' };
/** A v15 view's `base` (version 2.35), every member but `map` optional; which members may stand together is check's (derived-base.ts). A
 * display name is a node's claim, its `path` naming the one base element it names. */
export const BASE_SCHEMA: DraftSchema = object({
  map: choice(BASE_MAPS),
  hide: list(object({ paths: list(basePath, ...BASE_BOUNDS.hidePaths), reason: baseReason }), ...BASE_BOUNDS.hide),
  select: list(basePath, ...BASE_BOUNDS.select),
  restReason: baseReason,
  group: list(object({ element: handle, paths: list(basePath, ...BASE_BOUNDS.groupPaths) }), ...BASE_BOUNDS.group),
  names: list(object({ path: basePath, label: text, epistemic: choice(['inferred', 'unknown']), citations: list(ref('citation'), 1, 50) }), ...BASE_BOUNDS.names),
}, ['hide', 'select', 'restReason', 'group', 'names']);
/** A cited relationship's base end (version 2.35): a map and the path of the one base element it names. */
export const BASE_END_SCHEMA: DraftSchema = object({ map: choice(BASE_MAPS), path: basePath });

/** Shared definitions, written once in the document and reached by `$ref`. `marked` says whether the claim forms take the worth-knowing
 * mark (v13) or have no such member (v10 and earlier). */
const defsOf = (marked: boolean): Readonly<Record<string, DraftSchema>> => Object.freeze({
  citation: object({ id: handle, path: repoPath, startLine: line, endLine: line }),
  unknownReason: choice(UNKNOWN_REASONS),
  paragraph: claimForms({}, [], marked),
  block: claimForms({ children: list(ref('paragraph'), 0, 12) }, [], marked),
  // v1.3 rich elements. Their labels (caption, columns, title, term, label, summary) are presentation, never a claim or a quotation;
  // every text-bearing cell or item is a claim form, checked, reviewed and rendered as a block is.
  table: object({ kind: one('table'), id: handle, caption: presentationLabel, columns: list(presentationLabel, 1, 8), rowHeaders: { type: 'boolean' },
    rows: list(object({ id: handle, cells: list({ oneOf: [ref('paragraph'), object({ kind: one('empty') })] }, 1, 8) }), 1, 40) }),
  callout: object({ kind: one('callout'), id: handle, tone: choice(CALLOUT_TONES), title: presentationLabel, children: list(ref('block'), 1, 12) }),
  // A list may name, in `repeatsDiagram` (v4), a diagram of its own section that it repeats: it renders collapsed under it.
  steps: object({ kind: one('steps'), id: handle, items: list(ref('paragraph'), 2, 20), repeatsDiagram }, ['repeatsDiagram']),
  definitions: object({ kind: one('definitions'), id: handle, entries: list(object({ term: presentationLabel, definition: ref('paragraph') }), 1, 40), repeatsDiagram }, ['repeatsDiagram']),
  cards: object({ kind: one('cards'), id: handle, items: list(object({ label: presentationLabel, body: ref('paragraph') }), 2, 6), repeatsDiagram }, ['repeatsDiagram']),
  details: object({ kind: one('details'), id: handle, summary: presentationLabel, elements: list(ref('detailContent'), 1, 30) }),
  // A code excerpt names one citation of 1 to 60 lines; Syzygy renders the lines from its own read, never from the draft. `language` is
  // a presentation hint (v1.3 note 5): where it is absent the renderer derives one from the path.
  code: object({ kind: one('code'), id: handle, language: presentationLabel, citation: ref('citation') }, ['language']),
  detailContent: { oneOf: [ref('block'), ref('table'), ref('callout'), ref('steps'), ref('definitions'), ref('cards'), ref('code')] },
  content: { oneOf: [ref('block'), ref('table'), ref('callout'), ref('steps'), ref('definitions'), ref('cards'), ref('code'), ref('details')] },
  disposition,
  understandingItem,
  pathReason,
  // A route step (the index-and-task-routes change) is the cited Inferred claim form and nothing else: it names the file and lines to read or change, so a
  // step that cites nothing has no form here. `see` names the section or deep dive that explains the step; like a diagram's home, its
  // key is `target`, never `id`.
  routeStep: object({ id: handle, label: one('inferred'), basis: one('source'), text, citations: citations(1), quotations: quotationRefs(QUOTATION_FORM),
    see: object({ kind: choice(TASK_ROUTE_SEE_KINDS), target: handle }) }, ['see']),
  taskRoute: object({ id: handle, task: presentationLabel, steps: list(ref('routeStep'), 1, TASK_ROUTE_STEP_MAX) }),
  // A subsection (v8, version 2.16): a short title naming the question it answers, its answer in a paragraph form (whether that answer is
  // Inferred or Unknown and one sentence is `check`'s `subsection-answer` rule, which names it), and zero to thirty paragraphs.
  subsection: object({ id: handle, title: presentationLabel, answer: ref('paragraph'), paragraphs: list(ref('content'), ...SUBSECTION_BOUNDS.paragraphs) }),
  // A unit (v9, version 2.19): the one unit of the pinned repository a graph node stands for, by the keys the derived facts carry. A
  // directory name, name, job key or service key is 1 to 256 code units; the schema bounds code points, and `check` adds the code-unit bound.
  unit: { oneOf: [
    object({ kind: one('repository-root') }),
    object({ kind: one('top-level-directory'), path: unitText }),
    object({ kind: one('package-manifest'), path: repoPath }),
    object({ kind: one('dependency-name'), name: unitText }),
    object({ kind: one('workflow-job'), path: repoPath, job: unitText }),
    object({ kind: one('compose-service'), path: repoPath, service: unitText }),
  ] },
});
const DEFS = defsOf(true);
const DEFS_UNMARKED = defsOf(false);
/** v11's definitions: v10's and the recursive containment group (version 2.23), which no other version's document carries, so their bytes
 * stay as they were. A group is a node's claim, with the groups drawn inside it. */
const DEFS_CONTAINMENT: Readonly<Record<string, DraftSchema>> = Object.freeze({
  ...DEFS_UNMARKED,
  group: object({ id: handle, label: text, epistemic, citations: citations(1), children: list(ref('group'), ...CONTAINMENT_BOUNDS.children), unit: ref('unit') }, ['unit']),
});

export interface DraftSchemaParameters {
  /** The run's pinned revision; the draft must name it. */
  readonly pinnedRevision: string;
  /** The declared clarification-question limit. */
  readonly maxQuestions: number;
  /** Require the hero of the v10 authoring schema. Historical schemas omit it. */
  readonly hero?: 'required';
}

/** The draft schema. `diagramForm` says how a diagram names its page: `home` (schema v5 and later, what the brief publishes) or
 * `sectionId` (schema v4 and earlier, which `check` applies to such a draft so that its findings stay byte for byte those of the version
 * before). `thesisBasis` says whether the draft carries its required `thesisBasis` (schema v6 and later) or has no such member (schema
 * v5 and earlier, whose findings stay those of the version before). `figureKinds` says whether a diagram may be a `sequence` or `swimlane`
 * with its own members (schema v7 and later; REQ-polaris-generation-034 version 2.5) or is a graph of `nodes` and `edges` only (schema v6
 * and earlier); `unnamed` is the form `check` reads a diagram naming no kind against. `subsections` says whether a section may carry
 * `subsections` (schema v8 and later; version 2.16) or has no such member (schema v7 and earlier). `relations` says whether a graph edge
 * carries its required `relation` and a graph node may carry `unit` (schema v9 and later; version 2.19) or neither (schema
 * v8 and earlier). `worthKnowing` says whether a claim block may carry the worth-knowing mark and a Pole `worthKnowingNone` (schema v13,
 * what the brief publishes; version 2.26) or neither member exists (schema v10 and earlier). `containment` says whether a diagram may also be a
 * `containment` of `groups` (schema v11; version 2.23), whose definitions then hold the recursive `group`; it is never taken with
 * `worthKnowing`. */
export function localDraftSchema(parameters: DraftSchemaParameters, diagramForm: 'home' | 'sectionId' = 'home', thesisBasis: 'required' | 'absent' = 'required',
  figureKinds: 'taken' | 'absent' | 'unnamed' = 'taken', subsections: 'taken' | 'absent' = 'taken', relations: 'taken' | 'absent' = 'taken',
  worthKnowing: 'taken' | 'absent' = 'taken', containment: 'taken' | 'absent' = 'absent', model: 'taken' | 'absent' = 'absent'): DraftSchemaWithDefs {
  // Only v14 has both, and its containment is a view of the model (version 2.33).
  if (containment === 'taken' && worthKnowing === 'taken' && model !== 'taken') throw new Error('draft-schema: no schema has containment groups and the worth-knowing mark');
  if (model === 'taken' && containment !== 'taken') throw new Error('draft-schema: the system model is a schema-v11 draft\'s');
  requirePinnedRevision(parameters.pinnedRevision);
  if (!Number.isSafeInteger(parameters.maxQuestions) || parameters.maxQuestions < 0) throw new Error('draft-schema: the question limit is not a nonnegative integer');
  const graph = (kind: Schema): Record<string, Schema> => ({
    // One of the two, by version: `sectionId` up to v4, `home` from v5 (the draft's structure also reports a home in the wrong form, and
    // names the version). A home names a section or a deep dive in `target`, or is the overview and names none. Not `id`: every `id` in
    // a draft is an identity of its own.
    id: handle, title: text,
    ...(diagramForm === 'home' ? { home: object({ kind: choice(DIAGRAM_HOME_KINDS), target: handle }, ['target']) } : { sectionId: handle }),
    kind, relationship: text,
    // v9 (version 2.19): a graph edge carries `relation`, one of the eleven relation types, and a graph node may carry `unit`.
    nodes: list(relations === 'taken'
      ? object({ id: handle, label: text, epistemic, citations: citations(1), unit: ref('unit') }, ['unit'])
      : object({ id: handle, label: text, epistemic, citations: citations(1) }), 1, 40),
    edges: list(relations === 'taken'
      ? object({ id: handle, from: handle, to: handle, relation: choice(RELATION_TYPES), label: text, epistemic, citations: citations(1) })
      : object({ id: handle, from: handle, to: handle, label: text, epistemic, citations: citations(1) }), 1, 80),
    disposition: ref('disposition'),
  });
  // v7 (version 2.5): one form per kind, each naming its kind, so a graph diagram's faults are reported against the graph form exactly as
  // in v6 and a figure kind's against its own. A figure kind shares every member but `nodes` and `edges`, which its own members replace.
  const figure = (kind: 'sequence' | 'swimlane'): Schema => {
    const { nodes: _nodes, edges: _edges, disposition, ...shared } = graph(one(kind));
    const element = { id: handle, label: text, epistemic, citations: citations(1) };
    const own: Record<string, Schema> = kind === 'sequence'
      ? { participants: list(object(element), ...FIGURE_BOUNDS.participants), messages: list(object({ id: handle, from: handle, to: handle, label: text, epistemic, citations: citations(1) }), ...FIGURE_BOUNDS.messages) }
      : { lanes: list(object(element), ...FIGURE_BOUNDS.lanes), steps: list(object({ id: handle, lane: handle, label: text, epistemic, citations: citations(1) }), ...FIGURE_BOUNDS.steps) };
    return object({ ...shared, ...own, disposition: disposition! });
  };
  // v11 (version 2.23): a containment shares every member but `nodes` and `edges`, which its `groups` replace.
  const contained = (): Schema => {
    const { nodes: _nodes, edges: _edges, disposition, ...shared } = graph(one(CONTAINMENT_KIND));
    // v12 (version 2.24): a containment's `view` lists two to 40 elements of the model and no relationship.
    return object({ ...shared, ...(model === 'taken' ? { [VIEW_FIELD]: object({ elements: list(handle, ...MODEL_BOUNDS.containmentElements) }) }
      : { [GROUPS_FIELD]: list(ref('group'), ...CONTAINMENT_BOUNDS.groups) }), disposition: disposition! });
  };
  // v12 (version 2.24): a graph kind's `view` lists one to 40 elements and one to 80 relationships of the model.
  const viewed = (kind: Schema): Schema => {
    const { nodes: _nodes, edges: _edges, disposition, ...shared } = graph(kind);
    return object({ ...shared, [VIEW_FIELD]: object({ elements: list(handle, ...MODEL_BOUNDS.graphElements), relationships: list(handle, ...MODEL_BOUNDS.graphRelationships) }),
      disposition: disposition! });
  };
  // 'unnamed' is never published: `check` reads a v7 diagram that names none of the eight kinds against it, the v6 graph form with
  // every v7 kind permitted, so that diagram's faults are each reported as v6 reports them (version 2.5).
  const diagram: Schema = figureKinds === 'absent' ? object(graph(choice(DIAGRAM_KINDS)))
    : figureKinds === 'unnamed' ? object(graph(choice([...DIAGRAM_KINDS, ...FIGURE_KINDS])))
    : { oneOf: [...DIAGRAM_KINDS.map((kind) => (model === 'taken' ? viewed(one(kind)) : object(graph(one(kind))))), figure('sequence'), figure('swimlane'),
      ...(containment === 'taken' ? [contained()] : [])] };
  return { defs: worthKnowing === 'taken' ? DEFS : containment === 'taken' ? DEFS_CONTAINMENT : DEFS_UNMARKED, root: object({
    schemaVersion: choice(containment === 'taken' ? LEGACY_SCHEMA_VERSIONS : NAMED_SCHEMA_VERSIONS),
    pinnedRevision: one(parameters.pinnedRevision),
    sessionId,
    title: text,
    introduction: ref('paragraph'),
    ...(parameters.hero === 'required' ? { hero: { oneOf: [object({ figure: handle }), object({ omitted: ref('paragraph') })] } } : {}),
    understanding: object(Object.fromEntries(UNDERSTANDING_ITEMS.map((item) => [item, list(ref('understandingItem'), 1, 100)]))),
    // A v8 section may carry `subsections` (version 2.16); in an earlier draft the member is a field-version finding (check-derive).
    sections: list(subsections === 'taken'
      ? object({ id: handle, title: text, paragraphs: list(ref('content'), 1, 30), [SUBSECTIONS_FIELD]: list(ref('subsection'), ...SUBSECTION_BOUNDS.subsections), disposition: ref('disposition') }, [SUBSECTIONS_FIELD])
      : object({ id: handle, title: text, paragraphs: list(ref('content'), 1, 30), disposition: ref('disposition') }), 1, 30),
    diagrams: list(diagram, 0, 20),
    // v12 (version 2.24): the one system model. An element is a node's claim with a type, at most one parent and any unit; a relationship
    // is cited (a v9 edge's members) or derived (no label, marking or citation: Syzygy states it).
    ...(model === 'taken' ? { [MODEL_FIELD]: object({
      elements: list(object({ id: handle, label: text, type: choice(ELEMENT_TYPES), epistemic, citations: citations(1), parent: handle, unit: ref('unit') }, ['parent', 'unit']),
        ...MODEL_BOUNDS.elements),
      relationships: list({ oneOf: [
        object({ id: handle, from: handle, to: handle, relation: choice(RELATION_TYPES), label: text, epistemic, citations: citations(1) }),
        object({ id: handle, from: handle, to: handle, relation: choice(RELATION_TYPES), basis: one('derived') }),
      ] }, ...MODEL_BOUNDS.relationships),
    }) } : {}),
    deepDives: list(object({ id: handle, title: text, sectionId: handle, paragraphs: list(ref('content'), 1, 30), disposition: ref('disposition') }), 0, 30),
    unresolved: list(object({ id: handle, question: text, reason: text, citations: citations(0) }), 0, 100),
    discovery: object({
      inspected: list(repoPath, 0, 10_000),
      selected: list(ref('pathReason'), 0, 5_000),
      excluded: list(ref('pathReason'), 0, 5_000),
      // REQ-polaris-generation-036 names material the agent "could not resolve" beside what it excluded or deferred.
      unresolved: list(ref('pathReason'), 0, 5_000),
      deferred: list(ref('pathReason'), 0, 5_000),
      stoppingReason: text,
    }),
    clarifications: list(object({
      id: handle, question: text, evidence: citations(0), consequence: text, options: list(text, 0, 10),
      answer: text, answerKind: choice(CLARIFICATION_ANSWER_KINDS), attribution: one('operator'),
    }), 0, parameters.maxQuestions),
    // REQ-polaris-generation-033 (v1.1, N6): a command is admitted whether or not it carries its working directory and scope; where
    // execution was permitted, Syzygy flags one without them or outside the clone or scope (execution-flags.ts), and refuses nothing.
    executions: list(object({ id: handle, command: text, workingDirectory: text, scope: choice(EXECUTION_SCOPES), purpose: text }, ['workingDirectory', 'scope']), 0, 500),
    // Poles (v4, dossier spec v1.5): page boundaries that carry no claim, each a short label and its sections. The run's Pole limit, an
    // empty Pole and a section in no Pole or two are repair findings with their own wording, so the schema bounds only the shape.
    // A v13 Pole may say in `worthKnowingNone` why none of its blocks carries the worth-knowing mark (version 2.26).
    poles: list(worthKnowing === 'taken'
      ? object({ label: presentationLabel, sections: refs(0, 30), [WORTH_KNOWING_NONE_FIELD]: { ...text, description: WORTH_KNOWING_NONE_DESCRIPTION } }, [WORTH_KNOWING_NONE_FIELD])
      : object({ label: presentationLabel, sections: refs(0, 30) }), 1, 30),
    whySection: handle,
    ...(thesisBasis === 'required' ? { thesisBasis: THESIS_BASIS } : {}),
    // The justified-omission record (dossier spec 2.12): identifiers of inventory entries and the author's reasons, never a claim. Not
    // `id`: an `entryId` names an identity of the inventory, not one of this draft.
    inventoryOmissions: { ...list(object({ entryId: handle, reason: text }), 0, 2000), description: INVENTORY_OMISSIONS_DESCRIPTION },
    // Task routes (the index-and-task-routes change): reader tasks, each a short label phrased as the reader's task and a route of cited steps. In a draft
    // before v5 the member is a field-version finding (check-derive's structure).
    [TASK_ROUTE_FIELD]: list(ref('taskRoute'), TASK_ROUTE_MIN, TASK_ROUTE_MAX),
    // The question-kind declarations (version 2.32): a v13 member, inert; in an earlier draft a field-version finding (check-derive).
    ...(worthKnowing === 'taken' ? { [QUESTION_KINDS_FIELD]: { ...list(object({ blockId: handle, kinds: { ...list(choice(QUESTION_KINDS), 1, QUESTION_KINDS.length), uniqueItems: true } }), 0, QUESTION_KINDS_ROWS), description: QUESTION_KINDS_DESCRIPTION } } : {}),
  }, ['poles', 'whySection', 'inventoryOmissions', TASK_ROUTE_FIELD, QUESTION_KINDS_FIELD]) };
}

/** The schema check reads a v14 draft against: v12's members with v13's (version 2.33). It has no `figurePlan`: check reads the draft
 * without it (figure-plan.ts), so the generic check reports nothing at or below that path. */
export const issuedDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => localDraftSchema({ ...parameters, hero: 'required' }, 'home', 'required',
  'taken', 'taken', 'taken', 'taken', 'taken', 'taken');

/** The schema as the JSON Schema document written to `draft.schema.json`. The internal form already uses JSON Schema's keywords. The v14
 * document admits any value at `figurePlan`, every failure of the plan's form being a figure-plan finding (version 2.33). */
export function draftSchemaDocument(
  parameters: DraftSchemaParameters,
  version: typeof LOCAL_DRAFT_SCHEMA_VERSION_V27 | typeof LOCAL_DRAFT_SCHEMA_VERSION_V28 | typeof LOCAL_DRAFT_SCHEMA_VERSION_V29 | typeof LOCAL_DRAFT_SCHEMA_VERSION_V30 | typeof LOCAL_DRAFT_SCHEMA_VERSION_V31 | typeof LOCAL_DRAFT_SCHEMA_VERSION_V32 = LOCAL_DRAFT_SCHEMA_VERSION,
): Record<string, unknown> {
  const { root, defs } = issuedDraftSchema(parameters);
  const object = root as ObjectSchema;
  const planned = { ...object, properties: { ...object.properties, [FIGURE_PLAN_FIELD]: { description: FIGURE_PLAN_DESCRIPTION },
    diagrams: withLevels(withBaseViews(object.properties['diagrams'] as ArraySchema)), [MODEL_FIELD]: withBaseEnds(object.properties[MODEL_FIELD] as ObjectSchema),
    sections: withWalk(object.properties['sections'] as ArraySchema), deepDives: withWalk(object.properties['deepDives'] as ArraySchema) } } as unknown as DraftSchema;
  const html = { ...(planned as ObjectSchema), properties: { ...(planned as ObjectSchema).properties,
    diagrams: withHtmlKinds((planned as ObjectSchema).properties['diagrams'] as ArraySchema) } } as unknown as DraftSchema;
  const previous = withIntroductions(withTerms(withPageViews(withStateKind(withExample({ root: withHeroRegions(html), defs: withExcerptMarks(defs) }, true)), true), true), true);
  const { root: v27, defs: definitions } = previous;
  const top = v27 as ObjectSchema;
  const schema = version === LOCAL_DRAFT_SCHEMA_VERSION_V27
    ? { root: { ...top, properties: { ...top.properties, schemaVersion: choice(LOCAL_DRAFT_SCHEMA_VERSIONS.filter((known) => !hasPillarForm(known))) } } as unknown as DraftSchema, defs: definitions }
    : withPillars({ root: { ...top, properties: { ...top.properties, schemaVersion: one(version) } }, defs: definitions }, true);
  const architecture = hasArchitectureMapForm(version) ? withArchitectureMap(schema) : schema;
  const charted = hasChartForm(version) ? withCharts(architecture, true) : architecture;
  const subsystems = hasSubsystemForm(version) ? withSubsystems(charted, true) : charted;
  return schemaDocument(version, 'Polaris dossier local-agent draft', hasDerivedRowCitationForm(version) ? withDerivedRowCitation(subsystems, true) : subsystems);
}

/** The schema check reads a v20 draft against (version 2.64): the v14 to v19 check schema with the four HTML figure kinds. */
export const htmlKindsDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => {
  const { root, defs } = issuedDraftSchema(parameters);
  const top = root as ObjectSchema;
  return { defs, root: { ...top, properties: { ...top.properties, diagrams: withHtmlKinds(top.properties['diagrams'] as ArraySchema) } } as unknown as DraftSchema };
};

/** The v22 running example (version 2.66, running-example.ts). */
export const EXAMPLE_FIELD = 'example';
export const ANALOGY_KIND = 'analogy';
/** A title is a short label; 2 to 12 steps; 1 to 20 pass-by entries, each reason as a base `reason` is: 1 to 200 characters, one not white space. */
export const EXAMPLE_BOUNDS = Object.freeze({ steps: [2, 12] as const, passesBy: [1, 20] as const });
export const EXAMPLE_DESCRIPTION = 'Optional. The one running example the dossier follows: `title`, a short label naming the case it follows; `steps`, 2 to 12 '
  + 'identities in reading order, each a cited Inferred paragraph of a section or a subsection that tells one step, the first its premise; and, '
  + 'optional, `passesBy`, 1 to 20 entries `{"sectionId", "reason"}`, each naming a section whose page the example does not pass through and why.';
export const EXAMPLE_SCHEMA: DraftSchema = object({
  title: presentationLabel,
  steps: list(handle, ...EXAMPLE_BOUNDS.steps),
  passesBy: list(object({ sectionId: handle, reason: baseReason }), ...EXAMPLE_BOUNDS.passesBy),
}, ['passesBy']);
/** An analogy (version 2.66): a likeness and a limit, each one claim block in any paragraph form, so that the label rules are the `analogy`
 * finding's alone (running-example.ts). */
export const ANALOGY_SCHEMA: DraftSchema = object({ kind: one(ANALOGY_KIND), id: handle, likeness: ref('paragraph'), limit: ref('paragraph') });

/** A v22 schema (version 2.66): `example` at the root, optional, and the analogy among the content a section's, deep dive's or
 * subsection's `paragraphs` and a collapsible section's `elements` hold. */
function withExample({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const arms = (name: string): readonly DraftSchema[] => (defs[name] as { readonly oneOf: readonly DraftSchema[] }).oneOf;
  return {
    root: { ...top, properties: { ...top.properties, [EXAMPLE_FIELD]: described ? { ...EXAMPLE_SCHEMA, description: EXAMPLE_DESCRIPTION } : EXAMPLE_SCHEMA } } as unknown as DraftSchema,
    defs: { ...defs, [ANALOGY_KIND]: ANALOGY_SCHEMA, content: { oneOf: [...arms('content'), ref(ANALOGY_KIND)] }, detailContent: { oneOf: [...arms('detailContent'), ref(ANALOGY_KIND)] } },
  };
}

/** The schema check reads a v22 draft against (version 2.66): the v20 and v21 check schema with the running example and the analogy. */
export const exampleDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withExample(htmlKindsDraftSchema(parameters));

/** The schema check reads a v23 draft against (version 2.67): the v22 check schema with the state kind. */
export const stateDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withStateKind(exampleDraftSchema(parameters));

/** The v24 members (version 2.74): a diagram's `question` and a section's or deep dive's `pageType` and `viewOmitted` (page-views.ts). */
export const QUESTION_FIELD = 'question';
export const PAGE_TYPE_FIELD = 'pageType';
export const VIEW_OMITTED_FIELD = 'viewOmitted';
export const QUESTION_DESCRIPTION = 'Required. The one question the figure answers, as a reader would ask it: 1 to 300 code points, not white space alone. '
  + 'Syzygy prints it in the figure\'s caption, under its title.';
export const PAGE_TYPE_DESCRIPTION = 'Required. The type of page this is, from page-view table polaris-dossier-page-views-v2: building-blocks, runtime, '
  + 'deployment, workflow, alternatives or narrative. Read by check alone and never published.';
export const VIEW_OMITTED_DESCRIPTION = 'Optional. Why this page draws no figure of the view its type owes: 1 to 300 code points, not white space alone. '
  + 'Read by check alone and never published.';
/** Any string: the bounds and the table are the `figure-question` and `page-view` findings' (page-views.ts), so the schema check reports a
 * member that is not a string and nothing else. */
const anyString: DraftSchema = { type: 'string', minLength: 0, maxLength: Number.MAX_SAFE_INTEGER };

/** A v24 schema (version 2.74): every diagram form may carry `question`, and every section and deep dive `pageType` and `viewOmitted`,
 * each a string, none required. The document describes each; the check schema admits any string. */
function withPageViews({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const member = (description: string): DraftSchema => (described ? { type: 'string', description } as unknown as DraftSchema : anyString);
  const optional = (schema: DraftSchema, members: Readonly<Record<string, DraftSchema>>): DraftSchema => {
    const item = schema as ObjectSchema;
    return { ...item, properties: { ...item.properties, ...members } } as unknown as DraftSchema;
  };
  const diagrams = top.properties['diagrams'] as ArraySchema;
  const arms = (diagrams.items as { readonly oneOf: readonly DraftSchema[] }).oneOf.map((arm) => optional(arm, { [QUESTION_FIELD]: member(QUESTION_DESCRIPTION) }));
  const page = (places: ArraySchema): ArraySchema => ({ ...places, items: optional(places.items, {
    [PAGE_TYPE_FIELD]: member(PAGE_TYPE_DESCRIPTION), [VIEW_OMITTED_FIELD]: member(VIEW_OMITTED_DESCRIPTION) }) }) as unknown as ArraySchema;
  return { defs, root: { ...top, properties: { ...top.properties, diagrams: { ...diagrams, items: { oneOf: arms } },
    sections: page(top.properties['sections'] as ArraySchema), deepDives: page(top.properties['deepDives'] as ArraySchema) } } as unknown as DraftSchema };
}

/** The schema check reads a v24 draft against (version 2.74): the v23 check schema with the three members. */
export const pageViewDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withPageViews(stateDraftSchema(parameters));

/** The v25 term members (version 2.76). */
export const TERM_FIELD = 'term';
export const ALIASES_FIELD = 'aliases';
export const TERM_MEMBERS = Object.freeze([TERM_FIELD, ALIASES_FIELD] as const);
/** A term or alias: 1 to 80 code points (the unit the schema check counts); no backtick or asterisk; no code point of the general categories
 * Cc, Cf, Zl or Zp; and no White_Space code point first or last. 1 to 5 aliases. */
export const TERM_BOUNDS = Object.freeze({ codePoints: [1, 80] as const, aliases: [1, 5] as const });
const TERM_CHAR = '[^`*\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}]';
const TERM_EDGE = '[^`*\\p{Cc}\\p{Cf}\\p{Zl}\\p{Zp}\\p{White_Space}]';
export const TERM_PATTERN = `^${TERM_EDGE}(?:${TERM_CHAR}*${TERM_EDGE})?$`;
const termString: DraftSchema = { type: 'string', minLength: TERM_BOUNDS.codePoints[0], maxLength: TERM_BOUNDS.codePoints[1], pattern: TERM_PATTERN };
export const TERM_DESCRIPTION = 'The term as a reader writes it, with its capitalization, spaces, hyphens and punctuation: Syzygy titles the entry by it '
  + 'and links it where the prose uses it. 1 to 80 characters; no backtick, asterisk or control character. The `id` stays a handle, never shown.';
export const ALIASES_DESCRIPTION = 'Optional. 1 to 5 other spellings of the same term a reader meets, such as its abbreviation or expansion.';

/** A v25 schema (version 2.76): each terminology item carries `term` and may carry `aliases`; every other understanding item is unchanged. */
function withTerms({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const understanding = top.properties['understanding'] as ObjectSchema;
  const term: DraftSchema = described ? { ...termString, description: TERM_DESCRIPTION } as DraftSchema : termString;
  const aliasList = list(termString, ...TERM_BOUNDS.aliases);
  const aliases: DraftSchema = described ? { ...aliasList, description: ALIASES_DESCRIPTION } as DraftSchema : aliasList;
  const terminologyItem: DraftSchema = { oneOf: [
    object({ id: handle, label: one('inferred'), [TERM_FIELD]: term, [ALIASES_FIELD]: aliases, statement: text, scope: text, citations: citations(1) }, [ALIASES_FIELD]),
    object({ id: handle, label: one('unknown'), reason, [TERM_FIELD]: term, [ALIASES_FIELD]: aliases, statement: text, scope: text, citations: citations(0) }, [ALIASES_FIELD]),
  ] };
  const terminology = understanding.properties['terminology'] as ArraySchema;
  return {
    defs: { ...defs, terminologyItem },
    root: { ...top, properties: { ...top.properties, understanding: { ...understanding, properties: { ...understanding.properties,
      terminology: { ...terminology, items: ref('terminologyItem') } } } } } as unknown as DraftSchema,
  };
}

/** The schema check reads a v25 draft against (version 2.76): the v24 check schema with the terminology item's `term` and `aliases`. */
export const termDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withTerms(pageViewDraftSchema(parameters));

/** The v27 member (version 2.78). */
export const INTRODUCED_IN_FIELD = 'introducedIn';
export const INTRODUCED_IN_DESCRIPTION = 'Optional. The `id` of the block whose text first explains the term to a reader: the introduction, a subsection\'s '
  + 'answer, or a block of a section\'s, subsection\'s or deep dive\'s `paragraphs`. Read by check alone, never published.';

/** A v27 schema (version 2.78): each terminology item, Inferred or Unknown, may carry `introducedIn`, any string. */
function withIntroductions({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const introducedIn: DraftSchema = described ? { type: 'string', description: INTRODUCED_IN_DESCRIPTION } as unknown as DraftSchema : anyString;
  const item = defs['terminologyItem'] as { readonly oneOf: readonly ObjectSchema[] };
  const terminologyItem: DraftSchema = { oneOf: item.oneOf.map((arm) => ({ ...arm, properties: { ...arm.properties, [INTRODUCED_IN_FIELD]: introducedIn } })) } as unknown as DraftSchema;
  return { root, defs: { ...defs, terminologyItem } };
}

/** The schema check reads a v27 draft against (version 2.78): the v25 check schema with the terminology item's `introducedIn`. */
export const introductionDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withIntroductions(termDraftSchema(parameters));

/** The v28 pillar entry is a registry identity and one alternative. The ordinary check names the semantic findings. */
function withPillars({ root, defs }: DraftSchemaWithDefs, issued = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const id = issued ? choice(PILLARS.map(pillar => pillar.id)) : handle;
  const nonblankText = { ...text, pattern: '\\S' } as DraftSchema;
  const reasonBlock = object({ id: handle, label: one('inferred'), basis: one('source'), text: nonblankText,
    citations: citations(1), quotations: quotationRefs(QUOTATION_FORM) });
  const forms = { covered: list(handle, 1, 30), notApplicable: reasonBlock, unknown: nonblankText };
  const entry = issued ? { oneOf: Object.entries(forms).map(([key, field]) => object({ id, [key]: field })) }
    : object({ id, ...forms }, Object.keys(forms));
  const pillars = list(entry, issued ? PILLARS.length : 0, issued ? PILLARS.length : PILLARS.length * 2);
  return { root: { ...top, properties: { ...top.properties, [PILLARS_FIELD]: pillars },
    required: [...top.required, PILLARS_FIELD] } as unknown as DraftSchema, defs };
}

export const pillarDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withPillars(introductionDraftSchema(parameters));

const manifestFactId: DraftSchema = { type: 'string', minLength: 11, maxLength: 15, pattern: '^_manifest-(?:0|[1-9][0-9]*)$' };
const declarationAccounting = list({ oneOf: [
  object({ fact: manifestFactId, element: handle }),
  object({ fact: manifestFactId, reason: one('missing-evidence') }),
] }, 0, 1_000);

function allowsIsolatedPlacement(view: DraftSchema): DraftSchema {
  if ('oneOf' in view) return { oneOf: view.oneOf.map(allowsIsolatedPlacement) };
  if (!('type' in view) || view.type !== 'object') return view;
  const selected = view.properties['relationships'];
  if (selected === undefined || !('type' in selected) || selected.type !== 'array') return view;
  return { ...view, properties: { ...view.properties, relationships: { ...selected, minItems: 0 } } };
}

/** A v29 draft expands the model's type vocabulary and accounts for exact declaration identities. */
function withArchitectureMap({ root, defs }: DraftSchemaWithDefs): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const model = top.properties[MODEL_FIELD] as ObjectSchema;
  const elements = model.properties['elements'] as ArraySchema;
  const element = elements.items as ObjectSchema;
  const diagrams = top.properties['diagrams'] as ArraySchema;
  const arms = (diagrams.items as { readonly oneOf: readonly ObjectSchema[] }).oneOf;
  const placements = arms.flatMap((arm) => {
    const kind = arm.properties['kind'];
    const view = arm.properties[VIEW_FIELD];
    if (kind === undefined || view === undefined) return [arm];
    const placement = { ...arm, properties: { ...arm.properties, kind: one('placement'), [VIEW_FIELD]: allowsIsolatedPlacement(view) } };
    if ('const' in kind && kind.const === 'placement') return [placement];
    if (!('enum' in kind) || kind.enum?.includes('placement') !== true) return [arm];
    const otherKinds = kind.enum.filter(value => value !== 'placement');
    return otherKinds.length === 0 ? [placement]
      : [{ ...arm, properties: { ...arm.properties, kind: choice(otherKinds) } }, placement];
  });
  return {
    defs,
    root: {
      ...top,
      required: [...top.required, SYSTEM_MAP_DECLARATIONS],
      properties: {
        ...top.properties,
        [SYSTEM_MAP_DECLARATIONS]: declarationAccounting,
        diagrams: { ...diagrams, items: { oneOf: placements } },
        [MODEL_FIELD]: {
          ...model,
          properties: {
            ...model.properties,
            elements: { ...elements, items: { ...element, properties: { ...element.properties, type: choice([...ELEMENT_TYPES, ...ARCHITECTURE_ELEMENT_TYPES]) } } },
          },
        },
      },
    },
  };
}

export const architectureDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withArchitectureMap(pillarDraftSchema(parameters));

/** v30 reuses the v29 shape and appends chart arms with no provider schema changes. */
function withCharts({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const diagrams = top.properties['diagrams'] as ArraySchema;
  const arms = (diagrams.items as { readonly oneOf: readonly DraftSchema[] }).oneOf;
  const describePageType = (places: ArraySchema): ArraySchema => {
    const page = places.items as ObjectSchema;
    return { ...places, items: { ...page, properties: { ...page.properties, [PAGE_TYPE_FIELD]: {
      type: 'string', description: 'Required. From polaris-dossier-page-views-v3: building-blocks, runtime, deployment, workflow, alternatives, narrative or performance-and-cost. Read by check alone and never published.',
    } as unknown as DraftSchema } } };
  };
  return { defs, root: { ...top, properties: {
    ...top.properties,
    schemaVersion: one(LOCAL_DRAFT_SCHEMA_VERSION_V30),
    diagrams: { ...diagrams, items: { oneOf: [...arms, ...CHART_KINDS.map(chartFigureSchema)] } },
    ...(described ? { sections: describePageType(top.properties['sections'] as ArraySchema),
      deepDives: describePageType(top.properties['deepDives'] as ArraySchema) } : {}),
  } } };
}

export const chartDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withCharts(architectureDraftSchema(parameters));

/** v31's subsystems member (version 2.102): 0 to 501 cards, each a subsystem identity, a summary and 1 to 6 responsibilities, every block of
 * the paragraph claim form; and 0 to 501 deferrals, each a subsystem identity and the one reason `deferred-by-budget`. */
export const SUBSYSTEMS_DESCRIPTION = 'Required. `{"cards", "deferred"}`: one card `{"subsystem", "summary", "responsibilities"}` or one deferral '
  + '`{"subsystem", "reason": "deferred-by-budget"}` for every subsystem of the partition `syzygy dossier check` prints, by its identity. A card\'s '
  + 'summary and its 1 to 6 responsibilities are claim blocks of a section paragraph\'s form, citing only files of that subsystem.';
const subsystemsMember = (): DraftSchema => object({
  cards: list(object({ subsystem: handle, summary: ref('paragraph'), responsibilities: list(ref('paragraph'), 1, 6) }), 0, 501),
  deferred: list(object({ subsystem: handle, reason: one('deferred-by-budget') }), 0, 501),
});

function withSubsystems({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const member = described ? { ...(subsystemsMember() as ObjectSchema), description: SUBSYSTEMS_DESCRIPTION } as unknown as DraftSchema : subsystemsMember();
  return { defs, root: { ...top, required: [...top.required, 'subsystems'], properties: { ...top.properties,
    schemaVersion: one(LOCAL_DRAFT_SCHEMA_VERSION_V31), subsystems: member } } as unknown as DraftSchema };
}

export const subsystemDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withSubsystems(chartDraftSchema(parameters));

/** v32's optional `derivedRow` citation member (version 2.110, syzygy-5dhm.48): names a listed row of a Syzygy derived table
 * (`_test-name-<n>`, `_marker-<n>`, `_release-<n>`, `_rationale-<n>`), verified by check against the citation's exact path and line. */
const DERIVED_ROW_ID_SCHEMA: DraftSchema = { type: 'string', pattern: '^_(?:test-name|marker|release|rationale)-[1-9][0-9]*$', minLength: 1, maxLength: 64 };
export const DERIVED_ROW_DESCRIPTION = 'Optional. Identity of a listed derived row (`_test-name-<n>`, `_marker-<n>`, `_release-<n>`, or `_rationale-<n>`) whose exact verified file and line (`startLine === line` and `endLine === line`) this citation rests on.';

function withDerivedRowCitation({ root, defs }: DraftSchemaWithDefs, described = false): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const derivedRow = described ? { ...DERIVED_ROW_ID_SCHEMA, description: DERIVED_ROW_DESCRIPTION } : DERIVED_ROW_ID_SCHEMA;
  return {
    defs: {
      ...defs,
      citation: object({ id: handle, path: repoPath, startLine: line, endLine: line, derivedRow }, ['derivedRow']),
    },
    root: {
      ...top,
      properties: { ...top.properties, schemaVersion: one(LOCAL_DRAFT_SCHEMA_VERSION_V32) },
    } as unknown as DraftSchema,
  };
}

export const derivedRowDraftSchema = (parameters: DraftSchemaParameters): DraftSchemaWithDefs => withDerivedRowCitation(subsystemDraftSchema(parameters));

/** A v23 schema's diagrams (version 2.67): every v22 form, and one for the state kind, which shares a diagram's `id`, `title`, `home`,
 * `relationship` and `disposition` and carries `states` (2 to 12, each a node's claim) and `transitions` (1 to 30, each an edge's claim
 * with `from` and `to`) in place of a graph kind's members. */
function withStateKind({ root, defs }: DraftSchemaWithDefs): DraftSchemaWithDefs {
  const top = root as ObjectSchema;
  const diagrams = top.properties['diagrams'] as ArraySchema;
  const arms = (diagrams.items as { readonly oneOf: readonly DraftSchema[] }).oneOf;
  const { nodes: _nodes, edges: _edges, [VIEW_FIELD]: _view, disposition, kind: _kind, ...shared } = (arms[0] as ObjectSchema).properties;
  const state = object({ ...(shared as Record<string, DraftSchema>), kind: one(STATE_KIND),
    states: list(object({ id: handle, label: text, epistemic, citations: citations(1) }), ...FIGURE_BOUNDS.states),
    transitions: list(object({ id: handle, from: handle, to: handle, label: text, epistemic, citations: citations(1) }), ...FIGURE_BOUNDS.transitions),
    disposition: disposition as DraftSchema });
  return { defs, root: { ...top, properties: { ...top.properties, diagrams: { ...diagrams, items: { oneOf: [...arms, state] } } } } as unknown as DraftSchema };
}

/** The v20 diagrams (version 2.64): every v19 form, and one form for each HTML figure kind, which shares a diagram's `id`, `title`, `home`,
 * `kind`, `relationship` and `disposition` and carries its own members in place of `nodes`, `edges` and `view`. Every element is a claim as a
 * node is; an event also has `when`, claim text held to its label's rules, and a matrix row `cells`, one claim per column. */
function withHtmlKinds(diagrams: ArraySchema): ArraySchema {
  const arms = (diagrams.items as { readonly oneOf: readonly DraftSchema[] }).oneOf;
  const graphArm = arms[0] as ObjectSchema;
  const { nodes: _nodes, edges: _edges, [VIEW_FIELD]: _view, disposition, kind: _kind, ...shared } = graphArm.properties;
  const claim = { id: handle, label: text, epistemic, citations: citations(1) };
  const element = object(claim);
  const own: Readonly<Record<typeof HTML_FIGURE_KINDS[number], Record<string, DraftSchema>>> = {
    record: { fields: list(element, ...HTML_FIGURE_BOUNDS.fields) },
    stack: { layers: list(element, ...HTML_FIGURE_BOUNDS.layers) },
    timeline: { events: list(object({ id: handle, when: text, label: text, epistemic, citations: citations(1) }), ...HTML_FIGURE_BOUNDS.events) },
    matrix: { columns: list(element, ...HTML_FIGURE_BOUNDS.columns), rows: list(object({ ...claim, cells: list(element, ...HTML_FIGURE_BOUNDS.cells) }), ...HTML_FIGURE_BOUNDS.rows) },
  };
  const html = HTML_FIGURE_KINDS.map((kind) => object({ ...(shared as Record<string, DraftSchema>), kind: one(kind), ...own[kind], disposition: disposition as DraftSchema }));
  return { ...diagrams, items: { oneOf: [...arms, ...html] } };
}

/** A v19 hero's regions (version 2.59, hero-regions.ts). */
export const HERO_REGIONS_FIELD = 'regions';
export const HERO_REGIONS_DESCRIPTION = 'Optional. 1 to 50 regions `{"element", "pole"}`, one to a node: `element` the id of a node the hero draws, '
  + '`pole` the label of the Pole whose pages explain that part, written exactly as that Pole\'s label.';

/** The v19 document's hero (version 2.59): its figure form may carry `regions`, at which the document admits any value, every failure of
 * its form being a `hero` finding of hero-regions.ts. */
function withHeroRegions(root: DraftSchema): DraftSchema {
  const top = root as ObjectSchema;
  const figure = object({ figure: handle, [HERO_REGIONS_FIELD]: handle }, [HERO_REGIONS_FIELD]) as ObjectSchema;
  const regions = { ...figure, properties: { ...figure.properties, [HERO_REGIONS_FIELD]: { description: HERO_REGIONS_DESCRIPTION } } } as unknown as DraftSchema;
  return { ...top, properties: { ...top.properties, hero: { oneOf: [regions, object({ omitted: ref('paragraph') })] } } } as unknown as DraftSchema;
}

/** A v18 code excerpt's highlights and notes (version 2.54, code-marks.ts). */
export const HIGHLIGHTS_FIELD = 'highlights';
export const NOTES_FIELD = 'notes';
/** Each list holds 1 to 12 entries. */
export const EXCERPT_MARK_BOUNDS = Object.freeze([1, 12] as const);
/** The schemas a `highlights` and a `notes` are read against: a list of 1 to 12 entries, each an object of exactly its members, each an
 * integer from 1 but `block`, a handle. */
export const HIGHLIGHTS_SCHEMA: DraftSchema = list(object({ startLine: line, endLine: line }), ...EXCERPT_MARK_BOUNDS);
export const NOTES_SCHEMA: DraftSchema = list(object({ line, block: handle }), ...EXCERPT_MARK_BOUNDS);
export const HIGHLIGHTS_DESCRIPTION = 'Optional. 1 to 12 ranges `{"startLine", "endLine"}` of the excerpt\'s lines, in the file\'s own line numbers, inside the cited '
  + 'lines, in order and not overlapping: the lines the reader\'s eye is drawn to.';
export const NOTES_DESCRIPTION = 'Optional. 1 to 12 margin notes `{"line", "block"}` in order of `line`, one to a line: `line` a line of the excerpt, `block` a cited '
  + 'paragraph of the same section or deep dive, never a block inside an element, which explains that line.';

/** The v18 document's code element (version 2.54): it may carry `highlights` and `notes`. */
function withExcerptMarks(defs: Readonly<Record<string, DraftSchema>>): Readonly<Record<string, DraftSchema>> {
  const code = defs['code'] as ObjectSchema;
  return { ...defs, code: { ...code, properties: { ...code.properties, [HIGHLIGHTS_FIELD]: { ...HIGHLIGHTS_SCHEMA, description: HIGHLIGHTS_DESCRIPTION },
    [NOTES_FIELD]: { ...NOTES_SCHEMA, description: NOTES_DESCRIPTION } } } as DraftSchema };
}

/** A v17 view's level and scope (version 2.50, view-level.ts). */
export const LEVEL_FIELD = 'level';
export const SCOPE_FIELD = 'scope';
/** The three levels, in the order the requirement names them. */
export const VIEW_LEVELS = Object.freeze(['context', 'container', 'component'] as const);
export type ViewLevel = typeof VIEW_LEVELS[number];
/** The schema a `level` is read against: one of the three. A `scope` is read as any string. */
export const LEVEL_SCHEMA = Object.freeze({ type: 'string' as const, minLength: 1, maxLength: 9, enum: VIEW_LEVELS });
export const SCOPE_SCHEMA = Object.freeze({ type: 'string' as const, minLength: 0, maxLength: Number.MAX_SAFE_INTEGER });
export const LEVEL_DESCRIPTION = 'Optional, with `scope`. The view\'s level of abstraction: `context` (a system with the people and other systems it deals with), '
  + '`container` (the parts a system is built of) or `component` (the modules inside one part).';
export const SCOPE_DESCRIPTION = 'Optional, with `level`. The id of the one element of the model the view is about: a `system` for a context or container view, a '
  + 'directory, package, service, job or store for a component view; never a base element.';

/** The v17 document's views (version 2.50): each graph or containment `view`, with or without `base`, may carry `level` and `scope`. */
function withLevels(diagrams: ArraySchema): ArraySchema {
  const arms = (diagrams.items as { readonly oneOf: readonly DraftSchema[] }).oneOf.map((arm) => {
    const form = arm as ObjectSchema;
    const views = form.properties[VIEW_FIELD] as { readonly oneOf: readonly ObjectSchema[] } | undefined;
    if (views === undefined) return arm;
    const levelled = views.oneOf.map((view) => ({ ...view, properties: { ...view.properties, [LEVEL_FIELD]: { ...LEVEL_SCHEMA, description: LEVEL_DESCRIPTION },
      [SCOPE_FIELD]: { ...SCOPE_SCHEMA, description: SCOPE_DESCRIPTION } } }));
    return { ...form, properties: { ...form.properties, [VIEW_FIELD]: { oneOf: levelled } } } as DraftSchema;
  });
  return { ...diagrams, items: { oneOf: arms } };
}
type ObjectSchema = Extract<DraftSchema, { readonly type: 'object' }>;
/** The v16 document's sections and deep dives (version 2.40): each may carry `walk`, any value, optional. */
function withWalk(places: ArraySchema): ArraySchema {
  const item = places.items as ObjectSchema;
  return { ...places, items: { ...item, properties: { ...item.properties, [WALK_FIELD]: { description: WALK_DESCRIPTION } } } } as unknown as ArraySchema;
}
type ArraySchema = Extract<DraftSchema, { readonly type: 'array' }>;
/** The v15 document's views (version 2.35): each graph or containment `view` is the v14 view, or a view carrying `base` whose `elements` take
 * zero to 40 entries and a graph view's `relationships` zero to 80. */
function withBaseViews(diagrams: ArraySchema): ArraySchema {
  const arms = (diagrams.items as { readonly oneOf: readonly DraftSchema[] }).oneOf.map((arm) => {
    const form = arm as ObjectSchema;
    const view = form.properties[VIEW_FIELD] as ObjectSchema | undefined;
    if (view === undefined) return arm;
    const relaxed = Object.fromEntries(Object.entries(view.properties).map(([key, value]) => [key, { ...(value as ArraySchema),
      minItems: key === 'elements' ? BASE_BOUNDS.viewElements[0] : BASE_BOUNDS.viewRelationships[0],
      maxItems: key === 'elements' ? BASE_BOUNDS.viewElements[1] : BASE_BOUNDS.viewRelationships[1] }]));
    return { ...form, properties: { ...form.properties, [VIEW_FIELD]: { oneOf: [view, object({ ...relaxed, [BASE_FIELD]: BASE_SCHEMA })] } } } as DraftSchema;
  });
  return { ...diagrams, items: { oneOf: arms } };
}
/** The v15 document's model (version 2.35): a cited relationship's `from` or `to` is an element's identity or a base end. */
function withBaseEnds(model: ObjectSchema): ObjectSchema {
  const relationships = model.properties['relationships'] as ArraySchema;
  const [cited, ...rest] = (relationships.items as { readonly oneOf: readonly DraftSchema[] }).oneOf;
  const form = cited as ObjectSchema;
  const end = { oneOf: [handle, BASE_END_SCHEMA] };
  return { ...model, properties: { ...model.properties, relationships: { ...relationships, items: { oneOf: [{ ...form, properties: { ...form.properties, from: end, to: end } }, ...rest] } } } } as ObjectSchema;
}

/** The local-agent inventory schema (REQ-polaris-generation-035, 006). The inventory session prepares it from the clone without the
 * draft: entries of what the project states, in REQ-polaris-generation-006's kinds, each `inferred` with path and line-range citations
 * or `unknown` with an RFC2-24 reason, quotations in the one lead-in form, and its own account of what it covered. Syzygy checks its
 * quotations and citations as `check` checks a draft's; its completeness over the clone stays the session's self-report, Inferred. */
export const LOCAL_INVENTORY_SCHEMA_VERSION_V1 = 'polaris-dossier-local-inventory-v1';
/** v2 (REQ-polaris-generation-034 version 2.26, syzygy-5dhm.41): an entry's `kind` may also be `worth-knowing`. A v1 inventory still
 * validates against the v1 kinds alone, so a v1 entry of kind `worth-knowing` is a schema finding. */
export const LOCAL_INVENTORY_SCHEMA_VERSION = 'polaris-dossier-local-inventory-v2';
export const INVENTORY_ENTRY_KINDS = Object.freeze(['purpose', 'beneficiary', 'thesis', 'capability', 'choice', 'term', 'qualification', 'conflict', 'worth-knowing', 'other'] as const);
/** The entry kinds of inventory schema v1: every v2 kind but `worth-knowing`. */
export const INVENTORY_ENTRY_KINDS_V1 = Object.freeze(INVENTORY_ENTRY_KINDS.filter((kind) => kind !== 'worth-knowing'));

const inventoryDefs = (kinds: readonly string[]): Readonly<Record<string, DraftSchema>> => Object.freeze({
  citation: DEFS['citation']!,
  unknownReason: DEFS['unknownReason']!,
  pathReason,
  entry: { oneOf: [
    object({ id: handle, kind: choice(kinds), label: one('inferred'), statement: text, citations: citations(1),
      quotations: quotationRefs(INVENTORY_QUOTATION_FORM) }),
    object({ id: handle, kind: choice(kinds), label: one('unknown'), reason, statement: text, citations: citations(0) }),
  ] },
});
const INVENTORY_DEFS = inventoryDefs(INVENTORY_ENTRY_KINDS);
const INVENTORY_DEFS_V1 = inventoryDefs(INVENTORY_ENTRY_KINDS_V1);

/** The inventory schema; `kinds: 'v1'` gives the schema a v1 inventory is checked against, whose entries take the v1 kinds alone. */
export function localInventorySchema(parameters: { readonly pinnedRevision: string }, kinds: 'v1' | 'v2' = 'v2'): DraftSchemaWithDefs {
  requirePinnedRevision(parameters.pinnedRevision);
  return { defs: kinds === 'v1' ? INVENTORY_DEFS_V1 : INVENTORY_DEFS, root: object({
    schemaVersion: choice([LOCAL_INVENTORY_SCHEMA_VERSION_V1, LOCAL_INVENTORY_SCHEMA_VERSION]),
    pinnedRevision: one(parameters.pinnedRevision),
    sessionId,
    entries: list(ref('entry'), 1, 2000),
    coverage: object({
      inspected: list(repoPath, 0, 10_000),
      excluded: list(ref('pathReason'), 0, 5_000),
      deferred: list(ref('pathReason'), 0, 5_000),
      stoppingReason: text,
    }),
  }) };
}

/** The inventory schema as the JSON Schema document the inventory brief carries. */
export function inventorySchemaDocument(parameters: { readonly pinnedRevision: string }): Record<string, unknown> {
  return schemaDocument(LOCAL_INVENTORY_SCHEMA_VERSION, 'Polaris dossier local-agent inventory', localInventorySchema(parameters));
}

/** The local-agent fidelity verdict schema (REQ-polaris-generation-035, 006). The review session writes it from its packet alone: the
 * packet's digest, its own session identifier, coverage of every inventory entry by the draft, support of every claim block by the
 * packet's spans, the accuracy of every inventory entry against those spans, and every finding with its severity and its deficient
 * subject. A quotation in a `reason` or `message` takes the lead-in form and names, in `quotations`, the packet span it is taken from. */
export const LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION_V1 = 'polaris-dossier-local-fidelity-verdict-v1';
/** v2 (dossier spec v1.5): a row may be `withheld`, for a withheld item or an inventory entry whose every cited span is withheld, or, in
 * `blockSupport`, `advisory`, for an uncited judgement block. Neither is an accuracy or support judgment, and neither blocks readiness.
 * A v1 verdict still validates; the values are the same rows' widened set. */
export const LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION = 'polaris-dossier-local-fidelity-verdict-v2';
/** v3 (R5 S2, syzygy-5dhm.32): a verdict on a changed-blocks fidelity packet may record an optional `carried` provenance object
 * `{ fromRound, fromVerdictNumber, contentSha256 }` on unchanged previously supported rows of `blockSupport`, `inventoryCoverage`
 * and `inventoryAccuracy`. A full packet keeps v2 (`allowCarried: false`), refusing `carried`. */
export const LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION_V3 = 'polaris-dossier-local-fidelity-verdict-v3';
export const WITHHELD_ENTRY = 'withheld';
export const ADVISORY_ENTRY = 'advisory';
export const DEFICIENT_SUBJECTS = Object.freeze(['discovery', 'understanding', 'clarification', 'argument', 'prose', 'asset', 'rendering'] as const);
export const VERDICT_QUOTATION_FORM = `Write each quotation in a \`reason\` or \`message\` with the lead-in and straight double quotes, exactly: ${QUOTE_LEAD_IN} "Each command runs to completion before the next one starts." The row's \`quotations\` names, in order, the packet span each such quotation is taken from. Quoted text without the lead-in is your prose, not a quotation.`;

export function localVerdictSchema(parameters: { readonly pinnedRevision: string; readonly allowCarried?: boolean }): DraftSchemaWithDefs {
  requirePinnedRevision(parameters.pinnedRevision);
  const quotations = quotationRefs(VERDICT_QUOTATION_FORM);
  const allowCarried = parameters.allowCarried === true;
  const carried = object({
    fromRound: { type: 'integer', minimum: 1, maximum: 100_000 },
    fromVerdictNumber: { type: 'integer', minimum: 0, maximum: 100_000 },
    contentSha256: packetSha256,
  });
  const carriedExtra: Record<string, DraftSchema> = allowCarried ? { carried } : {};
  const carriedOptional = allowCarried ? ['carried'] : [];
  return { defs: {}, root: object({
    schemaVersion: choice(allowCarried
      ? [LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION_V1, LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION, LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION_V3]
      : [LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION_V1, LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION]),
    pinnedRevision: one(parameters.pinnedRevision),
    packetSha256,
    sessionId,
    inventoryCoverage: list(object({
      entryId: handle, disposition: choice(['represented', 'justified-omission', 'unsupported', 'unresolved', WITHHELD_ENTRY]), blockIds: refs(0, 5000), reason: text, quotations, ...carriedExtra,
    }, carriedOptional), 1, 5000),
    inventoryAccuracy: list(object({
      entryId: handle, accuracy: choice(['accurate', 'inaccurate', 'unresolved', WITHHELD_ENTRY]), spanIds: refs(0, 200), reason: text, quotations, ...carriedExtra,
    }, carriedOptional), 1, 5000),
    blockSupport: list(object({
      blockId: handle, verdict: choice(['supported', 'anchor-does-not-support', 'unresolved', WITHHELD_ENTRY, ADVISORY_ENTRY]), spanIds: refs(0, 200), reason: text, quotations, ...carriedExtra,
    }, carriedOptional), 1, 5000),
    findings: list(object({ severity: choice(['blocking', 'advisory']), subject: choice(DEFICIENT_SUBJECTS), target: handle, message: text, quotations }), 0, 1000),
    readiness: choice(['ready', 'not-ready']),
  }) };
}

/** The verdict schema as the JSON Schema document the fidelity packet carries. */
export function verdictSchemaDocument(parameters: { readonly pinnedRevision: string; readonly allowCarried?: boolean }): Record<string, unknown> {
  const version = parameters.allowCarried === true ? LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION_V3 : LOCAL_FIDELITY_VERDICT_SCHEMA_VERSION;
  return schemaDocument(version, 'Polaris dossier local-agent fidelity verdict', localVerdictSchema(parameters));
}

/** The local-agent rendered-design verdict schema (REQ-polaris-generation-035, 006). The design review session writes it from its packet
 * alone: the packet's digest, its own session identifier, a judgement of every HTML page of the render, and every finding with its
 * severity, its deficient subject and the page it concerns. It quotes nothing: no span of the design packet verifies a quotation. */
export const LOCAL_DESIGN_VERDICT_SCHEMA_VERSION = 'polaris-dossier-local-design-verdict-v1';
export const DESIGN_PAGE_VERDICTS = Object.freeze(['acceptable', 'deficient', 'unresolved'] as const);

export function localDesignVerdictSchema(parameters: { readonly pinnedRevision: string }): DraftSchemaWithDefs {
  requirePinnedRevision(parameters.pinnedRevision);
  return { defs: {}, root: object({
    schemaVersion: one(LOCAL_DESIGN_VERDICT_SCHEMA_VERSION),
    pinnedRevision: one(parameters.pinnedRevision),
    packetSha256,
    sessionId,
    pageReview: list(object({ page: repoPath, verdict: choice(DESIGN_PAGE_VERDICTS), reason: text }), 1, 20_000),
    findings: list(object({ severity: choice(['blocking', 'advisory']), subject: choice(DEFICIENT_SUBJECTS), page: repoPath, message: text }), 0, 1000),
    readiness: choice(['ready', 'not-ready']),
  }) };
}

/** The design verdict schema as the JSON Schema document the design packet carries. */
export function designVerdictSchemaDocument(parameters: { readonly pinnedRevision: string }): Record<string, unknown> {
  return schemaDocument(LOCAL_DESIGN_VERDICT_SCHEMA_VERSION, 'Polaris dossier local-agent rendered-design verdict', localDesignVerdictSchema(parameters));
}

export type DraftSchemaError = SchemaError;

/** Check a parsed draft against the schema; every error names the JSON path to repair. Only own, enumerable data properties of plain
 * objects and arrays count; a proxy, accessor or symbol key is refused. */
export const checkDraftShape: (schema: DraftSchemaWithDefs, value: unknown) => readonly DraftSchemaError[] = checkShape;
