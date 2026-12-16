<p align="center">
  <a href="codex/README.en.md"><img src="codex/plugins/swarm/skills/swarm/assets/logo.png" width="96" height="96" alt="Codex"></a>
  <a href="qoder/README.en.md"><img src="qoder/qoder-swarm/assets/logo.png" width="96" height="96" alt="Qoder"></a>
</p>

<h1 align="center">Swarm</h1>

<p align="center">Use <code>/swarm</code> to split work between native agents, hand off evidence and review each revision on a local board.</p>

<p align="center"><a href="README.md">简体中文</a> · <a href="https://github.com/Qiyuanqiii/codex-swarm/releases/latest">Latest release</a> · <a href="LICENSE">MIT</a></p>

## Choose your client

| Client | Download | Installation | Open the board |
| --- | --- | --- | --- |
| [Codex](codex/README.en.md) | [Windows ZIP](https://github.com/Qiyuanqiii/codex-swarm/releases/latest/download/codex-swarm-windows.zip) | Extract the ZIP and run `.\install.ps1` in PowerShell | `$swarm board` |
| [Qoder Desktop](qoder/README.en.md) | [Plugin ZIP](https://github.com/Qiyuanqiii/codex-swarm/releases/latest/download/qoder-swarm.zip) | Under Extensions → Plugins → Add plugin → Import plugin, select the ZIP | More → Qoder Swarm |

Both plugins require **Node.js 24+** and a client with native subagents. Install the one for your client. Each keeps its own local history and uses the client's model allowance. The board is currently in Chinese.

## Try it

In the Codex desktop app, type `/swarm` and choose `prompts:swarm`. In Qoder, select `/swarm`. Give the team a task in a code repository.

> Check the setup instructions without changing files. Have one member list the README steps and another identify dependencies in the build scripts. Ask a reviewer to read the source files independently and report discrepancies with line numbers.

The task pool shows which jobs are ready and which depend on upstream work. Open a message to inspect the evidence. Reviewers can return a single task for changes while retaining the other approved results.

| [Codex · Task pool](codex/preview/tour.gif) | [Qoder · Messages](qoder/preview/board.png) |
| :---: | :---: |
| [![Codex dependencies and review progress](codex/preview/tasks.png)](codex/preview/tour.gif) | [![Qoder checklist example](qoder/preview/board.png)](qoder/preview/board.png) |

## From source

- [`codex/`](codex/README.en.md) contains the plugin, installer, native agent tests and [development guide](codex/DEVELOPMENT.md). The original `.\install.ps1` command still works from the repository root.
- [`qoder/`](qoder/README.en.md) contains the Qoder plugin and tests. All runtime files live in [`qoder/qoder-swarm/`](qoder/qoder-swarm/).
- With Git and Python 3.10+, run `python .github/package.py` from the repository root to build both ZIPs and `SHA256SUMS.txt` from the current commit in `dist/release/`.

Independent community project. Code is available under the [MIT license](LICENSE).
