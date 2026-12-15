"""CG-1: internal markdown links, code-span paths, active rfcs routes, and P-33 fallbacks."""

from __future__ import annotations

import os
import re
import tempfile

from governance_checks.common import (
    BANNER_SCAN_LINES,
    CANDIDATES,
    CANDIDATE_RFCS,
    INSTALLED_RFCS,
    SELF_REL,
    SUPERSEDED_BANNER,
    VENDORED_EXTERNAL,
    Cap,
    allow_hit,
    get_root,
    is_forward_ref,
    is_raw_review_path,
    md_files,
    read,
    temporary_root,
    verbatim_source,
)
from governance_checks.registry import check

MD_LINK = re.compile(r"\[[^\]]*\]\(\s*(?P<t>[^)\s]+)")
#: Path references in this corpus are overwhelmingly inline code spans, not
#: markdown links. A link-only check would cover only ~8% of the population.
CODE_PATH = re.compile(r"`(?P<t>[A-Za-z0-9_.\-/]+\.(?:md|py|sh|ya?ml|json|txt))`")
EXTERNAL = ("http://", "https://", "mailto:", "ftp://")

#: Target shapes that name the frozen rev9 working packet under git-excluded `_bootstrap/`.
#: Classified and printed under CG-1d, never silenced.
HISTORICAL_PACKET_TARGET = (
    re.compile(r"^(\.\./)*final-prespec/"),
    re.compile(r"^(\.\./)*rfcs/RFC-\d{4}-[a-z0-9-]+\.md$"),
    re.compile(r"^(\.\./)*rfcs/RFC-\d{4}/[A-Za-z0-9._-]+$"),
    re.compile(r"^(\.\./)*(topology|history|matrix-rows)/"),
    re.compile(r"^(\.\./)*reviews/\d{2}-"),
    re.compile(r"^(\.\./)*scripts/verify_(rfcs|rev7)\.(py|sh)$"),
)


def _is_historical_packet(target):
    return any(p.match(target) for p in HISTORICAL_PACKET_TARGET)


#: A route into the contract package. Unlike `final-prespec/...`, this shape
#: names a tree that exists in this repository, so a dead one in an active lane
#: is a broken pointer (CG-1g).
RFCS_ROUTE = re.compile(
    r"^(\.\./)*rfcs/RFC-\d{4}(?:-[a-z0-9-]+\.md|/[A-Za-z0-9._-]+)$")

#: Lanes whose files are evidence, not instructions.
FROZEN_LANE_PREFIXES = (
    f"{CANDIDATES}/history/",
    f"{CANDIDATES}/matrix-rows/",
    f"{CANDIDATES}/reviews/",
    f"{CANDIDATES}/round-2026-08/",
    f"{CANDIDATES}/round-2026-08b/",
    f"{CANDIDATES}/round-2026-08c/",
    f"{CANDIDATES}/round-2026-08d/",
    f"{CANDIDATES}/round-2026-08e/",
    "_bootstrap/",
)

#: Active-lane files whose job is to name paths that no longer exist.
DEAD_ROUTE_ALLOW = (
    (f"{CANDIDATES}/04-CLAUSE-MIGRATION-MATRIX.md",
     "clause-migration provenance: every row names the frozen rev9 source a "
     "clause was migrated from, which is the record, not a route"),
    (SELF_REL, "this checker names the shape in order to detect it"),
)


def _is_active_lane(rel):
    """A file a reader is routed to for current meaning (fail-closed)."""
    if any(rel.startswith(p) for p in FROZEN_LANE_PREFIXES):
        return False
    if allow_hit(rel, DEAD_ROUTE_ALLOW):
        return False
    try:
        head = "\n".join(read(rel).splitlines()[:BANNER_SCAN_LINES])
    except OSError:
        return True
    return not SUPERSEDED_BANNER.search(head)


#: Superseded round records, banner-marked and frozen.
SUPERSEDED_ROUND_DIRS = (
    f"{CANDIDATES}/round-2026-08/",
)


def _is_frozen_lane(rel):
    return is_raw_review_path(rel) or any(rel.startswith(d)
                                          for d in SUPERSEDED_ROUND_DIRS)


#: Upstream `th-engineering` path deliberately outside this repo's vendored scope.
DECLARED_VENDOR_GAP = (
    "subskills/test-rigor/references/suite-discipline.md",
)


def _is_vendored_gap(citing, target):
    return citing.startswith(VENDORED_EXTERNAL) or target in DECLARED_VENDOR_GAP


def _resolve(citing, target, all_paths):
    """Resolve relative to the citing file, to the repo root, or as a suffix.

    Refuses the suffix fallback for any target that states its own depth (`../`).
    """
    root = get_root()
    for cand in (os.path.join(os.path.dirname(citing), target),
                 os.path.join(root, target)):
        if os.path.exists(os.path.normpath(os.path.join(root, cand)
                                           if not os.path.isabs(cand) else cand)):
            return True
    if target.startswith("../") or "/../" in target:
        return False
    t = os.path.normpath(target).replace(os.sep, "/")
    while t.startswith("./"):
        t = t[2:]
    if not t or t.startswith("../"):
        return False
    return any(p == t or p.endswith("/" + t) for p in all_paths)


def _candidate_twin(installed_rel, all_paths):
    if not installed_rel.startswith(INSTALLED_RFCS):
        return None
    suffix = installed_rel[len(INSTALLED_RFCS):]
    candidate = CANDIDATE_RFCS + suffix
    return candidate if candidate in all_paths else None


#: Files D10 FOLLOW-ON F-5 deleted. Citations of them are historical (CG-1d).
D10_RETIRED_SCRIPTS = frozenset(f"scripts/{name}.py" for name in (
    "build_general_trusted_bootstrap_impact_ledger",
    "build_general_trusted_bootstrap_transaction",
    "build_pwb_release_label_amendment",
    "build_pwb_scoped_attributes_amendment",
    "build_rfc7_scoped_values_successor",
    "build_three_surface_poc_identity_amendment",
    "record_pwb_effect_acts",
    "record_pwb_truth_amendment",
    "record_rfc7_scoped_values_successor",
    "simulate_public_source_screening_scope_act",
    "simulate_redis_local_agent_sitting",
    # slice 5
    "build_polaris_edit_repair_deletion_scenario",
    "build_provider_route_messages_api_entry",
    "build_pwb_effect_acts_packet",
    "build_pwb_state1_amendment_manifest",
    "install_redis_local_agent_sitting",
    "install_redis_sitting",
    "polaris_generator_approval",
    "record_messages_api_route_registry_act",
    "record_pwb_effect_amendment_acts",
    "record_pwb_state1_amendment",
    "record_three_surface_poc_readability_successor",
    "simulate_redis_sitting",
)) | {f"{CANDIDATES}/ACCEPTANCE-PHRASE-REGISTRY.yaml"}


