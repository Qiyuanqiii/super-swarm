"""Exercise the release checks on copies of real ZIPs, without touching dist/."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import unittest
import zipfile

import package
from verify_packages import verify


class PackageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.original = Path(temp.name) / "release"
        # Include local edits before commit. Release builds still use git archive.
        paths = subprocess.check_output(
            ["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", *package.PATHS], cwd=package.ROOT)
        files = {p: (package.ROOT / p).read_bytes() for p in paths.decode().split("\0") if p}
        package.write_packages(files, cls.original)

    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.release = shutil.copytree(self.original, Path(temp.name) / "release")
        self.output = Path(temp.name) / "verified"

    def rewrite(self, name, path, content):
        # Recompute the checksum so each test reaches the content checks.
        target = self.release / name
        with zipfile.ZipFile(target) as archive:
            files = {p: archive.read(p) for p in archive.namelist()}
        if content is None:
            del files[path]
        else:
            files[path] = content
        with zipfile.ZipFile(target, "w") as archive:
            for path, data in files.items():
                archive.writestr(path, data)
        sums = self.release / "SHA256SUMS.txt"
        sums.write_text("".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n"
                                for p in self.release.glob("*.zip")), encoding="ascii")

    def reject(self, reason, version=None):
        with self.assertRaisesRegex(ValueError, reason):
            verify(self.release, version, self.output)
        self.assertFalse(self.output.exists())

    def test_extract_layout(self):
        verify(self.release, extract_to=self.output)
        for path in ("codex-swarm-windows/codex-swarm/plugins/swarm/prompts/swarm.md",
                     "qoder-swarm/.qoder-plugin/plugin.json", "dsh-swarm-windows/dsh-swarm/install.ps1",
                     "claude-swarm-windows/claude-swarm/claude-swarm/server.mjs",
                     "antigravity-swarm/plugin.json", "zcode-swarm-windows/zcode-swarm/zcode-swarm/server.mjs"):
            self.assertTrue((self.output / path).is_file(), path)
        with self.assertRaisesRegex(ValueError, "must be empty"):
            verify(self.release, extract_to=self.output)

    def test_missing_coordination(self):
        self.rewrite("qoder-swarm.zip", "lib/coordination.mjs", None)
        self.reject("missing .*lib/coordination.mjs")

    def test_missing_task_counter(self):
        self.rewrite("codex-swarm-windows.zip", "codex-swarm/plugins/swarm/skills/swarm/scripts/task-counts.py", None)
        self.reject("missing .*scripts/task-counts.py")

    def test_missing_prompt(self):
        self.rewrite("codex-swarm-windows.zip", "codex-swarm/plugins/swarm/prompts/swarm.md", None)
        self.reject("missing .*prompts/swarm.md")

    def test_missing_installer(self):
        self.rewrite("dsh-swarm-windows.zip", "dsh-swarm/tools/install.mjs", None)
        self.reject("missing .*tools/install.mjs")

    def test_wrong_version(self):
        self.reject("Expected version", "0.0.0")
        self.rewrite("qoder-swarm.zip", ".qoder-plugin/plugin.json",
                     json.dumps({"name": "qoder-swarm", "version": "0.0.0"}))
        self.reject("Expected version")

    def test_runtime_mismatch(self):
        self.rewrite("claude-swarm-windows.zip", "claude-swarm/tools/runtime.json", "[]")
        self.reject("runtime.json")

    def test_marketplace_version(self):
        self.rewrite("zcode-swarm-windows.zip", "zcode-swarm/marketplace.json",
                     json.dumps({"plugins": [{"version": "0.0.0"}]}))
        self.reject("marketplace version")

    def test_checksum_mismatch(self):
        with (self.release / "qoder-swarm.zip").open("ab") as file:
            file.write(b"changed")
        self.reject("SHA-256")

    def test_unsafe_last_zip(self):
        self.rewrite("zcode-swarm-windows.zip", "../outside", "unsafe")
        self.reject("unexpected .*outside")


if __name__ == "__main__":
    unittest.main()
