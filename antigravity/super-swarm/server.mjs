import {createInterface} from 'node:readline'
import manifest from './plugin.json' with {type:'json'}
import {createEngine, tools} from './lib/engine.mjs'
import {boardResource,boardHtml,appTools,appCall} from './lib/app.mjs'

const engine = createEngine()
const serverInfo = {name:manifest.name,version:manifest.version}
const protocols = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const instructions = '仅在明确请求 /super-swarm 或 Super Swarm 协作时建队。/swarm 属于宿主。查询不建队，demo 只调用 open_board({})。主控通过 invoke_subagent 私下派工，复核使用全新子代理。start 和 work(join) 各返回本人私有 roleKey，仅用于后续本人工具参数。受邀者调用 work(join,guide=true)。用 board(view="live") 取得地址，再用 open_board({url}) 打开。'
const modelTools = tools.map(tool => ({...tool,_meta:{ui:{visibility:['model']}}}))
let ui = false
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
    ui = !!params?.capabilities?.extensions?.['io.modelcontextprotocol/ui']
    return send({id,result:{protocolVersion,serverInfo,capabilities:{tools:{},resources:{}},instructions}})
  }
  if (method === 'tools/list') return send({id,result:{tools:[...modelTools,...appTools(ui)]}})
  if (method === 'resources/list') return send({id,result:{resources:[boardResource]}})
  if (method === 'resources/templates/list') return send({id,result:{resourceTemplates:[]}})
  if (method === 'resources/read') {
    if (params?.uri !== boardResource.uri) return fail(id,-32002,'Unknown resource')
    try {
      const {uri,mimeType} = boardResource
      return send({id,result:{contents:[{uri,mimeType,text:boardHtml()}]}})
    } catch {
      return fail(id,-32603,'Could not load the Super Swarm dashboard')
    }
  }
  if (method !== 'tools/call') return fail(id,-32601,'Method not found')
  if (typeof params?.name !== 'string') return fail(id,-32602,'Missing tool name')
  try {
    if (appTools(ui).some(tool => tool.name === params.name)) {
      const result = await appCall(engine,params.name,params.arguments ?? {})
      return send({id,result})
    }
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
