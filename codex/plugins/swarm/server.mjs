import {createInterface} from 'node:readline'
import manifest from './.codex-plugin/plugin.json' with {type:'json'}
import {Store} from './lib/store.mjs'
import {Swarm} from './lib/swarm.mjs'
import {validate, tools} from './lib/tools.mjs'
import {Dashboard} from './lib/dashboard.mjs'

let team, dashboard
const {version} = manifest
const instructions = 'For /swarm, $swarm or an explicit request for Swarm 协作 or 蜂群协作, use the installed $swarm skill. Delegate task execution to native subagents. A bare /swarm arms the next task. Board lookups, questions and opt-outs do not start teams. Invited agents use $swarm:member.'
const send = object => process.stdout.write(JSON.stringify({jsonrpc:'2.0',...object}) + '\n')
const fail = (id,code,message) => send({id,error:{code,message}})
const payload = (inline, isError = false) => ({content:[{type:'text', text:JSON.stringify(inline)}], isError})

async function rpc(line) {
  if (line.length > 262144) return fail(null,-32600,'Request too large')
  let request
  try { request = JSON.parse(line) } catch { return fail(null,-32700,'Invalid JSON') }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') return fail(null,-32600,'Invalid request')
  const {id,method,params = {}} = request
  if (id === undefined) return
  if (method === 'initialize') {
    const offered = params?.protocolVersion
    const protocolVersion = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(offered) ? offered : '2025-11-25'
    return send({id,result:{protocolVersion,instructions,serverInfo:{name:'swarm',version},capabilities:{tools:{}}}})
  }
  if (method === 'ping') return send({id,result:{}})
  if (method === 'tools/list') return send({id,result:{tools}})
  if (method === 'resources/list') return send({id,result:{resources:[]}})
  if (method === 'resources/templates/list') return send({id,result:{resourceTemplates:[]}})
  if (method !== 'tools/call') return fail(id,-32601,'Method not found')
  try {
    const {name,arguments:args = {},_meta} = params
    validate(name,args)
    team ??= new Swarm(new Store())
    const thread = _meta?.threadId
    const result = team.call(name, args, thread)
    if (name === 'board' && args.view === 'live') {
      dashboard ??= new Dashboard(team)
      result.url = await dashboard.link(args.id,thread)
    }
    send({id,result:payload(result)})
  } catch (error) {
    send({id,result:payload({error:error.message},true)})
  }
}

const input = createInterface({input:process.stdin, crlfDelay:Infinity})
try {
  for await (const line of input) if (line.trim()) await rpc(line)
} finally {
  dashboard?.close()
  team?.store.close()
}
