# Super Swarm 更新记录

[English](CHANGELOG.en.md) · [六端安装指南](README.md#选择客户端)

## v2.2.0

适用于 Codex、Qoder、DeepSeek Harness、Claude Code、Antigravity 和 ZCode。

### 协作与看板

- 同一成员先做 A 再做 B 时，迟到的 A 提交不会完成 B，也不会提前放行依赖 B 的任务。
- 任务退回或重开后，旧修订的进度、阻塞、提交和复核记录不能改变当前结果。完成协作前，复核员需要通过最新修订。
- 列表先显示权限范围内所有进行中和已暂停的看板，再显示最近 30 个已完成或已停止的看板。Qoder 内嵌看板的全局列表显示最近 60 个已结束看板。这些上限只影响列表，不删除历史记录。暂停的看板仍保留文件占用。

### 升级

1. 在原会话中处理好正在运行的协作，按[客户端说明](README.md#选择客户端)更新对应插件。无需清空已有看板或重建数据库。
2. 重新打开客户端并新建会话，确保加载了新版工具。在 Codex 里可直接发送 `$swarm board`。v2.2.0 的 ZIP 补齐了 v2.1.2 发布包缺少的 `prompts:swarm` 模板。安装器会保留同名个人提示词。
3. 自建工具调用方在上报任务进度、阻塞或提交时，需从当前任务包读取并传入 `task` 和 `revision`。收到过期提示后请刷新任务包，核对任务内容再提交。普通聊天指令保持不变。

### 安装包和测试

六个独立 ZIP 共用 `SHA256SUMS.txt`。可在 PowerShell 中运行 `Get-FileHash .\codex-swarm-windows.zip -Algorithm SHA256`，把文件名替换为下载的包，与同版本校验表中的对应行比对。

在仓库根目录运行 `node --test tests/*.test.mjs` 可一次检查六端。CI 对源码和解压后的 ZIP 运行同一套回归，并检查缺失文件、版本不一致、损坏的压缩包和 Codex 提示词安装行为。详见[发布验证步骤](codex/DEVELOPMENT.md#release-zips)。
