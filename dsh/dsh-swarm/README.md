# DSH Swarm

在 DeepSeek Harness 桌面端的主对话中输入 `/swarm` 加任务。主控根据当前项目分工，启动 DSH 原生子智能体。每个成员提交可核对的证据，独立复核员检查原件。退回后会生成新的任务版本，全部有效任务通过复核才能结项。

## 开始使用

选好工作区后，可以先试试下面两条命令。

```text
/swarm demo
/swarm 只读核对 README 的安装步骤和 package.json 的运行环境，分别检查，最后独立复核。
```

第一条打开内存示例，可以查看一次退回和再次提交的过程。示例不读取项目、不调用模型，也不写入协作历史。第二条会在当前项目中执行真实任务，沿用 DSH 现有模型、授权和并发限制，会产生常规的模型用量。

新会话中点击输入框上方的 **Swarm** 头像，已有对话也可用 `/swarm board`。看板提供消息、任务池、知识、成员和关系图。点击证据可展开依据，关系图下方可回放交接。关闭看板不影响协作。

| 命令 | 效果 |
| --- | --- |
| `/swarm` | 开启协作，在下一条消息说明任务 |
| `/swarm <任务>` | 开始协作，已有协作时补充要求。可同时附上文件 |
| `/swarm board` | 打开当前或最近一次看板 |
| `/swarm list`、`/swarm board <编号>` | 查询本会话历史并打开指定看板 |
| `/swarm status`、`/swarm tasks` | 查询进度与任务版本 |
| `/swarm knowledge [关键词]`、`/swarm inbox` | 查询知识记录与主控未读消息 |
| `/swarm pause`、`/swarm resume` | 暂停并中断当前协作轮次，或请主控按看板继续 |
| `/swarm off` | 停止当前协作或取消启用，保留历史记录 |
| `/swarm help` | 查看命令 |

支持带原生子智能体的 `development`、`standard`、`ptc` 和自定义 `ctf` 主会话。自定义 CTF 预设需要显式输入 `/swarm`。极简预设和子会话没有发起入口。模型选择、默认预设和原有工具授权均由 DSH 管理。

## 安装、更新与还原

已验证的版本为 Windows 版 DeepSeek Harness Desktop 0.3.0-rc.3。使用桌面端的 Cordis 插件入口和客户端插槽。安装器仅管理桌面配置，独立 npm CLI 不在安装范围内。桌面端升级后如插件接口变动，请重跑下方检查。

首次使用需先正常打开过 DSH。退出桌面端，在解压后的 `dsh-swarm` 目录打开 PowerShell。安装或更新后重新启动 DSH。

```powershell
.\install.ps1 -Action Install
.\install.ps1 -Action Status
```

`enabled: true` 表示配置已指向插件且安装文件符合清单。启动后运行 `/swarm demo` 确认客户端加载成功。安装器优先使用 DSH 的 Node.js 24 环境，也支持系统 Node.js 24 或更新版本。无需安装 npm 依赖。可用 `-DshHome` 指定已初始化的配置根目录。

需要还原时退出 DSH，然后执行下方命令。

```powershell
.\install.ps1 -Action Uninstall
```

如检测到旧版 `profiles/desktop/swarm/host.mjs`，安装器只切换相应的入口，卸载时恢复原地址。全新安装的配置则移除本插件添加的声明。备份保存在 DSH 数据目录的 `backups/dsh-swarm-*` 下。卸载保留协作数据。请勿对外发送配置备份。

## 数据与权限

- DSH 根目录默认是 `%USERPROFILE%\.dsh`，也可由 `DSH_HOME` 指定。插件位于 `profiles/desktop/addons/swarm`。看板存储在 `storages/dsh-swarm/boards.sqlite`。旧版 `storages/local_swarm`、Codex 和 Qoder 的记录各自保留，不自动导入。
- 看板只监听本机 `127.0.0.1`。地址包含随机访问凭证，请勿转发。重启后通过同一主会话重新打开。看板可留存目标、路径、成员消息及证据，避免在任务中包含口令或令牌。
- 写入范围用于任务分工和冲突检查。files=[] 表示不修改共享交付物，不限制宿主授权的目录检索与隔离临时测试输出。普通成员的分工约定由提示和 DSH 现有权限配合执行。独立复核员只收到中性复核包，不能直接调用写文件或派工工具，但可以使用宿主已授予的文件检索和 Bash/PowerShell 复跑验收（PTC 仍按宿主 SDK 子工具授权执行）。复核要求保留原件，测试有写入副作用时只使用宿主已授权的隔离副本或输出目录；无法复跑时如实报告。角色约定不等于文件系统沙箱，插件不改变 DSH 的权限或审批模式。暂停和停止不会撤销已经执行的文件操作。

## 本地验证

```powershell
npm test
.\tools\test-desktop.ps1
.\tools\test-desktop.ps1 -Installed
```

第一条检查协作引擎、客户端、安装与回滚。后两条用已安装的 Electron 和 DSH 运行时分别加载源码或已安装的插件，使用临时配置和离线模型脚本，覆盖原生委派、任务重开、独立复核员的实际测试退出码（失败、修正后成功）、原件不变、复核权限、暂停、恢复和 PTC。找不到桌面程序时可传入 `-DesktopExe` 和可执行文件的完整路径。离线检查不验证付费模型的实际输出。

基于 [Codex Swarm 2.1.2](https://github.com/Qiyuanqiii/super-swarm/tree/v2.1.2/codex) 适配，保留 [MIT 许可](LICENSE)。复核消息使用绿勾和红叉表情，成员头像使用同一角色的[九宫格](ui/portraits.png)。
