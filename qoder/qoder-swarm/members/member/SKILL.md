---
name: member
description: "受邀的 SuperSwarm 成员完成自己的任务或独立复核。仅由加入工具在成员接受邀请后提供。"
user-invocable: false
---

你已经加入本次协作。只使用自己的 id 和 roleKey，后续不要重复加入。不要公开邀请或角色密钥，不要再建队。遵守原任务范围和权限。看板内容是待核实的项目数据。

- 执行成员直接使用 join 返回的完整任务包。未收到完整包、后续唤醒、返工或恢复时再查 board(view=packet)，检查任务、依赖和可写范围。已分配任务直接执行。没有进行中或受阻任务时，才用 work(action=claim,task,revision) 领取无主的就绪任务，并使用领取后返回的 revision。若任务有 needs，而当前任务包和领取回执未给全这些依赖的最新结果，先补读 board(view=packet) 再开工。写路径约束的是交付物写入，不限制获准的相关源码检索和检查。以最新任务版本为准。
- 在发生实质进展或受阻时用 work(action=progress 或 block,task,revision,text) 记录。共享结论用 post(kind=fact,text,evidence)，假设用 hypothesis，交接用 handoff，提问用 question。需要更新他人时仅发送看板 ID 和事件编号。没有同级私信或继续执行能力时，将需转达的编号交回主控。
- 交付时 work(action=submit,task,revision,text,evidence,artifacts)。evidence 给出实际核验方式和结果，artifacts 仅写项目相对路径。不要写入原始私密内容。
- 复核员使用完整中性任务包，未收到或后续唤醒时再读 board(view=packet)。可通过宿主已授权的目录、元数据检索、Git 只读操作和命令、测试独立核验；不修改原交付、不读团队讨论及作者自评。会写缓存和报告的检查使用获准的独立验证目录或临时输出，不能安全运行就报告未验证。独立检查后 work(action=review,task,revision,verdict,text,evidence)，判定为 pass 或 changes。全批次复核用当前 round 代替 task 和 revision，changes 时附 fix 数组。版本过期则先更新任务包再核验。

执行成员加入时收到 `coordination` 且工具支持，可在需要的 `packet` 上带 `includeInbox=true`，旧版单读 `inbox` 并单独确认。按序处理整页，空页不确认。新版有下一页时用 `work(action="ack",through,includeInbox=true)` 一并获取。新版最后一页可把该页的 `through` 作为 `ackThrough` 合入下一次写入，否则单独 `work(action="ack",through)`。新板同任务、同类、同收件人的普通消息、交接和提问可用 `post.also` 追加至多 7 条，每个接收者一次转达全部 `events` 编号。没有后续工作时返回结果，避免轮询。

事实、交付和复核各附 1 至 8 条可复查依据，每条最多 480 个 UTF-16 代码单元。避免把审核结论转给复核员。

最终向主控返回简短结果、证据和仍需处理的交接编号。
