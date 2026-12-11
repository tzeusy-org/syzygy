"""Unittest suite for ``scripts/check_polaris_response_ceiling_reading.py``."""

from __future__ import annotations

from collections.abc import Callable
import difflib
import os
from pathlib import Path
import shutil
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import (
    ensure_scripts_on_path,
    replace_exact,
    replace_ws,
    safe_test_id,
    temp_tree,
    write_text,
)

ensure_scripts_on_path()

import check_polaris_response_ceiling_reading as mod  # noqa: E402

VALID_DIRECTION = (
    "# Direction\n\nDecision ID: `SELFTEST-DIR-1`\n\n1. THE READING. Each response ceiling is measured on the body "
    "before any HTTP content coding is applied.\n\n2. WHAT MAY SHIP. [Q5] gzip response compression, applied only "
    "when the client accepts gzip and only when the result is smaller.\n\n3. WHAT DOES NOT CHANGE. The ceilings.\n"
)
# R-DOV27-2 M2: a Q1 (c) decline that quotes the reading and names codings.
DECLINE_DIRECTION = (
    "# Direction\n\n1. THE READING. Declined: the packet's reading, \"before any HTTP content coding is "
    "applied\", is not adopted.\n\n2. WHAT MAY SHIP. No gzip, no brotli.\n"
)


def _fixture_root(tmp: Path) -> Path:
    root = tmp / "root"
    rels = {
        mod.PACKET,
        mod.REGISTRY,
        mod.RULINGS,
        mod.CONTINUATION,
        mod.RETENTION,
        mod.ROUTES,
        mod.SPEC,
        mod.VISION,
    }
    base = Path(mod.ROOT) / mod.CANDIDATES
    if base.is_dir():
        for pkg in os.listdir(base):
            pdir = base / pkg / "proposed"
            if pdir.is_dir():
                rels |= {f"{mod.CANDIDATES}/{pkg}/proposed/{n}" for n in os.listdir(pdir) if n.endswith(".patch")}
    for rel in rels:
        dest = root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(Path(mod.ROOT) / rel, dest)
    return root


def _land_compression(root: Path, line: str = "const gz = require('node:zlib');") -> None:
    replace_exact(root, mod.ROUTES, "const observed = Buffer", f"{line}\n  const observed = Buffer")


def _gzip_code(root: Path) -> None:
    _land_compression(root, "const body = zlib.gzipSync(raw); res.setHeader('Content-Encoding', 'gzip');")


def _issue_direction(root: Path, text: str = VALID_DIRECTION) -> None:
    write_text(root, mod.DIRECTION, text)


def _write_patch(root: Path, name: str, before: list[str], after: list[str]) -> None:
    diff = "".join(difflib.unified_diff(before, after, f"a/{mod.SPEC}", f"b/{mod.SPEC}"))
    write_text(
        root,
        f"{mod.CANDIDATES}/{name}/proposed/spec.md.patch",
        f"diff --git a/{mod.SPEC} b/{mod.SPEC}\n" + diff,
    )


def _sibling_patch(root: Path) -> None:
    lines = (root / mod.SPEC).read_text(encoding="utf-8").splitlines(keepends=True)
    idx = next(i for i, line in enumerate(lines) if "explicit byte ceiling." in line)
    new = lines[:idx] + [lines[idx].replace("explicit byte ceiling.", "explicit byte allowance.")] + lines[idx + 1 :]
    _write_patch(root, "zz-selftest", lines, new)


