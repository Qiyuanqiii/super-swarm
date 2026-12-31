import {randomBytes, randomUUID} from 'node:crypto'
import {check} from '../lib/validation.mjs'
import {delegation} from './roles.mjs'

// Dispatch through the selected DSH tool registry. The installed preset, depth
// limits, model defaults, guards and tool approvals remain in charge.
async function spawn(ctx, agent, args, signal) {
  const call = {
    type:'tool-call', id:randomUUID(), name:'subagent', arguments:JSON.stringify(args)
  }
  const {results} = await ctx.tools.execute({agent, signal, calls:[call]})
  const result = results[0]?.result
  if (!result || result.isError) {
    throw new Error(result?.content?.find(c => c.type === 'text')?.text || 'DSH 未接受子智能体任务。')
  }
}

export function nativeTeam(ctx, engine, sync) {
  // Bind only the local, fresh direct child created by this dispatch. Invites
  // never appear in a model prompt, command result or browser URL.
  const pending = new Map()
  const release = ({agent},ptcOnly=false)=>{
    for (const [key,slot] of pending) {
      if (slot.parent === agent.id && (!ptcOnly || slot.ptc)) pending.delete(key)
    }
  }
  ctx.on('agent/turn-stopping',event=>release(event,true))
  ctx.on('agent/disposed',event=>release(event))
  ctx.on('subagent/start', ({local,provider,id,parentSessionId}) => {
    if (!local) return
    const child = ctx.agents.get(id)
    if (!child) return
    if (provider === 'spawn' && pending.size) {
      const name = ctx.subagents.namesOf(child).self
      const slot = pending.get(name)
      if (slot && slot.parent === parentSessionId && !slot.join) {
        pending.delete(name)
        slot.join = engine.call('work', {id:slot.id, action:'join', invite:slot.invite}, id)
        slot.join.catch(error=>ctx.logger.warn('Swarm 成员绑定失败',error.message))
      }
    }
    sync(child)
  })

  async function assign(root, args, signal) {
    const ptc = !ctx.tools.get('subagent', root)
    check(!ptc || ctx.tools.get('run_code',root), '当前预设没有可用的子智能体工具。')
    if (args.replace) {
      const old = engine.memberSession(args.id, root.id, args.name)
      check(!old || ctx.agents.get(old)?.status !== 'running', '原成员仍在运行，请先等待其停止。')
    }
    if (args.needs?.length) {
      const board = engine.snapshot(args.id, root.id)
      check(args.needs.every(id => board.tasks.some(t => t.id === id && ['submitted','passed'].includes(t.state))),
        '请用 swarm_task 登记待依赖任务，等上游提交后再启动成员。')
    }
    const capacity = ctx.subagents.capacityOf(root)
    check(capacity.running < capacity.limit, 'DSH 子智能体并发已满，待现有成员完成后重试。')
    const {invite, hint, ...result} = await engine.call('assign',args,root.id)
    const name = 'sw-' + result.name.replaceAll('_','-').slice(0,18) + '-' + randomBytes(4).toString('hex')
    const slot = {parent:root.id,id:args.id,invite,ptc}
    pending.set(name,slot)
    const request = {name, description:args.label || (result.name === 'verifier' ? '独立复核' : result.name),
      prompt:delegation(result.name)}
    // Persistent PTC runs cannot be nested. Submit the spawn request through
    // the caller's existing run_code program so its original guards apply.
    if (ptc) return {...result,spawn:request,joined:false,next:'在当前 run_code 里执行 await tools.subagent(result.spawn)，然后确认成员已加入。'}
    try {
      await spawn(ctx, root, request, signal)
      check(slot.join, '未收到原生子智能体的启动事件。')
      await slot.join
      return {...result, native:name, joined:true}
    } catch (error) {
      if (signal.aborted) throw error
      const joined = Boolean(engine.memberSession(args.id,root.id,result.name))
      const next = joined ? '已记录成员，请先核实状态。' : '看板保留了分工，请在排除原因后用相同参数及 replace=true 重试。'
      throw new Error('DSH 分派未确认。' + next + ' ' + error.message)
    } finally {
      pending.delete(name)
    }
  }

  async function deliver(root, sender, result, signal) {
    const {routes = [], delivery, ...value} = result
    const recipients = new Set(routes.map(r => r.recipient))
    // A verifier receives only an event number, never another member's report.
    if (result.notify?.includes('verifier')) recipients.add('verifier')
    if (!recipients.size) return value
    const sent = [], failed = []
    for (const member of recipients) {
      signal.throwIfAborted()
      const target = member === 'coordinator' ? root.id : engine.memberSession(result.id,root.id,member)
      if (target === sender.id) continue
      try {
        check(target,'成员未加入')
        const note = member === 'verifier' ? '请读取最新 packet 并独立复核。' : '请查看 swarm_board 的 inbox 和当前任务。'
        const events = member === 'verifier' ? result.seq : result.events?.join(', #') ?? result.seq
        await ctx.subagents.sendMessage(sender,target,[{type:'text',text:'[Swarm #' + events + '] ' + note}],{signal})
        sent.push(member)
      } catch (error) {
        signal.throwIfAborted()
        failed.push({member,reason:error.message})
      }
    }
    return {...value, delivery:{sent,failed}}
  }

  // Only a human slash command may request runtime interrupts. The model's
  // control tool does not expose pause, stop, or cross-session takeover.
  function interrupt(root, board) {
    const failures = []
    release({agent:root})
    for (const member of board.members) {
      if (member.state === 'retired') continue
      const id = engine.memberSession(board.id, root.id, member.name)
      if (!id) continue
      try { ctx.subagents.interrupt(id,{kind:'ancestor',agent:root}) }
      catch (error) { failures.push(member.name + ' ' + error.message) }
    }
    // Match the desktop Stop action for the active coordinator turn. Preserve
    // other messages queued by the user in this conversation.
    if (root.status === 'running') {
      try { root.cancel({kind:'user'},{keepInbox:true}) }
      catch (error) { failures.push('主控 ' + error.message) }
    }
    return failures
  }
  return {assign,deliver,interrupt}
}
