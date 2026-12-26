<p align="center">
  <img src="claude-swarm/ui/yes.jpg" width="112" height="112" alt="Orange-haired character holding a green check">
</p>

<h1 align="center">Super Swarm · Claude Code</h1>

<p align="center"><a href="README.md">简体中文</a> · <a href="preview/board-dark.png">Dark board</a> · <a href="preview/graph.png">Handoffs</a></p>

Type `/swarm` followed by a task. Claude Code delegates to native agents and asks a fresh reviewer to check the original files. The local board tracks dependencies, handoffs, evidence and review decisions for each revision. Its interface is in Chinese.

[![A reviewer asks for a correction, then approves the second revision](preview/board.png)](preview/board.png)

## Install on Windows

Use Claude Code with plugin and Agent support and **Node.js 24+** on PATH. Tested with Claude Code 2.1.334 and Node.js 24.24.0. The plugin has no runtime npm dependencies.

1. Open the repository’s `claude/` folder or extract `claude-swarm-windows.zip` and open the outer folder containing `install.ps1`.
2. Run `.\install.ps1` in PowerShell. If needed, pass the CLI path with `.\install.ps1 -ClaudeExe 'C:\path\to\claude.exe'`.
3. Start a new Claude Code session, type `/swarm demo` and open the local link. Use `/super-swarm:swarm demo` if another skill claims the short name.

Claude Code uses your configured model when it processes the skill. To preview the board entirely offline, run `node .\claude-swarm\demo.mjs` in the installer folder. Open the printed URL and press Ctrl+C to close the server. The example uses in-memory records and never reads your project.

## Try a task

```text
/swarm Check the setup instructions without editing anything. Have one agent read the README and another check dependencies. Ask an independent reviewer to verify the original files. Report missing steps and line numbers.
```

Use `/swarm board` for the current board, `/swarm status` for progress and `/swarm tasks` for the task pool. Use `/swarm pause`, `/swarm resume` or `/swarm stop` to manage the run. Agents use existing Claude Code permissions. The reviewer may use authorized search and Bash tools to run independent checks and tests. Put test caches and reports in an authorized temporary verification directory or isolated copy without changing the submitted work. Bash is not itself a read-only permission boundary.

Keep the loopback link and role credentials private. The link expires when its MCP server exits. A new session can list workspace summaries with `/swarm list`. Access to details requires the original role credential.

## Manage the installation

The installer copies runtime files into `plugin-sources/super-swarm-local/` in the Claude configuration directory and uses the native CLI to install `super-swarm@super-swarm-local` at user scope. Run `.\install.ps1 -Action Status` to check it or `.\install.ps1 -Action Uninstall` to remove both registrations. The local source and board database are retained.

## Verify from source

Run `npm test` in the repository’s `claude/` folder. Set `CLAUDE_EXE` to the Claude Code CLI path to include the native agent, MCP and installer tests. These use disposable profiles and scripted replies on loopback.

For browser tests run `npm ci --ignore-scripts`, set `TEST_BROWSER` to an installed Chrome binary or run `npx --no-install playwright install chromium`, then run `npm run test:ui`.
