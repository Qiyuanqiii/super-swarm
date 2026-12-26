# Super Swarm · Antigravity

用原生子代理分工、交接和独立复核。每轮任务和各次修订都记在本机看板上。

<p>
  <img src="ui/yes.png" width="125" alt="复核通过或完成">
  <img src="ui/no.png" width="125" alt="退回修改或受阻">
</p>

- 在聊天中输入 `/super-swarm demo`，打开两名成员核对清单的示例。
- 输入 `/super-swarm 核对 README 和依赖清单，只报告差异，不改文件` 开始一次协作。
- 输入 `/super-swarm board` 打开本次任务的看板，`/super-swarm status` 查看进度。`/swarm` 仍由 Antigravity 自带插件处理。
- 在支持 MCP Apps 的桌面端也可从插件区直接打开示例。其他客户端使用工具返回的本机链接。链接只读，包含访问凭据，请勿转发。服务重启后需要重新打开。

聊天命令会使用当前客户端的模型。只想预览界面时，在本目录用 Node.js 24 或更高版本运行 `node demo.mjs`，点击输出的链接，按 Ctrl+C 退出。该示例仅使用内存。

**安装**　把含本文件的插件目录放在 `~/.gemini/config/plugins/super-swarm/` 下，确认 `plugin.json` 直接位于该目录，重新打开 Antigravity。也可用 `agy plugin install` 安装解压后的目录。

本插件不修改模型或审批设置。通过工作区授权约束子代理，约定的文件范围不能替代系统权限。复核员可以在授权范围内独立运行检查和测试，测试缓存及报告写入获准的临时验证目录或隔离副本，不修改作者交付。历史保存在插件数据目录的 `boards.sqlite`。内置 MCP 服务使用 Node.js 标准库，离线页面已打包，第三方授权见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt)。

[项目与文档](https://github.com/Qiyuanqiii/super-swarm) · [MIT](LICENSE)
