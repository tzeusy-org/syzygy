#!/usr/bin/env python3
"""Repository-wide governance checks for Syzygy — read-only, portable.

Run from the repository root:

    python3 scripts/check_governance.py

Exit status: 0 = no findings, 1 = at least one FAIL finding, 2 = usage error.

This file is the thin CLI entry point and compatibility facade over the
`@check` registry in `scripts/governance_checks/`. Each family module registers
its checks with mandatory `owner` and `fixtures` metadata, validated at import
time by `REGISTRY.finalize()`:

  * `governance_checks/links.py`                  — CG-1 (1a..1i)
  * `governance_checks/hygiene.py`                — CG-2, CG-3, CG-9, CG-10, CG-11, CG-12
  * `governance_checks/banners.py`                — CG-4 (4a, 4b), CG-5, CG-8
  * `governance_checks/contracts.py`              — CG-13, CG-14, CG-17
  * `governance_checks/measurements.py`           — CG-18, CG-20, CG-21
  * `governance_checks/substrate.py`              — CG-19 (19, 19b)
  * `governance_checks/vocabulary.py`             — CG-16, CG-22 (22, 22b, 22c), CG-23
  * `governance_checks/battery_and_boundaries.py` — CG-26, CG-28
  * `governance_checks/currency.py`               — CG-27
  * `governance_checks/meta.py`                   — CG-24, CG-25

Design constraints (charter §17, "public, portable validation"):

  * **Repository-relative.** The repo root is derived from this file's own
    location; no founder-machine absolute path is ever resolved.
  * **Standard library only**, Python 3.10+. No installs, no network.
  * **Read-only.** Never writes, moves, or rewrites a governance artifact.
  * **Every summary line states its denominator** (VIS-2).
  * **Structural attribution & selftest coverage.** Every registered check
    declares a non-empty `owner` and callable `fixtures`; omitting either fails
    at import time.

Status vocabulary: OK (examined > 0, no findings) · WARN (nothing examined, or
a report-only observation) · FAIL (findings that fail the run).
"""

from __future__ import annotations

import argparse
import functools
import os
import sys

_SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
if _SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, _SCRIPTS_DIR)

from governance_checks import (  # noqa: E402
    REGISTRY,
    CheckRegistry,
    CheckSpec,
    RegistryError,
    Results,
    RunContext,
    banners,
    battery_and_boundaries,
    check,
    check_family,
    common,
    contracts,
    currency,
    hygiene,
    links,
    measurements,
    meta,
    substrate,
    vocabulary,
)
from governance_checks.banners import (  # noqa: E402
    BUDGETS,
    DEFAULT_LOAD,
    TOKENS_PER_WORD,
    TOOL_BLOCK_START,
    _authored_words,
)
from governance_checks.common import (  # noqa: E402
    ACCEPTANCE_RECORD,
    ACT_RECORD_PATH,
    AGENT_ADOPTIONS,
    BANNER_SCAN_LINES,
    CANDIDATES,
    CANDIDATE_RFCS,
    CRAFT,
    DECISIONS,
    DOCTRINE,
    FIXTURES_DIR,
    FORWARD_REFS,
    INSTALLED_RFCS,
    LOAD_MAP,
    PENDING,
    PERFORMED_ACT_RECORD,
    RFCS_DIR,
    ROUTING_MATRIX,
    SELF_REL,
    SUBSTRATE_LOCK,
    SUPERSEDED_BANNER,
    TERM_REGISTRY,
    TOPOLOGY_CANDIDATES,
    VENDORED_EXTERNAL,
    VERBATIM_SOURCES,
    d10_supersession,
    is_forward_ref as _is_forward,
    is_raw_review_path as _is_raw_review,
    load_sibling as _load_sibling,
    md_files,
    mutate as _mutate,
    temporary_root,
    verbatim_source as _verbatim_source,
)

# Public mutable repo root: callers such as build_contract_readability_restyle.py
# point `governance.ROOT = str(scratch)` before invoking check functions in-process.
ROOT = common.get_root()

# Registry-derived attribution and advisory tables (kept for callers & introspection).
CHECK_OWNERS = REGISTRY.owners()
PYTHON_ONLY_RULES = REGISTRY.python_only_rules()
CANDIDATE_HOME_RULES = REGISTRY.candidate_home_rules()
REPORT_ONLY_RULES = REGISTRY.report_only_rules()
ADVISORY_RULES = REGISTRY.advisory_rules()


def _with_module_root(fn):
    """Sync this facade's `ROOT` into `governance_checks.common` for the call."""
    @functools.wraps(fn)
    def wrapped(*args, **kwargs):
        with temporary_root(ROOT):
            return fn(*args, **kwargs)
    return wrapped


# Compatibility re-exports of corpus helpers and every check function.
corpus_paths = _with_module_root(common.corpus_paths)
read = _with_module_root(common.read)
words = _with_module_root(common.words)

