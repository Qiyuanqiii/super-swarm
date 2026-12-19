import {check,text} from '../lib/validation.mjs'
import {exampleBoard} from './example.mjs'

const help = [
  '/swarm <任务>　分工执行并独立复核',
  '/swarm board　打开当前看板',
  '/swarm demo　查看示例，不会调用模型',
  '/swarm status　查看进度',
  '/swarm tasks　查看任务池',
  '/swarm knowledge [关键词]　查询知识',
  '/swarm inbox　查看主控的未读消息',
  '/swarm list　查看本会话历史，用 /swarm board <编号> 打开',
  '/swarm pause　暂停协作',
  '/swarm resume　恢复协作',
  '/swarm off　停止当前协作'
].join('\n')
const states = {running:'进行中',paused:'已暂停',finished:'已完成',stopped:'已停止',
  waiting:'等待中',working:'执行中',blocked:'受阻',ready:'可领取',submitted:'待复核',passed:'已通过',retired:'已撤销'}
const controls = new Set(['help','board','demo','list','status','brief','tasks','knowledge','inbox','off','stop','pause','resume','on'])
const ok = text => ({kind:'success',text})
const fail = text => ({kind:'error',text})
const summary = b => b.title + ' · ' + states[b.state] + ' · 复核通过 ' + b.reviewed + '/' + b.total +
  (b.counts.blocked ? ' · 受阻 ' + b.counts.blocked : '')

export function registerCommand(ctx, api, hooks) {
  const {engine, sync, modes, start, enabled, interrupt, followUp} = hooks
  const example = exampleBoard(ctx)
  ctx.commands.register({
    name:'swarm', definitionId:'@local/dsh-swarm', recordInput:false,
    description:'蜂群协作 · 分工、交接与独立复核',
    input:{hint:'<任务> | board | demo | help',attachments:true},
    async handler({agent,rawInput,attachments = [],signal}) {
      try {
        signal.throwIfAborted()
        const task = rawInput.trim()
        const [verb, arg, ...rest] = task.split(/\s+/)
        const command = verb.toLowerCase()
        const control = controls.has(command) && (!arg || command === 'board' || command === 'knowledge')
        if (attachments.length && (!task || control)) return fail('请在 /swarm 后写明附件对应的任务。')
        if (control && command === 'help') return ok(help)
        check(enabled(agent), '请在支持原生子智能体的主对话中使用 /swarm，可选择「日常开发」。')
        if (control && command === 'demo') {
          const sample = await example()
          return ok('Swarm 看板 · 示例 · 不会调用模型\n' + sample.url)
        }
        const runs = engine.list(agent.id)
        const open = runs.find(r => ['running','paused'].includes(r.state))
        if (control && command === 'list') {
          return ok(runs.map(r => [r.id,states[r.state],r.title].join(' · ')).join('\n') || '本会话还没有协作记录。')
        }
        if (control && ['board','status','brief','tasks','knowledge','inbox'].includes(command)) {
          if (command === 'board' && (rest.length || (arg && !/^sw_[a-f0-9]{16}$/.test(arg)))) return fail('用法为 /swarm board [协作编号]。')
          const run = command === 'board' && arg ? runs.find(r => r.id === arg) : open || runs[0]
          if (!run && arg && command === 'board') return fail('本会话没有该编号的协作。')
          if (!run) return ok('Swarm 看板 · 暂无协作\n输入 /swarm 和任务即可开始。')
          const id = run.id
          if (command === 'board') {
            const board = await engine.call('board',{id,view:'live'},agent.id)
            return ok('Swarm 看板 · ' + summary(board).replace(/[\r\n]+/g,' ') + '\n' + board.url)
          }
          const b = await engine.call('board',{id,view:command,...(command === 'knowledge' && arg ? {q:[arg,...rest].join(' ')} : {})},agent.id)
          const lines = [summary(b)]
          if (b.tasks) lines.push(...b.tasks.map(t=>t.id + ' r' + t.revision + ' · ' + states[t.state] + ' · ' + (t.assignee || '未分配') + ' · ' + t.brief))
          if (b.knowledge || b.inbox) {
            const items = b.knowledge || b.inbox
            lines.push(...items.map(p=>'#' + p.seq + ' ' + p.from + ' · ' + p.text))
            if (!items.length) lines.push(command === 'knowledge' ? '没有匹配的知识记录。' : '暂无未读消息。')
          }
          return ok(lines.join('\n'))
        }
        if (control && ['off','stop','pause','resume'].includes(command)) {
          if (!open) {
            if (command === 'off' || command === 'stop') {
              modes.delete(agent)
              sync(agent)
              return ok('已关闭 Swarm。')
            }
            return fail('没有可暂停或恢复的协作。')
          }
          const action = command === 'off' ? 'stop' : command
          if (action === 'resume') check(open.state === 'paused','当前协作已在运行。')
          if (action === 'pause') check(open.state === 'running','当前协作已经暂停。')
          const before = engine.snapshot(open.id,agent.id)
          const out = await engine.call('control',{id:open.id,action,text:'用户执行 /swarm ' + command},agent.id)
          sync()
          if (action === 'resume') {
            followUp(agent,'请继续刚才暂停的 Swarm 协作，先读取看板，核对任务，再用 swarm_post 的 handoff 唤醒仍需工作的成员。')
          } else {
            const failed = interrupt(agent,before)
            if (failed.length) return fail('看板' + states[out.state] + '。中断未确认的成员有 ' + failed.join('、'))
          }
          return ok('Swarm ' + states[out.state] + '。')
        }
        if (!task || (control && command === 'on')) {
          if (open) return ok('已有协作' + states[open.state] + '。用 /swarm board 查看。')
          modes.set(agent,{armed:true,state:'running',you:'coordinator'})
          sync(agent)
          return ok('Swarm 已开启。下一条任务将由主控分派。')
        }
        check(!open || open.state === 'running','当前协作已暂停。请先输入 /swarm resume 或 /swarm off。')
        if (!open) {
          // Do not put attachments, oversized requests or possible secrets on
          // the shared board. The parent can write a short, redacted brief.
          let goal
          try { goal = text(task,'goal',2000) } catch { goal = undefined }
          if (goal) {
            const title = [...goal.replace(/\s+/g,' ')].slice(0,40).join('')
            await start(agent,{title,goal})
          } else {
            modes.set(agent,{armed:true,state:'running',you:'coordinator'})
            sync(agent)
          }
        }
        signal.throwIfAborted()
        const content = [...attachments,{type:'text',text:task}]
        agent.followup(api.createUserMessage({content,source:{kind:'user'}}))
        return ok(open ? '补充要求已交给当前主控。' : '已交给 Swarm 主控。用 /swarm board 查看进度。')
      } catch (error) {
        if (signal.aborted) throw error
        return fail(error.message)
      }
    }
  })
}
