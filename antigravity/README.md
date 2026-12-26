# Super Swarm · Antigravity

[English](README.en.md) · [全部客户端](../README.md)

<p>
  <img src="super-swarm/ui/yes.png" width="156" alt="复核通过，猫猫抱着带白勾的绿色爱心">
  <img src="super-swarm/ui/no.png" width="156" alt="退回修改，猫猫垂下耳朵，交叉两只爪子">
</p>

用 `/super-swarm` 把工作交给 Antigravity 原生子代理。主控在同一张本地看板上查看分工、依赖和证据，复核员单独读原始要求和产物。Antigravity 自带的 `/swarm` 继续保留。

![深色看板中的退回、修订与独立复核](preview/board-dark.png)

[浅色看板](preview/board.png) · [关系图与事件回放](preview/graph.png) · [猫猫的 11 个表情](preview/stickers.png) · [九宫格头像原图](super-swarm/ui/portraits.png)

## 安装

需要 Node.js 24 或更高版本及支持原生插件和子代理的 Antigravity。运行插件无需 npm 安装依赖。选择一种方法即可。

- **Windows 源码安装**　在当前目录运行 `.\install.ps1`。用 `.\install.ps1 -Action Status` 检查文件，用 `.\install.ps1 -Action Uninstall` 移出插件。升级和卸载会把旧目录保存在 `~/.gemini/config/super-swarm-backups/`。脚本不会修改模型、全局 MCP 配置、启用偏好或已有历史。
- **原生插件包**　将 `antigravity-swarm.zip` 解压到空目录 `~/.gemini/config/plugins/super-swarm/`，确保该目录直接包含 `plugin.json`。源码里的 [super-swarm/](super-swarm/) 就是完整插件。已安装 [agy](https://antigravity.google/docs/build-plugins/) 的用户也可运行 `agy plugin install ./super-swarm`。

重新打开 Antigravity，在插件列表中查看 **Super Swarm**。如已手动禁用，请在客户端中按需启用。若加载失败，确认 `node --version` 和插件下的 `team` 服务状态。全局 MCP 列表与插件自带的服务器分开管理。

## 第一次使用

先试 `/super-swarm demo`，看两位成员如何核对安装清单、退回一项并重新提交。聊天命令使用当前客户端模型。若只想离线预览，在本目录运行 `node .\super-swarm\demo.mjs` 后打开终端输出的本机链接。示例全程使用内存，按 Ctrl+C 关闭。

在项目中可以直接输入这条请求。

> /super-swarm 请核对 README 和依赖清单。一个成员列出安装步骤，一个成员核实最低版本。由第三人只读复核，只报告差异，不修改文件。

| 命令 | 操作 |
| --- | --- |
| `/super-swarm board` | 打开当前任务的本地只读看板 |
| `/super-swarm status`、`tasks`、`inbox`、`knowledge` | 查询进度、任务池、待办或知识条目 |
| `/super-swarm review` | 邀请独立复核员核对已提交的当前版本 |
| `/super-swarm pause`、`resume`、`stop` | 暂停、继续或终止，主控另行管理原生子代理 |
| `/super-swarm list` | 列出当前项目的历史概况 |

支持 [MCP Apps](https://antigravity.google/docs/mcp-apps/) 的桌面端可从插件区打开示例，或由 `board` 在会话侧栏打开实际任务。其他版本使用工具提供的本机链接。链接包含临时只读凭据，请勿转发。MCP 进程重启后，在原会话重新执行 `/super-swarm board`。

## 数据与权限

- 使用 [invoke_subagent](https://antigravity.google/docs/subagents/) 启动新上下文，给每个人单独的一次性邀请。主控通过 `send_message` 唤醒可继续工作的子代理。派工需要宿主向成员提供本插件的 MCP 工具。
- 邀请和个人角色密钥只用于各自的工具调用。看板不会把它们写入公开消息。宿主会话记录仍受客户端的访问与留存规则约束。写入范围是成员约定，实际权限由宿主管理。复核员可以使用已授权的工具独立列目录、检索、检查和复跑测试；测试缓存及报告仅写入获准的临时验证目录或隔离副本，不修改作者交付，也不放宽宿主权限。
- 看板只监听 `127.0.0.1`。内嵌页面通过同一服务的只读接口获取数据。历史保存在插件数据目录下的 `boards.sqlite`。独立复核员只读任务包，不能读取成员讨论。被退回后，旧版本的复核不能用于新版本。

## 开发和验证

运行 `npm test` 检查安装、并发、授权、复核及 MCP 资源。前端开发时先运行 `npm ci` 和 `npx playwright install chromium`，再运行 `npm run build:app` 与 `npm run test:ui`。可将 `TEST_BROWSER` 设为已有 Chrome 的路径。界面测试采用真实本地服务和模拟 MCP Apps 宿主，未调用在线模型。

插件包从仓库根目录用 `python .github/package.py` 生成，内容取自当前提交。可用 `agy plugin validate --strict ./super-swarm` 和 `agy plugin validate --strict ../dist/release/antigravity-swarm.zip` 分别检查源码目录与原生包。
