# SuperSwarm · ZCode

[English](README.en.md) · [浅色看板](preview/board.png) · [深色看板](preview/board-dark.png) · [关系图](preview/graph.png)

用 `/swarm` 给 ZCode 的子代理分工，在同一个看板里看交接、任务依赖、退回修订和独立复核。点击左上角的小狐狸可翻看 11 张表情。

![ZCode 小狐狸的值班手记](preview/stickers.png)

## 安装

需要 Windows、能运行 `node` 的 Node.js 24 或更新版本，以及支持插件的 ZCode 桌面版。在仓库的 `zcode/` 目录或解压后的外层 `zcode-swarm/` 目录打开 PowerShell。

```powershell
.\install.ps1
```

脚本在 Windows 注册表和常见安装目录里定位 ZCode，调用它自带的 `resources\glm\zcode.cjs` 校验、注册本地插件市场并安装到当前用户。无需给 ZCode 添加额外的全局 MCP 服务。找不到客户端时，可运行 `.\install.ps1 -ZCodeRoot 'D:\ZCode'`，把路径换成实际安装目录。

在 ZCode 新会话里选 **SuperSwarm** 面板即可预览内存示例。这个入口不调用模型，也不读取你的项目。还可以在本目录运行 `node .\zcode-swarm\demo.mjs`，打开终端输出的本机链接，按 Ctrl+C 关闭。

## 使用

在聊天里试试 `/swarm 核对 README 和实际的安装步骤，列出差异并独立复核，先不要改文件。` 聊天命令会使用当前会话的模型和权限设置。

| 命令 | 用途 |
| --- | --- |
| `/swarm 任务内容` | 分工，派出执行员并安排独立复核 |
| `/swarm demo` | 打开一份内存示例，演示退回、重交与通过 |
| `/swarm board` | 打开当前协作看板，同时返回本机浏览器链接 |
| `/swarm status`、`/swarm tasks` | 查看本轮状态和任务池 |
| `/swarm list` | 列出本工作区的协作记录 |
| `/swarm help` | 查看用法 |

主会话使用 ZCode 的 `Agent` 分派任务，`SendMessage` 定向传递后续事件编号。执行员 `super-swarm:worker` 按任务版本提交证据，`super-swarm:verifier` 在独立上下文中查看原始要求和产物。看板只接受当前版本的复核。写入范围是成员约定，具体访问权限由宿主管理。复核员可用已授权的搜索与 Bash 独立运行检查和测试；测试缓存及报告写入获准的临时验证目录或隔离副本，不修改作者交付。宿主没有提供所需工具或用户拒绝授权时，主控应报告哪些步骤未能完成。

[ZCode 的 MCP Apps 接口](https://github.com/zai-org/ZCode/blob/main/UI_PLUGIN.md)提供会话侧栏。真实任务通过 `open_board` 授予当前面板只读视图。浏览器入口仅监听 `127.0.0.1` 随机端口。服务退出或成员退出后，原链接会失效。请勿分享链接、邀请和角色密钥。原会话仍持有角色密钥时可用 `/swarm board` 重新打开。新会话没有原角色密钥时只能列出工作区记录。

## 更新与卸载

```powershell
.\install.ps1 -Action Status
.\install.ps1 -Action Install
.\install.ps1 -Action Uninstall
```

更新时在新版目录运行安装脚本。安装器将运行文件复制到 `~/.zcode/local-marketplaces/super-swarm-zcode`，更新有变化的副本时会保留旧版。真实看板写入 ZCode 指定的 `ZCODE_PLUGIN_DATA/boards.sqlite`。卸载只注销本插件和专用的本地市场，保留本地副本与看板数据。

## 从仓库开发

```powershell
npm ci --ignore-scripts
npm run build:app
npm test
npx --no-install playwright install chromium
npm run test:ui
```

测试覆盖多进程领取任务、版本复核、只读资源、安装器和两种看板。安装器单元测试使用模拟注册表，内嵌页测试使用沙箱中的 MCP Apps 宿主模拟。可设置 `TEST_BROWSER` 指向本机 Chrome，设置 `ZCODE_SWARM_ROOT` 指向已安装的插件目录检查实际文件。

本版表情按用户提供的 GLM 立绘重绘，造型参考 [AI 萌化百科的 GLM Q 版三视图](https://github.com/SelinLee/ai-moe-atlas/blob/a3b0e05ddfb54d91961ee7f3c8ad57578a5332e1/public/generated/super-chibi-v1/glm/turnaround-v1.png)。[代码许可证](zcode-swarm/LICENSE) · [第三方许可](zcode-swarm/THIRD_PARTY_NOTICES.txt)

GLM 狐娘原设与立绘来自 [ZipZipPipe](https://space.bilibili.com/4168597) 发布的 [B 站图集第 3 张](https://www.bilibili.com/opus/1233069202138464289)和 [Pixiv《AI娘化》第 7 张](https://www.pixiv.net/artworks/148186519)。本插件的头像与表情为重绘版本。原作者要求使用时署名、不可商用。MIT 许可仅适用于插件代码，角色图不随代码重新授权。
