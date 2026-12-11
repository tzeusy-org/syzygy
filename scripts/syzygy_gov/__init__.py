"""Shared stdlib-only mechanisms for Syzygy's Python governance tools."""

import importlib

from syzygy_gov import battery, digest, gitio, manifest, patch, report, selftest

__all__ = ["battery", "digest", "gitio", "manifest", "package", "patch", "report", "selftest"]


def __getattr__(name: str):
    if name == "package":
        return importlib.import_module("syzygy_gov.package")
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