#: Historical estates archived by 2026-12-11 compaction (tag
#: `compact-archive/2026-12-governance`, COMPACT-02). Matched strictly by
#: directory prefix or exact path (never single-basename tail expansion).
COMPACT_ACTIVE_REVIEW_PREFIXES = (
    "docs/reviews/trajectory-launch-gate/LG-2026-12-06-95c09387-RAW.md",
)
COMPACT_ARCHIVED_PREFIXES = (
    ".syzygy/governance/contracts/candidates/",
    "contracts/candidates/",
    "candidates/",
    "policy-candidates/",
    "docs/review-campaigns/",
    "docs/evidence/",
    "docs/design/POLARIS-M",
    # Promoted specs archived from openspec/changes/ to openspec/specs/ (COMPACT-04)
    "openspec/changes/project-registration-and-honest-shape-visibility/",
    "openspec/changes/three-surface-poc-experience/",
    "openspec/changes/polaris-project-wide-butlers-model/",
    "openspec/changes/cap1-trusted-bootstrap-consent/",
    "changes/project-registration-and-honest-shape-visibility/",
    "changes/three-surface-poc-experience/",
    "changes/polaris-project-wide-butlers-model/",
    "changes/cap1-trusted-bootstrap-consent/",
    ".syzygy/governance/policies/POLARIS-DOSSIER-",
    "policies/POLARIS-DOSSIER-",
    # Archived candidate-package subdirectories cited by pre-D10 decision records
    "pwb-accessible-name-amendment/",
    "pwb-class-granular-extraction-amendment/",
    "pwb-opening-index-amendment/",
    "three-surface-poc-governing-intent-amendment/",
    "doctrine-amendment-inferred-first-class-d8/",
    "public-admission-registry-entries/",
    "spec-policy-readability-restyle/",
    "templates/RFC7-20-READING-IN-FORCE-RECORD-TEMPLATE.md",
    "compatibility/STATIC-TRACE.json",
    # Archived stalled candidate changes and deferred RFCs (2026-12-14 VIS-4 compaction)
    "openspec/changes/cap1-consent-refusal-disclosure/",
    "openspec/changes/poc-marker-population-evidence/",
    "changes/cap1-consent-refusal-disclosure/",
    "changes/poc-marker-population-evidence/",
    ".syzygy/governance/contracts/deferred/RFC-0010/",
    ".syzygy/governance/contracts/deferred/RFC-0011/",
    "contracts/deferred/RFC-0010/",
    "contracts/deferred/RFC-0011/",
    "deferred/RFC-0010/",
    "deferred/RFC-0011/",
    # Retired pre-spec Orrery groundwork studies (superseded by D17, RFC-0009, A-522)
    "docs/orrery-groundwork/",
)
COMPACT_FROZEN_RELOCATED_FILES = frozenset({
    ".syzygy/governance/decisions/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md",
})
COMPACT_DEFERRED_RFCS_PREFIX = ".syzygy/governance/contracts/deferred/"
COMPACT_ARCHIVED_ROUND_RE = re.compile(r"^round-2026-\d{2}[a-z]?/")
COMPACT_RETIRED_FILES = frozenset({
    "scripts/syzygy_gov/act_ledger.json",
    "scripts/surface-merge-freeze.json",
    # 6 retired battery / D10 scripts (COMPACT-02)
    "scripts/build_act_ledger.py",
    "scripts/check_act_ledger.py",
    "scripts/check_docs_review_campaign_partition.py",
    "scripts/check_quotations.py",
    "scripts/record_governance_simplification_d10.py",
    "scripts/build_pwb_registry_machine_ceiling_amendment.py",
    "scripts/build_evidence_index.py",
    "scripts/tests/test_build_evidence_index.py",
    # Relative paths inside archived docs/evidence/syzygy-x0j4/ (evidence-archive/2026-12)
    "calibration-v2/mutants-profile-pin.json",
    "tools/coach_run_v5.sh",
    "tools/coach_run_v6.sh",
    "tools/compare_recipe_bytes.py",
    "tools/hand_check_v4.py",
    "tools/hand_check_v5.py",
    "tools/hand_check_v6.py",
    "tools/make_cases_v5.py",
    "tools/make_cases_v6.py",
    "tools/make_v5_trial_record.py",
    "tools/make_v6_trial_record.py",
    # 8 retired script test files (COMPACT-02)
    "scripts/tests/test_build_polaris_dossier_local_agent_mode_v1_7.py",
    "scripts/tests/test_build_pwb_behavior_contract_repin_tree_framing.py",
    "scripts/tests/test_build_pwb_registry_loaded_profile_amendment.py",
    "scripts/tests/test_check_act_ledger.py",
    "scripts/tests/test_check_docs_review_campaign_partition.py",
    "scripts/tests/test_check_quotations.py",
    "scripts/tests/test_record_versioned_signoff.py",
    "scripts/tests/test_spent_round_routing_behavior.py",
    # 74 verified dead pre-D10 / Polaris-v1 scripts (7 transitive deps of preserved
    # record_public_source_screening_scope_v4_act.py kept for owner-act-record.test.ts)
    "scripts/build_cap1_trusted_bootstrap_consent_adoption.py",
    "scripts/build_contract_readability_restyle.py",
    "scripts/build_polaris_dossier_launch_consent.py",
    "scripts/build_polaris_dossier_launch_consent_v1_1.py",
    "scripts/build_polaris_dossier_launch_consent_v1_2.py",
    "scripts/build_polaris_dossier_local_agent_mode.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_1.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_2.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_3.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_4.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_5.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_6.py",
    "scripts/build_polaris_dossier_local_agent_mode_v1_7.py",
    "scripts/build_public_git_source_acquisition_local_agent.py",
    "scripts/build_public_git_source_acquisition_local_agent_v1_1.py",
    "scripts/build_public_source_screening_scope_v5.py",
    "scripts/build_public_source_screening_scope_v6.py",
    "scripts/build_public_source_screening_scope_v7.py",
    "scripts/build_public_source_screening_scope_v8.py",
    "scripts/build_pwb_accessible_name_amendment.py",
    "scripts/build_pwb_anchor_resolution_amendment.py",
    "scripts/build_pwb_behavior_contract_repin.py",
    "scripts/build_pwb_behavior_contract_repin_tree_framing.py",
    "scripts/build_pwb_class_granular_extraction_amendment.py",
    "scripts/build_pwb_container_shape_profile_amendment.py",
    "scripts/build_pwb_dismissal_expiry_amendment.py",
    "scripts/build_pwb_exact_source_render_mode_amendment.py",
    "scripts/build_pwb_item_depth_amendment.py",
    "scripts/build_pwb_machine_view_amendment.py",
    "scripts/build_pwb_missing_currency_disclosure_scenario.py",
    "scripts/build_pwb_opening_band_scenario.py",
    "scripts/build_pwb_opening_index_amendment.py",
    "scripts/build_pwb_readability_successor.py",
    "scripts/build_pwb_registry_currency_briefing_amendment.py",
    "scripts/build_pwb_registry_loaded_profile_amendment.py",
    "scripts/build_pwb_tree_framing_amendment.py",
    "scripts/build_pwb_truth_policy_amendment.py",
    "scripts/build_rfc5_project_documentation_class.py",
    "scripts/build_spec_policy_readability_restyle.py",
    "scripts/build_three_surface_poc_block_provenance_amendment.py",
    "scripts/build_three_surface_poc_governedby_reference_amendment.py",
    "scripts/build_three_surface_poc_readability_successor.py",
    "scripts/build_three_surface_poc_vocabulary_epistemic_amendment.py",
    "scripts/check_evidence_currency.py",
    "scripts/check_npm_probe_evidence.py",
    "scripts/check_p115_compatibility_examples.py",
    "scripts/check_spec_reconciliation.py",
    "scripts/check_surface_freeze.py",
    "scripts/compare_unknown_denominator_withheld.py",
    "scripts/count_polaris_effective_scenarios.py",
    "scripts/estimate_pwb_scoped_attributes_saving.py",
    "scripts/launch_gate_results.py",
    "scripts/measure_machine_channel_provenance.py",
    "scripts/prepare_three_surface_poc_governedby_reference_recording.py",
    "scripts/probe_superseded_policy_act_regeneration.py",
    "scripts/pwb_requirement_amendment.py",
    "scripts/pwb_signed_selftest.py",
    "scripts/readability_successor.py",
    "scripts/record_contract_readability_restyle.py",
    "scripts/record_public_source_screening_scope_act.py",
    "scripts/record_pwb_behavior_amendment_acts.py",
    "scripts/record_pwb_behavior_contract_repin_acts.py",
    "scripts/record_pwb_registry_currency_amendment.py",
    "scripts/record_pwb_registry_machine_ceiling_act.py",
    "scripts/record_rfc5_project_documentation_act.py",
    "scripts/record_spec_policy_readability_restyle.py",
    "scripts/redis_screening_v6_measure.py",
    "scripts/rerun_rule6_mutants_selected_tests.py",
    "scripts/rule6_mutation_runner.py",
    "scripts/rule6_projects.py",
    "scripts/rule6_timeout_rerun.py",
    "scripts/spent_round_routing.py",
    "scripts/sweep_consent_act_record_readers.py",
    "scripts/test_spent_round_routing.py",
    # Exact retired files (2026-12-14 VIS-4 governance compaction)
    ".syzygy/governance/decisions/A6-SCOPE-VS-CAPACITY-ASSESSMENT.md",
    ".syzygy/governance/decisions/ADMINISTRATION-1-OWNER-INPUTS-DECISION.md",
    ".syzygy/governance/decisions/ARBITRARY-PUBLIC-REPO-DOSSIER-DIRECTION.md",
    ".syzygy/governance/decisions/BOUNDED-MISSION-DOCTRINE-INTERPRETATION-ACT.md",
    ".syzygy/governance/decisions/CAP1-TRUSTED-BOOTSTRAP-CONSENT-OWNER-DECISION-PACKET.md",
    ".syzygy/governance/decisions/CC-REV-2-LAGGING-SPEC-EXCEPTION-DECISION.md",
    ".syzygy/governance/decisions/D4-RULING-DECISION.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D5-READABILITY-REVIEW-1-RAW.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D5-READABILITY.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D6-TREE-STYLE-REVIEW-1-RAW.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D6-TREE-STYLE-REVIEW-2-RAW.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D6-TREE-STYLE-REVIEW-3-RAW.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D6-TREE-STYLE.md",
    ".syzygy/governance/decisions/DOCUMENTATION-ESTATE-DECISION-PACKET.md",
    ".syzygy/governance/decisions/DOSSIER-AGENT-PROVIDER-V2-REDIS-ANTHROPIC-ACT.md",
    ".syzygy/governance/decisions/DOSSIER-BLOCKERS-DECISION-PACKET-2026-10-08-REVIEW-NOTES.md",
    ".syzygy/governance/decisions/DOSSIER-DECLARED-SOURCE-CONTRACT-APPLICABILITY.md",
    ".syzygy/governance/decisions/DOSSIER-LOCAL-AGENT-D9-IN-FORCE-ACT.md",
    ".syzygy/governance/decisions/DOSSIER-LOCAL-AGENT-REDIS-AGENT-ANTHROPIC-ACT.md",
    ".syzygy/governance/decisions/DOSSIER-LOCAL-AGENT-RFC7-20-READING-IN-FORCE-ACT.md",
    ".syzygy/governance/decisions/DOSSIER-URL-RUN-CONTRACT-APPLICABILITY.md",
    ".syzygy/governance/decisions/F6-GOVERNANCE-CEILING-DECISION.md",
    ".syzygy/governance/decisions/GENERAL-TRUSTED-BOOTSTRAP-AUTHORIZATION-DIRECTION.md",
    ".syzygy/governance/decisions/KNOWLEDGE-HYGIENE-DECISION.md",
    ".syzygy/governance/decisions/LAUNCH-CONSENT-WRITE-CONSENT-ACT.md",
    ".syzygy/governance/decisions/LAUNCH-REPAIR-STOP-CONDITION-DECISION.md",
    ".syzygy/governance/decisions/MERGED-UNRECONCILED-DECISION.md",
    ".syzygy/governance/decisions/OPENSPEC-MULTI-CHANGE-DIRECTION.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-2026-09-28-TREE-STYLE-ROLLOUT.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-2026-10-03-OVERNIGHT-BEADS-LOOP.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-CLONE-AND-URL-SCOPE-2026-11-09.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-CLONE-AND-URL-SCOPE-IMPLEMENTATION-2026-11-12.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-CONFIRMATION-CYCLE-2-2026-10-14.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-CONFIRMATION-CYCLE-2026-10-14.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-DOSSIER-CLI-RUNNER-REPAIR-AND-DISCLOSE-2026-10-15.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-DOSSIER-LOCAL-CLI-SUBPROCESS-2026-10-15.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-DOSSIER-RICH-ELEMENTS-2026-11-04.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-DOSSIER-VOICE-AND-SCRIPTS-2026-11-06.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-FIDELITY-REVIEW-ROUNDS-2026-11-09.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-GREENFIELD-PARITY-FOLLOWUPS-2026-10-28.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-GREENFIELD-PARITY-LAUNCHED-MARKER-SCOPE-2026-10-21.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-IMPLEMENTATION-SIGNED-AMENDMENTS-2026-10-20-CONFIRMATION-NOTES.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-LAUNCH-CONSENT-IMPLEMENTATION-2026-11-09.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-P115-LATER-SIGNED-INPUTS-2026-11-04.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-POLARIS-WAIT-MODE-UTC-DAY-2026-11-05.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-03.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-05.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-06-2.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-06.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-07-2.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-07-3.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-07.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-QUESTIONNAIRE-ANSWERS-2026-11-15.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-REDIS-SCREENING-NEXT-2026-11-03.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-REVIEW-STOPPING-RULE-2026-11-09.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-SCREENING-V4-SPAN-INSTALL-2026-10-20.md",
    ".syzygy/governance/decisions/OWNER-DIRECTION-SYZYGY-BPYT-33-SCOPE-EXCEPTION-2026-11-07.md",
    ".syzygy/governance/decisions/OWNER-INSTRUCTIONS-2026-09-29-30-READABILITY-AND-REGISTRY.md",
    ".syzygy/governance/decisions/OWNER-INSTRUCTIONS-2026-10-02-POLARIS-UNDERSTANDING-DEPENDENCY-UNION.md",
    ".syzygy/governance/decisions/OWNER-SELECTION-SCREENING-SCOPE-V8-2026-11-08.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-SIGNOFF-v1.0.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-SIGNOFF-v1.1.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LAUNCH-CONSENT-SIGNOFF-v1.2.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-D9-ROUND-2-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-MODE-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-RECORDS-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-REVIEW-1-RULINGS-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-RULINGS-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-LOCAL-AGENT-SCOPE-REVIEW-SIGNOFF-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-ONE-COMMAND-RUN-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-DOSSIER-WAITING-SESSIONS-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-GATE-PACKAGE-OPEN-QUESTIONS-2026-09-23-DECISION.md",
    ".syzygy/governance/decisions/POLARIS-GATE-PACKAGE-OWNER-VALUES-2026-09-23-DECISION.md",
    ".syzygy/governance/decisions/POLARIS-GENERATOR-APPLICABILITY-ACT.md",
    ".syzygy/governance/decisions/POLARIS-GENERATOR-SPECIFICATION-ADOPTION-ACT.md",
    ".syzygy/governance/decisions/POLARIS-LANE-B-DECLINED-AND-TARGET-REVISED-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-NON-GOVERNED-NARRATIVE-PROFILE-ADOPTION.md",
    ".syzygy/governance/decisions/POLARIS-POST-CEILING-CORRECTION-AUTHORIZATION.md",
    ".syzygy/governance/decisions/POLARIS-PROJECT-WIDE-POC-EVALUATION-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-RETAINED-EVALUATIONS-RETENTION-POSTURE-DECISION-PACKET.md",
    ".syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT-ADOPTION.md",
    ".syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT-REVIEW-1-RAW.md",
    ".syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT-REVIEW-2-RAW.md",
    ".syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT-REVIEW-3-RAW.md",
    ".syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT-REVIEW-4-RAW.md",
    ".syzygy/governance/decisions/POLARIS-TREE-FORM-AMENDMENT.md",
    ".syzygy/governance/decisions/POLARIS-TRUSTED-BOOTSTRAP-OBSERVATION-DIRECTION.md",
    ".syzygy/governance/decisions/POLARIS-UNDERSTANDING-DEPENDENCY-UNION-SUCCESSOR-ACT.md",
    ".syzygy/governance/decisions/POLARIS-UNDERSTANDING-READABILITY-SUCCESSOR-ACT.md",
    ".syzygy/governance/decisions/POLARIS-UNDERSTANDING-SPECIFICATION-ADOPTION-ACT.md",
    ".syzygy/governance/decisions/PROJECT-SHAPE-FACETS-DECISION.md",
    ".syzygy/governance/decisions/PUBLIC-GIT-SOURCE-ACQUISITION-LOCAL-AGENT-SIGNOFF-v1.1.md",
    ".syzygy/governance/decisions/PUBLIC-REPO-ADMISSION-OWNER-ANSWERS-2026-10-03.md",
    ".syzygy/governance/decisions/PWB-CYCLE-REPORT-DECISION-PACKET.md",
    ".syzygy/governance/decisions/PWB-FOREIGN-REPOSITORY-EXTRACTION-DISPOSITION.md",
    ".syzygy/governance/decisions/PWB-OBSERVER-REGISTRY-ENTRY-ACT.md",
    ".syzygy/governance/decisions/PWB-OBSERVER-REGISTRY-ENTRY-AMENDMENT-ACT.md",
    ".syzygy/governance/decisions/PWB-SECRET-CLASSIFICATION-POLICY-AMENDMENT-ACT.md",
    ".syzygy/governance/decisions/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V5-ACT.md",
    ".syzygy/governance/decisions/PWB-SECRET-CLASSIFICATION-POLICY-PUBLIC-SOURCE-SCOPE-V6-ACT.md",
    ".syzygy/governance/decisions/PWB-STATE1-AMENDMENT-DIRECTION.md",
    ".syzygy/governance/decisions/PWB-TRUTH-READINESS-AMENDMENT-ACT.md",
    ".syzygy/governance/decisions/SHAPE-TO-SPEC-IMPACT-DECISION.md",
    ".syzygy/governance/decisions/SPECIFICATION-ACCEPTANCE-DECISION.md",
    ".syzygy/governance/decisions/TERM-REGISTRY-DRAFTING-VOCABULARY-DECISION.md",
    ".syzygy/governance/decisions/THREE-SURFACE-POC-BLOCK-PROVENANCE-AMENDMENT-SIGNOFF-v1.0.md",
    ".syzygy/governance/decisions/THREE-SURFACE-POC-READABILITY-SUCCESSOR-ACT.md",
    ".syzygy/governance/decisions/UNKNOWNS-AND-GAPS-DECISION.md",
    ".syzygy/governance/decisions/WAVE-A-INSTALL-SHAPE-DECISION.md",
    ".syzygy/governance/decisions/DOCTRINE-AMENDMENT-D1-MAP-HISTORICAL.md",
    ".syzygy/governance/decisions/launch-gate/ADMINISTRATION-2026-08-18-CAPABILITY-1-VALIDATION-TRANSCRIPT-RAW.txt",
    "FORMAL-CAPABILITY-1-LAUNCH-PACKET/README.md",
    "docs/launch-gate/SURFACE-CLAUSE-ROUTING-MATRIX.md",
    "docs/launch-gate/trajectory/BASELINE-3-REVIEW-RAW.md",
    "docs/launch-gate/trajectory/CHARTER.md",
    "docs/launch-gate/trajectory/PARAMETERS.md",
    "docs/launch-gate/trajectory/READINESS-REPAIR-IMPACT.md",
    "docs/launch-gate/trajectory/REMEDIATION-2026-12-06-95c09387.md",
    "docs/launch-gate/trajectory/REMEDIATION-2026-12-06.md",
    "docs/launch-gate/trajectory/REMEDIATION.md",
    "docs/launch-gate/trajectory/TREND.md",
    "docs/launch-gate/trajectory/evidence/LG-2026-12-06-95c09387-SWEEP.json",
    "docs/launch-gate/trajectory/evidence/LG-2026-12-06-95c09387-VERDICT.json",
    "docs/pursuits/2026-09-13-vision-pursuit-coverage.json",
    "docs/pursuits/2026-09-13-vision-pursuit-data.json",
    "docs/pursuits/2026-09-13-vision-pursuit-harvest.json",
    "docs/pursuits/2026-09-13-vision-pursuit.md",
    "docs/pursuits/2026-09-22-vision-pursuit-data.json",
    "docs/pursuits/2026-09-22-vision-pursuit-harvest.json",
    "docs/pursuits/2026-09-22-vision-pursuit.md",
    "docs/pursuits/2026-11-09-vision-pursuit-data.json",
    "docs/pursuits/2026-11-09-vision-pursuit.md",
    "docs/pursuits/2026-11-21-trajectory-fifth-question-pursuit-data.json",
    "docs/pursuits/2026-11-21-trajectory-fifth-question-pursuit.md",
    "docs/pursuits/2026-11-21-vision-pursuit-data.json",
    "docs/pursuits/2026-11-21-vision-pursuit.md",
    "docs/pursuits/2026-11-21b-vision-pursuit-data.json",
    "docs/pursuits/2026-11-21b-vision-pursuit.md",
    "launch-gate-administration.schema.json",
    "launch-gate-pre-specifications.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.1.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.10.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.11.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.12.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.13.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.2.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.3.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.4.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.5.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.6.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.7.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.8.md",
    "openspec/changes/polaris-explanation-rewrite/SEMANTIC-DELTA-0.2.9.md",
    "scripts/fixtures/DRY-RUN-ADMINISTRATION.json",
    "scripts/fixtures/DRY-RUN-ADMINISTRATION.md",
    "scripts/fixtures/three_surface_poc_readability_serial_apply_mutation.json",
    "scripts/render_launch_administration.py",
    "scripts/validate_launch_administration.py",
    "syzygy_begin_specification_stage_capability1_prompt.md",
})


