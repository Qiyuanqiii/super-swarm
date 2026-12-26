<p align="center">
  <img src="dsh-swarm/ui/yes.jpg" width="112" height="112" alt="蓝发女仆举起通过标志">
</p>

<h1 align="center">DSH Swarm</h1>

<p align="center">
  <a href="https://github.com/Qiyuanqiii/super-swarm/archive/refs/heads/main.zip"><strong>下载仓库源码</strong></a> ·
  <a href="README.en.md">English</a> · <a href="../codex/">Codex 版</a> · <a href="../qoder/">Qoder 版</a>
</p>

在 DeepSeek Harness 桌面端输入 `/swarm` 加任务。主控调用 DSH 原生子智能体，成员分工、交接证据，再由独立复核员按版本验收。点击输入框上方的 **Swarm** 头像，或运行 `/swarm board` 查看进度。

[![清单核对示例，复核员退回一项任务，成员补充证据后再次提交](preview/board.png)](preview/board.png)

## 安装

适用于 Windows，已在 DeepSeek Harness Desktop **0.3.0-rc.3** 验证。请先运行一次桌面端以初始化配置，再退出应用。安装器优先使用 DSH 自带的 Node.js 24 运行时，也可使用系统 Node.js 24 或更高版本。

1. 解压仓库源码，进入 `dsh/dsh-swarm/`。如果使用打包脚本生成的 `dsh-swarm-windows.zip`，解压后进入 `dsh-swarm/`。
2. 在这个目录打开 PowerShell，运行 `.\install.ps1`。无需安装 npm 依赖。
3. 重新打开 DSH，选择支持原生子智能体的主会话，输入 `/swarm demo`。示例不读取项目、不调用模型，也不写入协作历史。

## 试一次协作

```text
/swarm 只读核对 README 的安装步骤和项目依赖，分两人检查，再让复核员核对原文件。
```

真实任务沿用当前 DSH 的模型、工具权限和并发限制，消耗正常模型额度。复核员可用宿主已授权的检索和 Bash/PowerShell 独立复跑验收，须保留原件；有写入副作用时使用已授权的隔离副本或输出目录。插件不改变宿主权限，无法复跑时应注明限制。点击消息中的「证据」查看依据，在「关系图」回放交接过程。红叉表示受阻或需要修改，绿勾表示复核通过。关闭看板不影响执行。

- `/swarm help` 查看命令，`/swarm list` 查看当前会话的历史。
- `/swarm pause` 暂停协作，`/swarm resume` 继续，`/swarm off` 停止。
- [深色看板](preview/board-dark.png) · [消息关系图](preview/graph.png) · [完整命令、权限与数据说明](dsh-swarm/README.md)

## 管理与验证

退出桌面端后，在安装目录运行 `.\install.ps1 -Action Uninstall` 可还原插件入口。备份和历史记录会保留。安装器只管理 DSH 的桌面配置，独立 CLI 保持原样。看板仅监听本机，链接包含访问凭证，请勿转发。

在 [`dsh-swarm/`](dsh-swarm/) 中运行 `npm test` 检查看板、客户端和安装器。Windows 上可再运行 `.\tools\test-desktop.ps1`，使用已安装的 DSH 运行时和离线模型脚本验证原生委派、退回重交、复核和暂停恢复。加上 `-Installed` 可检查实际安装的插件。
