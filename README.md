<p align="center">
  <a href="codex/"><img src="codex/plugins/swarm/skills/swarm/assets/logo.png" width="96" height="96" alt="Codex 版"></a>
  <a href="qoder/"><img src="qoder/qoder-swarm/assets/logo.png" width="96" height="96" alt="Qoder 版"></a>
  <a href="dsh/"><img src="dsh/dsh-swarm/ui/yes.jpg" width="96" height="96" alt="DeepSeek Harness 版"></a>
  <a href="claude/"><img src="claude/claude-swarm/ui/yes.jpg" width="96" height="96" alt="Claude Code 版"></a>
  <a href="antigravity/"><img src="antigravity/super-swarm/ui/yes.png" width="96" height="96" alt="Antigravity 版"></a>
  <a href="zcode/"><img src="zcode/zcode-swarm/ui/yes.png" width="96" height="96" alt="ZCode 版"></a>
</p>

<h1 align="center">Super Swarm</h1>

<p align="center">让原生子智能体分工、交接和独立复核，在一张本地看板上跟进结果。</p>

<p align="center"><a href="README.en.md">English</a> · <a href="https://github.com/Qiyuanqiii/super-swarm/releases/latest">最新版本</a> · <a href="LICENSE">MIT</a></p>

## 选择客户端

| 客户端 | 获取方式 | 安装 | 查看进度 |
| --- | --- | --- | --- |
| [Codex](codex/) | [Windows ZIP](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/codex-swarm-windows.zip) | 解压后在 PowerShell 运行 `.\install.ps1` | `$swarm board` |
| [Qoder 桌面版](qoder/) | [插件 ZIP](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/qoder-swarm.zip) | 在「扩展 → 插件 → 添加插件 → 导入插件」选择 ZIP | 「更多 → Qoder Swarm」 |
| [DeepSeek Harness 桌面版](dsh/) | [源码 ZIP](https://github.com/Qiyuanqiii/super-swarm/archive/refs/heads/main.zip) | 退出 DSH，解压后进入 `dsh/dsh-swarm/`，运行 `.\install.ps1` | 点击 **Swarm** 头像或输入 `/swarm board` |
| [Claude Code](claude/) | 仓库中的 `claude/` 目录 | 在该目录用 PowerShell 运行 `.\install.ps1` | `/swarm board` |
| [Antigravity](antigravity/) | 仓库中的 `antigravity/` 目录 | 在该目录用 PowerShell 运行 `.\install.ps1` | `/super-swarm board` |
| [ZCode](zcode/) | 仓库中的 `zcode/` 目录 | 在该目录用 PowerShell 运行 `.\install.ps1` | 选择 **Super Swarm 蜂群** 或输入 `/swarm board` |

各版本都需要 **Node.js 24+** 和原生子智能体支持。DSH 安装器优先使用桌面端自带的运行时。各客户端独立保存任务和消息，使用各自的模型额度。

## 试一次协作

在 Codex 桌面端输入 `/swarm`，选中 `prompts:swarm`。在 Qoder 中选择 `/swarm`。在 DSH、Claude Code 或 ZCode 中输入 `/swarm` 加任务。若 Claude Code 中有同名命令，可用全名 `/super-swarm:swarm`。Antigravity 使用 `/super-swarm`，保留自带的 `/swarm`。打开一个代码仓库，试试下面这项任务。

> 只读核对项目的启动说明。请一位成员整理 README 的安装步骤，另一位从构建脚本找出实际依赖。让复核员直接查原文件，列出不一致的地方并标明行号。

在 DSH 中输入 `/swarm demo` 可直接预览看板，无需调用模型。直接打开 ZCode 侧栏也可预览内存示例。Claude Code、ZCode 和 Antigravity 的聊天命令会调用模型。离线预览时，在 `claude/` 目录运行 `node .\claude-swarm\demo.mjs`，或在 `antigravity/` 目录运行 `node .\super-swarm\demo.mjs`。

打开任务池能看到哪些工作可以并行、哪些还在等上游交付。点开消息可以查看证据。复核员可以单独退回有问题的任务，其他已经通过的结果继续保留。

| [Codex · 任务池](codex/preview/tour.gif) | [Qoder · 协作消息](qoder/preview/board.png) | [DSH · 关系图](dsh/preview/graph.png) | [Claude Code · 复核记录](claude/preview/board.png) |
| :---: | :---: | :---: | :---: |
| [![Codex 任务依赖与复核进度](codex/preview/tasks.png)](codex/preview/tour.gif) | [![Qoder 清单核对示例](qoder/preview/board.png)](qoder/preview/board.png) | [![DSH 成员交接与事件回放](dsh/preview/graph.png)](dsh/preview/graph.png) | [![Claude Code 任务退回与复核通过](claude/preview/board.png)](claude/preview/board.png) |

## 从源码使用

- [`codex/`](codex/) 包含 Codex 插件、安装脚本、原生子智能体测试和[开发指南](codex/DEVELOPMENT.md)。克隆后仍可从仓库根目录执行 `.\install.ps1`。
- [`qoder/`](qoder/) 包含 Qoder 插件、内嵌看板和测试。可导入插件的全部文件位于 [`qoder/qoder-swarm/`](qoder/qoder-swarm/)。
- [`dsh/`](dsh/) 包含 DSH 桌面端插件、安装与还原脚本和原生运行时测试。安装入口为 [`dsh/dsh-swarm/install.ps1`](dsh/dsh-swarm/install.ps1)。
- [`claude/`](claude/) 包含本地插件市场、[安装脚本](claude/install.ps1)、原生子智能体和看板测试。解压 `claude-swarm-windows.zip` 后，在外层 `claude-swarm/` 目录运行 `.\install.ps1`。
- [`antigravity/`](antigravity/) 包含原生插件、[安装脚本](antigravity/install.ps1)、[看板预览](antigravity/preview/board-dark.png)和内嵌页面测试。插件包 `antigravity-swarm.zip` 的根目录直接包含 `plugin.json`。
- [`zcode/`](zcode/) 包含本地插件市场、[安装脚本](zcode/install.ps1)、[小狐狸表情册](zcode/preview/stickers.png)和[侧栏看板](zcode/preview/board-dark.png)。解压 `zcode-swarm-windows.zip` 后，在外层 `zcode-swarm/` 目录运行 `.\install.ps1`。
- 在仓库根目录运行 `python .github/package.py`，从当前提交生成六个独立的 ZIP 和 `SHA256SUMS.txt`，输出至 `dist/release/`。需要 Git 和 Python 3.10+。

独立社区项目，代码采用 [MIT 许可](LICENSE)。
