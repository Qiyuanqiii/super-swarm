import {tools} from '../lib/engine.mjs'
import {check} from '../lib/validation.mjs'

const descriptions = {
  start:'仅在用户明确要求 Swarm 或蜂群协作时开始。使用当前工作区，填写脱敏目标和验收条件。',
  assign:'分派工作并启动全新 DSH 子智能体。仅当返回 spawn 时在同一 PTC 程序执行 await tools.subagent(result.spawn)。files=[] 表示不修改共享交付物。提交后用 name=verifier 安排独立复核。',
  task:'管理任务池。创建任务可指定前置 needs 和已有 assignee。改派、重开和撤销需要 text 说明原因。',
  work:'已分配任务直接执行。没有进行中或受阻任务时才领取无主就绪任务，使用返回的 revision。汇报任务进度、受阻和提交都需 task、当前 revision、text。提交附 evidence。逐项复核用 task 和 revision，整批用 round，均需 verdict、text 和 evidence。证据 1 至 8 条，每条最多 480 个 UTF-16 代码单元。按个人收件页的 through 确认已处理消息。',
  post:'记录知识或定向交接。to 填看板成员名。定向投递由 DSH 处理。同任务、同类、同接收人的普通消息、提问或交接可用 also 合并。fact 附 evidence。不得记录密钥。',
  board:'查看当前协作。主控用 brief 看计划，成员用 packet 看任务，inbox 看消息，knowledge 查知识。用户用 /swarm board 打开图形看板。',
  control:'保存检查点、重开或撤销分工。所有任务独立复核通过后用 finish 结项。'
}
const omit = new Set(['id','workspace','slots','invite','guide','peerTools','takeover'])
const schema = {
  work:{action:['claim','progress','block','submit','review','ack']},
  board:{view:['brief','status','packet','tasks','inbox','knowledge','feed']},
  control:{action:['checkpoint','reopen','retire','finish']}
}
const active = ['swarm_board','swarm_work','swarm_post']
const coordinator = [...active,'swarm_assign','swarm_task','swarm_control']
// Role-level tools: keep direct artifact edits and further delegation out of
// independent review, without disabling native inspection or test execution.
// The host still decides which tools are installed, visible and authorized.
const reviewTools = new Set(['read','read_image','glob','grep','bash','pwsh','swarm_board','swarm_work','run_code'])

function parameters({name,inputSchema}) {
  const params = {}
  for (const [key,item] of Object.entries(inputSchema.properties)) {
    if (omit.has(key)) continue
    const {type,items,description} = item
    const allowed = schema[name]?.[key] || item.enum
    // The desktop DSL accepts the item type only. Swarm enforces the length
    // and size limits on array entries before committing an operation.
    params[key] = {type, ...(items && {items:{type:items.type}}), ...(allowed && {enum:allowed}),
      ...(description && {description}), ...(inputSchema.required.includes(key) && {required:true})}
  }
  return params
}

export function registerTools(ctx, api, modes, dispatch) {
  const registry = new api.AgentToolRegistry()
  for (const tool of tools) {
    const {name} = tool
    const params = parameters(tool)
    const definition = api.defineTool({
      name:'swarm_' + name, host:'independent', description:descriptions[name], parameters:params,
      output:{schema:{type:'json'},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
      isConcurrencySafe:()=> name === 'board',
      async execute(args, {agent,signal}) {
        signal.throwIfAborted()
        // The DSH parameter root is open. Never forward unknown host-only fields.
        for (const [key,value] of Object.entries(args)) {
          check(Object.hasOwn(params,key), '不支持的参数 ' + key)
          if (params[key].enum) check(params[key].enum.includes(value),'参数超出允许范围 ' + key)
        }
        const result = await dispatch(agent,name,args,signal)
        // Tool values must be lossless JSON, including optional engine fields.
        return JSON.parse(JSON.stringify(result))
      }
    })
    ctx.effect(()=>registry.register(definition),'swarm.'+name)
  }
  ctx.tools.include(registry)
  ctx.tools.guard(({agent,name})=>{
    const mode = modes.get(agent)
    if (!mode || mode.you === 'coordinator') return
    if (mode.state !== 'running') return '此协作已暂停或关闭。'
    if (mode.you === 'verifier' && !reviewTools.has(name)) return '独立复核员只检查原始材料、独立运行验收并提交结果，不直接编辑交付物或继续派工。'
  })
  return (agent,mode,canStart)=>{
    const names = !mode || mode.armed ? (canStart ? ['swarm_start'] : [])
      : mode.state !== 'running' ? [] : mode.you === 'coordinator' ? coordinator
        : mode.you === 'verifier' ? ['swarm_board','swarm_work'] : active
    registry.set(agent,names)
  }
}
