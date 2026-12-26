# Super Swarm for Antigravity

[简体中文](README.md) · [All clients](../README.en.md)

<p>
  <img src="super-swarm/ui/yes.png" width="156" alt="Approved, the mascot hugs a green heart with a white checkmark">
  <img src="super-swarm/ui/no.png" width="156" alt="Needs changes, the mascot lowers her ears and crosses her paws">
</p>

Type `/super-swarm` to coordinate native Antigravity subagents. Workers share assignments and evidence on a local board. An independent reviewer gets the original requirements and artifacts. Antigravity retains its own `/swarm` command.

![Revision and approval history on the dark board](preview/board-dark.png)

[Light board](preview/board.png) · [Interaction graph](preview/graph.png) · [All 11 cat stickers](preview/stickers.png) · [Portrait sprite sheet](super-swarm/ui/portraits.png)

## Install

Use Node.js 24 or later with an Antigravity client that supports native plugins and subagents. All runtime assets are bundled. Choose one installation method.

- **Windows from source** — Run `.\install.ps1` here. Run `.\install.ps1 -Action Status` to check the folder or `.\install.ps1 -Action Uninstall` to move the plugin out of discovery. Updates and removal preserve the old folder in `~/.gemini/config/super-swarm-backups/`. The installer leaves model settings, global MCP settings, enablement preferences and historical data alone.
- **Native ZIP** — Extract `antigravity-swarm.zip` into an empty `~/.gemini/config/plugins/super-swarm/` so `plugin.json` is directly inside. The [super-swarm/](super-swarm/) source folder has the same files. If you have [agy](https://antigravity.google/docs/build-plugins/), you can also run `agy plugin install ./super-swarm`.

Reopen Antigravity. Check **Super Swarm** in the installed plugins list. If you disabled it earlier, enable it there when ready. Check `node --version` and the plugin’s own `team` server if the tools do not load.

## Try it

Use `/super-swarm demo` to see two workers compare installation notes, correct one submission and pass review. Chat commands use the current model. For an offline, in-memory preview, run `node ./super-swarm/demo.mjs` from here and open the printed loopback URL. Press Ctrl+C to stop. The board is in Chinese.

> /super-swarm Compare the README with the project dependencies. Have one worker list setup steps and another check minimum versions. Ask a third person to review the files independently. Report differences only and leave files unchanged.

| Command | Action |
| --- | --- |
| `/super-swarm board` | Open the current read-only board |
| `/super-swarm status`, `tasks`, `inbox`, `knowledge` | Inspect progress, tasks, pending messages or knowledge |
| `/super-swarm review` | Request independent review of current submissions |
| `/super-swarm pause`, `resume`, `stop` | Change the run state and manage the native subagents separately |
| `/super-swarm list` | List recent runs in this project |

On desktop versions with [MCP Apps](https://antigravity.google/docs/mcp-apps/), launch the sample from Plugins or ask for the active board in the conversation pane. For other clients, open the returned local URL. Treat it as a private read-only credential. After a server restart, request a fresh link in the original conversation.

## Access and storage

- The coordinator uses [invoke_subagent](https://antigravity.google/docs/subagents/) for a fresh context per invitation and `send_message` to wake idle members. The host needs to allow the plugin’s MCP tools for each participant.
- Invitations and individual role keys stay in their own tool calls. The client controls access to conversation history. Agreed file scopes guide workers. The host enforces permissions. Reviewers may use authorized tools to list files, search, inspect and independently rerun tests. Put test caches and reports in an authorized temporary verification directory or isolated copy, not in the submitted work; host permissions remain unchanged.
- The board only listens on `127.0.0.1`. The embedded view reads snapshots from its own server. History is stored in `boards.sqlite` under the plugin data directory. The reviewer can read a neutral packet but cannot open the team discussion. Approval of an old revision cannot pass a newer submission.

## Development

Use `npm test` for installer, concurrency, permissions, independent review and MCP resource checks. For frontend tests run `npm ci`, `npx playwright install chromium`, `npm run build:app` and `npm run test:ui`. Set `TEST_BROWSER` to use an existing Chrome executable. The pane test uses a simulated MCP Apps host, the packaged SDK and a real local server. No online model is required.

From the repository root, `python .github/package.py` builds the archives from the current commit. From this directory, use `agy plugin validate --strict ./super-swarm` and `agy plugin validate --strict ../dist/release/antigravity-swarm.zip` to validate the folder and the ZIP.