def _normalize_target(rel, target):
    """Return both bare (stripped of leading ../) and citing-resolved normalized paths."""
    raw = target.split("#", 1)[0].strip()
    resolved = os.path.normpath(os.path.join(os.path.dirname(rel), raw)).replace(os.sep, "/")
    bare = raw
    while bare.startswith("../") or bare.startswith("./"):
        bare = bare.split("/", 1)[1]
    return bare, resolved


def _compact_archived_target(rel, target):
    """Why an unresolved reference belongs to the 2026-12 compaction archive, or None."""
    if rel in COMPACT_FROZEN_RELOCATED_FILES:
        return "relocated frozen founding acceptance record (compact-archive/2026-12-governance)"
    if rel.startswith("openspec/changes/archive/"):
        return "cited from archived OpenSpec change (COMPACT-04)"
    bare, resolved = _normalize_target(rel, target)
    if rel.startswith(COMPACT_DEFERRED_RFCS_PREFIX) and bare == "CONTEXT-BUDGET-REPORT.md":
        return "archived candidate CONTEXT-BUDGET-REPORT.md (compact-archive/2026-12-governance)"
    for cand in (resolved, bare):
        if cand == "docs/reviews" or cand.startswith("docs/reviews/"):
            if not any(cand.startswith(keep) for keep in COMPACT_ACTIVE_REVIEW_PREFIXES):
                return "archived historical docs/reviews/ (compact-archive/2026-12-governance)"
        if any(cand == pfx.rstrip("/") or cand.startswith(pfx) for pfx in COMPACT_ARCHIVED_PREFIXES):
            return "archived by COMPACT-02 (compact-archive/2026-12-governance)"
        if COMPACT_ARCHIVED_ROUND_RE.match(cand):
            return "archived round directory (compact-archive/2026-12-governance)"
        if cand in COMPACT_RETIRED_FILES:
            return "retired script/artifact (compact-archive/2026-12-governance)"
        if (cand.startswith("decisions/")
                and f".syzygy/governance/{cand}" in COMPACT_RETIRED_FILES):
            return "retired historical decision record (compact-archive/2026-12-governance)"
        if (cand.startswith("governance/decisions/")
                and f".syzygy/{cand}" in COMPACT_RETIRED_FILES):
            return "retired historical decision record (compact-archive/2026-12-governance)"
    return None


