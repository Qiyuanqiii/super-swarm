# Swarm for Codex

[中文说明](https://github.com/Qiyuanqiii/super-swarm/tree/main/codex#readme) · [English guide](https://github.com/Qiyuanqiii/super-swarm/blob/main/codex/README.en.md)

## 安装

在 Windows 上准备 PowerShell 5.1+、Node.js 24+ 和支持本地插件与原生子智能体的 Codex CLI。解压整个目录，保留 `.agents` 和 `plugins` 文件夹。

在此目录打开 PowerShell，执行 `.\install.ps1`。重新打开 Codex 桌面端，发送 `$swarm` 加任务，或用 `$swarm board` 打开看板。也可以键入 `/swarm`，选中 `prompts:swarm` 再输入任务或 `board`。安装器保留同名个人提示词，遇到这种情况请直接用 `$swarm`。

更新时在新版目录重跑安装命令。用 `.\install.ps1 -Uninstall` 卸载。看板历史会保留在 Codex 主目录中。

## Installation

On Windows, install PowerShell 5.1+, Node.js 24+ and a Codex CLI with local plugins and native subagents. Extract the entire archive, including `.agents` and `plugins`.

Run `.\install.ps1` from this directory and reopen Codex. Send `$swarm` followed by a task or `$swarm board` to open the dashboard. You can also type `/swarm`, select `prompts:swarm`, then add a task or `board`. The installer preserves a personal prompt of the same name. In that case, use `$swarm` directly.

Run the installer from a newer package to upgrade. Use `.\install.ps1 -Uninstall` to remove the plugin. Board history stays in your Codex home.

## License

[MIT](https://github.com/Qiyuanqiii/super-swarm/blob/main/LICENSE) · [Artwork](https://github.com/Qiyuanqiii/super-swarm/blob/main/codex/DEVELOPMENT.md#artwork)
