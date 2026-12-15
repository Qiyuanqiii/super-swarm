// Compatibility for Codex conversations opened before this plugin was installed.
// The local tool surface is identical to MCP. There is no caller-selected identity.
import {execFileSync} from 'node:child_process'
import {readFileSync,realpathSync} from 'node:fs'
import {Store} from './lib/store.mjs'
import {Swarm} from './lib/swarm.mjs'
import {tools,validate} from './lib/tools.mjs'
import {Dashboard} from './lib/dashboard.mjs'

function ensureEnabled() {
  const output = execFileSync('codex',['plugin','list','--marketplace','swarm-local','--json'],
    {cwd:import.meta.dirname, encoding:'utf8',windowsHide:true,timeout:15000,stdio:['ignore','pipe','pipe']})
  const plugin = JSON.parse(output).installed.find(item=>item.pluginId==='swarm@swarm-local' && item.enabled && item.installed)
  if (!plugin || realpathSync.native(plugin.source.path)!==realpathSync.native(import.meta.dirname)) {
    throw new Error('Enable the installed local Swarm plugin to use this entry.')
  }
}
async function main() {
  const name = process.argv[2]
  if(name === '--tools') {
    console.log(JSON.stringify(tools.map(({name,description,inputSchema})=>({name,description,...inputSchema}))))
    return
  }
  const thread = process.env.CODEX_THREAD_ID
  if(!thread) throw new Error('Use the local Codex terminal tool with its native thread ID.')
  ensureEnabled()
  const raw=readFileSync(0,'utf8').replace(/^\uFEFF/,'')
  if (raw.length>262144) throw new Error('Request too large')
  let args
  try { args=JSON.parse(raw) } catch { throw new Error('Pass one JSON object on standard input.') }
  validate(name,args)
  const team=new Swarm(new Store())
  let dashboard
  try {
    const response=team.call(name,args,thread)
    if (name==='board' && args.view==='live') {
      dashboard=new Dashboard(team)
      response.url=await dashboard.link(args.id,thread)
      const idle=setTimeout(()=>{dashboard.close();team.store.close()},15*60*1000)
      idle.unref()
      dashboard.server.on('request',req=>{if(req.url.startsWith(new URL(response.url).pathname)) idle.refresh()})
    }
    console.log(JSON.stringify(response))
  } finally {
    if(!dashboard?.server) team.store.close()
  }
}
main().catch(error=>{
  console.error(JSON.stringify({error:error.status?'Could not check installed plugin status':error.message}))
  process.exitCode=1
})
