#!/usr/bin/env python3
"""Compatibility bridge re-exporting the PWB requirement-amendment engine from ``syzygy_gov.package``.

The shared ``PatchPackage`` engine and ``Amendment`` extension live in
``scripts/syzygy_gov/package.py`` (GT-5, ``syzygy-bpyt.3.1``). Performed frozen
PWB amendment builders import this module by path, so this file keeps the
module interface and delegates all work to ``syzygy_gov.package``.
"""

from __future__ import annotations

import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
_SCRIPTS = str(ROOT / "scripts")
if _SCRIPTS not in sys.path:
    sys.path.insert(0, _SCRIPTS)

from syzygy_gov.manifest import format_manifest_rows  # noqa: E402, F401
from syzygy_gov.patch import (  # noqa: E402, F401
    DIFF_TARGET_RE,
    patch_target,
    unified_patch,
)
from syzygy_gov.package import (  # noqa: E402, F401
    BEHAVIOR_SUBJECTS,
    CANDIDATES,
    CHANGE,
    CONTRACT_COVERAGE,
    CONTRACT_INDEX,
    COVERAGE_SCRIPT,
    DECISIONS,
    DECLINED_SIBLINGS,
    DERIVED,
    GOVERNING,
    ORDER_FIXTURE_BASE,
    ORDER_FIXTURE_PATCHES,
    ORDER_FIXTURE_SHIFT,
    ORDER_FIXTURE_SHIFT_BASE,
    ORDER_FIXTURE_SHIFT_FINDINGS,
    ORDER_FIXTURE_TRIPLE,
    ORDER_FIXTURE_TRIPLE_BASE,
    ORDER_FIXTURE_TRIPLE_FINDINGS,
    ORDER_STATE_CAP,
    PATCHED,
    PENDING_SIBLINGS,
    PERFORMED_SIBLINGS,
    SOURCE_RE,
    SPEC,
    WARRANTS_RE,
    Amendment,
    PatchPackage,
    _fixture_patches,
    _replace,
    all_orders_findings,
    apply_amendment as apply,
    apply_patches,
    check_amendment as check,
    composition_findings,
    coverage_findings,
    flat,
    generated_findings,
    lost_lines,
    main_amendment as main,
    once_findings,
    order_selftest,
    patch_files,
    pending_order_findings,
    proposed_bytes,
    read_subjects,
    render_manifest,
    requirement_blocks,
    run_coverage,
    selftest_amendment as selftest,
    semantic_proposed,
    sha256,
    sibling_findings,
    spec_findings,
    structure_findings,
    write_amendment as write,
)
