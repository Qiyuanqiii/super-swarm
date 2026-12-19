import {existsSync} from 'node:fs'
import {dataFile} from '../lib/store.mjs'
import {check} from '../lib/validation.mjs'
import {registerCommand} from './commands.mjs'
import {registerTools} from './toolset.mjs'
import {nativeTeam} from './native.mjs'
import {instructions} from './roles.mjs'

const presets = new Set(['development','standard','ptc','ctf'])
const open = run => run.state === 'running' || run.state === 'paused'
export function install(ctx, engine, api) {
  const modes = new WeakMap()
  const alerts = new WeakMap()
  const preset = agent => ctx.agentPresets.presetForSession(agent.session) ?? ctx.agentPresets.composedPreset(agent.ctx)
  function rootOf(agent) {
    if (!agent || !presets.has(preset(agent))) return
    try { return ctx.subagents.rootOf(agent) }
    catch (error) {
      if (error.code !== 'UNAUTHORIZED') throw error
    }
  }
  const enabled = agent => Boolean(agent && rootOf(agent) === agent)
  const bind = registerTools(ctx,api,modes,dispatch)
  const team = nativeTeam(ctx,engine,sync)

  // Restore by host session identity, never by a member name supplied by a model.
  function sync(agent) {
    if (!agent) {
      for (const live of ctx.agents.list()) sync(live)
      return
    }
    const root = rootOf(agent)
    const old = modes.get(agent)
    let mode
    if (root && (existsSync(dataFile()) || old?.id)) {
      const run = engine.list(agent.id).find(open)
      if (run && (root === agent ? run.you === 'coordinator' : engine.memberSession(run.id,root.id,run.you) === agent.id)) mode = run
    }
    if (!mode && root === agent && old?.armed) mode = old
    if (!mode && old && old.you !== 'coordinator') mode = {...old,state:'stopped'}
    if (mode) modes.set(agent,mode)
    else modes.delete(agent)
    // An unrelated custom workflow keeps its original toolset until /swarm.
    bind(agent,mode,root === agent && (mode?.armed || preset(agent) !== 'ctf'))
  }

  async function start(agent,args) {
    check(enabled(agent),'只能在主会话开始协作。')
    check(!modes.get(agent)?.id,'已有协作，请先查看看板。')
    const workspace = ctx.workingDirectory.get(agent.session)
    const slots = Math.min(33,ctx.subagents.maxActiveSubagents + 1)
    const result = await engine.call('start',{...args,workspace,slots},agent.id)
    sync(agent)
    return result
  }

  async function dispatch(agent,name,args,signal) {
    const root = rootOf(agent)
    check(root,'Swarm 需要当前主会话在线。')
    const mode = modes.get(agent)
    if (name === 'start') return start(agent,args)
    check(mode?.id && mode.state === 'running','当前没有运行中的协作。')
    const input = {...args,id:mode.id}
    if (name === 'assign') {
      check(agent === root,'仅主控可以分派任务。')
      return team.assign(root,input,signal)
    }
    if (mode.you === 'verifier' && name === 'board') {
      check(!args.view || args.view === 'packet','独立复核阶段只提供 packet。')
      input.view = 'packet'
    }
    const result = await engine.call(name,input,agent.id)
    if (name === 'board') return result
    if (name === 'control') sync()
    return team.deliver(root,agent,result,signal)
  }

  const followUp = (agent,text) => agent.followup(api.createUserMessage({
    content:[{type:'text',text}],source:{kind:'local-swarm-monitor'}
  }))
  registerCommand(ctx,api,{engine,sync,modes,start,enabled,interrupt:team.interrupt,followUp})
  ctx.on('agent/created',({agent})=>sync(agent))
  ctx.on('agent-preset/selected',id=>{
    const agent = ctx.agents.get(id)
    if (agent) sync(agent)
  })
  ctx.systemPrompt.context({
    name:'local-swarm:roles',order:ctx.systemPrompt.getContextOrder('SUBAGENT_DELEGATION') + 1,
    required:true,interpolate:false,
    text:({agent})=>agent ? instructions(modes.get(agent),preset(agent) === 'ptc') : ''
  })

  // One reminder per actionable change. Do not keep a blocked or idle team in
  // an unbounded inference loop. Native child results wake the parent.
  ctx.on('agent/turn-stopping',async ({agent,signal})=>{
    const mode = modes.get(agent)
    if (signal.aborted || !mode?.id || mode.state !== 'running' || mode.you !== 'coordinator') return
    const board = engine.snapshot(mode.id,agent.id)
    if (board.counts.blocked || board.members.some(m=>m.state === 'blocked')) return
    if (board.members.some(m=>{
      const id = engine.memberSession(board.id,agent.id,m.name)
      return id && ctx.agents.get(id)?.status === 'running'
    })) return
    const key = [board.id,board.round,board.reviewed,board.total,board.submitted].join('-')
    if (alerts.get(agent) === key) return
    alerts.set(agent,key)
    const text = board.verified ? '独立复核已通过，请核对后使用 swarm_control 的 finish 结项。'
      : !board.total ? '请使用 swarm_assign 分工，或明确说明阻塞原因。'
        : '请检查 Swarm 看板。处理尚未复核的提交、必要的交接，或如实说明阻塞原因。'
    agent.steer(api.createUserMessage({content:[{type:'text',text}],source:{kind:'local-swarm-monitor'}}))
  })
  sync()
}