def _d10_retired_target(target):
    return (target in D10_RETIRED_SCRIPTS or f"{target}.py" in D10_RETIRED_SCRIPTS
            or any(full.endswith("/" + target) for full in D10_RETIRED_SCRIPTS))


#: The Polaris v1 archive (owner direction 2026-12-07, tag `polaris-v1-final`).
POLARIS_V1_ARCHIVE = "openspec/changes/archive/polaris-v1/"
POLARIS_V1_REMOVED_MANIFEST = "docs/archive/polaris-v1-removed-paths.txt"
_POLARIS_V1_CACHE = {}


def _polaris_v1_estate(root=None):
    """(archived change names, removed paths, their directories and tails)."""
    root = get_root() if root is None else root
    if root not in _POLARIS_V1_CACHE:
        archive = os.path.join(root, POLARIS_V1_ARCHIVE)
        names = frozenset(
            name for name in (os.listdir(archive) if os.path.isdir(archive) else ())
            if os.path.isdir(os.path.join(archive, name))
            and not os.path.exists(os.path.join(root, "openspec/changes", name)))
        manifest = os.path.join(root, POLARIS_V1_REMOVED_MANIFEST)
        removed = set()
        if os.path.isfile(manifest):
            with open(manifest, encoding="utf-8") as fh:
                removed = {line.strip() for line in fh
                           if line.strip() and not line.startswith("#")}
        reach = set()
        for path in removed:
            parts = path.split("/")
            for i in range(len(parts)):
                reach.add("/".join(parts[i:]))
            for i in range(1, len(parts)):
                reach.add("/".join(parts[:i]))
        _POLARIS_V1_CACHE[root] = (names, frozenset(reach))
    return _POLARIS_V1_CACHE[root]


