<p align="center">
  <a href="codex/"><img src="codex/plugins/swarm/skills/swarm/assets/logo.png" width="96" height="96" alt="Codex 版"></a>
  <a href="qoder/"><img src="qoder/qoder-swarm/assets/logo.png" width="96" height="96" alt="Qoder 版"></a>
</p>

<h1 align="center">Swarm</h1>

<p align="center">用 <code>/swarm</code> 让子智能体分工、交接和独立复核，在一张本地看板上跟进结果。</p>

<p align="center"><a href="README.en.md">English</a> · <a href="https://github.com/Qiyuanqiii/codex-swarm/releases/latest">最新版本</a> · <a href="LICENSE">MIT</a></p>

## 选择客户端

| 客户端 | 下载 | 安装 | 查看进度 |
| --- | --- | --- | --- |
| [Codex](codex/) | [Windows ZIP](https://github.com/Qiyuanqiii/codex-swarm/releases/latest/download/codex-swarm-windows.zip) | 解压后在 PowerShell 运行 `.\install.ps1` | `$swarm board` |
| [Qoder 桌面版](qoder/) | [插件 ZIP](https://github.com/Qiyuanqiii/codex-swarm/releases/latest/download/qoder-swarm.zip) | 在「扩展 → 插件 → 添加插件 → 导入插件」选择 ZIP | 「更多 → Qoder Swarm」 |

两版都需要 **Node.js 24+** 和支持子智能体的客户端。按需安装其中一个即可。两端各自保存任务和消息，使用当前客户端的模型额度。

## 试一次协作

在 Codex 桌面端输入 `/swarm`，选中 `prompts:swarm`。在 Qoder 中选择 `/swarm`。然后输入任务，例如在代码仓库中试试下面这句。

> 只读核对项目的启动说明。请一位成员整理 README 的安装步骤，另一位从构建脚本找出实际依赖。让复核员直接查原文件，列出不一致的地方并标明行号。

打开任务池能看到哪些工作可以并行、哪些还在等上游交付。点开消息可以查看证据。复核员可以单独退回有问题的任务，其他已经通过的结果继续保留。

| [Codex · 任务池](codex/preview/tour.gif) | [Qoder · 协作消息](qoder/preview/board.png) |
| :---: | :---: |
| [![Codex 任务依赖与复核进度](codex/preview/tasks.png)](codex/preview/tour.gif) | [![Qoder 清单核对示例](qoder/preview/board.png)](qoder/preview/board.png) |

## 从源码使用

- [`codex/`](codex/) 包含 Codex 插件、安装脚本、原生子智能体测试和[开发指南](codex/DEVELOPMENT.md)。克隆后仍可从仓库根目录执行 `.\install.ps1`。
- [`qoder/`](qoder/) 包含 Qoder 插件、内嵌看板和测试。可导入插件的全部文件位于 [`qoder/qoder-swarm/`](qoder/qoder-swarm/)。
- 在仓库根目录运行 `python .github/package.py`，从当前提交生成两个独立的 ZIP 和 `SHA256SUMS.txt`，输出至 `dist/release/`。需要 Git 和 Python 3.10+。

独立社区项目，代码采用 [MIT 许可](LICENSE)。
