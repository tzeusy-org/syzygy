"""Shared paths, corpus I/O, root-context helpers, and selftest capture utilities."""

from __future__ import annotations

from contextlib import contextmanager
import importlib.util
import os
import re
import sys

SCRIPTS_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from syzygy_gov.gitio import git_stdout_lines  # noqa: E402
from syzygy_gov.report import is_raw_review  # noqa: E402

ROOT = os.path.dirname(SCRIPTS_DIR)
SELF_REL = "scripts/check_governance.py"

CANDIDATES = ".syzygy/governance/contracts/candidates"
TOPOLOGY_CANDIDATES = ".syzygy/map/topology-candidates"
CRAFT = ".syzygy/governance/policies/craft-and-care"
DOCTRINE = ".syzygy/governance/doctrine"
DECISIONS = ".syzygy/governance/decisions"

INSTALLED_RFCS = ".syzygy/governance/contracts/rfcs/"
CANDIDATE_RFCS = f"{CANDIDATES}/rfcs/"
RFCS_DIR = f"{CANDIDATES}/rfcs"
ROUTING_MATRIX = f"{CANDIDATES}/SURFACE-CLAUSE-ROUTING-MATRIX.md"
LOAD_MAP = f"{CANDIDATES}/06-CONTEXT-LOAD-MAP.md"
FIXTURES_DIR = f"{CANDIDATES}/fixtures"
SUBSTRATE_LOCK = ".syzygy/governance/policies/GOVERNANCE-SUBSTRATE-LOCK.yaml"
TERM_REGISTRY = f"{CANDIDATES}/policy-candidates/TERM-REGISTRY.md"
PENDING = f"{DECISIONS}/PENDING-OWNER-DECISIONS.md"

ACCEPTANCE_RECORD = f"{CANDIDATES}/FINAL-FOUNDATIONAL-CONTRACT-ACCEPTANCE-RECORD.md"
PERFORMED_ACT_RECORD = f"{DECISIONS}/ACCEPTANCE-ACT-RECORD.md"
ACT_RECORD_PATH = PERFORMED_ACT_RECORD
AGENT_ADOPTIONS = f"{DECISIONS}/AGENT-ADOPTIONS.md"

#: A whole artifact may be marked historical by its banner rather than at
#: each quotation. A banner in the body is not a banner, because a reader
#: must meet it before the quotation.
SUPERSEDED_BANNER = re.compile(
    r"^>?\s*[#*\s]*(SUPERSEDED|Superseded|Historical|RETIRED|Retired)\b", re.M)
BANNER_SCAN_LINES = 12

#: Artifacts that do not exist yet **by design** — an owner act creates them,
#: or they belong to a governed project that does not exist. A reference to
#: one is correct, not broken. Declared, counted, and printed on every run.
FORWARD_REFS = (
    ".syzygy/governance/decisions/ACCEPTANCE-ACT-RECORD.md",  # created by act 1
    ".syzygy/governance/decisions/AGENT-ADOPTIONS.md",        # created by the D10 act
    ".syzygy/governance/decisions/GOVERNANCE-SIMPLIFICATION-D10-ACT.md",  # the D10 act's record
    ".syzygy/governance/decisions/OWNED-REPOSITORIES.md",     # the owner's list, created by the D10 act
    ".syzygy/governance/contracts/rfcs/",                     # wave-act install home
    ".syzygy/governance/contracts/wave-manifests/",           # wave-act install home
    ".syzygy/governance/contracts/history/",                  # first-wave companion
    ".syzygy/governance/contracts/matrix-rows/",              # first-wave companion
    ".syzygy/map/topology/",                                  # act-3 install home
    ".syzygy/project.yaml",                                   # no governed project yet
    "RFC-000n",                                               # glob placeholder
    "RFC-000N",                                               # same, uppercased
)

#: Sources whose text is evidence rather than assertion: raw reviewer output
#: stored verbatim (never edited — editing it destroys what the allowlist
#: exists to protect), owner-supplied charters quoted as given, and the
#: frozen history.
VERBATIM_SOURCES = (
    f"{CANDIDATES}/reviews/",
    f"{CANDIDATES}/round-2026-08/reviews/",
    f"{CANDIDATES}/round-2026-08b/reviews/",
    f"{CANDIDATES}/round-2026-08c/reviews/",
    f"{CANDIDATES}/round-2026-08d/reviews/",
    f"{CANDIDATES}/history/",
    f"{CANDIDATES}/round-2026-08/OWNER-ROUND-CHARTER.md",
    SELF_REL,
)