def _polaris_v1_archived(rel, target, root=None):
    """Why an unresolved reference is Polaris v1 history, or None."""
    names, reach = _polaris_v1_estate(root)
    if rel.startswith(POLARIS_V1_ARCHIVE):
        return "cited from the Polaris v1 archive"
    bare = target.split("#", 1)[0]
    while bare.startswith("../") or bare.startswith("./"):
        bare = bare.split("/", 1)[1]
    bare = bare.rstrip("/")
    parts = bare.split("/")
    for lead in (("openspec", "changes"), ("changes",)):
        if (tuple(parts[:len(lead)]) == lead
                and len(parts) > len(lead)
                and parts[len(lead)] in names):
            return "specification moved to the Polaris v1 archive"
    if bare and bare in reach:
        return "removed by the Polaris v1 archive"
    return None


SIGNED_PACKAGE_MOVED_TARGETS = {
    (f"{CANDIDATES}/polaris-dossier-local-agent-mode-v1-1/IMPACT-LEDGER.md",
     "openspec/changes/polaris-non-governed-narrative-profile/proposed/polaris-generation/spec.md"):
        "signed v1.1 bytes; the narrative-profile adoption moved the spec to specs/",
}


def cg1_links(paths, res):
    all_paths = set(paths)
    n_links = n_paths = 0
    broken_links, broken_paths, forward, historical, vendor_gap, reviewer = \
        [], [], set(), [], [], []
    dead_routes = []

    installed_examined = []
    installed_verified = []
    installed_findings = []

    has_candidate_rfcs = any(p.startswith(CANDIDATE_RFCS) for p in all_paths)

    def classify(rel, t, bucket):
        if rel.startswith(INSTALLED_RFCS) and has_candidate_rfcs:
            reference = f"{rel} -> {t}"
            installed_examined.append(reference)
            candidate = _candidate_twin(rel, all_paths)
            if candidate is None:
                installed_findings.append(
                    f"{reference} — installed module has no candidate twin; "
                    f"shape (M)'s fallback cannot be evaluated")
            elif not _resolve(candidate, t, all_paths):
                installed_findings.append(
                    f"{reference} — candidate twin `{candidate}` does not "
                    f"resolve the same relative target; shape (M)'s disclosed "
                    f"fallback is false")
            else:
                installed_verified.append(reference)
        elif rel.startswith(INSTALLED_RFCS):
            historical.append(f"{rel} -> {t} — archived candidate-tree relative ref (COMPACT-02)")
        elif _is_vendored_gap(rel, t):
            vendor_gap.append(f"{rel} -> {t}")
        elif RFCS_ROUTE.match(t) and _is_active_lane(rel):
            dead_routes.append(f"{rel} -> {t}")
        elif _is_historical_packet(t):
            historical.append(f"{rel} -> {t}")
        elif _d10_retired_target(t):
            historical.append(f"{rel} -> {t} — deleted by D10 F-5")
        elif _compact_archived_target(rel, t):
            historical.append(f"{rel} -> {t} — {_compact_archived_target(rel, t)}")
        elif (rel, t) in SIGNED_PACKAGE_MOVED_TARGETS:
            historical.append(f"{rel} -> {t} — {SIGNED_PACKAGE_MOVED_TARGETS[(rel, t)]}")
        elif _polaris_v1_archived(rel, t):
            historical.append(f"{rel} -> {t} — {_polaris_v1_archived(rel, t)}")
        elif _is_frozen_lane(rel):
            reviewer.append(f"{rel} -> {t}")
        else:
            bucket.append(f"{rel} -> {t}")

    for rel in md_files(paths):
        txt = read(rel)
        # A link written inside an inline code span is an example, not a link.
        link_txt = re.sub(r"`[^`\n]*`", lambda c: " " * len(c.group(0)), txt)
        for m in MD_LINK.finditer(link_txt):
            t = m.group("t").split("#")[0].strip()
            if not t or t.startswith(EXTERNAL):
                continue
            n_links += 1
            if is_forward_ref(t):
                forward.add(t)
                continue
            if not _resolve(rel, t, all_paths):
                classify(rel, t, broken_links)
        for m in CODE_PATH.finditer(txt):
            t = m.group("t")
            if "/" not in t or t.startswith(EXTERNAL):
                continue
            # `_bootstrap/**` is git-excluded by design; CG-12 owns it.
            if t.startswith("_bootstrap/"):
                continue
            n_paths += 1
            if is_forward_ref(t):
                forward.add(t)
                continue
            if not _resolve(rel, t, all_paths):
                classify(rel, t, broken_paths)

    if n_links == 0:
        res.add("WARN", "CG-1a  markdown links resolve", 0, 0, "link",
                note="nothing examined — check verified nothing")
    else:
        res.add("FAIL" if broken_links else "OK", "CG-1a  markdown links resolve",
                n_links, len(broken_links), "link",
                details=sorted(set(broken_links)))
    if n_paths == 0:
        res.add("WARN", "CG-1b  code-span path references resolve", 0, 0, "reference",
                note="nothing examined — check verified nothing")
    else:
        res.add("FAIL" if broken_paths else "OK",
                "CG-1b  code-span path references resolve",
                n_paths, len(broken_paths), "reference",
                details=sorted(set(broken_paths)))
    res.add("WARN", "CG-1c  declared forward references", len(forward), 0, "target",
            note="skipped by design — an owner act creates these",
            details=sorted(forward))
    uniq_inst = sorted(set(installed_examined))
    uniq_inst_findings = sorted(set(installed_findings))
    uniq_inst_verified = sorted(set(installed_verified))
    res.add("FAIL" if uniq_inst_findings else "WARN",
            "CG-1i  installed-tree path strings (P-33 shape (M))",
            len(uniq_inst), len(uniq_inst_findings), "reference",
            note=("candidate-tree fallback verified for every installed "
                  "reference; installed modules remain non-self-contained "
                  "under P-33 shape (M)"
                  if not uniq_inst_findings else
                  "one or more installed references lack the candidate-tree "
                  "fallback promised by P-33 shape (M)"),
            details=(uniq_inst_findings
                     + [f"[verified candidate fallback] {r}"
                        for r in uniq_inst_verified]))
    uniq_hist = sorted(set(historical))
    res.add("WARN", "CG-1d  frozen-packet references", len(uniq_hist), 0,
            "reference",
            note="unresolvable in a clone by construction — the rev9 working "
                 "packet lived under the git-excluded `_bootstrap/`; a dead "
                 "route into `rfcs/**` from active material is CG-1g, not "
                 "this bucket",
            details=uniq_hist)
    uniq_dead = sorted(set(dead_routes))
    res.add("FAIL" if uniq_dead else "OK",
            "CG-1g  active routes into `rfcs/**` resolve", len(uniq_dead),
            len(uniq_dead), "route",
            note=("the target is supposed to exist in this tree — unlike a "
                  "`_bootstrap/` reference, which is absent by design"
                  if uniq_dead else
                  "no active-lane route into `rfcs/**` is dead"),
            details=[f"{d} — the contract package exists in this repository, "
                     f"so this route is broken, not by-design absent"
                     for d in uniq_dead])
    allow_present = [f"{p} — {r}" for p, r in DEAD_ROUTE_ALLOW
                     if p in all_paths]
    res.add("WARN", "CG-1h  dead-route allowlist", len(allow_present), 0,
            "file", note="active-lane files whose job is to name paths that "
                         "no longer exist", details=allow_present)
    uniq_rev = sorted(set(reviewer))
    res.add("WARN", "CG-1f  frozen-lane path references", len(uniq_rev), 0,
            "reference",
            note="raw reviewer output and superseded round records — never "
                 "edited, so classified and printed rather than failed",
            details=uniq_rev)
    uniq_gap = sorted(set(vendor_gap))
    res.add("WARN", "CG-1e  vendored-substrate scope gaps", len(uniq_gap), 0,
            "reference",
            note="deliberately not vendored — GOVERNANCE-SUBSTRATE-LOCK.yaml "
                 "th_engineering.vendored.scope_note names the boundary",
            details=uniq_gap)


