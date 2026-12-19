"""Build the client ZIPs from tracked files in one Git tree."""
import hashlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import zipfile

from verify_packages import CATALOG, CLAUDE_CATALOG, INSTALLER, PACKAGES, check_archive, check_runtime

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist" / "release"
CODEX = "codex/plugins/swarm/"
QODER = "qoder/qoder-swarm/"
DSH = "dsh/dsh-swarm/"
ANTIGRAVITY = "antigravity/super-swarm/"
PROJECTS = ("codex", "qoder", "claude", "antigravity", "zcode")
PATHS = ["LICENSE", CATALOG, "codex/" + CATALOG, "codex/install.ps1", "codex/INSTALL.md",
         CODEX, QODER, DSH, "claude/claude-swarm/", ":(glob)claude/preview/*.png",
         "claude/" + CLAUDE_CATALOG, *("claude/" + path for path in INSTALLER),
         ANTIGRAVITY, "antigravity/tools/runtime.json",
         "zcode/marketplace.json", "zcode/zcode-swarm/", ":(glob)zcode/preview/*.png",
         *("zcode/" + path for path in INSTALLER), *(client + "/package.json" for client in PROJECTS)]


def build(ref):
    snapshot = subprocess.check_output(
        ["git", "archive", "--format=zip", ref, "--", *PATHS], cwd=ROOT)
    with zipfile.ZipFile(io.BytesIO(snapshot)) as tree:
        files = {f.filename: tree.read(f) for f in tree.infolist() if not f.is_dir()}
    write_packages(files, DIST)


def write_packages(files, output):
    files = files.copy()
    versions = {client: json.loads(files.pop(client + "/package.json"))["version"] for client in PROJECTS}
    versions["dsh"] = json.loads(files[DSH + "package.json"])["version"]

    def subtree(prefix):
        return {p.removeprefix(prefix): data for p, data in files.items() if p.startswith(prefix)}

    targets = {
        "codex-swarm-windows.zip": subtree("codex/") | {"LICENSE": files["LICENSE"]},
        "qoder-swarm.zip": subtree(QODER),
        "dsh-swarm-windows.zip": subtree(DSH),
        "claude-swarm-windows.zip": subtree("claude/"),
        "antigravity-swarm.zip": subtree(ANTIGRAVITY),
        "zcode-swarm-windows.zip": subtree("zcode/"),
    }
    # These source files are not shipped in the client archives.
    check_runtime("Antigravity", files["antigravity/tools/runtime.json"], targets["antigravity-swarm.zip"])
    if json.loads(files[CATALOG])["plugins"][0]["source"]["path"] != "./codex/plugins/swarm":
        raise ValueError("Marketplace does not point to the packaged plugin")

    with TemporaryDirectory() as temp:
        stage = Path(temp)
        checksums = []
        for name, (folder, *_) in PACKAGES.items():
            payload = targets[name]
            with zipfile.ZipFile(stage / name, "w") as archive:
                for path, data in sorted(payload.items()):
                    archive.writestr(zipfile.ZipInfo(folder + path), data, compress_type=zipfile.ZIP_DEFLATED)
            data = (stage / name).read_bytes()
            version, _ = check_archive(name, data)
            if version != versions[name.split("-", 1)[0]]:
                raise ValueError(f"{name}: plugin version {version} does not match project package.json")
            digest = hashlib.sha256(data).hexdigest()
            checksums.append(f"{digest}  {name}\n")
            print(f"{name}  {version}  {len(payload)} files")
        (stage / "SHA256SUMS.txt").write_text("".join(checksums), encoding="ascii", newline="\n")
        output.mkdir(parents=True, exist_ok=True)
        for name in [*targets, "SHA256SUMS.txt"]:
            shutil.copyfile(stage / name, output / name)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "HEAD")
