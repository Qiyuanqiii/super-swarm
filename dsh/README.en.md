<p align="center">
  <img src="dsh-swarm/ui/yes.jpg" width="112" height="112" alt="Blue-haired maid holding a check mark">
</p>

<h1 align="center">DSH Swarm</h1>

<p align="center">
  <a href="https://github.com/Qiyuanqiii/super-swarm/archive/refs/heads/main.zip"><strong>Download source ZIP</strong></a> ·
  <a href="README.md">简体中文</a> · <a href="../codex/README.en.md">Codex</a> · <a href="../qoder/README.en.md">Qoder</a>
</p>

Start a task with `/swarm` in DeepSeek Harness Desktop. The coordinator delegates to native DSH subagents. Each member submits evidence and a separate reviewer checks the current revision. Open the **Swarm** avatar above the composer or use `/swarm board` to see progress.

[![Checklist review showing a requested change and a second submission](preview/board.png)](preview/board.png)

## Install

Tested on Windows with **DeepSeek Harness Desktop 0.3.0-rc.3**. Open DSH once to initialize the desktop profile and quit it before installing. The installer uses the DSH Node.js 24 runtime when available. A system installation of Node.js 24 or newer also works.

1. Extract the repository ZIP and open `dsh/dsh-swarm/`. If you built `dsh-swarm-windows.zip`, open its `dsh-swarm/` directory instead.
2. Run `.\install.ps1` in PowerShell from that directory. No npm dependencies are required.
3. Relaunch DSH. In a main conversation with native subagents enabled, run `/swarm demo`. The in-memory example makes no model calls, reads no project files and leaves the board history unchanged.

## Try it

```text
/swarm Check the README setup instructions and dependency declarations in parallel. Ask an independent reviewer to verify the source files. Do not edit files.
```

Real tasks use the current DSH model, permissions, concurrency limits and model allowance. Reviewers can independently rerun checks with the host’s authorized search and Bash/PowerShell tools while preserving the originals; tests with write side effects need an authorized isolated copy or output directory. The plugin does not change host permissions. Report any checks that cannot be rerun. Open the evidence on a message or replay handoffs in the graph. A red cross marks a blocker or a request for changes. A green check marks approval. Closing the board leaves the work running. The board and command help are in Chinese.

- `/swarm help` lists commands. `/swarm list` shows this conversation's history.
- Use `/swarm pause`, `/swarm resume` and `/swarm off` to pause, resume and stop a run.
- [Dark mode](preview/board-dark.png) · [Message graph](preview/graph.png)

## Manage and verify

Run `.\install.ps1 -Action Status` to check the installed files. To restore the previous plugin entry, quit DSH and run `.\install.ps1 -Action Uninstall`. Backups and history are preserved. The installer only manages the desktop profile. The standalone CLI stays unchanged.

The default data directory is `%USERPROFILE%\.dsh`, configurable through `DSH_HOME`. Boards are stored in `storages/dsh-swarm/boards.sqlite`. Keep local board links private because they contain an access token.

From [`dsh-swarm/`](dsh-swarm/), run `npm test` for engine, client and installer checks. On Windows, run `.\tools\test-desktop.ps1` to exercise native delegation, revision requests, independent review and interruption with the installed DSH runtime and an offline scripted model. Pass `-Installed` to test the installed plugin.
