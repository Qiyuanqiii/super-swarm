import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'

// Resolve every entry from the selected tree. A missing bundle must fail the test.
const paths = {
  codex:['codex/plugins/swarm','codex-swarm-windows/codex-swarm/plugins/swarm'],
  qoder:['qoder/qoder-swarm','qoder-swarm'],
  dsh:['dsh/dsh-swarm','dsh-swarm-windows/dsh-swarm'],
  claude:['claude/claude-swarm','claude-swarm-windows/claude-swarm/claude-swarm'],
  antigravity:['antigravity/super-swarm','antigravity-swarm'],
  zcode:['zcode/zcode-swarm','zcode-swarm-windows/zcode-swarm/zcode-swarm']
}
export const clients = Object.keys(paths)

function stdio(client,root,dir) {
  const env = {...process.env,HOME:dir,USERPROFILE:dir,CODEX_HOME:dir,QODER_CONFIG_DIR:dir,
    CLAUDE_PLUGIN_DATA:dir,PLUGIN_DATA:dir,ZCODE_PLUGIN_DATA:dir}
  const child = spawn(process.execPath,[join(root,'server.mjs')],{cwd:dir,env,windowsHide:true})
  const exited = once(child,'close')
  const lines = createInterface({input:child.stdout})[Symbol.asyncIterator]()
  let sequence = 0, stderr = ''
  child.stderr.setEncoding('utf8').on('data',chunk => {stderr += chunk})
  const send = data => child.stdin.write(JSON.stringify({jsonrpc:'2.0',...data})+'\n')
  // Calls in each scenario are sequential, with a single response per request.
  async function rpc(method,params) {
    const id = ++sequence
    const timeout = setTimeout(() => child.kill(),10000)
    try {
      send({id,method,params})
      const line = await lines.next()
      assert.ok(!line.done,'Server closed during '+method+' '+stderr)
      const response = JSON.parse(line.value)
      assert.equal(response.id,id)
      assert.equal(response.error,undefined)
      return response.result
    } finally {clearTimeout(timeout)}
  }
  return {
    async initialize(manifest) {
      const capabilities = client === 'qoder' ?
        {extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']}}} : {}
      const {serverInfo} = await rpc('initialize',{protocolVersion:'2025-11-25',capabilities,clientInfo:{name:'test',version:'1'}})
      assert.equal(serverInfo.name,manifest.name)
      assert.equal(serverInfo.version,manifest.version)
      send({method:'notifications/initialized'})
    },
    async definitions() { return (await rpc('tools/list',{})).tools },
    async call(name,args,actor) {
      const _meta = client === 'codex' ? {threadId:actor}
        : client === 'qoder' ? {'com.qoder/turnContext':{sessionId:actor}} : undefined
      const result = await rpc('tools/call',{name,arguments:args,_meta})
      const data = JSON.parse(result.content[0].text)
      if (result.isError) throw new Error(data.error)
      return data
    },
    async recent() {
      // Qoder's global App request has no conversation metadata or role key.
      const result = await rpc('tools/call',{name:'read_board',arguments:{}})
      return result.structuredContent.runs
    },
    async close() {
      child.stdin.end()
      const timeout = setTimeout(() => child.kill(),5000)
      try {assert.equal((await exited)[0],0,stderr)}
      finally {clearTimeout(timeout)}
    }
  }
}

export function clientRoot(client) {
  const [source,bundle] = paths[client]
  const dist = process.env.SWARM_BUNDLE_DIR
  return dist ? resolve(dist,bundle) : resolve(import.meta.dirname,'..',source)
}

export async function fixture(t,client,observe) {
  const root = clientRoot(client)
  const metadata = client === 'dsh' ? 'package.json'
    : client === 'antigravity' ? 'plugin.json' : '.'+client+'-plugin/plugin.json'
  const manifest = JSON.parse(readFileSync(join(root,metadata),'utf8'))
  assert.ok(typeof manifest.version === 'string' && manifest.version.trim())
  const workspace = mkdtempSync(join(tmpdir(),'swarm-'+client+'-'))
  let engine
  t.after(async () => {
    try {await engine?.close()}
    finally {rmSync(workspace,{recursive:true,force:true})}
  })
  if (client === 'dsh') {
    // DSH loads the package directly and has no MCP handshake.
    assert.equal(manifest.name,'@local/dsh-swarm')
    const {createEngine,tools} = await import(pathToFileURL(join(root,'lib/engine.mjs')))
    engine = createEngine({filename:':memory:'})
    engine.definitions = () => tools
  } else {
    engine = stdio(client,root,workspace)
    await engine.initialize(manifest)
  }

  const call = async (name,args,actor) => {
    const response = await engine.call(name,args,actor)
    observe?.(name,response)
    return response
  }
  const list = actor => call('board',{view:'list',workspace},actor)
  async function start(actor = 'owner') {
    const {id,roleKey} = await call('start',{workspace,title:actor,goal:'Check task delivery'},actor)
    const role = (who,key) => (name,args) => call(name,{id,...(key && {roleKey:key}),...args},who)
    const owner = role(actor,roleKey)
    const control = action => owner('control',{action,text:action})
    async function add(name,options,onPacket) {
      const {invite} = await owner('assign',{name,brief:'Check '+name,...options})
      const packet = await call('work',{id,action:'join',invite},name)
      onPacket?.(packet)
      return role(name,packet.roleKey)
    }
    return {id,owner,control,add,list:() => owner('board',{view:'list',workspace})}
  }
  return {start,list,recent:engine.recent,definitions:engine.definitions}
}
