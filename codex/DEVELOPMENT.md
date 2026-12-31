# Development

Swarm runs as a local Codex plugin. The runtime uses the Node.js standard library, including `node:sqlite`. The two npm development dependencies rebuild the artwork and test the UI.

## Source map

| Location | Responsibility |
| --- | --- |
| [install.ps1](install.ps1) · [marketplace](.agents/plugins/marketplace.json) | Register the plugin, the `$swarm` skill and the [desktop prompt](plugins/swarm/prompts/swarm.md) |
| [Coordinator](plugins/swarm/skills/swarm/SKILL.md) · [member](plugins/swarm/members/member/SKILL.md) | Instructions for delegation, peer delivery, review and acceptance |
| [server.mjs](plugins/swarm/server.mjs) · [tools.mjs](plugins/swarm/lib/tools.mjs) | MCP entry point and schemas for `start`, `assign`, `task`, `work`, `post`, `board` and `control` |
| [swarm.mjs](plugins/swarm/lib/swarm.mjs) · [tasks.mjs](plugins/swarm/lib/tasks.mjs) | Membership, claims, dependencies, revisions and review |
| [dispatch.mjs](plugins/swarm/lib/dispatch.mjs) · [signals.mjs](plugins/swarm/lib/signals.mjs) | Native tool selection, inboxes, acknowledgements and shared findings |
| [coordination.mjs](plugins/swarm/lib/coordination.mjs) · [capacity.mjs](plugins/swarm/lib/capacity.mjs) | Common inbox and batch behavior, plus the Codex scheduling estimate |
| [Host helpers](plugins/swarm/skills/swarm/references/coordination.md) · [local counter](plugins/swarm/skills/swarm/scripts/task-counts.py) | Optional Codex host calls and a read-only report for a selected run |
| [store.mjs](plugins/swarm/lib/store.mjs) · [dashboard.mjs](plugins/swarm/lib/dashboard.mjs) · [UI](plugins/swarm/ui) | SQLite transactions and the on-demand local dashboard |

A worker writes a directed `post` with `kind=question` or `kind=handoff` for an action request. The response tells the sender which native tool to call. The worker then invokes the native tool named in `routes[].via`. For ordinary information use `kind=message`. The recipient reads its inbox and acknowledges processed events. Only the coordinator can finish a run.

## Efficient delivery

Use the new fields only when the tool schema and the board's start or join reply advertise them. Existing boards have no coordination marker and retain the previous behavior. No SQLite migration is required.

- Add up to seven ordinary notes of the same kind, task and recipients with `post.also`. Deliver the returned event numbers once per route. Keep evidence, artifact references and corrections in separate posts.
- Use `includeInbox` on a needed packet or status read. After processing a complete nonempty page, pass its `through` as `ackThrough` on the next write. Both changes commit together. For another page use `work(action=ack, through, includeInbox=true)`.
- Pass the previous `tag` as `ifUnchanged` only when rechecking the same view, options, run and role. Acknowledgements or time-based changes may affect the reply without changing the event count.
- In Codex, only the coordinator can publish the optional scheduling estimate. Always use a fresh host read for critical decisions and explicit monitoring. See the [host helpers](plugins/swarm/skills/swarm/references/coordination.md) for limits, turn status handling and the local counter.

## Tests

Run the following commands with Node.js 24+ from the `codex/` directory. The core suite runs without installing npm packages.

```powershell
npm test
npm ci --ignore-scripts
npx --no-install playwright install chromium
npm run test:ui
```

From this directory, `node --test ../tests/coordination.test.mjs` exercises all six clients. It compares two ways of delivering the same twelve messages through independent approval and checks the number of board calls and notification routes. These are scripted operations. Results depend on how often a real conversation can group work. Run `python -B tests/test_task_counts.py` with Python 3.10+ to check the optional counter against a temporary history.

To use an existing Chromium-based browser, set `TEST_BROWSER` to its executable and skip the browser download. The browser tests create synthetic teams in memory and write screenshots under `.check/`. CI checks the packaged art, rebuilds it and runs both browser suites on Windows.

### Installed client

