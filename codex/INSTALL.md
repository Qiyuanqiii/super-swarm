# Swarm for Codex

[中文说明](https://github.com/Qiyuanqiii/codex-swarm/tree/main/codex#readme) · [English guide](https://github.com/Qiyuanqiii/codex-swarm/blob/main/codex/README.en.md)

## 安装

在 Windows 上准备 PowerShell 5.1+、Node.js 24+ 和支持本地插件与原生子智能体的 Codex CLI。解压整个目录，保留 `.agents` 和 `plugins` 文件夹。

在此目录打开 PowerShell，执行 `.\install.ps1`。新开 Codex 会话，输入 `/swarm` 并选中 Swarm，补上任务。用 `/swarm board` 打开看板。

更新时在新版目录重跑安装命令。用 `.\install.ps1 -Uninstall` 卸载。看板历史会保留在 Codex 主目录中。

## Installation

On Windows, install PowerShell 5.1+, Node.js 24+ and a Codex CLI with local plugins and native subagents. Extract the entire archive, including `.agents` and `plugins`.

Run `.\install.ps1` from this directory. Start a fresh Codex conversation, select Swarm from the `/swarm` menu and add a task. Open the board with `/swarm board`.

Run the installer from a newer package to upgrade. Use `.\install.ps1 -Uninstall` to remove the plugin. Board history stays in your Codex home.

## License

[MIT](https://github.com/Qiyuanqiii/codex-swarm/blob/main/LICENSE) · [Artwork](https://github.com/Qiyuanqiii/codex-swarm/blob/main/codex/DEVELOPMENT.md#artwork)
