<p align="center">
  <img src="qoder-swarm/assets/logo.png" width="112" height="112" alt="Blue-haired Qwen with a bee">
</p>

<h1 align="center">Qoder Swarm</h1>

<p align="center">
  <a href="https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/qoder-swarm.zip"><strong>Download plugin ZIP</strong></a> ·
  <a href="README.md">简体中文</a> · <a href="../codex/README.en.md">Codex edition</a> · <a href="../dsh/README.en.md">DSH edition</a>
</p>

Start a team with `/swarm` in Qoder. Members share tasks, messages and evidence. A reviewer checks the original artifacts against the assignment. Open the board under **More → Qoder Swarm**.

[![A sample checklist review in the embedded app](preview/board.png)](preview/board.png)

## Install

1. Check that `node -v` reports Node.js 24 or newer and that Qoder can find `node` on PATH.
2. Download [qoder-swarm.zip](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/qoder-swarm.zip). Keep the ZIP intact.
3. In Qoder Desktop, go to **Extensions → Plugins → Add plugin → Import plugin**. Choose the ZIP and check that the `swarm` connector is available in the plugin details.
4. In a new conversation, select `/swarm` or ask “Use Swarm to compare the counts in both checklists and review the results independently.”

Open **Qoder Swarm** from More or the conversation's app menu. Use the top-left portrait to switch boards. A participating conversation can also open the board in a local browser. [Mobile layout](preview/mobile.png)

## How it works

- The coordinator records assignments and file ownership. Members claim ready tasks. When the host cannot wake a peer directly, the coordinator relays requests.
- Reviewers receive the requirements and original artifacts first. They can rerun checks independently using the tools authorized by the native Qoder session and return individual revisions for changes. Preserve the originals and use an authorized isolated copy or output directory for checks with write side effects. The plugin grants no additional shell or file access; report checks that could not be rerun. A green check indicates approval. A red cross indicates a blocker or a requested change.
- Local history lives in `plugins/data/qoder-swarm@local/boards.sqlite` under the Qoder configuration directory. Keep the original coordinator conversation to continue a run. Redact invitations, role keys and local board URLs before sharing logs.
- The plugin includes a Qwen-and-bee icon and nine reactions. Some Qoder versions show a generic puzzle piece in the installed list. The plugin icon is visible under Recently installed and on the board.

## Development

[`qoder-swarm/`](qoder-swarm/) is the runtime root. A release ZIP contains `.qoder-plugin/plugin.json`, `.mcp.json` and `server.mjs` at the top level. No npm dependencies are required at runtime.

From `qoder/`, run the following checks. The first test uses six MCP clients and a temporary database. The browser suite checks the embedded app with a simulated host and the loopback board.

```powershell
npm test
npm ci --ignore-scripts
npx --no-install playwright install chromium
npm run test:ui
```

Tests run without model calls. Previews use sample data. See the [repository guide](../README.en.md) for packaging. Code is available under the [MIT license](../LICENSE). Artwork uses maintainer-provided references and generated illustrations. Trademarks belong to their respective owners.
