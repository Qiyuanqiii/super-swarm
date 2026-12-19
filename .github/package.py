"""Build the client ZIPs from tracked files in one Git tree."""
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
DSH = "dsh/dsh-swarm/"
ANTIGRAVITY = "antigravity/super-swarm/"
CATALOG = ".agents/plugins/marketplace.json"
CLAUDE_CATALOG = ".claude-plugin/marketplace.json"


def build(ref):
    installer = ["install.ps1", "tools/install.mjs", "tools/runtime.json", "README.md", "README.en.md"]
    paths = ["LICENSE", CATALOG, "codex/" + CATALOG, "codex/install.ps1",
             "codex/INSTALL.md", CODEX, QODER, DSH, "claude/claude-swarm/", ":(glob)claude/preview/*.png",
             "claude/" + CLAUDE_CATALOG, *("claude/" + path for path in installer),
             ANTIGRAVITY, "antigravity/tools/runtime.json",
             "zcode/marketplace.json", "zcode/zcode-swarm/", ":(glob)zcode/preview/*.png",
             *("zcode/" + path for path in installer)]
    snapshot = subprocess.check_output(
        ["git", "archive", "--format=zip", ref, "--", *paths], cwd=ROOT)
    with zipfile.ZipFile(io.BytesIO(snapshot)) as tree:
        files = {f.filename: tree.read(f) for f in tree.infolist() if not f.is_dir()}

    codex = {p.removeprefix("codex/"): data for p, data in files.items() if p.startswith("codex/")}
    codex["LICENSE"] = files["LICENSE"]
    qoder = {p.removeprefix(QODER): data for p, data in files.items() if p.startswith(QODER)}
    dsh = {p.removeprefix(DSH): data for p, data in files.items() if p.startswith(DSH)}
    claude = {p.removeprefix("claude/"): data for p, data in files.items() if p.startswith("claude/")}
    zcode = {p.removeprefix("zcode/"): data for p, data in files.items() if p.startswith("zcode/")}
    antigravity = {p.removeprefix(ANTIGRAVITY): data for p, data in files.items() if p.startswith(ANTIGRAVITY)}
    ag_runtime = json.loads(files["antigravity/tools/runtime.json"])
    if sorted(antigravity) != sorted(ag_runtime):
        raise ValueError("Antigravity runtime file list does not match the packaged plugin")
    for source, prefix in [(files, "./codex/"), (codex, "./")]:
        plugin = json.loads(source[CATALOG])["plugins"][0]
        if plugin["source"]["path"] != prefix + "plugins/swarm":
            raise ValueError("Marketplace does not point to the packaged plugin")
    for client, payload, catalog in [("claude", claude, CLAUDE_CATALOG), ("zcode", zcode, "marketplace.json")]:
        folder = client + "-swarm"
        if json.loads(payload[catalog])["plugins"][0]["source"] != "./" + folder:
            raise ValueError(f"{client} marketplace does not point to the packaged plugin")
        expected = [p for p in payload if p == catalog or p.startswith(folder + "/")]
        if sorted(json.loads(payload["tools/runtime.json"])) != sorted(expected):
            raise ValueError(f"{client} runtime file list does not match the packaged plugin")
    board = ["ui/index.html", "ui/ui.js", "ui/style.css"]
    mcp = board + [".mcp.json", "server.mjs", "skills/swarm/SKILL.md", "members/member/SKILL.md"]
    desktop = board + ["install.ps1", "tools/install.mjs", "host.mjs", "client.js",
                       "adapter/runtime.mjs", "adapter/native.mjs", "adapter/commands.mjs",
                       "lib/engine.mjs", "ui/portraits.png", "ui/yes.jpg", "ui/no.jpg"]
    targets = [
        ("codex-swarm-windows.zip", codex, "codex-swarm/", "plugins/swarm/", ".codex-plugin/plugin.json", mcp),
        ("qoder-swarm.zip", qoder, "", "", ".qoder-plugin/plugin.json", mcp),
        ("dsh-swarm-windows.zip", dsh, "dsh-swarm/", "", "package.json", desktop),
        ("claude-swarm-windows.zip", claude, "claude-swarm/", "", "claude-swarm/.claude-plugin/plugin.json",
         installer + ["preview/board.png"] + json.loads(claude["tools/runtime.json"])),
        ("antigravity-swarm.zip", antigravity, "", "", "plugin.json", ag_runtime),
        ("zcode-swarm-windows.zip", zcode, "zcode-swarm/", "", "zcode-swarm/.zcode-plugin/plugin.json",
         installer + ["preview/board.png", "preview/stickers.png"] + json.loads(zcode["tools/runtime.json"])),
    ]
    DIST.mkdir(parents=True, exist_ok=True)
    checksums = []
    for name, payload, folder, base, metadata, required in targets:
        manifest = json.loads(payload[base + metadata])
        for path in required:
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