#: Vendored external substrate. Copied in verbatim under an owner override so
#: a clone needs no external fetch (see `GOVERNANCE-SUBSTRATE-LOCK.yaml`).
VENDORED_EXTERNAL = (
    ".claude/skills/th-engineering/",
    ".codex/skills/th-engineering/",
    # OpenSpec's installed slash-command set (arrived with the `openspec/`
    # tool scaffold, 2026-08-15). Upstream's prose, upstream's field names.
    ".claude/commands/opsx/",
)


def get_root():
    return ROOT


def set_root(path):
    global ROOT
    ROOT = path


@contextmanager
def temporary_root(path):
    """Temporarily redirect `ROOT` for an isolated selftest or scratch check."""
    previous = get_root()
    set_root(path)
    try:
        yield path
    finally:
        set_root(previous)


def load_sibling(name):
    """Import scripts/<name>.py by path, so importers from any directory find it."""
    spec = importlib.util.spec_from_file_location(
        name, os.path.join(SCRIPTS_DIR, f"{name}.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class _D10NotPresent:
    """Stands in when `d10_supersession.py` is not beside this package (a selftest's
    partial copy of `scripts/`): D10 is then never in effect, so every check runs as before."""
    NAME = "GOVERNANCE-SIMPLIFICATION-D10"

    @staticmethod
    def state(root=None):
        return None

    @staticmethod
    def installed_targets(root=None):
        return None


try:
    d10_supersession = load_sibling("d10_supersession")
except FileNotFoundError:
    d10_supersession = _D10NotPresent


def _git(*args):
    return git_stdout_lines(get_root(), *args, timeout=60)


def corpus_paths(scope):
    """Repo-relative paths a clone would (or will) contain.

    Returns (paths, tracked_set, source). `source` is "git" normally and
    "walk" when git is unavailable.
    """
    root = get_root()
    tracked = _git("ls-files")
    if tracked is None:
        walked = []
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames
                           if d not in {".git", "__pycache__", "node_modules"}]
            for fn in filenames:
                rel = os.path.relpath(os.path.join(dirpath, fn), root)
                walked.append(rel.replace(os.sep, "/"))
        return sorted(walked), set(), "walk"
    tracked = [p for p in tracked if p]
    if scope == "tracked":
        return sorted(set(tracked)), set(tracked), "git"
    others = _git("ls-files", "--others", "--exclude-standard") or []
    return (sorted(set(tracked) | {p for p in others if p}),
            set(tracked), "git")


def read(rel):
    with open(os.path.join(get_root(), rel), encoding="utf-8", errors="replace") as fh:
        return fh.read()


def md_files(paths):
    return [p for p in paths if p.endswith(".md")]


def words(rel):
    return len(read(rel).split())


def rfc_modules():
    """Every contract module under `RFCS_DIR`, repo-relative, sorted."""
    root = get_root()
    out = []
    base = os.path.join(root, RFCS_DIR)
    for dirpath, _, names in os.walk(base):
        for n in sorted(names):
            if n.endswith(".md"):
                out.append(os.path.relpath(os.path.join(dirpath, n),
                                           root).replace(os.sep, "/"))
    return sorted(out)


def allow_hit(rel, allow):
    for prefix, reason in allow:
        if rel == prefix or rel.startswith(prefix):
            return reason
    return None


def is_forward_ref(target):
    return any(f in target or f.endswith("/" + target) or f == target
               for f in FORWARD_REFS)


def is_raw_review_path(rel):
    return is_raw_review(rel, CANDIDATES)


def verbatim_source(rel):
    return is_raw_review_path(rel) or any(rel.startswith(x) or rel == x
                                          for x in VERBATIM_SOURCES)


def mutate(text, old, new):
    """Apply a selftest fixture mutation, raising loudly instead of silently
    discriminating nothing when `old` no longer occurs in `text` (syzygy-e84)."""
    result = text.replace(old, new)
    if result == text:
        raise AssertionError(f"mutation did not apply: {old!r} not found")
    return result


class Cap:
    """Minimal Results capture double for selftest fixtures."""

    def __init__(self):
        self.rows = []

    def add(self, status, name, examined, n, unit, note=None, details=None):
        self.rows.append((status, name, examined, n, details or []))

    def row(self, prefix):
        return next((r for r in self.rows if r[1].startswith(prefix)), None)


class NoteCap(Cap):
    """Results capture double that also records summary notes."""

    def __init__(self):
        super().__init__()
        self.notes = []

    def add(self, status, name, examined, n, unit, note=None, details=None):
        self.notes.append(note or "")
        super().add(status, name, examined, n, unit, note, details)
