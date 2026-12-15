"""Small stdio probe for local Codex app-server. Does not start model turns."""
import json
import os
from pathlib import Path
import queue
import subprocess
import threading
from shutil import which

ROOT = Path(__file__).resolve().parents[1]


class Client:
    def __init__(self, cwd, env=None):
        self.pending = queue.Queue()
        self.cwd = str(Path(cwd).resolve())
        self.i = 0
        self.log = []
        self.proc = subprocess.Popen([which("codex"), "app-server", "--stdio"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            cwd=self.cwd, env=env, encoding="utf-8", errors="replace")
        threading.Thread(target=self._read, daemon=True).start()
        threading.Thread(target=self._diagnostics, daemon=True).start()
        self.rpc("initialize", {"clientInfo": {"name": "swarm_check", "version": "1.0.0"},
                                "capabilities": {"experimentalApi": True}})
        self._write({"method": "initialized"})

    def _read(self):
        for line in self.proc.stdout:
            self.pending.put(json.loads(line))
        self.pending.put(None)

    def _diagnostics(self):
        for line in self.proc.stderr:
            if "swarm" in line.lower():
                self.log.append(line[:300])

    def _write(self, obj):
        self.proc.stdin.write(json.dumps(obj) + "\n")
        self.proc.stdin.flush()

    def rpc(self, method, params):
        self.i += 1
        self._write({"method": method, "id": self.i, "params": params})
        while True:
            try:
                r = self.pending.get(timeout=30)
            except queue.Empty:
                raise RuntimeError(f"timed out on {method}: {self.log[-3:]}")
            if r is None:
                raise RuntimeError(f"app-server closed during {method}: {self.log[-3:]}")
            if "method" in r:
                if "id" in r:
                    self._write({"id": r["id"], "error": {"code": -32601, "message": "not supported"}})
                continue
            if r.get("id") == self.i:
                if "error" in r:
                    raise RuntimeError(f"{method}: {r['error']}")
                return r["result"]

    def skills(self):
        group = self.rpc("skills/list", {"cwds": [self.cwd], "forceReload": True})["data"][0]
        return [s for s in group["skills"] if "swarm" in s["name"]]

    def start(self):
        return self.rpc("thread/start", {"cwd": self.cwd, "ephemeral": True})["thread"]["id"]

    def servers(self, thread):
        data = self.rpc("mcpServerStatus/list", {"threadId":thread, "limit":200})["data"]
        return [d for d in data if "swarm" in d["name"]]

    def call(self, thread, server, tool_name, **args):
        return self.rpc("mcpServer/tool/call", {"threadId":thread, "server":server, "tool":tool_name, "arguments":args})

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait(timeout=5)
