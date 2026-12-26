<p align="center">
  <img src="claude-swarm/ui/yes.jpg" width="112" height="112" alt="橙发花饰角色举起绿色对勾">
</p>

<h1 align="center">Super Swarm · Claude Code</h1>

<p align="center"><a href="README.en.md">English</a> · <a href="preview/board-dark.png">深色看板</a> · <a href="preview/graph.png">关系图</a> · <a href="claude-swarm/README.md">命令和权限</a></p>

在 Claude Code 里输入 `/swarm` 加任务，主控会把工作分给原生子智能体，再请一位独立复核员查验原始材料。看板按任务版本记录交接、证据和复核结果。红叉表示受阻或需要修改，绿勾表示复核通过或完成。

[![两位成员核对安装清单，复核员退回并验收第二版](preview/board.png)](preview/board.png)

## 在 Windows 上安装

使用支持插件和原生 Agent 的 Claude Code，以及 PATH 中的 **Node.js 24 或更高版本**。已用 Claude Code 2.1.334 和 Node.js 24.24.0 验证。运行时无需安装 npm 依赖。

1. 进入仓库的 `claude/` 目录，或解压 `claude-swarm-windows.zip`，进入含有 `install.ps1` 的外层目录。
2. 在 PowerShell 运行 `.\install.ps1`。若未找到 Claude Code，可用 `.\install.ps1 -ClaudeExe 'C:\path\to\claude.exe'` 指定命令行程序。
3. 打开一个新的 Claude Code 会话，输入 `/swarm demo`，点开返回的本机链接。若同名命令冲突，使用 `/super-swarm:swarm demo`。

Claude Code 处理技能时会使用当前模型和额度。完全离线预览可在上面的安装目录运行 `node .\claude-swarm\demo.mjs`，打开终端给出的链接，按 Ctrl+C 结束。示例用内存数据，不读取你的项目。

## 用自己的项目试一次

```text
/swarm 只读核对安装说明。请一人整理 README 中的步骤，另一人核对项目依赖，再由复核员检查原文件。给出缺失步骤和行号。
```

- `/swarm board` 获取当前任务的看板。打开「任务池」查看依赖，点「证据」查验依据，在「关系图」里回放交接。
- `/swarm status` 查看进度，`/swarm pause` 暂停，`/swarm resume` 继续，`/swarm stop` 结束。
- 看板只监听本机，链接有效期取决于对应的 MCP 服务。不要转发链接或角色凭据。新会话可用 `/swarm list` 查看当前工作区的历史概况。

## 管理安装

安装脚本将运行文件复制到 Claude 配置目录下的 `plugin-sources/super-swarm-local/`，通过 Claude Code 自带插件命令在用户范围注册 `super-swarm@super-swarm-local`。原有模型和权限继续生效。复核员可用已授权的搜索与 Bash 独立运行检查和测试；测试缓存及报告写入获准的临时验证目录或隔离副本，不修改作者交付。运行 `.\install.ps1 -Action Status` 检查状态，运行 `.\install.ps1 -Action Uninstall` 移除插件和本地市场注册，保留本地源文件和协作数据库。

## 从源码验证

在仓库的 `claude/` 目录运行 `npm test`。若要验证客户端和安装器，请先把 `CLAUDE_EXE` 环境变量指向 Claude Code 命令行程序。测试在临时配置里使用本机脚本响应，验证实际 Agent、复核和 MCP 调用，不请求在线模型。

界面测试使用 `npm ci --ignore-scripts` 和 `npm run test:ui`。可将 `TEST_BROWSER` 指向本机 Chrome，或先运行 `npx --no-install playwright install chromium`。