The installer copies the plugin to `$CODEX_HOME/local-marketplaces/swarm-local` and the entry skill to `$CODEX_HOME/skills/swarm`. It installs `$CODEX_HOME/prompts/swarm.md` for desktop slash search and tracks its checksum to preserve user edits on upgrade and removal. With Python 3.10+ and a compatible Codex CLI, run `python -B -X utf8 tests/client.py` to check the active installation, its icons, skills and tool list.

For write tests, use **a separate PowerShell window** so the temporary Codex home is limited to that shell.

```powershell
$env:CODEX_HOME = Join-Path $PWD '.check\test-home'
$env:CODEX_SQLITE_HOME = $env:CODEX_HOME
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

The original [speech-bubble bee](design/icon.svg) is the browser favicon. The [dragon detective with the bee](design/mascot.png) and [original reaction sheet](design/avatars.png) were generated with AI from maintainer-provided references. The [coordinator portrait](design/coordinator.png) replaces the first tile. The other eight reactions keep their previous pixels. The [MIT license](../LICENSE) covers project contributions to the extent the contributors hold rights in them. Third-party trademarks and rights in underlying references remain with their respective holders.

Run `npm run art` to regenerate the 96 px favicon, the 96 px composer and skill icon derived from the 384 px plugin logo, and the portrait sheet embedded in the dashboard. Run `npm run preview` to refresh the screenshot gallery and five-frame tour from the sample monthly report. Never use an actual project's board, private links, or session logs for public previews.

## Release ZIPs

Run the following commands from the repository root with Node.js 24+, Git and Python 3.10+. Use a clean checkout of the release commit. The shared tests read the working tree by default. The packager uses `git archive HEAD` and writes six ZIPs and `SHA256SUMS.txt` to `dist/release/`.

```powershell
node --test tests/*.test.mjs
if ($LASTEXITCODE) { throw 'Source regressions failed' }
python .github/test_packages.py
if ($LASTEXITCODE) { throw 'Package tests failed' }
python .github/package.py
if ($LASTEXITCODE) { throw 'Packaging failed' }
$version = (Get-Content -Raw codex/package.json | ConvertFrom-Json).version
$dest = Join-Path 'dist' ('verified-' + [guid]::NewGuid().ToString('N'))
python .github/verify_packages.py dist/release --version $version --extract-to $dest
if ($LASTEXITCODE) { throw 'Package verification failed' }
$previous = $env:SWARM_BUNDLE_DIR
try {
    $env:SWARM_BUNDLE_DIR = $dest
    node --test tests/*.test.mjs
    if ($LASTEXITCODE) { throw 'Bundle regressions failed' }
} finally {
    $env:SWARM_BUNDLE_DIR = $previous
}
.\.github\test_codex_install.ps1 -Package (Join-Path $dest 'codex-swarm-windows\codex-swarm')
```

The shared suite starts five local MCP servers over stdio and calls the DSH engine directly, using temporary data. It checks task identity, revision changes, review, active boards, file ownership and compatibility with older boards. With `SWARM_BUNDLE_DIR` set, a missing package fails the test. The verifier checks all six archives before extraction and requires an empty destination. Omit `--extract-to` to check the ZIPs in place.

The Windows installer test uses a temporary Codex home and a stub registry CLI by default. Add `-UseInstalledCodex` to exercise a local CLI in an isolated profile. The test checks new installs, upgrades, removal and custom prompt preservation. No model calls are needed.

### Archive layout

- `codex-swarm-windows.zip` contains the Codex installer, relative marketplace, both skills, the prompt template and runtime under `codex-swarm/`.
- `qoder-swarm.zip` places the Qoder plugin manifest at the ZIP root.
- `dsh-swarm-windows.zip` contains the DSH desktop plugin, installer and tests under `dsh-swarm/`.
- `claude-swarm-windows.zip` contains the local marketplace, installer and plugin under `claude-swarm/`.
- `antigravity-swarm.zip` places `plugin.json` at the ZIP root.
- `zcode-swarm-windows.zip` contains the local marketplace, installer and plugin under `zcode-swarm/`.

The [Windows workflow](../.github/workflows/ci.yml) runs both passes alongside each client's own tests. On a manual run or a matching version tag it saves the verified ZIPs and checksum file as a workflow artifact. Publishing a GitHub release is a separate step.
