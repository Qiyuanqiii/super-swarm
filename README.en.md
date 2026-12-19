<p align="center">
  <a href="codex/README.en.md"><img src="codex/plugins/swarm/skills/swarm/assets/logo.png" width="96" height="96" alt="Codex"></a>
  <a href="qoder/README.en.md"><img src="qoder/qoder-swarm/assets/logo.png" width="96" height="96" alt="Qoder"></a>
  <a href="dsh/README.en.md"><img src="dsh/dsh-swarm/ui/yes.jpg" width="96" height="96" alt="DeepSeek Harness"></a>
  <a href="claude/README.en.md"><img src="claude/claude-swarm/ui/yes.jpg" width="96" height="96" alt="Claude Code"></a>
  <a href="antigravity/README.en.md"><img src="antigravity/super-swarm/ui/yes.png" width="96" height="96" alt="Antigravity"></a>
  <a href="zcode/README.en.md"><img src="zcode/zcode-swarm/ui/yes.png" width="96" height="96" alt="ZCode"></a>
</p>

<h1 align="center">Super Swarm</h1>

<p align="center">Split work between native agents, hand off evidence and review each revision on a local board.</p>

<p align="center"><a href="README.md">简体中文</a> · <a href="https://github.com/Qiyuanqiii/super-swarm/releases/latest">Latest release</a> · <a href="LICENSE">MIT</a></p>

## Choose your client

| Client | Get the plugin | Installation | Open the board |
| --- | --- | --- | --- |
| [Codex](codex/README.en.md) | [Windows ZIP](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/codex-swarm-windows.zip) | Extract the ZIP and run `.\install.ps1` in PowerShell | `$swarm board` |
| [Qoder Desktop](qoder/README.en.md) | [Plugin ZIP](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/qoder-swarm.zip) | Under Extensions → Plugins → Add plugin → Import plugin, select the ZIP | More → Qoder Swarm |
| [DeepSeek Harness Desktop](dsh/README.en.md) | [Source ZIP](https://github.com/Qiyuanqiii/super-swarm/archive/refs/heads/main.zip) | Quit DSH, extract the ZIP and run `.\install.ps1` from `dsh/dsh-swarm/` | Click **Swarm** or type `/swarm board` |
| [Claude Code](claude/README.en.md) | [`claude/` in this repository](claude/) | Run `.\install.ps1` in PowerShell from that directory | `/swarm board` |
| [Antigravity](antigravity/README.en.md) | [`antigravity/` in this repository](antigravity/) | Run `.\install.ps1` in PowerShell from that directory | `/super-swarm board` |
| [ZCode](zcode/README.en.md) | [`zcode/` in this repository](zcode/) | Run `.\install.ps1` in PowerShell from that directory | Choose **Super Swarm** or type `/swarm board` |

All plugins require **Node.js 24+** and native subagents. The DSH installer uses the bundled desktop runtime when available. Each client keeps its own local history and uses its own model allowance. The board is currently in Chinese.

## Try it

In the Codex desktop app, type `/swarm` and choose `prompts:swarm`. In Qoder, select `/swarm`. In DSH, Claude Code or ZCode, type `/swarm` followed by your task. If another Claude Code command uses the same name, use `/super-swarm:swarm`. In Antigravity, use `/super-swarm` to keep the built-in `/swarm` available. Try this task in a code repository.

> Check the setup instructions without changing files. Have one member list the README steps and another identify dependencies in the build scripts. Ask a reviewer to read the source files independently and report discrepancies with line numbers.

In DSH, `/swarm demo` previews the board without calling a model. Opening the ZCode sidebar directly also shows an in-memory example. Claude Code, ZCode and Antigravity chat commands use the model. To preview offline, run `node .\claude-swarm\demo.mjs` from `claude/` or `node .\super-swarm\demo.mjs` from `antigravity/`.

The task pool shows which jobs are ready and which depend on upstream work. Open a message to inspect the evidence. Reviewers can return a single task for changes while retaining the other approved results.

| [Codex · Task pool](codex/preview/tour.gif) | [Qoder · Messages](qoder/preview/board.png) | [DSH · Handoffs](dsh/preview/graph.png) | [Claude Code · Review history](claude/preview/board.png) |
| :---: | :---: | :---: | :---: |
| [![Codex dependencies and review progress](codex/preview/tasks.png)](codex/preview/tour.gif) | [![Qoder checklist example](qoder/preview/board.png)](qoder/preview/board.png) | [![DSH member graph and event replay](dsh/preview/graph.png)](dsh/preview/graph.png) | [![Claude Code request for changes and approval](claude/preview/board.png)](claude/preview/board.png) |

## From source

- [`codex/`](codex/README.en.md) contains the plugin, installer, native agent tests and [development guide](codex/DEVELOPMENT.md). The original `.\install.ps1` command still works from the repository root.
- [`qoder/`](qoder/README.en.md) contains the Qoder plugin and tests. All runtime files live in [`qoder/qoder-swarm/`](qoder/qoder-swarm/).
- [`dsh/`](dsh/README.en.md) contains the DSH desktop plugin, installer and native runtime tests. Run its [PowerShell installer](dsh/dsh-swarm/install.ps1) to install or restore the previous plugin.
- [`claude/`](claude/README.en.md) contains the local marketplace, [installer](claude/install.ps1), native agents and board tests. After packaging, extract `claude-swarm-windows.zip` and run `.\install.ps1` from the outer `claude-swarm/` directory.
- [`antigravity/`](antigravity/README.en.md) contains the native plugin, [installer](antigravity/install.ps1), [board preview](antigravity/preview/board-dark.png) and MCP Apps tests. The `antigravity-swarm.zip` archive has `plugin.json` at its root.
- [`zcode/`](zcode/README.en.md) contains a local marketplace, [installer](zcode/install.ps1), [fox stickers](zcode/preview/stickers.png) and a [session sidebar](zcode/preview/board-dark.png). Extract `zcode-swarm-windows.zip` and run `.\install.ps1` from the outer `zcode-swarm/` directory.
- With Git and Python 3.10+, run `python .github/package.py` from the repository root to build six ZIPs and `SHA256SUMS.txt` from the current commit in `dist/release/`.

Independent community project. Code is available under the [MIT license](LICENSE).
