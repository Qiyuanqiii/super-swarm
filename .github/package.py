"""Build both runtime ZIPs from a Git tree, excluding local data and development files."""
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist" / "release"
CODEX = "codex/plugins/swarm/"
QODER = "qoder/qoder-swarm/"
CATALOG = ".agents/plugins/marketplace.json"


def build(ref):
    paths = ["LICENSE", CATALOG, "codex/" + CATALOG, "codex/install.ps1",
             "codex/INSTALL.md", CODEX, QODER]
    snapshot = subprocess.check_output(
        ["git", "archive", "--format=zip", ref, "--", *paths], cwd=ROOT)
    with zipfile.ZipFile(io.BytesIO(snapshot)) as tree:
        files = {f.filename: tree.read(f) for f in tree.infolist() if not f.is_dir()}

    codex = {p.removeprefix("codex/"): data for p, data in files.items() if p.startswith("codex/")}
    codex["LICENSE"] = files["LICENSE"]
    qoder = {p.removeprefix(QODER): data for p, data in files.items() if p.startswith(QODER)}
    for source, prefix in [(files, "./codex/"), (codex, "./")]:
        plugin = json.loads(source[CATALOG])["plugins"][0]
        if plugin["source"]["path"] != prefix + "plugins/swarm":
            raise ValueError("Marketplace does not point to the packaged plugin")
    targets = [
        ("codex-swarm-windows.zip", codex, "codex-swarm/", "plugins/swarm/", ".codex-plugin"),
        ("qoder-swarm.zip", qoder, "", "", ".qoder-plugin"),
    ]
    DIST.mkdir(parents=True, exist_ok=True)
    checksums = []
    for name, payload, folder, base, metadata in targets:
        manifest = json.loads(payload[base + metadata + "/plugin.json"])
        for path in [".mcp.json", "server.mjs", "ui/index.html", "ui/ui.js", "ui/style.css",
                     "skills/swarm/SKILL.md", "members/member/SKILL.md"]:
            if not payload.get(base + path):
                raise ValueError(f"Missing {path} in {name}")
        with zipfile.ZipFile(DIST / name, "w") as archive:
            for path, data in sorted(payload.items()):
                archive.writestr(zipfile.ZipInfo(folder + path), data, compress_type=zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(DIST / name) as archive:
            if archive.testzip() or len(archive.namelist()) != len(payload):
                raise ValueError(f"Invalid archive: {name}")
        digest = hashlib.sha256((DIST / name).read_bytes()).hexdigest()
        checksums.append(f"{digest}  {name}\n")
        print(f"{name}  {manifest['version']}  {len(payload)} files")
    (DIST / "SHA256SUMS.txt").write_text("".join(checksums), encoding="ascii", newline="\n")


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "HEAD")