cg1_links = _with_module_root(links.cg1_links)
cg2_about = _with_module_root(hygiene.cg2_about)
cg3_stale_routing = _with_module_root(hygiene.cg3_stale_routing)
cg4_candidate_banners = _with_module_root(banners.cg4_candidate_banners)
cg4b_no_accepted_claim = _with_module_root(banners.cg4b_no_accepted_claim)
cg5_craft_banners = _with_module_root(banners.cg5_craft_banners)
cg8_budgets = _with_module_root(banners.cg8_budgets)
cg9_duplicate_homes = _with_module_root(hygiene.cg9_duplicate_homes)
cg10_pending_asof = _with_module_root(hygiene.cg10_pending_asof)
cg11_ignored = _with_module_root(hygiene.cg11_ignored)
cg12_bootstrap_sources = _with_module_root(hygiene.cg12_bootstrap_sources)
cg13_dependency_graph = _with_module_root(contracts.cg13_dependency_graph)
cg14_install_routes = _with_module_root(contracts.cg14_install_routes)
cg16_term_registry_status = _with_module_root(vocabulary.cg16_term_registry_status)
cg17_routing_completeness = _with_module_root(contracts.cg17_routing_completeness)
cg18_fixture_freshness = _with_module_root(measurements.cg18_fixture_freshness)
cg19_substrate_lock = _with_module_root(substrate.cg19_substrate_lock)
cg20_load_map_states_no_measurement = _with_module_root(
    measurements.cg20_load_map_states_no_measurement
)
cg20_load_map_figures = cg20_load_map_states_no_measurement
cg21_contract_prose_states_no_measurement = _with_module_root(
    measurements.cg21_contract_prose_states_no_measurement
)
cg21_package_readme_counts = cg21_contract_prose_states_no_measurement
cg22_ambiguous_status = _with_module_root(vocabulary.cg22_ambiguous_status)
cg22c_qualifier_coverage = _with_module_root(vocabulary.cg22c_qualifier_coverage)
cg23_default_path_vocabulary = _with_module_root(vocabulary.cg23_default_path_vocabulary)
cg24_selftest_coverage = _with_module_root(meta.cg24_selftest_coverage)
cg25_check_owners = _with_module_root(meta.cg25_check_owners)
cg26_battery_parity = _with_module_root(battery_and_boundaries.cg26_battery_parity)
cg27_default_path_currency = _with_module_root(currency.cg27_default_path_currency)
cg28_boundary_register = _with_module_root(battery_and_boundaries.cg28_boundary_register)


def selftest():
    """Run every registered check's selftest fixtures and report pass/FAIL."""
    with temporary_root(ROOT):
        cases = REGISTRY.collect_selftest_cases()
    width = max(len(n) for n, _ in cases)
    bad = 0
    for name, ok in cases:
        print(f"  {'pass' if ok else 'FAIL'}  {name.ljust(width)}")
        bad += 0 if ok else 1
    print(f"\n{len(cases)} fixtures, {bad} failing — a check that cannot fail "
          f"is not a check")
    return 1 if bad else 0


def main():
    ap = argparse.ArgumentParser(
        description="Read-only governance checks. Never rewrites anything.")
    ap.add_argument("--scope", choices=("clone", "tracked"), default="clone",
                    help="clone (default): tracked files plus untracked files "
                         "git does not ignore — what a clone will contain once "
                         "committed. tracked: `git ls-files` only.")
    ap.add_argument("--selftest", action="store_true",
                    help="run each check against a synthetic failing input "
                         "and report whether it detects the defect. Proves "
                         "the checks are not no-ops; examines no repository "
                         "file.")
    args = ap.parse_args()

    if args.selftest:
        return selftest()

    with temporary_root(ROOT):
        paths, tracked, source = common.corpus_paths(args.scope)

        existing = [p for p in paths if os.path.exists(os.path.join(ROOT, p))]
        missing = len(paths) - len(existing)
        print(f"repo root: {ROOT}")
        if source == "walk":
            print(f"scope:     filesystem walk — {len(existing)} file(s) examined. "
                  "git is unavailable here, so tracked/ignored status is Unknown: "
                  "CG-11 cannot run and `--scope tracked` is not honored. Every "
                  "other check runs over the walked corpus.\n")
        else:
            print(f"scope:     {args.scope} — {len(existing)} file(s) examined "
                  f"({len(tracked)} tracked, "
                  f"{len(existing) - len([p for p in existing if p in tracked])} "
                  f"untracked-not-ignored"
                  f"{f', {missing} listed but absent' if missing else ''})\n")

        res = Results(REGISTRY)
        ctx = RunContext(existing=existing, tracked=tracked, source=source, res=res)
        for spec in REGISTRY.ordered_checks():
            spec.runner(ctx)
        res.report()
        return 1 if res.failed() else 0


if __name__ == "__main__":
    sys.exit(main())
