import {isDirected,needsFollowup} from './signals.mjs'

// DSH owns native sessions. The board only records events and suggests routes.
// These are instructions to the sender, never a delivery receipt or a script.
export function routeResult(b,sender,name,a,result,guide) {
  if(name==='start'||(name==='assign'&&!a.replace)||!sender) return result
  const post=name==='post'
  const work=name==='work'
  if(work && a.action==='join' && a.guide)
    return {...result,guide:guide ?? '按当前任务范围与版本执行，提交可复查证据。独立复核员仅读取 packet 并独立核对原始产物。'}
  if(work && !['block','submit','review'].includes(a.action)) return result
  if(name==='control' && a.action!=='reopen') return result
  if(post && !isDirected(a.to??result.notify))
    return {...result,delivery:'Broadcast recorded. No individual wake requested.'}

  // Select recipients by membership. The host handles running vs idle at delivery.
  const peers=new Set(b.members.filter(m=>m.role==='worker' && m.thread && m.state!=='retired').map(m=>m.name))
  const recipients=new Set(result.notify)
  if(work) recipients.add('coordinator') // blockers, submissions and acceptance
  const followup=needsFollowup(a.kind ?? a.action) || a.verdict==='changes' || a.replace===true
  const assigned=name==='task' && ['create','reassign'].includes(a.action) && result.task?.state==='working'
    ? result.task.assignee : null
  const relay=b.members.some(m=>m.name===sender && m.peerTools===false)
  const routes=[]
  for(const recipient of recipients) {
    if(recipient===sender) continue
    // Blind reviewers receive only neutral packets.
    if(recipient!=='coordinator' && !peers.has(recipient)) continue
    const action=recipient!=='coordinator' && (recipient===assigned || followup)
    if(relay && !action) continue
    const via=relay?'coordinator':'native'
    routes.push({recipient,via,action,through:result.seq})
  }
  if(!routes.length) return post ? {...result,delivery:'Recorded on the board.'} : result
  const delivery=relay?'请主控转达待办事件编号。':
    '由 DSH 转达协作 ID 与事件编号。action 为 true 时需要对方处理。请核实原生会话的实际投递状态。'
  return {...result,routes,delivery}
}