# --------------------------------------------------------------- fixtures

def _selftest_dead_route(active):
    with tempfile.TemporaryDirectory(prefix="cg1g-selftest-") as d:
        rel = (f"{CANDIDATES}/TASK-INDEX.md" if active
               else f"{CANDIDATES}/round-2026-08d/reviews/RD-X-RAW.md")
        full = os.path.join(d, rel)
        os.makedirs(os.path.dirname(full))
        with open(full, "w", encoding="utf-8") as fh:
            fh.write("route: `rfcs/RFC-0010-mission-control-autonomy.md`\n")
        with temporary_root(d):
            c = Cap()
            cg1_links([rel], c)
            row = c.row("CG-1g")
            return bool(row) and (row[0] == "FAIL") == bool(active)


def _selftest_code_span_link(body, existing=()):
    with tempfile.TemporaryDirectory(prefix="cg1a-selftest-") as d:
        paths = ["doc.md", *existing]
        for rel in paths:
            with open(os.path.join(d, rel), "w", encoding="utf-8") as fh:
                fh.write(body if rel == "doc.md" else "target\n")
        with temporary_root(d):
            c = Cap()
            cg1_links(paths, c)
            return c.row("CG-1a")


def _selftest_installed_fallback(kind):
    with tempfile.TemporaryDirectory(prefix="cg1i-selftest-") as d:
        installed = f"{INSTALLED_RFCS}RFC-0001/module.md"
        candidate = f"{CANDIDATE_RFCS}RFC-0001/module.md"
        history = f"{CANDIDATES}/history/source.md"
        target = ("../../../history/source.md" if kind == "wrong-depth"
                  else "../../history/source.md")
        paths = [installed, history]
        if kind != "missing-twin":
            paths.append(candidate)
        for rel in paths:
            full = os.path.join(d, rel)
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w", encoding="utf-8") as fh:
                fh.write((f"source: `{target}`\n"
                          if rel in (installed, candidate) else "source\n"))
        with temporary_root(d):
            c = Cap()
            cg1_links(paths, c)
            return c.row("CG-1i")


