"""@check registry, structural owner/fixture enforcement, and Results reporter."""

from __future__ import annotations

from dataclasses import dataclass
import re

CHECK_ID_RE = re.compile(r"^CG-\d+$")
CHECK_FAMILY_RE = re.compile(r"\s*(CG-\d+)")

VALID_ADVISORY_KINDS = ("report_only", "python_only", "candidate_home")

REPORT_ONLY_NOTE = (
    "report-only since 2026-11-22 (syzygy-yjoq): prose lint warns, never fails"
)


class RegistryError(ValueError):
    """Raised at import/registration time when a check breaks structural invariants."""


def check_family(name):
    """`CG-7a  manifest digests valid...` -> `CG-7`. Empty for a non-CG row."""
    m = CHECK_FAMILY_RE.match(name or "")
    return m.group(1) if m else ""


@dataclass(frozen=True)
class RunContext:
    """Inputs supplied to every registered check runner during a repository run."""
    existing: list[str]
    tracked: set[str]
    source: str
    res: Results


@dataclass(frozen=True)
class CheckSpec:
    """Immutable metadata and runner for one registered governance check family."""
    check_id: str
    runner: object
    owner: str
    fixtures: tuple
    order: int
    advisory_kind: str | None = None
    advisory_reason: str | None = None
    report_only: bool = False


def _validate_owner(check_id, owner):
    if not isinstance(owner, str) or not owner.strip():
        raise RegistryError(
            f"{check_id}: check must declare a non-empty `owner` string"
        )


def _validate_fixtures(check_id, fixtures):
    if not isinstance(fixtures, (tuple, list)) or len(fixtures) == 0:
        raise RegistryError(
            f"{check_id}: check must declare a non-empty tuple/list of callable `fixtures`"
        )
    for idx, fx in enumerate(fixtures):
        if not callable(fx):
            raise RegistryError(
                f"{check_id}: fixture[{idx}] is not callable ({type(fx).__name__})"
            )


def _validate_advisory(check_id, advisory_kind, advisory_reason):
    if advisory_kind is None:
        if advisory_reason is not None:
            raise RegistryError(
                f"{check_id}: `advisory_reason` requires `advisory_kind`"
            )
        return
    if advisory_kind not in VALID_ADVISORY_KINDS:
        raise RegistryError(
            f"{check_id}: invalid `advisory_kind` {advisory_kind!r}; "
            f"expected one of {VALID_ADVISORY_KINDS}"
        )
    if not isinstance(advisory_reason, str) or not advisory_reason.strip():
        raise RegistryError(
            f"{check_id}: `advisory_kind={advisory_kind!r}` requires a non-empty "
            f"`advisory_reason` string"
        )


