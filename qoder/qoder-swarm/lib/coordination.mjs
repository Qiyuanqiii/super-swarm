import {createHash} from 'node:crypto'
import {check} from './validation.mjs'
import {signalView} from './signals.mjs'

export const coordinationHint = 'On delivery combine packet or status with includeInbox. Process the whole page in order. Use its through as ackThrough on a pending write, or work(ack,through,includeInbox=more). Skip empty pages. Batch related notes via post.also. Use one notification per recipient with all event numbers. Do not poll.'

// The marker is set only by start. Reading or writing an older board never
// opts its other participants into the new protocol.
export function validateOptions(b,name,a,extra = false) {
  const assisted = a.ackThrough !== undefined || a.includeInbox || a.ifUnchanged !== undefined ||
    a.also !== undefined || extra
  if (!assisted) return
  check(b?.coordination?.version === 1, 'Use the original workflow for boards created before the upgrade')
  if (name === 'board' && (a.includeInbox || a.ifUnchanged !== undefined))
    check(['status','packet'].includes(a.view), 'Combine inbox or tag only with packet or status')
  if (a.ackThrough !== undefined) {
    check(!(name === 'work' && ['ack','join','review'].includes(a.action)) && !a.takeover,
      'Use a separate inbox acknowledgement for this action')
  }
  if (a.also !== undefined) {
    check(name === 'post' && ['message','handoff','question'].includes(a.kind || 'message') &&
      Array.isArray(a.also) && a.also.length >= 1 && a.also.length <= 7 &&
      a.evidence === undefined && a.artifacts === undefined && a.supersedes === undefined,
      'Use also for 1 to 7 related ordinary notes, questions or handoffs without evidence or artifacts')
  }
}

export function batchRoutes(reply,entries) {
  reply.events = entries.map(e => e.seq)
  for (const route of reply.routes || []) route.events = reply.events
}

export function decorate(b,sender,a,store,result,view) {
  if (b.coordination?.version !== 1) return result
  if (a.includeInbox) {
    check(sender !== 'verifier', 'The verifier receives only a neutral packet')
    Object.assign(result,signalView(b,sender,{view:'inbox',limit:a.limit},store))
  }
  if (view === 'status' || view === 'packet') {
    // Use only the authorized projection. Acknowledgements, time-dependent
    // alerts and some state changes can invalidate a reply without a new post.
    const tag = createHash('sha256').update(JSON.stringify([view,b.state,result])).digest('hex').slice(0,24)
    if (a.ifUnchanged === tag) return {id:b.id,view,unchanged:true,tag}
    result.tag = tag
  }
  return result
}
