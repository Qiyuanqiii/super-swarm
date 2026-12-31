"""Verify a complete release without Git or a source checkout. Requires Python 3.10+."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import stat
import zipfile


def under(prefix, paths):
    return {prefix + path for path in paths}


# Exact inventories also prevent ZIP traversal, ambiguous paths and extra files.
BOARD = {"ui/index.html", "ui/ui.js", "ui/style.css"} | under("lib/", {
    "coordination.mjs", "dashboard.mjs", "dispatch.mjs", "planning.mjs", "signals.mjs", "store.mjs",
    "swarm.mjs", "tasks.mjs", "tools.mjs", "validation.mjs"})
MCP = BOARD | {"server.mjs", "members/member/SKILL.md"}
SKILL = "skills/swarm/SKILL.md"
DOCS = {"LICENSE", "README.md"}
DESKTOP = BOARD | DOCS | {"lib/engine.mjs", "ui/portraits.png"}
AGENTS = DESKTOP | MCP | {"lib/example.mjs", "demo.mjs"}
APP = AGENTS | {"lib/app.mjs", "ui/host.js", "ui/yes.png", "ui/no.png", "THIRD_PARTY_NOTICES.txt"}
JPG = {"ui/yes.jpg", "ui/no.jpg"}
WORKERS = {"agents/worker.md", "agents/verifier.md"}
INSTALLER = {"install.ps1", "tools/install.mjs", "tools/runtime.json", "README.md", "README.en.md"}
PREVIEW = {"preview/board.png", "preview/board-dark.png", "preview/graph.png"}
CATALOG = ".agents/plugins/marketplace.json"
CLAUDE_CATALOG = ".claude-plugin/marketplace.json"

# ZIP root, plugin directory, manifest, plugin name, plugin files, wrapper files.
PACKAGES = {
    "codex-swarm-windows.zip": (
        "codex-swarm/", "plugins/swarm/", ".codex-plugin/plugin.json", "swarm",
        MCP | {SKILL, "lib/capacity.mjs", "skills/swarm/references/coordination.md",
               "skills/swarm/scripts/task-counts.py", ".mcp.json", "bridge.mjs", "prompts/swarm.md", "skills/swarm/agents/openai.yaml",
               "skills/swarm/references/existing-thread.md", "skills/swarm/assets/composer.png",
               "skills/swarm/assets/logo.png", "skills/swarm/assets/swarm.png"},
        {CATALOG, "install.ps1", "INSTALL.md", "LICENSE"}),
    "qoder-swarm.zip": (
        "", "", ".qoder-plugin/plugin.json", "qoder-swarm",
        MCP | DOCS | {SKILL, ".mcp.json", "lib/app.mjs", "ui/host.js",
                      "assets/logo.png", "assets/entry.png", "assets/swarm.png"}, set()),
    "dsh-swarm-windows.zip": (
        "dsh-swarm/", "", "package.json", "@local/dsh-swarm",
        DESKTOP | JPG | {"install.ps1", "tools/install.mjs", "host.mjs", "client.js",
                         "adapter/runtime.mjs", "adapter/native.mjs", "adapter/commands.mjs",
                         "adapter/example.mjs", "adapter/roles.mjs", "adapter/toolset.mjs",
                         "test/client.test.mjs", "test/engine.test.mjs", "test/install.test.mjs",
                         "test/runtime.test.mjs", "tools/test-desktop.ps1"}, set()),
    "claude-swarm-windows.zip": (
        "claude-swarm/", "claude-swarm/", ".claude-plugin/plugin.json", "super-swarm",
        AGENTS | JPG | WORKERS | {SKILL, ".mcp.json"}, INSTALLER | PREVIEW | {CLAUDE_CATALOG}),
    "antigravity-swarm.zip": (
        "", "", "plugin.json", "super-swarm",
        APP | {"agents/swarm-worker.md", "agents/swarm-verifier.md", "mcp_config.json",
               "skills/super-swarm/SKILL.md"}, set()),
    "zcode-swarm-windows.zip": (
        "zcode-swarm/", "zcode-swarm/", ".zcode-plugin/plugin.json", "super-swarm",
        APP | WORKERS | {SKILL, "commands/swarm.md"},
        INSTALLER | PREVIEW | {"marketplace.json", "preview/stickers.png"}),
}


def check_runtime(name, data, expected):
    listed = json.loads(data)
    if not isinstance(listed, list) or sorted(listed) != sorted(expected):
        raise ValueError(f"{name}: tools/runtime.json does not match the packaged plugin")


def check_archive(name, data):
    root, base, metadata, plugin, required, wrapper = PACKAGES[name]
    runtime = under(base, required | {metadata})
    expected = under(root, runtime | wrapper)
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        infos = archive.infolist()
        paths = {item.orig_filename for item in infos}
        if paths != expected or len(infos) != len(paths):
            raise ValueError(f"{name}: missing {sorted(expected - paths)}, "
                             f"unexpected {sorted(paths - expected)}, duplicates {len(infos) - len(paths)}")
        for item in infos:
            if not item.file_size or stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG):
                raise ValueError(f"{name}: empty or non-regular file {item.filename}")
        # Read each member once to check CRCs and retain the same bytes for extraction.
        files = {item.filename: archive.read(item) for item in infos}
    manifest = json.loads(files[root + base + metadata])
    version = manifest.get("version")
    if manifest.get("name") != plugin or not isinstance(version, str) or not version.strip():
        raise ValueError(f"{name}: invalid name or version in {metadata}")
    if base:
        catalog = next(path for path in wrapper if path.endswith("marketplace.json"))
        entry, = json.loads(files[root + catalog])["plugins"]
        source = "./" + base.rstrip("/")
        if catalog == CATALOG:
            source = {"source": "local", "path": source}
        elif entry.get("version") != version:
            raise ValueError(f"{name}: marketplace version does not match {metadata}")
        if entry.get("name") != plugin or entry.get("source") != source:
            raise ValueError(f"{name}: marketplace does not point to the packaged plugin")
        if "tools/runtime.json" in wrapper:
            check_runtime(name, files[root + "tools/runtime.json"], runtime | {catalog})
    return version, files


def verify(directory, version=None, extract_to=None):
    if {path.name for path in directory.glob("*.zip")} != set(PACKAGES):
        raise ValueError(f"{directory}: expected exactly the six release ZIPs")
    checksums = {}
    for line in (directory / "SHA256SUMS.txt").read_text(encoding="ascii").splitlines():
        digest, _, name = line.partition("  ")
        if name in checksums or name not in PACKAGES or not re.fullmatch("[0-9a-f]{64}", digest):
            raise ValueError(f"Invalid or duplicate SHA256SUMS.txt entry: {line!r}")
        checksums[name] = digest
    payloads = {}
    for name in PACKAGES:
        data = (directory / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != checksums.get(name):
            raise ValueError(f"{name}: missing or mismatched SHA-256")
        actual, payloads[name] = check_archive(name, data)
        if version is None:
            version = actual
        if version != actual:
            raise ValueError(f"{name}: Expected version {version}, got {actual}")
    if extract_to is not None:
        extract_to.mkdir(parents=True, exist_ok=True)
        if any(extract_to.iterdir()):
            raise ValueError(f"Extraction directory must be empty: {extract_to}")
        for name, files in payloads.items():
            for path, data in files.items():
                target = extract_to / Path(name).stem / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
    for name, files in payloads.items():
        print(f"{name}  {version}  {len(files)} files  SHA-256 OK")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("--version")
    parser.add_argument("--extract-to", type=Path)
    args = parser.parse_args()
    verify(args.directory, args.version, args.extract_to)
