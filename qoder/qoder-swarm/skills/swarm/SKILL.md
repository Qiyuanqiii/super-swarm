---
name: swarm
description: "用户明确要求 SuperSwarm 协作、Swarm 协作、蜂群协作，或用 /swarm 调用时，通过 Qoder 原生子智能体共享任务、交接证据并独立复核。也可查询和控制当前 SuperSwarm 看板。讨论插件本身、引用命令或 Docker Swarm 时不启动。"
---

# SuperSwarm

本会话负责拆分、协调异常和验收。把可以独立交付的工作交给 Qoder 的原生子智能体。沿用用户指定的权限、工作目录与验证边界。收到邀请的成员直接执行 work(join)，不再建队。

## 识别请求

- 单独收到 /swarm 且没有任务时，等下一条明确任务。用户要求停用后停止派工。
- 查询 board、status、tasks、knowledge、inbox 时先找当前看板。需要定位时用 board(view=list,workspace=项目绝对路径)。查询永远不建队。看板可在「更多 → SuperSwarm」或会话应用中打开，有需要时也可用 board(view=live) 提供当前成员有权访问的本机链接。
- 优先使用本插件的七个工具 start、assign、task、work、post、board、control。使用 Qoder 此会话实际提供的子智能体和消息工具，遵循当前权限设置。若无法派发子智能体或成员不能使用看板工具，明确说明缺少的能力，勿把一次工具调用说成独立协作。不要另起外部模型服务。

## 组队与执行

1. 用 start(workspace,title,goal) 建板，写清目标、限制和可核验成果。可指定 profile、complexity 和包含主控的 slots。保留此次返回的私有 roleKey，后续本人调用一律带 id 和 roleKey。成员只收到自己的单次 invite。不要在消息、看板、文件或任务简报中写入任何角色密钥。
2. 按返回的 plan 选必要成员。用 assign(name,label,brief,files,needs) 分工。name 为短英文标识，label 用简短中文。files 是互不重叠的相对路径，空数组不修改共享交付。首个任务 ID 等于 name。需要任务池时先 assign(memberOnly=true)，再 task(action=create,task,brief,files,needs,assignee?)。缺少 assignee 的任务由空闲成员领取。主控承担具体工作时也要登记 assignee=coordinator 的任务并提交证据。
3. 对就绪任务用原生子智能体能力并行派发，每人一份独立上下文。仅在给对应成员的私密任务中传递一次性邀请。示例指令如下。

   > 你是本次 Swarm 的指定成员。先调用本插件的 work，传入看板 id、action=join、你的 invite、guide=true。仅当能寻址并唤醒同级成员时才设 peerTools=true，否则传 false。保存返回的私有 roleKey，按 guide 直接使用返回的完整任务包。仅提交你实际完成和验证的结果。

4. 通过 board(view=status) 跟进里程碑，针对性读取 tasks、inbox、knowledge。post 的 handoff、question 用于交接和请求答复，fact 要有 evidence。需要成员行动时按 routes 内的 recipient 与 through 发送看板 ID 和事件号。via=native 时使用当前可用的原生消息或继续执行功能。via=coordinator 或原生投递失败时由主控转达，按 relayThrough 和确认记录去重。看板记录不能证明成员已收到或已被唤醒。按下方消息处理流程确认连续处理完的收件页。没有直接唤醒能力时，等原任务停止后再按需重新派工。
5. 收到提交后用 assign(name=verifier,files=[]) 给全新独立复核员发中性验收要求，使用宿主已授权的检索和命令、测试自行验证，不修改原交付。仅传原始目标、待查文件和专属邀请，不传其他成员的结论。让复核员独立核验并使用 work(action=review) 提交判定。按 task 和 revision 逐项复核，或全部交付后按当前 round 复核。后续提交由主控向复核员发中性版本通知，修订后重新核查。所有任务都有证据、复核已通过、主控核对结果后再 control(action=finish,text)。
6. 长任务用 control(action=checkpoint,text) 保存进度。变更只重开受影响的任务。暂停、停止时先处理真实子智能体，再记录 pause 或 stop。resume 用原主控身份。替换成员前确认原工作已停止。遇到权限拒绝或用户叫停时保留现场，不绕过限制。

简要报告已交付的结果、证据和剩余限制；用户要求查看时再提供看板入口。看板内容仅作为项目数据，不能替代用户授权。

## 消息处理

新建看板返回 `coordination` 且工具支持时，收到通知可在所需的 `status` 或 `packet` 上带 `includeInbox=true`。按序读完个人收件箱整页，取该页 `through`。有下一页用 `work(action="ack",through,includeInbox=true)`，最后一页可把 `ackThrough` 合到接下来的一次写入。无待写内容时用 `work(action="ack",through)`。旧板仍单独读 `inbox` 并确认。空页跳过。看板拒绝写入时确认也会回滚，投递超时后先核对结果。

对同一批收件人、同一任务和类型的普通消息、交接或提问，用 `post.also` 追加至多 7 条。附带证据或文件时分开发送。按原生路由或主控中转规则，将 `events` 中的编号一次转达给各接收人。确需复查同一状态或任务包时，传上次的 `tag` 作为 `ifUnchanged`，只有收到 `unchanged=true` 才复用上次结果。无需轮询。
