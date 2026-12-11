"""Shared stdlib-only mechanisms for Syzygy's Python governance tools."""

import importlib

from syzygy_gov import battery, digest, gitio, manifest, patch, report, selftest

__all__ = [
    "battery",
    "digest",
    "gitio",
    "manifest",
    "package",
    "patch",
    "recorder",
    "report",
    "selftest",
]


def __getattr__(name: str):
    if name in ("package", "recorder"):
        return importlib.import_module(f"syzygy_gov.{name}")
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
