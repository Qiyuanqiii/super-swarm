# SuperSwarm for ZCode

[简体中文](README.md) · [Light board](preview/board.png) · [Dark board](preview/board-dark.png) · [Handoff graph](preview/graph.png)

Use `/swarm` to divide work among ZCode agents and follow dependencies, evidence and independent review on a local board. Select the fox in the top left to browse all 11 illustrations.

![ZCode fox stickers](preview/stickers.png)

## Install on Windows

Install Node.js 24 or newer on PATH and use a ZCode Desktop build that supports plugins. Open PowerShell in the repository's `zcode/` directory or in the outer `zcode-swarm/` directory of the extracted Windows package.

```powershell
.\install.ps1
```

The installer locates ZCode through the registry or common installation folders. It uses the bundled `resources\glm\zcode.cjs` to validate the package, register the local marketplace and install the plugin for the current user. No global MCP configuration is needed. If discovery fails, pass your installation directory with `.\install.ps1 -ZCodeRoot 'D:\ZCode'`.

Open **SuperSwarm** from a new ZCode session to try an in-memory example. Opening the sidebar directly uses no model and reads no project files. For a local browser preview, run `node .\zcode-swarm\demo.mjs` from this folder and follow the printed link. Press Ctrl+C to stop.

## Work with agents

Try `/swarm Compare the README with the installation steps and independently verify the differences. Do not change files.` Chat commands use the model and permissions selected in the current session.

| Command | Result |
| --- | --- |
| `/swarm <task>` | Plan the work, assign agents and request independent review |
| `/swarm demo` | View an example with a requested change, resubmission and approval |
| `/swarm board` | Open the active board and get a private browser link |
| `/swarm status`, `/swarm tasks` | Inspect progress and the task pool |
| `/swarm list` | Find runs in this workspace |
| `/swarm help` | Show usage |

The coordinator delegates through ZCode's `Agent` and routes follow-ups with `SendMessage`. The `super-swarm:worker` agent submits evidence for each revision. A fresh `super-swarm:verifier` gets the requirements and artifacts without the team's discussion. Reviews apply to the current revision. Agents agree on file ownership while the host enforces permissions. Reviewers may use authorized search and Bash tools independently. Test caches and reports belong in an authorized temporary verification directory or isolated copy, not in the submitted work. The coordinator should report unavailable tools and unverified work.

The [ZCode MCP Apps interface](https://github.com/zai-org/ZCode/blob/main/UI_PLUGIN.md) provides a session sidebar. For live work, `open_board` issues a scoped reader to the panel. The browser fallback binds to a random port on `127.0.0.1`. Keep links, role keys and invitations private. Links expire when the process ends or membership is revoked. Use `/swarm board` to reopen the view from a session with its original role key. A new session without that key can list workspace runs.

## Update or uninstall

```powershell
.\install.ps1 -Action Status
.\install.ps1 -Action Install
.\install.ps1 -Action Uninstall
```

Run Install from the new version to update. The installer stages the runtime in `~/.zcode/local-marketplaces/super-swarm-zcode` and keeps the previous copy when files change. Live boards use `ZCODE_PLUGIN_DATA/boards.sqlite`. Uninstall removes the plugin and its dedicated marketplace from ZCode, retaining the local copy and board data.

## Develop from source

```powershell
npm ci --ignore-scripts
npm run build:app
npm test
npx --no-install playwright install chromium
npm run test:ui
```

Tests cover concurrent claims, review revisions, read-only resources, installation and both board surfaces. Installer tests simulate the CLI registry. Embedded tests use a sandboxed MCP Apps host fixture. Set `TEST_BROWSER` to a local Chrome executable or `ZCODE_SWARM_ROOT` to the installed plugin directory to test those files.

The stickers were redrawn from the supplied GLM character design, with [AI Moe Atlas's GLM chibi turnaround](https://github.com/SelinLee/ai-moe-atlas/blob/a3b0e05ddfb54d91961ee7f3c8ad57578a5332e1/public/generated/super-chibi-v1/glm/turnaround-v1.png) as a visual reference. [Code license](zcode-swarm/LICENSE) · [Third-party licenses](zcode-swarm/THIRD_PARTY_NOTICES.txt)

GLM fox character design and illustration by [ZipZipPipe](https://space.bilibili.com/4168597), [Bilibili, image 3](https://www.bilibili.com/opus/1233069202138464289) and [Pixiv, image 7](https://www.pixiv.net/artworks/148186519). The plugin portraits and stickers are redraws. The original artist requires attribution and non-commercial use. The MIT code license does not relicense the artwork.
