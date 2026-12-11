"""Registry-backed meta-checks: CG-24 (selftest coverage) and CG-25 (check owners)."""

from __future__ import annotations

import re

from governance_checks.common import Cap
from governance_checks.registry import (
    REGISTRY,
    CheckRegistry,
    CheckSpec,
    RegistryError,
    check,
    check_family,
)

CHECK_ID = re.compile(r"^(CG-\d+)")


# --------------------------------------------------------------- CG-24

def cg24_selftest_coverage(res, covered=None, reported=None, registry=None):
    """Report selftest fixture coverage directly from the `@check` registry.

    CG-24 no longer greps `check_governance.py`'s source text: the `@check`
    registry structurally enforces non-empty callable fixtures at import time,
    and CG-24 compares the registered fixture families against the families
    reported on this run.
    """
    reg = REGISTRY if registry is None else registry
    covered_set = reg.fixture_families() if covered is None else set(covered)
    if reported is None:
        reported = [s[1] for s in res.summaries] + ["CG-24  self",
                                                    "CG-25  self"]
    families, seen = [], set()
    for name in reported:
        m = CHECK_ID.match(name.strip())
        if m and m.group(1) not in seen:
            seen.add(m.group(1))
            families.append(m.group(1))
    uncovered = [f for f in families if f not in covered_set]
    orphan = sorted(covered_set - set(families))
    details = []
    if uncovered:
        details.append(f"no `--selftest` fixture: {', '.join(uncovered)}")
    if orphan:
        details.append(f"fixtures naming a check the battery did not report: "
                       f"{', '.join(orphan)}")
    res.add("WARN", "CG-24  selftest coverage reported", len(families),
            len(details), "check family",
            note=(f"{len(families) - len(uncovered)} of {len(families)} check "
                  f"families have at least one fixture — quote this figure, "
                  f"never 'every check'" if families else "nothing examined"),
            details=details)


def _raises(exc_type, fn):
    try:
        fn()
    except exc_type:
        return True
    return False


def _cg24_fixtures():
    cases = []

    c = Cap()
    cg24_selftest_coverage(c, covered={"CG-13"},
                           reported=["CG-13  deps", "CG-99  invented"])
    cases.append(("CG-24 uncovered check family detected",
                  any("CG-99" in d for d in c.rows[0][4])))

    c = Cap()
    cg24_selftest_coverage(c, covered={"CG-77"},
                           reported=["CG-13  deps"])
    cases.append(("CG-24 fixture naming an unreported check detected",
                  any("did not report" in d for d in c.rows[0][4])))

    def _dummy_fixture():
        return [("dummy", True)]

    def _dummy_runner(_ctx):
        return None

    # Structural registry enforcement (AC 3): omitting or emptying owner or
    # fixtures must fail at registration/import time.
    reg_no_owner = CheckRegistry()
    cases.append((
        "CG-24 registry rejects missing or empty owner at registration",
        _raises(TypeError, lambda: reg_no_owner.register(
            "CG-90", fixtures=(_dummy_fixture,), order=90)(_dummy_runner))
        and _raises(RegistryError, lambda: reg_no_owner.register(
            "CG-90", owner="   ", fixtures=(_dummy_fixture,), order=90)(_dummy_runner)),
    ))

    reg_no_fix = CheckRegistry()
    cases.append((
        "CG-24 registry rejects missing or empty fixtures at registration",
        _raises(TypeError, lambda: reg_no_fix.register(
            "CG-91", owner="mechanical", order=91)(_dummy_runner))
        and _raises(RegistryError, lambda: reg_no_fix.register(
            "CG-91", owner="mechanical", fixtures=(), order=91)(_dummy_runner)),
    ))

    reg_bad_fix = CheckRegistry()
    cases.append((
        "CG-24 registry rejects non-callable fixture at registration",
        _raises(RegistryError, lambda: reg_bad_fix.register(
            "CG-92", owner="mechanical", fixtures=("not-callable",), order=92)(_dummy_runner)),
    ))

    reg_dup = CheckRegistry()
    reg_dup.register(
        "CG-93", owner="mechanical", fixtures=(_dummy_fixture,), order=93
    )(_dummy_runner)
    cases.append((
        "CG-24 registry rejects duplicate check id at registration",
        _raises(RegistryError, lambda: reg_dup.register(
            "CG-93", owner="mechanical", fixtures=(_dummy_fixture,), order=94)(_dummy_runner)),
    ))

    reg_tampered = CheckRegistry()
    reg_tampered._specs["CG-94"] = CheckSpec(
        check_id="CG-94", runner=_dummy_runner, owner="", fixtures=(), order=94
    )
    cases.append((
        "CG-24 registry finalize rejects missing owner or fixtures",
        _raises(RegistryError, reg_tampered.finalize),
    ))

    reg_empty_fx = CheckRegistry()
    reg_empty_fx.register(
        "CG-95", owner="mechanical", fixtures=(lambda: [],), order=95
    )(_dummy_runner)
    reg_multi_empty_fx = CheckRegistry()
    reg_multi_empty_fx.register(
        "CG-96",
        owner="mechanical",
        fixtures=(_dummy_fixture, lambda: []),
        order=96,
    )(_dummy_runner)
    cases.append((
        "CG-24 registry selftest rejects fixture returning zero cases",
        _raises(RegistryError, reg_empty_fx.collect_selftest_cases)
        and _raises(RegistryError, reg_multi_empty_fx.collect_selftest_cases),
    ))

    reg_finalized = CheckRegistry()
    deferred = reg_finalized.register(
        "CG-97", owner="mechanical", fixtures=(_dummy_fixture,), order=97
    )
    reg_finalized.register(
        "CG-98", owner="mechanical", fixtures=(_dummy_fixture,), order=98
    )(_dummy_runner)
    reg_finalized.finalize()
    cases.append((
        "CG-24 registry rejects registration after finalize",
        _raises(RegistryError, lambda: reg_finalized.register(
            "CG-99", owner="mechanical", fixtures=(_dummy_fixture,), order=99))
        and _raises(RegistryError, lambda: deferred(_dummy_runner)),
    ))
    return cases


