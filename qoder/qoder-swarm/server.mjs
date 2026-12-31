import {createInterface} from 'node:readline'
import {randomBytes} from 'node:crypto'
import manifest from './.qoder-plugin/plugin.json' with {type:'json'}
import {Store} from './lib/store.mjs'
import {Swarm} from './lib/swarm.mjs'
import {validate, tools} from './lib/tools.mjs'
import {Dashboard} from './lib/dashboard.mjs'
import {appTools, appResource, readApp, readView} from './lib/app.mjs'

let team, dashboard, offersApps = false
const {version} = manifest
const instructions = '明确要求 SuperSwarm 协作、Swarm 协作、蜂群协作或 /swarm 时使用 swarm 技能，按需调用 Qoder 原生子智能体。查询和讨论插件时不要建队。start 和 work(join) 各返回私有 roleKey，后续仅在自己的工具参数中使用。成员用 work(join,guide=true) 接受邀请。'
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
    const mime = params?.capabilities?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes
    offersApps = Array.isArray(mime) && mime.includes(appResource.mimeType)
    const offered = params?.protocolVersion
    const protocolVersion = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05'].includes(offered) ? offered : '2025-11-25'
    return send({id,result:{protocolVersion,instructions,serverInfo:{name:'qoder-swarm',version},capabilities:{tools:{},...(offersApps?{resources:{}}:{})}}})
  }
  if (method === 'ping') return send({id,result:{}})
  if (method === 'tools/list') return send({id,result:{tools:offersApps?[...tools,...appTools]:tools}})
  if (method === 'resources/list') return send({id,result:{resources:offersApps?[appResource]:[]}})
  if (method === 'resources/read') {
    if (!offersApps || params?.uri !== appResource.uri) return fail(id,-32602,'Unknown App resource')
    try { return send({id,result:{contents:[readApp()]}}) }
    catch { return fail(id,-32603,'Cannot load board assets') }
  }
  if (method === 'resources/templates/list') return send({id,result:{resourceTemplates:[]}})
  if (method !== 'tools/call') return fail(id,-32601,'Method not found')
  try {
    const {name,arguments:input = {},_meta} = params
    const sessionId = _meta?.['com.qoder/turnContext']?.sessionId
    if (offersApps && appTools.some(tool=>tool.name===name) && !_meta?.['com.qoder/turnContext']) {
      team ??= new Swarm(new Store())
      return send({id,result:readView(team,name,input)})
    }
    validate(name,input)
    const {roleKey,...args} = input
    const join = name==='work' && args.action==='join'
    const issue = name==='start' || join
    const listing = name==='board' && args.view==='list'
    // Some hosts share a chat session among children. A session ID alone
    // never confers another member's role. Store only the hash of each key.
    if (join && roleKey !== undefined) throw Error('加入时只传一次性邀请，不要传其他成员的密钥。')
    if (!issue && !(listing && roleKey===undefined) && !/^swk_[\w-]{24}$/.test(roleKey))
      throw Error('请在 roleKey 中传入你自己从 start 或 work(join) 获得的密钥。')
    const thread = issue ? 'swk_'+randomBytes(18).toString('base64url') : roleKey ?? 'list-only'
    if (join) args.peerTools ??= false
    team ??= new Swarm(new Store())
    const result = team.call(name, args, thread,typeof sessionId==='string' ? sessionId : undefined)
    if (issue) result.roleKey = thread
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
