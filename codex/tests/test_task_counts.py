"""Exercise the shipped CLI against private temporary copies of the database layout."""
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "plugins/swarm/skills/swarm/scripts/task-counts.py"
RUN = "sw_0123456789abcdef"
OTHER = "sw_0000000000000000"


def create(path, ddl, sql, rows):
    with closing(sqlite3.connect(path)) as db, db:
        db.execute(ddl)
        db.executemany(sql, rows)


class TaskCounts(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name) / "test profile"
        self.history = Path(temp.name) / "history"
        (self.home / "swarm").mkdir(parents=True)
        self.history.mkdir()
        keys = [sha256(t.encode()).hexdigest() for t in ("root-private", "worker-private", "past-private")]
        board = {"owner": keys[0], "participants": keys, "title": "private board",
                 "members": [{"name": "alice", "thread": keys[1]}],
                 "tasks": [{"id": "alice", "implicit": True}, {"id": "test"}, {"id": "unused"}]}
        create(self.home / "swarm/boards.sqlite", "CREATE TABLE boards(id TEXT PRIMARY KEY, doc TEXT)",
               "INSERT INTO boards VALUES (?, ?)", [(RUN, json.dumps(board))])
        create(self.history / "state_10.sqlite", "CREATE TABLE threads(id TEXT PRIMARY KEY)",
               "INSERT INTO threads VALUES (?)", [("root-private",), ("worker-private",), ("unrelated-private",)])
        (self.history / "state_9.sqlite").touch()
        self.rows = []

    def event(self, tool, *, worker="root-private", run=RUN, server="swarm", status="completed",
              body=None, error=False, **args):
        args = {} if tool == "start" else {"id": run, **args}
        body = body or {"id": run}
        result = {"isError": error, "content": [{"text": json.dumps(body)}]}
        event = {"status": status, "tool": tool, "server": server, "arguments": args, "result": result}
        # Repeating an item name in different turns is legal in retained history.
        self.rows.append((worker, str(len(self.rows)), "call", "mcpToolCall", json.dumps(event)))

    def cli(self, *args):
        return subprocess.run([sys.executable, "-B", str(SCRIPT), *args], capture_output=True, text=True,
                              env={**os.environ, "CODEX_HOME": str(self.home), "CODEX_SQLITE_HOME": str(self.history)})

    def test_calls_stay_on_their_run_and_task(self):
        self.event("start")
        self.event("assign", name="@Alice")
        self.event("assign", memberOnly=True, name="test")
        self.event("assign", status="failed")
        self.event("work", action="capacity")
        self.event("board", view="packet", body={"inbox": []}, worker="worker-private")
        self.event("board", view="status", body={"unchanged": True})
        self.event("post", worker="worker-private", task="Test", ackThrough=7, text="private note", also=["a", "b"])
        self.event("work", worker="worker-private", task="test", action="submit", ackThrough=8, error=True)
        self.event("work", action="review", round=3)
        self.event("post", server="other")
        self.event("board", status="inProgress")
        self.event("post", run=OTHER, text=RUN)
        self.event("board", worker="unrelated-private")
        create(self.history / "thread_history_3.sqlite",
               "CREATE TABLE thread_items(thread_id, turn_id, item_id, item_type, item_json, "
               "PRIMARY KEY(thread_id, turn_id, item_id))", "INSERT INTO thread_items VALUES (?,?,?,?,?)", self.rows)
        result = self.cli("--run", RUN)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn("private", result.stdout)
        self.assertNotIn(RUN, result.stdout)
        data = json.loads(result.stdout)
        self.assertEqual((data["matched_threads"], data["participants"]), (2, 3))
        self.assertEqual(data["total"], {"calls": 10, "failed": 2, "packet": 1, "status": 1, "unchanged": 1,
                                        "pages": 1, "empty": 1, "folded_ack": 1, "extra_notes": 2, "quota_updates": 1})
        self.assertEqual({t: c["calls"] for t, c in data["by_task"].items()},
                         {"alice": 1, "test": 2, "unused": 0, "(shared)": 7})
        self.assertEqual(sum(row["calls"] for row in data["by_member_task"]), 10)
        self.assertEqual(self.cli("--run", RUN, "--home", str(self.home),
                                  "--sqlite-home", str(self.history)).stdout, result.stdout)

    def test_missing_inputs_do_not_create_a_board_or_history(self):
        missing = self.history / "empty"
        self.assertNotEqual(self.cli("--run", RUN, "--home", str(missing)).returncode, 0)
        self.assertFalse(missing.exists())
        self.assertIn("Local board not found", self.cli("--run", OTHER).stderr)
        self.assertIn("No retained Codex", self.cli("--run", RUN).stderr)
        self.assertIn("Expected a Swarm run ID", self.cli("--run", "invalid").stderr)
        self.assertFalse(list(self.history.glob("thread_history*")))


if __name__ == "__main__":
    unittest.main()
