"""Registry-backed family modules for `scripts/check_governance.py`.

Importing this package loads every check family module, registers all checks
via `@check(...)`, and calls `REGISTRY.finalize()` so any missing or empty
`owner` or `fixtures` declaration fails immediately at import time.
"""

from __future__ import annotations

from governance_checks import (  # noqa: F401
    banners,
    battery_and_boundaries,
    common,
    contracts,
    currency,
    hygiene,
    links,
    measurements,
    meta,
    registry,
    substrate,
    vocabulary,
)
from governance_checks.registry import (
    REGISTRY,
    CheckRegistry,
    CheckSpec,
    RegistryError,
    Results,
    RunContext,
    check,
    check_family,
)

REGISTRY.finalize()

__all__ = [
    "REGISTRY",
    "CheckRegistry",
    "CheckSpec",
    "RegistryError",
    "Results",
    "RunContext",
    "banners",
    "battery_and_boundaries",
    "check",
    "check_family",
    "common",
    "contracts",
    "currency",
    "hygiene",
    "links",
    "measurements",
    "meta",
    "registry",
    "substrate",
    "vocabulary",
]
