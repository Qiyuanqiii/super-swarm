import {Dashboard} from './dashboard.mjs'
import {Store} from './store.mjs'
import {Swarm} from './swarm.mjs'
import {validate} from './tools.mjs'
export {tools} from './tools.mjs'

// The host provides the authenticated agent.id separately from tool arguments.
// Keep session lookup and raw dashboard data out of the model-facing tool list.
export function createEngine({filename,guide} = {}) {
  let team, dashboard, closed = false
  function active() {
    if (closed) throw new Error('Swarm engine closed')
    return team ??= new Swarm(new Store(filename),Date.now,guide)
  }
  return {
    async call(name,args,sessionId) {
      validate(name,args)
      const result = active().call(name,args,sessionId)
      if (name === 'board' && args.view === 'live') {
        dashboard ??= new Dashboard(team)
        result.url = await dashboard.link(args.id,sessionId)
      }
      return result
    },
    list(sessionId,workspace) {
      return active().call('board',{view:'list',workspace},sessionId).runs
    },
    memberSession(id,sessionId,name) {
      return active().memberSession(id,sessionId,name)
    },
    snapshot(id,sessionId,after = 0) {
      return active().snapshot(id,sessionId,after)
    },
    close() {
      if (closed) return
      closed = true
      dashboard?.close()
      team?.store.close()
    }
  }
}