def _cg1_fixtures():
    cases = []

    with tempfile.TemporaryDirectory() as estate:
        os.makedirs(os.path.join(estate, POLARIS_V1_ARCHIVE, "dossier-old"))
        os.makedirs(os.path.join(estate, POLARIS_V1_ARCHIVE, "kept-change"))
        os.makedirs(os.path.join(estate, "openspec/changes/kept-change"))
        os.makedirs(os.path.join(estate, "docs/archive"))
        with open(os.path.join(estate, POLARIS_V1_REMOVED_MANIFEST), "w",
                  encoding="utf-8") as fh:
            fh.write("# header\npackages/old-pkg/src/screen.ts\nscripts/old_tool.py\n")

        def arch(rel, t):
            return _polaris_v1_archived(rel, t, root=estate)

        cases.append((
            "Polaris v1 archive: a moved change, a removed path, its tail and its directory are history",
            arch("docs/x.md", "openspec/changes/dossier-old/tasks.md") is not None
            and arch("openspec/README.md", "changes/dossier-old/") is not None
            and arch("docs/x.md", "../../packages/old-pkg/src/screen.ts#L3") is not None
            and arch("docs/x.md", "src/screen.ts") is not None
            and arch("docs/x.md", "packages/old-pkg") is not None
            and arch(POLARIS_V1_ARCHIVE + "dossier-old/tasks.md", "anything/else.md") is not None,
        ))
        cases.append((
            "Polaris v1 archive: a live change, an unlisted path and a partial name stay findings",
            arch("docs/x.md", "openspec/changes/kept-change/tasks.md") is None
            and arch("docs/x.md", "openspec/changes/never-existed/tasks.md") is None
            and arch("docs/x.md", "packages/old-pkg/src/other.ts") is None
            and arch("docs/x.md", "screen") is None
            and arch("docs/x.md", "old-pkg/src") is None
            and arch("openspec/changes/archive/other/x.md", "gone.md") is None,
        ))

    history_dir = "docs/evidence/polaris-understanding-reconciliation-2026-09-28/"
    cases.append((
        "raw-review shape covers the reconciliation's history reviews only",
        is_raw_review_path(history_dir + "HISTORY-REVIEW-12-RAW.md")
        and not is_raw_review_path(history_dir + "HISTORY-REVIEW-03-RAW.md")
        and not is_raw_review_path(history_dir + "HISTORY-READING.md")
        and not is_raw_review_path("docs/evidence/other/HISTORY-REVIEW-1-RAW.md")
        and not is_raw_review_path("x/" + history_dir + "HISTORY-REVIEW-1-RAW.md")
        and not is_raw_review_path(history_dir + "HISTORY-REVIEW-1-RAW.md.orig"),
    ))
    m1f_dir = "docs/evidence/syzygy-x0j4/m1f/assessment-2026-12-08/"
    cases.append((
        "raw-review shape covers the M1-F assessment raw only",
        is_raw_review_path(m1f_dir + "M1F-ASSESSMENT-RAW.md")
        and not is_raw_review_path(m1f_dir + "brief.md")
        and not is_raw_review_path(m1f_dir + "M1F-ASSESSMENT-RAW.md.orig")
        and not is_raw_review_path("docs/evidence/syzygy-x0j4/m1f/M1F-ASSESSMENT-RAW.md")
        and not is_raw_review_path("docs/evidence/syzygy-x0j4/m1f/real-2026-12-08/M1F-ASSESSMENT-RAW.md"),
    ))
    cases.append((
        "raw-review lane covers a new round's reviews directory",
        is_raw_review_path(f"{CANDIDATES}/round-2026-08f/reviews/RD-47-x-RAW.md")
        and is_raw_review_path(f"{CANDIDATES}/reviews/x.md"),
    ))
    cases.append((
        "raw-review lane requires a whole path segment",
        not is_raw_review_path(f"{CANDIDATES}/round-2026-08f/reviews-summary.md")
        and not is_raw_review_path(f"{CANDIDATES}/round-2026-08f/previews/x.md"),
    ))
    cases.append((
        "raw-review lane is scoped to the candidate tree",
        not is_raw_review_path("scripts/reviews/x.md")
        and not is_raw_review_path(".syzygy/governance/decisions/reviews/x.md"),
    ))
    cases.append((
        "implementation-review raw output is verbatim by suffix",
        is_raw_review_path("docs/reviews/R-POLARIS-SPEC-CONFIRMATION-RAW.md")
        and not is_raw_review_path("docs/reviews/R-POLARIS-SPEC-CONFIRMATION.md")
        and not is_raw_review_path("docs/reviews/RAW.md"),
    ))
    cases.append((
        "raw review is a verbatim source; an active file is not",
        verbatim_source(f"{CANDIDATES}/round-2026-08f/reviews/RD-47-x-RAW.md")
        and not verbatim_source(f"{CANDIDATES}/round-2026-08f/SOME-ACTIVE-FILE.md"),
    ))

    cases.append(("CG-1g dead active-lane route into rfcs/ detected",
                  _selftest_dead_route(active=True)))
    cases.append(("CG-1g dead route inside a frozen lane is classified, "
                  "not failed",
                  _selftest_dead_route(active=False)))

    row = _selftest_code_span_link("[real](no-such-real.md)\n")
    cases.append(("CG-1a a broken link outside a code span is still checked",
                  row[0] == "FAIL" and row[2] == 1 and row[3] == 1
                  and row[4] == ["doc.md -> no-such-real.md"]))
    row = _selftest_code_span_link("example: `[text](no-such-span.md)`\n")
    cases.append(("CG-1a a broken link inside a code span is not counted",
                  row[0] == "WARN" and row[2] == 0 and row[3] == 0))
    row = _selftest_code_span_link(
        "`[text](no-such-span.md)` then [real](no-such-real.md)\n")
    cases.append(("CG-1a a code span does not hide a real broken link beside it",
                  row[0] == "FAIL" and row[2] == 1
                  and row[4] == ["doc.md -> no-such-real.md"]))
    row = _selftest_code_span_link(
        "[ok](other.md) and `[text](no-such-span.md)`\n", existing=("other.md",))
    cases.append(("CG-1a a resolving link beside a broken one in a span passes",
                  row[0] == "OK" and row[2] == 1 and row[3] == 0))

    row = _selftest_installed_fallback("valid")
    cases.append(("CG-1i valid candidate fallback is verified and disclosed",
                  row[0] == "WARN" and row[2] == 1 and row[3] == 0))
    row = _selftest_installed_fallback("wrong-depth")
    cases.append(("CG-1i unresolved candidate fallback detected",
                  row[0] == "FAIL" and row[3] == 1))

    cases.append((
        "COMPACT-02 prefix exemption covers archived candidates/reviews/scripts/decisions only",
        _compact_archived_target("README.md", ".syzygy/governance/contracts/candidates/TASK-ROUTER.md") is not None
        and _compact_archived_target("README.md", "docs/reviews/R-OLD-RAW.md") is not None
        and _compact_archived_target("README.md", "docs/reviews/syzygy-x0j4/R-OLD.md") is not None
        and _compact_archived_target("README.md", "docs/review-campaigns/C1.md") is not None
        and _compact_archived_target("README.md", "scripts/check_act_ledger.py") is not None
        and _compact_archived_target("README.md", "decisions/WAVE-A-INSTALL-SHAPE-DECISION.md") is not None,
    ))
    cases.append((
        "COMPACT-02 prefix exemption stays strict on pinned active reviews, live scripts, and live decisions",
        _compact_archived_target(
            "README.md",
            "docs/reviews/trajectory-launch-gate/LG-2026-12-06-95c09387-RAW.md",
        ) is None
        and _compact_archived_target("README.md", "scripts/not_a_retired_script.py") is None
        and _compact_archived_target("README.md", "check_act_ledger.py") is None
        and _compact_archived_target("README.md", ".syzygy/governance/decisions/NOT-RETIRED.md") is None
        and _compact_archived_target("README.md", "decisions/NOT-RETIRED.md") is None,
    ))
    return cases


@check(
    "CG-1",
    owner=(
        "mechanical — a path reference resolves in a clone or it does "
        "not; the citing file states the claim"
    ),
    fixtures=(_cg1_fixtures,),
    order=1,
)
def _run_cg1(ctx):
    cg1_links(ctx.existing, ctx.res)
