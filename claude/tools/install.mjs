import {execFileSync} from 'node:child_process'
import {existsSync,globSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,
  renameSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import path from 'node:path'
import runtime from './runtime.json' with {type:'json'}

const root=path.resolve(import.meta.dirname,'..')
const config=path.resolve(process.env.CLAUDE_CONFIG_DIR||path.join(homedir(),'.claude'))
const market='super-swarm-local', plugin='super-swarm@'+market
const sources=path.join(config,'plugin-sources')
const target=path.join(sources,market)
const receipt='.super-swarm-source'
const action=(process.argv[2]||'install').toLowerCase()

function findClient() {
  if(process.argv[3]) return path.resolve(process.argv[3])
  const cli=path.join(homedir(),'.local','bin',process.platform==='win32'?'claude.exe':'claude')
  if(existsSync(cli)) return cli
  if(process.platform!=='win32') return 'claude'
  const candidates=[]
  for(const dir of [process.env.LOCALAPPDATA,process.env.APPDATA].filter(Boolean)) {
    for(const brand of ['Claude-3p','Claude']) {
      const cwd=path.join(dir,brand,'claude-code')
      if(existsSync(cwd)) candidates.push(...globSync('*/*/claude.exe',{cwd}).map(file=>path.join(cwd,file)))
    }
  }
  const version=file=>path.basename(path.dirname(path.dirname(file)))
  if(!candidates.length) throw new Error('Claude Code CLI not found. Use -ClaudeExe with the full CLI path.')
  return candidates.sort((a,b)=>version(b).localeCompare(version(a),'en',{numeric:true}))[0]
}

function client() {
  const exe=findClient()
  // Starting in HOME makes ~/.claude/settings.json serve as both user and
  // project settings, which can retain a removed user marketplace.
  const run=args=>execFileSync(exe,args,{cwd:import.meta.dirname,encoding:'utf8',windowsHide:true,
    stdio:['ignore','pipe','pipe'],timeout:60000,maxBuffer:8*1024*1024,
    env:{...process.env,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DISABLE_AUTOUPDATER:'1'}}).trim()
  const version=run(['--version'])
  if(!/Claude Code/i.test(version)) throw new Error('Select the Claude Code CLI, not the Desktop application.')
  console.log(version)
  return (...args)=>JSON.parse(run(['plugin',...args,'--json']))
}

// Local markets are live directories. Publish a self-contained copy rather
// than pointing Claude at a development checkout or a temporary ZIP folder.
function prepareSource() {
  const previous=existsSync(target)
  if(previous && (lstatSync(target).isSymbolicLink() ||
    !existsSync(path.join(target,receipt)) || readFileSync(path.join(target,receipt),'utf8')!==plugin))
    throw new Error('Refusing to overwrite an unrelated source at '+target)
  const files=runtime.map(rel=>{
    if(!/^(?:\.claude-plugin\/marketplace\.json|claude-swarm\/[a-z0-9_./-]+)$/i.test(rel) ||
      rel.split('/').includes('..')) throw new Error('Invalid runtime path')
    const file=path.join(root,rel)
    if(!realpathSync(file).startsWith(realpathSync(root)+path.sep)) throw new Error('Runtime file outside package')
    return [rel,readFileSync(file)]
  })
  if(previous && files.every(([rel,bytes])=>existsSync(path.join(target,rel)) &&
      bytes.equals(readFileSync(path.join(target,rel))))) return false
  mkdirSync(sources,{recursive:true})
  const stage=mkdtempSync(path.join(sources,'.swarm-install-'))
  for(const [rel,bytes] of files) {
    const dest=path.join(stage,rel)
    mkdirSync(path.dirname(dest),{recursive:true})
    writeFileSync(dest,bytes,{flag:'wx'})
  }
  writeFileSync(path.join(stage,receipt),plugin,{flag:'wx'})
  const backup=target+'.previous-'+Date.now()
  if(previous) renameSync(target,backup)
  try {renameSync(stage,target)}
  catch(error) {if(previous) renameSync(backup,target);throw error}
  if(previous) console.log('Previous source retained at '+backup)
  return true
}

function main() {
  if(!['install','status','uninstall'].includes(action)) throw new Error('Use Install, Status or Uninstall')
  if(Number(process.versions.node.split('.')[0])<24) throw new Error('Node.js 24+ required')
  const cli=client()
  const listing=()=>cli('list').filter(p=>p.id===plugin)
  const markets=()=>cli('marketplace','list').find(m=>m.name===market)
  const items=listing()
  const item=items.find(p=>p.scope==='user')
  const current=markets()
  if(action==='status') {
    console.log(JSON.stringify({id:plugin,installed:!!item,enabled:item?.enabled===true,
      version:item?.version,source:current?.path,pluginPath:item?.readFromFolder||item?.installPath},null,2))
    return
  }
  if(current && (current.source!=='directory' || !current.path || path.relative(target,current.path)!==''))
    throw new Error('Another source has the marketplace name '+market+'. No changes made.')
  if(items.some(p=>p.scope!=='user')) throw new Error('The plugin is also installed outside user scope. No changes made.')
  if(item&&!current) throw new Error('Missing source for the existing installation. Check /plugin first.')
  if(action==='uninstall') {
    if(item) cli('uninstall',plugin,'--scope','user','--keep-data')
    if(current) cli('marketplace','remove',market,'--scope','user')
    if(listing().length) throw new Error('Claude Code still lists the plugin as installed')
    if(markets()) throw new Error('Claude Code still lists the local marketplace')
    console.log('Uninstalled '+plugin+'. Local source and board data retained.')
    return
  }
  const check=cli('validate','--strict',path.join(root,'claude-swarm'))
  if(!check.success||!cli('validate','--strict',path.join(root,'.claude-plugin','marketplace.json')).success)
    throw new Error('Plugin validation failed')
  const manifest=JSON.parse(readFileSync(path.join(root,'claude-swarm','.claude-plugin','plugin.json')))
  const changed=prepareSource()
  if(!current) cli('marketplace','add',target,'--scope','user')
  else if(changed) cli('marketplace','update',market)
  if(!item) cli('install',plugin,'--scope','user')
  else {
    if(item.version!==manifest.version) cli('update',plugin,'--scope','user')
    if(!item.enabled) cli('enable',plugin,'--scope','user')
  }
  const installed=listing().find(p=>p.scope==='user')
  if(!installed?.enabled || (installed.folderVersion||installed.version)!==manifest.version ||
     !installed.mcpServers?.swarm || !existsSync(path.join(installed.readFromFolder||installed.installPath,'server.mjs')))
    throw new Error('Claude Code did not report the expected enabled plugin and MCP server')
  console.log('Enabled '+plugin+' '+manifest.version+'\n'+target+'\nOpen a new Claude Code session and type /swarm demo.')
}

try {main()} catch(error) {
  let reason=error.message
  if(error.stdout) {
    try {reason=JSON.parse(error.stdout).message||reason} catch {}
  }
  console.error(reason)
  process.exitCode=1
}