def _composed_patches(root: Path) -> None:
    base = root / mod.CANDIDATES
    real = (
        sorted(
            f"{mod.CANDIDATES}/{pkg}/proposed/{n}"
            for pkg in os.listdir(base)
            if (base / pkg / "proposed").is_dir()
            for n in os.listdir(base / pkg / "proposed")
            if n.endswith(".patch")
            and f"+++ b/{mod.SPEC}\n" in (mod.read(str(root), f"{mod.CANDIDATES}/{pkg}/proposed/{n}") or "")
        )
        if base.is_dir()
        else []
    )
    composed, _ = mod._apply_sequence(str(root), real, mod.SPEC)
    lines = (composed or "").splitlines(keepends=True)
    idx = next(i for i, line in enumerate(lines) if "explicit byte ceiling." in line)
    with_a = lines[: idx + 1] + ["Selftest inserted line.\n"] + lines[idx + 1 :]
    with_b = with_a[:idx] + [with_a[idx].replace("explicit byte ceiling.", "explicit byte allowance.")] + with_a[idx + 1 :]
    _write_patch(root, "zz-selftest-a", lines, with_a)
    _write_patch(root, "zz-selftest-b", with_a, with_b)


CASES: tuple[tuple[str, str | tuple[str, ...] | None, Callable[[Path], object] | None, bool], ...] = (
    ("baseline passes", None, None, True),
    (
        "C1 source quote drifts",
        "C1",
        lambda r: replace_exact(r, mod.RULINGS, "The registry entry is edited on no arm.", "The registry entry is left alone."),
        False,
    ),
    (
        "C1 packet drops a quote",
        "C1",
        lambda r: replace_ws(r, mod.PACKET, "The registry entry is edited on no arm.", "The registry is left alone."),
        False,
    ),
    (
        "C2 registry gains an unnamed response ceiling",
        "C2",
        lambda r: replace_exact(
            r,
            mod.REGISTRY,
            '"maxHumanResponseBytes": "the final',
            '"maxOtherResponseBytes": "the final encoded HTTP body for x",\n        "maxHumanResponseBytes": "the final',
        ),
        False,
    ),
    (
        "C2 packet drops the briefing ceiling",
        "C2",
        lambda r: replace_exact(r, mod.PACKET, "`maxBriefingResponseBytes`", "`the briefing ceiling`"),
        False,
    ),
    (
        "C3 compression code lands before a direction",
        "C3",
        lambda r: replace_exact(r, mod.ROUTES, "const observed = Buffer", "const gz = require('node:zlib');\n  const observed = Buffer"),
        False,
    ),
    ("C3 an issued gzip direction permits zlib, gzip and content-encoding", None, lambda r: (_gzip_code(r), _issue_direction(r)), True),
    (
        "C3 M1 a paragraph 2 that mentions gzip without the marker does not gate",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(
                r,
                VALID_DIRECTION.replace(
                    "[Q5] gzip response compression, applied only when the client accepts gzip and only when the result is smaller.",
                    "Nothing. gzip is not permitted.",
                ),
            ),
        ),
        False,
    ),
    ("C3 M2 a decline quoting the reading does not gate", "C3", lambda r: (_gzip_code(r), _issue_direction(r, DECLINE_DIRECTION)), False),
    (
        "C3 the reading answered outside paragraph 1 does not gate",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(
                r,
                VALID_DIRECTION.replace("measured on the body before any HTTP content coding is applied.", "left open.").replace(
                    "3. WHAT DOES NOT CHANGE.",
                    "3. WHAT DOES NOT CHANGE. Measured before any HTTP content coding is applied.",
                ),
            ),
        ),
        False,
    ),
    (
        "C3 K10 the marker outside paragraph 2 does not gate",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(r, VALID_DIRECTION.replace("2. WHAT MAY SHIP. [Q5] gzip", "2. WHAT MAY SHIP. Nothing.\n\n4. NOTE. gzip")),
        ),
        False,
    ),
    (
        "C3 M3 a withdrawal in a subdirectory reopens the sweep",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(r, f"{mod.DECISIONS}/sub/W.md", "The owner withdrew POLARIS-RESPONSE-CEILING-READING-DIRECTION.md.\n"),
        ),
        False,
    ),
    (
        "C3 M4 a narrowing record reopens the sweep",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(r, f"{mod.DECISIONS}/SELFTEST-NARROWING.md", "Direction SELFTEST-DIR-1 is narrowed: no coding may ship.\n"),
        ),
        False,
    ),
    (
        "C3 M5 a gzip direction does not permit Brotli",
        "C3",
        lambda r: (_issue_direction(r), _land_compression(r, "const b = zlib.createBrotliCompress();")),
        False,
    ),
    (
        "C3 M6 the name and a withdrawal word in different paragraphs do not close the gate",
        None,
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(
                r,
                f"{mod.DECISIONS}/SELFTEST-SHAPE.md",
                "Recorded in the shape of `POLARIS-RESPONSE-CEILING-READING-DIRECTION.md`.\n\n"
                "6. **Withdrawal.** A later direction may narrow or withdraw this one; withdrawal defeats grant.\n",
            ),
        ),
        True,
    ),
    (
        "C3 M6 the name and a withdrawal word in sibling list items do not close the gate",
        None,
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(
                r,
                f"{mod.DECISIONS}/SELFTEST-ITEMS.md",
                "1. A slope target is withdrawn.\n2. Compression (see `POLARIS-RESPONSE-CEILING-READING-DIRECTION.md`) changes bytes sent.\n",
            ),
        ),
        True,
    ),
    (
        "C3 a list item naming the direction beside a withdrawal closes the gate",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(
                r,
                f"{mod.DECISIONS}/SELFTEST-LIST.md",
                "1. Unrelated.\n2. `POLARIS-RESPONSE-CEILING-READING-DIRECTION.md` is withdrawn.\n",
            ),
        ),
        False,
    ),
    (
        "C3 xohp a labelled withdrawal in another paragraph than the name closes the gate",
        "C3",
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(
                r,
                f"{mod.DECISIONS}/SELFTEST-LABEL.md",
                "# Record\n\nSubject: `SELFTEST-DIR-1`.\n\nRationale: the slope target moved.\n\nWithdraws: this direction.\n",
            ),
        ),
        False,
    ),
    (
        "C3 xohp a labelled withdrawal in a record that does not name the direction does not close the gate",
        None,
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(r, f"{mod.DECISIONS}/SELFTEST-OTHER.md", "# Other\n\nSubject: `OTHER-DIR-9`.\n\nWithdraws: that one.\n"),
        ),
        True,
    ),
    (
        "C3 xohp unlabelled withdrawal prose in another paragraph than the name does not close the gate",
        None,
        lambda r: (
            _gzip_code(r),
            _issue_direction(r),
            write_text(r, f"{mod.DECISIONS}/SELFTEST-PROSE.md", "Subject: `SELFTEST-DIR-1`.\n\nThe slope target was withdrawn.\n"),
        ),
        True,
    ),
    ("C3 an empty direction file does not gate", "C3", lambda r: (_land_compression(r), _issue_direction(r, "")), False),
    (
        "C3 a direction without a Q1 reading does not gate",
        "C3",
        lambda r: (_land_compression(r), _issue_direction(r, VALID_DIRECTION.replace("before any HTTP content coding is applied", "somehow"))),
        False,
    ),
    (
        "C3 a direction without WHAT MAY SHIP does not gate",
        "C3",
        lambda r: (_land_compression(r), _issue_direction(r, VALID_DIRECTION.replace("WHAT MAY SHIP.", "SHIPPING."))),
        False,
    ),
    (
        "C3 a direction that ships no coding does not gate",
        "C3",
        lambda r: (
            _land_compression(r),
            _issue_direction(
                r,
                VALID_DIRECTION.replace(
                    "[Q5] gzip response compression, applied only when the client accepts gzip and only when the result is smaller.",
                    "Nothing.",
                ),
            ),
        ),
        False,
    ),
    (
        "C3 a withdrawal record reopens the sweep",
        "C3",
        lambda r: (
            _land_compression(r),
            _issue_direction(r),
            write_text(r, f"{mod.DECISIONS}/SELFTEST-WITHDRAWAL.md", "The owner withdrew POLARIS-RESPONSE-CEILING-READING-DIRECTION.md.\n"),
        ),
        False,
    ),
    ("C3 term zlib is caught", "C3", lambda r: _land_compression(r, "import * as z from 'node:zlib';"), False),
    ("C3 term gzip is caught", "C3", lambda r: _land_compression(r, "const body = gzipSync(raw);"), False),
    ("C3 term content-encoding is caught", "C3", lambda r: _land_compression(r, "res.setHeader('Content-Encoding', enc);"), False),
    ("C3 term brotli is caught", "C3", lambda r: _land_compression(r, "const b = brotliCompressSync(raw);"), False),
    ("C3 term deflate is caught", "C3", lambda r: _land_compression(r, "const d = deflateRawSync(raw);"), False),
    ("C3 term CompressionStream is caught", "C3", lambda r: _land_compression(r, "const cs = new CompressionStream(mode);"), False),
    ("C3 M8 a 'br' literal is caught", "C3", lambda r: _land_compression(r, "const enc = 'br';"), False),
    ("C3 M7 the compression package is caught", "C3", lambda r: _land_compression(r, "import compression from 'compression';"), False),
    (
        "C3 M9 a .js source under src is swept",
        "C3",
        lambda r: write_text(r, "apps/three-surface-poc/src/extra.js", "const z = require('zlib');\n"),
        False,
    ),
    (
        "C3 M9 a .mjs source under src is swept",
        "C3",
        lambda r: write_text(r, "apps/three-surface-poc/src/extra.mjs", "import z from 'zlib';\n"),
        False,
    ),
    ("C3 sweep over zero files", ("C3", "C1"), lambda r: shutil.rmtree(r / "apps"), False),
    ("C4 banner removed", "C4", lambda r: replace_exact(r, mod.PACKET, "**Candidate — binds nothing.**", "**Draft.**"), False),
    (
        "C4 a question loses its default",
        "C4",
        lambda r: replace_exact(r, mod.PACKET, "**Default if unanswered:** (a). No new dependency", "No new dependency"),
        False,
    ),
    ("C4 packet quotes a 64-hex digest", "C4", lambda r: replace_exact(r, mod.PACKET, "## Impact\n", "## Impact\n\n" + "ab" * 32 + "\n"), False),
    ("C5 a sibling patch rewrites a quoted sentence", "C5", _sibling_patch, False),
    ("C5 two patches composed rewrite a quoted sentence", "C5", _composed_patches, False),
)


