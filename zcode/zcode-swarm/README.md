# SuperSwarm · ZCode

在 ZCode 新会话中输入 `/swarm` 和任务，或选择 **SuperSwarm** 面板查看内存示例。点看板左上角的小狐狸可以翻看 11 张表情。输入 `/swarm board` 打开当前协作看板，`/swarm demo` 只预览示例。聊天命令由当前会话的模型执行。

插件通过 ZCode 的 Agent 和 SendMessage 分工。执行员按任务版本交付证据，独立复核员按原始要求与产物独立检查，可用已授权的搜索与 Bash 复跑测试；测试缓存及报告写入获准的临时验证目录或隔离副本，不修改作者交付。文件范围是分工约定，操作权限由 ZCode 管理，Bash 本身不是只读权限边界。请勿分享本机看板链接、邀请或角色凭据。

需要 Node.js 24 或更新版本。可在本目录运行 `node demo.mjs` 预览，按 Ctrl+C 退出。真实任务保存在 ZCode 分配的插件数据目录下的 `boards.sqlite`。示例不读写该数据库。

在安装包中运行 `.\install.ps1 -Action Uninstall` 可卸载插件，保留已有看板数据。

[MIT](LICENSE) · [第三方许可](THIRD_PARTY_NOTICES.txt)

GLM 狐娘原设与立绘来自 [ZipZipPipe](https://space.bilibili.com/4168597) 发布的 [B 站图集第 3 张](https://www.bilibili.com/opus/1233069202138464289)和 [Pixiv《AI娘化》第 7 张](https://www.pixiv.net/artworks/148186519)。本插件的头像与表情为重绘版本。原作者要求使用时署名、不可商用。MIT 许可仅适用于插件代码，角色图不随代码重新授权。
