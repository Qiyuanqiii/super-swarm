# Development

Swarm runs as a local Codex plugin. The runtime uses the Node.js standard library, including `node:sqlite`. The two npm development dependencies rebuild the artwork and test the UI.

## Source map

| Location | Responsibility |
| --- | --- |
| [install.ps1](install.ps1) · [marketplace](.agents/plugins/marketplace.json) | Register the plugin and expose the short `/swarm` skill in the active Codex home |
| [Coordinator](plugins/swarm/skills/swarm/SKILL.md) · [member](plugins/swarm/members/member/SKILL.md) | Instructions for delegation, peer delivery, review and acceptance |
| [server.mjs](plugins/swarm/server.mjs) · [tools.mjs](plugins/swarm/lib/tools.mjs) | MCP entry point and schemas for `start`, `assign`, `task`, `work`, `post`, `board` and `control` |
| [swarm.mjs](plugins/swarm/lib/swarm.mjs) · [tasks.mjs](plugins/swarm/lib/tasks.mjs) | Membership, claims, dependencies, revisions and review |
| [dispatch.mjs](plugins/swarm/lib/dispatch.mjs) · [signals.mjs](plugins/swarm/lib/signals.mjs) | Native tool selection, inboxes, acknowledgements and shared findings |
| [store.mjs](plugins/swarm/lib/store.mjs) · [dashboard.mjs](plugins/swarm/lib/dashboard.mjs) · [UI](plugins/swarm/ui) | SQLite transactions and the on-demand local dashboard |

A worker writes a directed `post` with `kind=question` or `kind=handoff` for an action request. The response tells the sender which native tool to call. The worker then invokes the native tool named in `routes[].via`. For ordinary information use `kind=message`. The recipient reads its inbox and acknowledges processed events. Only the coordinator can finish a run.

## Tests

Use Node.js 24+ in the repository root. The core suite runs without installing npm packages.

```powershell
npm test
npm ci --ignore-scripts
npx --no-install playwright install chromium
npm run test:ui
```

To use an existing Chromium-based browser, set `TEST_BROWSER` to its executable and skip the browser download. The browser tests create synthetic teams in memory and write screenshots under `.check/`. CI checks the packaged art, rebuilds it and runs both browser suites on Windows.

### Installed client

The installer copies the plugin to `$CODEX_HOME/local-marketplaces/swarm-local` and its short entry to `$CODEX_HOME/skills/swarm`. With Python 3.10+ and a compatible Codex CLI, run `python -B -X utf8 tests/client.py` to check the active installation, its icons, skills and tool list.

For write tests, use **a separate PowerShell window** so the temporary Codex home is limited to that shell.

```powershell
$env:CODEX_HOME = Join-Path $PWD '.check\test-home'
New-Item -ItemType Directory -Force -Path $env:CODEX_HOME | Out-Null
.\install.ps1
python -B -X utf8 tests/client.py --exercise
python -B -X utf8 tests/triggers.py
python -B -X utf8 tests/native.py
python -B -X utf8 tests/native.py --v2
```

- `client.py --exercise` uses separate Codex app-server processes for the coordinator, two workers and a verifier. It exercises real plugin calls and a live board.
- `triggers.py` and `native.py` run the CLI against a scripted loopback provider. They check skill selection, native tools and context separation. They do not evaluate live model behavior. CLI feature availability varies by build.
- In a desktop run of the 2.0.1 routing logic, each worker ended its first turn. A sibling's ordinary notification waited for the next turn. In both directions a subsequent `followup_task` started a new turn. The running worker received a final `send_message` without a new turn. On CLI 0.177.4 the two local test modes did not expose both peer tools to children. Check the tools your host exposes before relying on direct delivery.

### Historical upgrade fixtures

The optional legacy checks require trusted pre-release packages, which are not included in this public repository. With a 1.0.1 tree under `.check/baseline-1.0.1`, run `python -B -X utf8 tests/upgrade.py` and `node tests/interleaving.mjs`. To keep two legacy dashboards open through an upgrade, also supply `.check/baseline-2.0.0` and pass `--via-2.0.0` to the Python test. These fixtures are not needed for a fresh install, the core suite or browser tests.

## Artwork

The original [speech-bubble bee](design/icon.svg) is the small icon. The [dragon detective with the bee](design/mascot.png) and [nine character reactions](design/avatars.png) were generated with AI using reference artwork supplied by the maintainer. The reference images are not included. The [MIT license](LICENSE) covers project contributions to the extent the contributors hold rights in them. Third-party trademarks and rights in underlying references remain with their respective holders.

Run `npm run art` to regenerate the 96 px composer icon, the 384 px plugin logo and the portrait sheet embedded in the dashboard. Run `npm run preview` to refresh the screenshot gallery and five-frame tour from the sample monthly report. Never use an actual project's board, private links, or session logs for public previews.

## Windows package

After testing a clean commit, build the runtime archive from the committed paths. This includes the local marketplace metadata and both skills.

```powershell
git archive --format=zip --prefix=codex-swarm/ --output=codex-swarm-windows.zip HEAD .agents/plugins/marketplace.json plugins/swarm install.ps1 INSTALL.md LICENSE
Get-FileHash .\codex-swarm-windows.zip -Algorithm SHA256
```