class CheckPolarisResponseCeilingReadingTest(unittest.TestCase):
    pass


def _bind_case(
    index: int,
    label: str,
    prefix: str | tuple[str, ...] | None,
    mutate: Callable[[Path], object] | None,
    expect_ok: bool,
) -> None:
    def _test(self: unittest.TestCase) -> None:
        with temp_tree(prefix="ceiling-reading-test-") as tmp:
            root = _fixture_root(tmp)
            if mutate is not None:
                mutate(root)
            findings = mod.check(str(root), verbose=False)
            if expect_ok:
                self.assertEqual(findings, [], f"{label}: unexpected findings {findings}")
            else:
                assert prefix is not None
                allowed = prefix if isinstance(prefix, tuple) else (prefix,)
                self.assertTrue(
                    any(f.startswith(allowed[0]) for f in findings) and all(f.startswith(allowed) for f in findings),
                    f"{label}: expected prefixes {allowed}, got {findings}",
                )

    method_name = safe_test_id(index, label)
    _test.__name__ = method_name
    _test.__doc__ = label
    setattr(CheckPolarisResponseCeilingReadingTest, method_name, _test)


for _idx, _case in enumerate(CASES, 1):
    _bind_case(_idx, *_case)


if __name__ == "__main__":
    unittest.main()