class CheckRegistry:
    """Ordered registry of governance checks with structural owner/fixture enforcement.

    CG-24 (every check has a selftest fixture) and CG-25 (every check names its
    authoritative rule) are enforced structurally at registration and finalization
    time: omitting or emptying a check's `owner` or `fixtures` raises
    `RegistryError` on import.
    """

    def __init__(self):
        self._specs: dict[str, CheckSpec] = {}
        self._finalized = False

    def register(
        self,
        check_id,
        *,
        owner,
        fixtures,
        order,
        advisory_kind=None,
        advisory_reason=None,
        report_only=False,
    ):
        """Decorator registering a check family with mandatory owner and fixtures."""
        if self._finalized:
            raise RegistryError(
                f"{check_id}: cannot register check after CheckRegistry.finalize()"
            )
        if not isinstance(check_id, str) or not CHECK_ID_RE.match(check_id):
            raise RegistryError(
                f"invalid check_id {check_id!r}; expected `CG-<digits>`"
            )
        if check_id in self._specs:
            raise RegistryError(f"duplicate check registration for {check_id}")
        if not isinstance(order, int) or isinstance(order, bool):
            raise RegistryError(f"{check_id}: `order` must be an integer")
        if any(spec.order == order for spec in self._specs.values()):
            raise RegistryError(
                f"{check_id}: duplicate execution order {order}"
            )
        _validate_owner(check_id, owner)
        _validate_fixtures(check_id, fixtures)
        _validate_advisory(check_id, advisory_kind, advisory_reason)

        def decorator(fn):
            if self._finalized:
                raise RegistryError(
                    f"{check_id}: cannot register check after CheckRegistry.finalize()"
                )
            if not callable(fn):
                raise RegistryError(f"{check_id}: check runner must be callable")
            self._specs[check_id] = CheckSpec(
                check_id=check_id,
                runner=fn,
                owner=owner,
                fixtures=tuple(fixtures),
                order=order,
                advisory_kind=advisory_kind,
                advisory_reason=advisory_reason,
                report_only=bool(report_only or advisory_kind == "report_only"),
            )
            return fn

        return decorator

    def finalize(self):
        """Re-verify every registered check's structural invariants at import time."""
        if not self._specs:
            raise RegistryError("cannot finalize an empty CheckRegistry")
        seen_orders = set()
        for cid, spec in self._specs.items():
            if not isinstance(cid, str) or not CHECK_ID_RE.match(cid):
                raise RegistryError(f"invalid check_id {cid!r} in registry")
            if spec.check_id != cid:
                raise RegistryError(
                    f"registry key {cid!r} disagrees with spec.check_id {spec.check_id!r}"
                )
            if not callable(spec.runner):
                raise RegistryError(f"{cid}: runner is not callable")
            if spec.order in seen_orders:
                raise RegistryError(f"{cid}: duplicate execution order {spec.order}")
            seen_orders.add(spec.order)
            _validate_owner(cid, spec.owner)
            _validate_fixtures(cid, spec.fixtures)
            _validate_advisory(cid, spec.advisory_kind, spec.advisory_reason)
        self._finalized = True
        return self

    @property
    def finalized(self):
        return self._finalized

    def ordered_checks(self):
        return tuple(sorted(self._specs.values(), key=lambda s: s.order))

    def get(self, check_id):
        return self._specs[check_id]

    def families(self):
        return [spec.check_id for spec in self.ordered_checks()]

    def fixture_families(self):
        return {
            spec.check_id
            for spec in self._specs.values()
            if spec.fixtures
        }

    def owners(self):
        return {spec.check_id: spec.owner for spec in self.ordered_checks()}

    def python_only_rules(self):
        return {
            spec.check_id: spec.advisory_reason
            for spec in self.ordered_checks()
            if spec.advisory_kind == "python_only"
        }

    def candidate_home_rules(self):
        return {
            spec.check_id: spec.advisory_reason
            for spec in self.ordered_checks()
            if spec.advisory_kind == "candidate_home"
        }

    def report_only_rules(self):
        return {
            spec.check_id: (
                spec.advisory_reason
                if spec.advisory_kind == "report_only"
                else REPORT_ONLY_NOTE
            )
            for spec in self.ordered_checks()
            if spec.report_only
        }

    def advisory_rules(self):
        return {
            **self.report_only_rules(),
            **self.python_only_rules(),
            **self.candidate_home_rules(),
        }

    def collect_selftest_cases(self):
        """Execute every registered check's fixtures and return [(name, ok), ...]."""
        cases = []
        for spec in self.ordered_checks():
            if not spec.fixtures:
                raise RegistryError(
                    f"{spec.check_id}: declares zero selftest fixtures"
                )
            for fx in spec.fixtures:
                result = fx()
                if (
                    isinstance(result, tuple)
                    and len(result) == 2
                    and isinstance(result[0], str)
                ):
                    batch = [result]
                else:
                    batch = list(result)
                if not batch:
                    raise RegistryError(
                        f"{spec.check_id}: fixture callable {fx.__name__} "
                        f"produced zero selftest cases"
                    )
                for item in batch:
                    if (
                        not isinstance(item, tuple)
                        or len(item) != 2
                        or not isinstance(item[0], str)
                    ):
                        raise RegistryError(
                            f"{spec.check_id}: fixture callable {fx.__name__} "
                            f"yielded malformed case {item!r}"
                        )
                    cases.append((item[0], bool(item[1])))
        return cases


REGISTRY = CheckRegistry()


def check(
    check_id,
    *,
    owner,
    fixtures,
    order,
    advisory_kind=None,
    advisory_reason=None,
    report_only=False,
):
    """Module-level shorthand decorator binding checks onto the default REGISTRY."""
    return REGISTRY.register(
        check_id,
        owner=owner,
        fixtures=fixtures,
        order=order,
        advisory_kind=advisory_kind,
        advisory_reason=advisory_reason,
        report_only=report_only,
    )


class Results:
    """One summary line per check, plus finding detail lines beneath it."""

    def __init__(self, registry=None):
        self._registry = REGISTRY if registry is None else registry
        self.summaries = []
        self._fail = False
        self.downgraded = []

    def add(self, status, name, examined, findings, unit="item",
            note=None, details=()):
        fam = check_family(name)
        advisory = self._registry.advisory_rules()
        if status == "FAIL" and fam in advisory:
            status = "WARN"
            note = ((note + " — ") if note else "") + advisory[fam]
            if fam not in self.downgraded:
                self.downgraded.append(fam)
        if status == "FAIL":
            self._fail = True
        self.summaries.append((status, name, examined, findings, unit, note,
                               list(details)))

    def failed(self):
        return self._fail

    @staticmethod
    def _plural(n, unit):
        if n == 1:
            return unit
        return unit[:-1] + "ies" if unit.endswith("y") else unit + "s"

    def report(self):
        owners = self._registry.owners()
        for status, name, examined, findings, unit, note, details in self.summaries:
            line = (f"{status:4s}  {name} — {examined} "
                    f"{self._plural(examined, unit)} examined, "
                    f"{findings} finding{'' if findings == 1 else 's'}")
            if note:
                line += f" — {note}"
            print(line)
            if status == "FAIL":
                owner = owners.get(
                    check_family(name),
                    "[Unknown] — this check names no authoritative rule; "
                    "CG-25 reports it")
                print(f"        rule: {owner}")
            for d in details:
                print(f"        {d}")
        n_fail = sum(1 for s, *_ in self.summaries if s == "FAIL")
        n_warn = sum(1 for s, *_ in self.summaries if s == "WARN")
        n_ok = sum(1 for s, *_ in self.summaries if s == "OK")
        print(f"\n{n_ok} OK, {n_warn} WARN, {n_fail} FAIL "
              f"({len(self.summaries)} checks) — counts derived, not asserted")
