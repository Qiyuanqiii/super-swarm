import {readFileSync} from 'node:fs'
import {isDirected,needsFollowup} from './signals.mjs'

// MCP records events, while the native agent owns the host's messaging tools.
// These are instructions to the sender, never a delivery receipt or a script.
export function routeResult(b,sender,name,a,result) {
  if(name==='start'||(name==='assign'&&!a.replace)||!sender) return result
  const post=name==='post'
  const work=name==='work'
  if(work && a.action==='join' && a.guide)
    return {...result,guide:readFileSync(new URL('../members/member/SKILL.md',import.meta.url),'utf8')}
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
    // The root cannot receive followup_task. Blind reviewers receive only neutral packets.
    if(recipient!=='coordinator' && !peers.has(recipient)) continue
    const action=recipient!=='coordinator' && (recipient===assigned || followup)
    if(relay && !action) continue
    const via=relay?'coordinator':action?'followup_task':'send_message'
    routes.push({recipient,via,through:result.seq})
  }
  if(!routes.length) return post ? {...result,delivery:'Recorded on the board.'} : result
  const delivery=relay?'Return these handoffs to the coordinator for delivery.':
    a.also?'Use each route.via once per recipient with the run ID and all events. Skip status checks.':
    'Call the native tool in each route.via directly with the run ID and event number. Skip status checks.'
  return {...result,routes,delivery}
}
