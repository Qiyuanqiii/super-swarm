<p align="center">
  <img src="qoder-swarm/assets/logo.png" width="112" height="112" alt="蓝发千问和蜜蜂">
</p>

<h1 align="center">Qoder Swarm</h1>

<p align="center">
  <a href="https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/qoder-swarm.zip"><strong>下载插件 ZIP</strong></a> ·
  <a href="README.en.md">English</a> · <a href="../codex/">Codex 版</a> · <a href="../dsh/">DSH 版</a>
</p>

在 Qoder 里输入 `/swarm` 发起协作。成员共享任务、消息和证据，复核员先看任务要求与原始产物。打开「更多 → Qoder Swarm」就能查看看板。

[![用两份样例清单演示提问、提交和独立复核](preview/board.png)](preview/board.png)

## 安装

1. 确认在终端运行 `node -v` 显示 24 或更高版本。Qoder 需要能从 PATH 找到 Node.js。
2. 下载 [qoder-swarm.zip](https://github.com/Qiyuanqiii/super-swarm/releases/latest/download/qoder-swarm.zip)，保留 ZIP 格式。
3. 在 Qoder 桌面端打开「扩展 → 插件 → 添加插件 → 导入插件」，选择刚下载的文件。打开 **Qoder Swarm** 的详情，确认连接器 `swarm` 显示可用。
4. 新开会话，选择 `/swarm`，或直接输入「用 Swarm 协作，核对两份清单的有效行数并独立复核」。

在「更多」或会话的应用菜单中打开 **Qoder Swarm**。点击左上角头像切换看板。也可以在参与协作的会话里请求打开本地浏览器看板。[查看窄屏效果](preview/mobile.png)

## 协作与数据

- **分工**。主控登记任务和可写文件。成员领取就绪任务，遇到依赖时向同伴提问。能否直接唤醒同伴取决于当前会话的工具，缺少对应能力时由主控中转。
- **复核**。复核员按任务版本查看原始产物，使用 Qoder 原生会话实际获准的工具独立复跑验收，单独退回需要修改的部分。有写入副作用时使用已授权的隔离副本或输出目录，保留原件。插件不授予额外 Shell 或文件权限，无法复跑时应注明限制。绿勾表示通过，红叉表示受阻或需要返工。
- **进度**。看板从 Qoder 配置目录的 `plugins/data/qoder-swarm@local/boards.sqlite` 读取记录。需要继续任务时保留原主控会话。分享记录前移除邀请、角色密钥和本机看板链接。
- **图标**。插件包含千问蜜蜂图标和九种表情。部分 Qoder 版本的已安装列表会使用通用拼图图标，可在「最近安装」和看板中看到插件图标。

## 开发与验证

[`qoder-swarm/`](qoder-swarm/) 是插件根目录。ZIP 顶层应直接包含 `.qoder-plugin/plugin.json`、`.mcp.json` 和 `server.mjs`。安装插件无需 npm 依赖。

在 `qoder/` 目录运行以下命令。首项测试使用六个独立 MCP 客户端和临时数据库。界面测试在隔离的浏览器页面中模拟宿主，覆盖内嵌应用与本机浏览器看板。

```powershell
npm test
npm ci --ignore-scripts
npx --no-install playwright install chromium
npm run test:ui
```

测试不调用模型。预览使用样例数据。打包方法见[仓库说明](../README.md)。代码采用 [MIT 许可](../LICENSE)。角色图标和表情使用维护者提供的参考图及生成素材，相关商标归各自权利人所有。
