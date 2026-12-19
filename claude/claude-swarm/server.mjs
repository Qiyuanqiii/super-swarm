import {createInterface} from 'node:readline'
import manifest from './.claude-plugin/plugin.json' with {type:'json'}
import {createEngine, tools} from './lib/engine.mjs'

const engine = createEngine()
const serverInfo = {name:manifest.name,version:manifest.version}
const protocols = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const instructions = '仅在明确请求蜂群协作、Swarm 协作或 /super-swarm:swarm 任务时建队，查询或讨论时不要建队。demo 只调用 board(view="demo")。主控通过 Claude Code Agent 另行派工，复核使用全新 Agent。start 与 work(join) 各返回本人私有 roleKey，仅用于后续工具参数。受邀者调用 work(join,guide=true)。'
const send = object => process.stdout.write(JSON.stringify({jsonrpc:'2.0',...object}) + '\n')
const fail = (id,code,message) => send({id,error:{code,message}})
const payload = (data,isError = false) => ({content:[{type:'text',text:JSON.stringify(data)}],isError})

async function rpc(line) {
  if (line.length > 262144) return fail(null,-32600,'Request too large')
  let request
  try { request = JSON.parse(line) } catch { return fail(null,-32700,'Invalid JSON') }
  if (request?.jsonrpc !== '2.0' || typeof request.method !== 'string') return fail(null,-32600,'Invalid request')
  const {id,method,params = {}} = request
  if (id === undefined) return // Notifications have no response.
  if (typeof id !== 'string' && !Number.isSafeInteger(id)) return fail(null,-32600,'Invalid request ID')
  if (method === 'ping') return send({id,result:{}})
  if (method === 'initialize') {
    const offered = params?.protocolVersion
    const protocolVersion = protocols.includes(offered) ? offered : protocols[0]
    return send({id,result:{protocolVersion,serverInfo,capabilities:{tools:{}},instructions}})
  }
  if (method === 'tools/list') return send({id,result:{tools}})
  if (method !== 'tools/call') return fail(id,-32601,'Method not found')
  if (typeof params?.name !== 'string') return fail(id,-32602,'Missing tool name')
  try {
    const result = await engine.call(params.name,params.arguments ?? {})
    send({id,result:payload(result)})
  } catch (error) {
    send({id,result:payload({error:error.message},true)})
  }
}

const input = createInterface({input:process.stdin,crlfDelay:Infinity})
try {
  for await (const line of input) if (line.trim()) await rpc(line)
} finally {
  engine.close()
}
