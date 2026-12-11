"""Unittest suite for ``scripts/run_battery.py``."""

from __future__ import annotations

import io
import json
import unittest

from pathlib import Path as _Path
import sys as _sys

_TESTS_DIR = str(_Path(__file__).resolve().parent)
if _TESTS_DIR not in _sys.path:
    _sys.path.insert(0, _TESTS_DIR)

from support import ensure_scripts_on_path, safe_test_id, temp_tree, write_text

ensure_scripts_on_path()

import run_battery as mod  # noqa: E402
from syzygy_gov.battery import BatteryCommand  # noqa: E402
from syzygy_gov.selftest import refused  # noqa: E402

BAD_SCHEMA_CASES: tuple[tuple[str, dict[str, object]], ...] = (
    (
        "wrong schema",
        {"schema": "wrong/0", "stages": [{"name": "s", "commands": [{"name": "a", "command": "true"}]}]},
    ),
    ("empty stages", {"schema": mod.SCHEMA_VERSION, "stages": []}),
    ("empty commands", {"schema": mod.SCHEMA_VERSION, "stages": [{"name": "s", "commands": []}]}),
    (
        "duplicate command name",
        {
            "schema": mod.SCHEMA_VERSION,
            "stages": [
                {
                    "name": "s",
                    "commands": [
                        {"name": "dup", "command": "true"},
                        {"name": "dup", "command": "true"},
                    ],
                }
            ],
        },
    ),
    (
        "blank command",
        {"schema": mod.SCHEMA_VERSION, "stages": [{"name": "s", "commands": [{"name": "a", "command": "   "}]}]},
    ),
)


class RunBatteryTest(unittest.TestCase):
    def test_01_committed_manifest_loads_cleanly(self) -> None:
        real_stages = mod.load_battery(mod.DEFAULT_MANIFEST)
        real_cmds = [c for s in real_stages for c in s.commands]
        self.assertGreaterEqual(len(real_stages), 3)
        self.assertGreaterEqual(len(real_cmds), 30)

    def test_07_clean_synthetic_battery_passes(self) -> None:
        payload = {
            "schema": mod.SCHEMA_VERSION,
            "stages": [
                {
                    "name": "stage-one",
                    "commands": [
                        {"name": "cmd-pass", "command": "python3 -c \"print('examined 3, 0 findings')\""}
                    ],
                },
                {
                    "name": "stage-two",
                    "commands": [{"name": "cmd-orient", "command": "echo 'tag-1'", "kind": "orientation"}],
                },
            ],
        }
        with temp_tree(prefix="run-battery-test-") as tmp:
            ok_manifest = write_text(tmp, "ok.json", json.dumps(payload))
            buf = io.StringIO()
            rc, results = mod.run_battery(mod.load_battery(ok_manifest), cwd=tmp, jobs=2, stream=buf)
            text = buf.getvalue()
            self.assertEqual(rc, 0)
            self.assertIn("::group::stage-one", text)
            self.assertIn("::endgroup::", text)
            self.assertIn("[stage-one] cmd-pass (exit=0,", text)
            self.assertIn("examined 3, 0 findings", text)
            self.assertIn(
                "battery: 2 ok, 0 failed, 2 commands (1 checks, 1 orientation) across 2 stages",
                text,
            )
            self.assertEqual(len(results), 2)

    def test_08_rule6_broken_command_fails_run(self) -> None:
        payload = {
            "schema": mod.SCHEMA_VERSION,
            "stages": [
                {
                    "name": "stage-one",
                    "commands": [
                        {"name": "cmd-pass", "command": "python3 -c \"print('ok')\""},
                        {"name": "cmd-broken", "command": "echo 'broken check'; exit 3"},
                    ],
                }
            ],
        }
        with temp_tree(prefix="run-battery-test-") as tmp:
            fail_manifest = write_text(tmp, "fail.json", json.dumps(payload))
            fbuf = io.StringIO()
            frc, _fres = mod.run_battery(mod.load_battery(fail_manifest), cwd=tmp, jobs=2, stream=fbuf)
            ftext = fbuf.getvalue()
            self.assertEqual(frc, 1)
            self.assertIn("FAIL [stage-one] cmd-broken (exit=3,", ftext)
            self.assertIn("broken check", ftext)
            self.assertIn("battery: 1 ok, 1 failed, 2 commands", ftext)

    def test_09_isolated_tmpdir_passes_cleanly(self) -> None:
        with temp_tree(prefix="run-battery-test-") as tmp:
            clean_tmp = mod.run_one(
                BatteryCommand("t", "clean-tmp", 'test "$TMPDIR" = "$TMP" && test "$TMPDIR" = "$TEMP"'),
                cwd=tmp,
            )
            self.assertEqual(clean_tmp.returncode, 0)

    def test_10_temp_entry_left_behind_fails_with_exit_70(self) -> None:
        with temp_tree(prefix="run-battery-test-") as tmp:
            leak_res = mod.run_one(BatteryCommand("t", "leak-tmp", "mktemp -d >/dev/null"), cwd=tmp)
            self.assertEqual(leak_res.returncode, mod.LEFT_BEHIND)
            self.assertIn("left 1 temp entry behind", leak_res.output)

    def test_11_node_compile_cache_entry_is_allowed(self) -> None:
        with temp_tree(prefix="run-battery-test-") as tmp:
            cache_res = mod.run_one(
                BatteryCommand("t", "node-cache", 'mkdir "$TMPDIR/node-compile-cache"'),
                cwd=tmp,
            )
            self.assertEqual(cache_res.returncode, 0)

    def test_12_stale_temp_leak_exemption_fails_with_exit_71(self) -> None:
        with temp_tree(prefix="run-battery-test-") as tmp:
            stale_res = mod.run_one(
                BatteryCommand("t", "stale-exempt", "true"),
                cwd=tmp,
                exempt={"true": "fixture"},
            )
            self.assertEqual(stale_res.returncode, mod.STALE_EXEMPTION)
            self.assertIn("remove its exemption", stale_res.output)


def _bind_schema_case(index: int, label: str, payload: dict[str, object]) -> None:
    def _test(self: unittest.TestCase) -> None:
        with temp_tree(prefix="run-battery-test-") as tmp:
            path = write_text(tmp, f"{label.replace(' ', '_')}.json", json.dumps(payload))
            err = refused(lambda p=path: mod.load_battery(p), ValueError)
            self.assertIsNotNone(err, f"schema accepted {label}")

    method_name = safe_test_id(index, f"schema rejects {label}")
    _test.__name__ = method_name
    _test.__doc__ = f"schema rejects {label}"
    setattr(RunBatteryTest, method_name, _test)


for _idx, (_label, _payload) in enumerate(BAD_SCHEMA_CASES, 2):
    _bind_schema_case(_idx, _label, _payload)


if __name__ == "__main__":
    unittest.main()
