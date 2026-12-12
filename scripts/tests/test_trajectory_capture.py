"""The same IDs can conceal a working-set edit in the live Beads export."""
import json
import unittest
from unittest.mock import patch

from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import capture_trajectory_baseline as capture


class CaptureTest(unittest.TestCase):
    def test_same_ids_and_head_with_an_uncommitted_status_edit(self):
        head = "a" * 32
        committed = {"id": "bu-1", "status": "open"}
        working = dict(committed, status="closed")
        self.assertEqual(committed["id"], working["id"])

        def query(*args):
            self.assertIn("FROM dolt_status WHERE table_name <> 'config'", args[-2])
            return json.dumps([{"revision": head, "dirty": int(working != committed)}])

        with patch.object(capture, "run", query):
            with self.assertRaisesRegex(SystemExit, "uncommitted tracker data"):
                capture.tracker_revision()
            working.update(committed)
            self.assertEqual(capture.tracker_revision(), head)


if __name__ == "__main__":
    unittest.main()
