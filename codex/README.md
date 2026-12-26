<p align="center">
  <img src="plugins/swarm/skills/swarm/assets/logo.png" width="124" height="124" alt="拿着放大镜的龙娘和一只对话蜂">
</p>

<h1 align="center">Swarm for Codex</h1>

<p align="center">让 Codex 子智能体直接交接任务，在同一张看板上跟进进度、证据和复核结果。</p>

<p align="center">
  <a href="README.en.md">English</a> ·
  <a href="https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/codex-swarm-windows.zip"><strong>下载 Windows 版</strong></a> ·
  <a href="https://github.com/Qiyuanqiii/super-swarm/releases">版本记录</a> ·
  <a href="DEVELOPMENT.md">开发与测试</a> ·
  <a href="../qoder/">Qoder 版</a> · <a href="../dsh/">DSH 版</a>
</p>

想象你正在检查一份月报。一个成员改导出逻辑，另一个拿到账单就能复算，第三个检查窄屏显示。复核员发现跨月退款的规则有问题，退回相关任务。已经通过的页面检查可以保留。

Swarm 把这些交接记录在项目的本地看板里。你可以点进任一任务，查看谁在做、它在等什么、依据在哪，以及上次为什么被退回。

[![Swarm 看板演示，依次展示任务池、消息、知识、成员和关系图](preview/tour.gif)](preview/tasks.png)

<p align="center">
  <a href="preview/tasks.png">任务池</a> · <a href="preview/board.png">消息</a> · <a href="preview/knowledge.png">知识</a> · <a href="preview/roles.png">成员</a> · <a href="preview/graph.png">关系图</a> · <a href="preview/mobile-tasks.png">窄屏任务池</a> · <a href="preview/mobile.png">窄屏消息</a>
</p>

## 快速开始

需要 Windows、PowerShell 5.1 或更高版本、Node.js 24 或更高版本，以及能安装本地插件、调用原生子智能体的 Codex。先确认终端能运行 `node -v` 和 `codex --version`。

1. 解压 [Windows 安装包](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/codex-swarm-windows.zip)，在包含 `install.ps1` 的目录打开 PowerShell。也可以在克隆的仓库根目录操作。
2. 执行 `.\install.ps1`。插件已包含运行所需的文件，无需安装 npm 依赖或另配 API 密钥。
3. 重新打开 Codex，发送 `$swarm` 加任务，也可以用 `@Swarm` 选择技能。用 v2.2.0 安装包时，还可在空输入框键入 `/swarm`，选中 `prompts:swarm` 再补上任务。下面是一条可直接发送的请求。

```text
请用 $swarm 协作，只读检查当前项目。让一名成员从 README 整理启动步骤，
另一名成员从源码核对实际入口和环境变量。交叉核对后，交给独立复核员检查。
列出不一致之处和文件位置，打开看板。
```

发送 `$swarm board` 打开只读看板，或用 `$swarm status` 查看下一步。单独发送 `$swarm` 时，如果没有明确任务，Swarm 会等待下一条请求。

## 协作如何进行

| 环节 | 你能看到什么 |
| --- | --- |
| 组队与认领 | 主控按任务和并发额度规划分工。每项任务都有负责人、依赖与可写范围。上游交付后，后续任务才可开始。 |
| 成员直连 | 指定成员处理工作或回答问题时，发送方调用 `followup_task`。对方空闲时启动新回合，正在工作时直接接收。普通通知走 `send_message`，群发消息留在看板收件箱。 |
| 共享证据 | 事实要附依据。假设、决定、失败尝试和参考资料可按任务或标签检索。更正会保留旧记录。 |
| 独立复核 | 复核员在新上下文中按原始要求检查产物。复核包隐藏成员结论和讨论。改派或重做上游任务会使相关下游结果重新进入复核流程。 |
| 验收 | 每个有效任务都要有交付证据，并通过当前版本的复核，主控才能结束协作。 |

**直连取决于宿主能力。** 插件提供投递方式，发送方执行 Codex 原生调用。实测支持同级工具的桌面会话可以双向唤醒。若客户端没有提供同级工具，或直接投递失败，主控可接手行动请求。仅写入看板不会唤醒成员。

## 常用指令

| 在 Codex 中输入 | 用途 |
| --- | --- |
| `$swarm board` | 打开当前看板，按成员、任务或文件搜索 |
| `$swarm status` 或 `$swarm brief` | 查看进度、阻塞项和下一步 |
| `$swarm tasks` · `$swarm inbox` | 查看任务池或本人的未读消息 |
| `$swarm knowledge 退款` | 检索已有发现，替换关键词即可 |
| `$swarm review` | 请求独立复核 |
| `$swarm pause` · `$swarm resume` | 暂停或继续协作。跨会话恢复时提供原工作目录和运行编号 |
| `$swarm stop` | 要求主控停止相关原生线程并关闭本轮任务 |

桌面端选中 `prompts:swarm` 后会插入 `/prompts:swarm`，可追加表中的子命令。v2.1.2 发布包缺少这个提示词。安装器也会保留同名个人提示词。这两种情况都可以直接用 `$swarm`。每个原生线程都会消耗当前模型额度。

## 安装管理与本地数据

- **检查安装**。运行 `codex plugin list --marketplace swarm-local --json`，应看到已启用的 `swarm@swarm-local`。新会话提供 7 个工具，包括 `task`。若旧会话仍缓存 6 个工具，可新开会话或使用[兼容入口](plugins/swarm/skills/swarm/references/existing-thread.md)。
- **升级与卸载**。在新版本目录再运行 `.\install.ps1` 即可升级。执行 `.\install.ps1 -Uninstall` 卸载，历史看板保留。安装器会在 `$CODEX_HOME/backups/swarm-*` 备份原配置和被替换的插件文件，请将备份留在本机。
- **数据位置**。任务、知识和消息保存在 `$CODEX_HOME/swarm/boards.sqlite`，默认目录为 `~/.codex/swarm`。看板按需监听 `127.0.0.1`，服务结束后可重新打开。兼容入口在空闲 15 分钟后退出。
- **访问范围**。参与者共用工作区，工具、审批和文件访问由 Codex 原生会话管理；Swarm 看板不提供额外的 Shell 或文件访问权限。复核员可使用实际获准的搜索和测试工具独立复跑，保留原件；有写入副作用时使用已授权的隔离副本或输出目录。不能复跑时应注明限制。复核包能减少上下文干扰，无法隔离同一系统账户的文件。模型仍会处理任务材料，请勿把密钥、私人信息或真实看板链接写进公开报告。

## 项目与许可

[开发指南](DEVELOPMENT.md) 包含源码结构、测试范围与合成演示的生成方式。看板界面目前为中文。协作流程参考了 [Google Antigravity Swarm](https://antigravity.google/docs/swarm/)，插件通过 Codex 原生子智能体运行。

这是独立社区项目。代码采用 [MIT 许可](../LICENSE)。输入框、技能列表和插件主页使用放大镜龙娘与蜜蜂，看板中的主控戴墨镜。[对话蜂](design/icon.svg) 用作浏览器标签页图标。详见[素材说明](DEVELOPMENT.md#artwork)。
