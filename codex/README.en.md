<p align="center">
  <img src="plugins/swarm/skills/swarm/assets/logo.png" width="124" height="124" alt="A dragon detective peering through a magnifying glass beside a bee">
</p>

<h1 align="center">Swarm for Codex</h1>

<p align="center">Give Codex agents a shared task board, direct handoffs, and an independent reviewer.</p>

<p align="center">
  <a href="README.md">简体中文</a> ·
  <a href="https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/codex-swarm-windows.zip"><strong>Download for Windows</strong></a> ·
  <a href="https://github.com/Qiyuanqiii/super-swarm/releases">Releases</a> ·
  <a href="DEVELOPMENT.md">Development</a> ·
  <a href="../qoder/README.en.md">Qoder edition</a> · <a href="../dsh/README.en.md">DSH edition</a>
</p>

Suppose you’re fixing a monthly report. One agent updates the CSV export. A second checks the totals against the ledger as soon as the export is ready. A third checks the mobile layout. If the reviewer spots a refund assigned to the wrong month, the team can revisit the affected work and keep the layout approval.

Open the local board to see who owns each task, what it depends on, what changed, and which evidence the reviewer checked.

[![A tour of the task pool, messages, shared knowledge, members and handoff graph](preview/tour.gif)](preview/tasks.png)

<p align="center">
  <a href="preview/tasks.png">Tasks</a> · <a href="preview/board.png">Messages</a> · <a href="preview/knowledge.png">Knowledge</a> · <a href="preview/roles.png">Members</a> · <a href="preview/graph.png">Graph</a> · <a href="preview/mobile-tasks.png">Mobile tasks</a> · <a href="preview/mobile.png">Mobile messages</a>
</p>

The board currently uses Chinese labels. The examples above use synthetic data.

## Quick start

You need **Windows**, PowerShell 5.1 or later, Node.js 24 or later, and a Codex installation with local plugin support and native subagents. Check that `node -v` and `codex --version` both work in PowerShell.

1. Extract the [Windows package](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/codex-swarm-windows.zip) and open PowerShell in the folder containing `install.ps1`. You can also use the root of a cloned repository.
2. Run `.\install.ps1`. The package includes the built assets. There is no runtime npm install or separate model API key.
3. Reopen Codex. Send `$swarm` followed by a task or select `@Swarm`. With the v2.2.0 installer, you can also type `/swarm` in an empty composer and choose `prompts:swarm`. Try the request below.

```text
Use $swarm to check this repository without editing it. Have one agent read
the setup instructions and another trace the actual entry points and environment
variables. Compare their findings, ask a fresh reviewer to check the files,
then list discrepancies with file locations. Open the board.
```

Send `$swarm board` to open the read-only dashboard or `$swarm status` for a quick update. When there is no task in context, sending `$swarm` alone waits for your next request.

## How work moves through the team

| Stage | What happens |
| --- | --- |
| Planning | The coordinator chooses roles within the available concurrency budget. Tasks have owners, dependencies and write scopes. A task becomes available once its prerequisites have been submitted. |
| Handoff | A request to do work or answer a question uses `followup_task`. Codex starts a new turn for an idle peer or delivers the request to a running peer. Information uses `send_message`. Broadcasts stay in board inboxes. |
| Evidence | Facts need supporting evidence. Find hypotheses, decisions, failed attempts and references by task or tag. Corrections preserve the earlier record. |
| Review | A fresh reviewer gets the requirements and artifact paths. The review packet omits the team discussion and conclusions. Reassigning or reopening work invalidates affected downstream approvals. |
| Acceptance | The coordinator can finish only when every active task has evidence and an independent approval for its current revision. |

**Peer delivery depends on the host.** The plugin selects a route and the sending agent invokes the native tool. Desktop sessions with peer tools can wake siblings in either direction. The coordinator can relay action requests when tools are missing or delivery fails. A board write alone cannot start an agent turn.

## Commands

| Send in Codex | Purpose |
| --- | --- |
| `$swarm board` | Open the board and search by member, task or file |
| `$swarm status` or `$swarm brief` | See progress, blockers and the next step |
| `$swarm tasks` · `$swarm inbox` | Inspect tasks or your unread messages |
| `$swarm knowledge refunds` | Search the team’s findings by keyword |
| `$swarm review` | Ask for independent review |
| `$swarm pause` · `$swarm resume` | Pause or continue. For cross-chat recovery, include the original workspace and run ID |
| `$swarm stop` | Ask the coordinator to stop the native threads and close the run |

Selecting `prompts:swarm` inserts `/prompts:swarm`. Append a subcommand from the table. The v2.1.2 release ZIP lacks this prompt. The installer preserves any personal prompt with the same name. In either case, use `$swarm` directly. Each native agent consumes model usage on your current account.

## Installation and data

- **Verify** with `codex plugin list --marketplace swarm-local --json`. Look for an enabled `swarm@swarm-local`. A fresh conversation should expose seven tools, including `task`. If an older chat lists six tools, open a new one or use the [compatibility entry](plugins/swarm/skills/swarm/references/existing-thread.md).
- **Update** by running `.\install.ps1` from the new version. **Uninstall** with `.\install.ps1 -Uninstall`. Board history stays on disk. Installation backs up replaced plugin files and the existing configuration in `$CODEX_HOME/backups/swarm-*`. Keep backups private.
- **Storage** uses `$CODEX_HOME/swarm/boards.sqlite`, normally under `~/.codex/swarm`. The read-only board listens on `127.0.0.1` on demand. Reopen the board to get a new link after the server closes. The compatibility entry exits after 15 minutes of inactivity.
- **Access** follows the native Codex session’s tools, workspace permissions and approvals. The Swarm board grants no additional shell or file access. Reviewers can independently rerun checks with their authorized search and test tools while preserving originals; tests with write side effects need an authorized isolated copy or output directory. Report checks that could not be rerun. The reviewer’s filtered packet helps avoid bias. It does not isolate files accessible to the same operating system user. Task material still goes to your selected model. Keep credentials, personal data and live board links out of public reports.

## Project and license

The [development guide](DEVELOPMENT.md) covers the implementation, test coverage and demo generation. The workflow takes inspiration from [Google Antigravity Swarm](https://antigravity.google/docs/swarm/) and runs on native Codex subagents.

This is an independent community project. Code is available under the [MIT license](../LICENSE). The composer, skill picker and plugin page share the dragon detective and bee. The coordinator wears sunglasses on the board. The [speech-bubble bee](design/icon.svg) is the browser favicon. See the [artwork credits](DEVELOPMENT.md#artwork).