@check(
    "CG-24",
    owner="mechanical — which check families have a fixture, computed",
    fixtures=(_cg24_fixtures,),
    order=240,
)
def _run_cg24(ctx):
    cg24_selftest_coverage(ctx.res)


# --------------------------------------------------------------- CG-25

def cg25_check_owners(res, reported=None, owners=None, registry=None):
    """Every check the battery reports names the rule it enforces."""
    reg = REGISTRY if registry is None else registry
    owners_map = reg.owners() if owners is None else owners
    advisory = reg.advisory_rules()
    python_only = reg.python_only_rules()
    candidate_home = reg.candidate_home_rules()
    if reported is None:
        reported = [s[1] for s in res.summaries] + ["CG-25  self"]
    families, seen = [], set()
    for name in reported:
        fam = check_family(name)
        if fam and fam not in seen:
            seen.add(fam)
            families.append(fam)
    missing = [f for f in families if f not in owners_map]
    orphan = sorted(set(owners_map) - set(families))
    findings = [f"{f} — reported by the battery and absent from "
                f"CHECK_OWNERS; a FAIL nobody can attribute to a rule is a "
                f"FAIL nobody can act on" for f in missing]
    details = list(findings)
    if orphan:
        details.append(f"CHECK_OWNERS names a check the battery did not "
                       f"report: {', '.join(orphan)}")
    downgraded = getattr(res, "downgraded", [])
    for fam in sorted(set(owners_map) & set(families)):
        if fam in advisory:
            details.append(f"[downgraded] {fam} — {advisory[fam]}")
    res.add("FAIL" if findings else ("OK" if families else "WARN"),
            "CG-25  every check names its authoritative rule", len(families),
            len(findings), "check family",
            note=(f"{len(families) - len(missing)} of {len(families)} "
                  f"attributed; {len(advisory)} downgraded to WARN "
                  f"({len(python_only)} with no written owner, "
                  f"{len(candidate_home)} with a candidate one)"
                  f"{f'; {len(downgraded)} fired this run' if downgraded else ''}"
                  if families else "nothing examined"),
            details=details)


def _cg25_fixtures():
    cases = []
    c = Cap()
    cg25_check_owners(c, reported=["CG-99  invented"],
                      owners={"CG-13": "mechanical"})
    cases.append(("CG-25 unattributed check family detected",
                  c.rows[0][0] == "FAIL"))

    c = Cap()
    cg25_check_owners(c, reported=["CG-13  deps"],
                      owners={"CG-13": "mechanical", "CG-77": "gone"})
    cases.append(("CG-25 owner entry for an unreported check reported",
                  c.rows[0][0] == "OK"
                  and any("did not report" in d for d in c.rows[0][4])))
    return cases


@check(
    "CG-25",
    owner=(
        "mechanical — this table's own completeness over the "
        "FAIL-capable checks reported this run"
    ),
    fixtures=(_cg25_fixtures,),
    order=250,
)
def _run_cg25(ctx):
    cg25_check_owners(ctx.res)
