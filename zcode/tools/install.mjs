import {execFileSync} from 'node:child_process'
import {existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs'
import {homedir} from 'node:os'
import path from 'node:path'
import runtime from './runtime.json' with {type:'json'}

const root = realpathSync(path.resolve(import.meta.dirname,'..'))
const market = 'super-swarm-zcode', plugin = 'super-swarm@'+market
const sources = path.join(homedir(),'.zcode','local-marketplaces')
const target = path.join(sources,market)
const receipt = '.super-swarm-source'
const [action,cli] = process.argv.slice(2)
const read = file => JSON.parse(readFileSync(file,'utf8'))

// Use ZCode's own plugin registry and cache transactions. Never edit config.json.
function run(...args) {
  return execFileSync(process.execPath,[cli,'plugins',...args],{
    cwd:homedir(),windowsHide:true,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,
    env:{...process.env,NO_COLOR:'1'}
  }).trim()
}
const installed = () => JSON.parse(run('list','--json')).find(p => p.id===plugin)
const catalog = () => JSON.parse(run('marketplace','list','--json')).find(m => m.id===market)

function ownedSource() {
  if (!existsSync(target)) return false
  const marker = path.join(target,receipt)
  if (lstatSync(target).isSymbolicLink() || !existsSync(marker) ||
      lstatSync(marker).isSymbolicLink() || readFileSync(marker,'utf8')!==plugin)
    throw Error('Another directory already occupies '+target)
  return true
}

// Keep only the catalog and runtime in a stable local source. A copy from a
// previous install is retained when the source changes, even on update failure.
function prepareSource(previous) {
  const files = runtime.map(rel => {
    if (!/^(marketplace\.json|zcode-swarm\/[a-z0-9_./-]+)$/i.test(rel) || rel.split('/').includes('..'))
      throw Error('Invalid runtime path')
    const file = realpathSync(path.join(root,rel))
    if (!file.startsWith(root+path.sep)) throw Error('Runtime file outside the package')
    return [rel,readFileSync(file)]
  })
  if (previous && files.every(([rel,bytes]) => {
    const file = path.join(target,rel)
    return existsSync(file) && realpathSync(file).startsWith(realpathSync(target)+path.sep) && bytes.equals(readFileSync(file))
  })) return false
  mkdirSync(sources,{recursive:true})
  const stage = mkdtempSync(path.join(sources,'.swarm-install-'))
  for (const [rel,bytes] of files) {
    const file = path.join(stage,rel)
    mkdirSync(path.dirname(file),{recursive:true})
    writeFileSync(file,bytes,{flag:'wx'})
  }
  writeFileSync(path.join(stage,receipt),plugin,{flag:'wx'})
  run('validate',stage)
  run('validate',path.join(stage,'zcode-swarm'))
  const backup = target+'.previous-'+Date.now()
  if (previous) renameSync(target,backup)
  try { renameSync(stage,target) }
  catch (error) {
    if (previous) renameSync(backup,target)
    throw error
  }
  if (previous) console.log('Previous local source retained at '+backup)
  return true
}

function main() {
  if (!cli || !path.isAbsolute(cli) || !existsSync(cli)) throw Error('Supply the full path to ZCode Desktop resources/glm/zcode.cjs')
  if (Number(process.versions.node.split('.')[0])<24) throw Error('Node.js 24 or newer required')
  const operation = (action||'').toLowerCase()
  const current = catalog(), item = installed()
  if (operation==='status') {
    console.log(JSON.stringify({id:plugin,installed:!!item,enabled:item?.enabled===true,version:item?.version,
      source:current?.source?.path,pluginPath:item?.rootPath,dataPath:item?.dataPath,
      servers:item?.mcpServerNames,diagnostics:item?.diagnostics},null,2))
    return
  }
  if (current && (current.source?.source!=='directory' || !current.source.path || path.relative(target,current.source.path)!==''))
    throw Error('Another marketplace uses this name. No changes made.')
  const previous = ownedSource()
  if ((current || item) && !previous) throw Error('Could not verify ownership of the existing local source')
  if (operation==='uninstall') {
    if (item) run('uninstall',plugin,'-s','user','--keep-data','--force')
    if (installed()) throw Error('ZCode still reports the plugin as installed')
    if (current) run('marketplace','remove',market)
    if (catalog()) throw Error('ZCode still lists the marketplace')
    console.log('Uninstalled '+plugin+'. Preserved local source and board data.')
    return
  }
  if (operation!=='install') throw Error('Use Install, Status or Uninstall')
  const manifest = read(path.join(root,'zcode-swarm','.zcode-plugin','plugin.json'))
  const listing = read(path.join(root,'marketplace.json'))
  if (manifest.name!=='super-swarm' || listing.name!==market || listing.plugins.length!==1 ||
      listing.plugins[0].source!=='./zcode-swarm' || listing.plugins[0].name!==manifest.name ||
      listing.plugins[0].version!==manifest.version) throw Error('Inconsistent plugin or marketplace')
  const changed = prepareSource(previous)
  if (!current) run('marketplace','add',target,'--scope','user')
  if (!item) run('install',plugin,'-s','user')
  else {
    if (changed || item.version!==manifest.version) run('update',plugin,'-s','user')
    if (!item.enabled) run('enable',plugin,'-s','user')
  }
  const active = installed()
  if (!active?.enabled || active.version!==manifest.version || active.skillCount!==1 ||
      active.commandRootCount!==1 || !active.mcpServerNames?.includes('plugin:super-swarm:team') ||
      active.diagnostics?.length) throw Error('ZCode did not report the expected active Super Swarm components')
  for (const rel of runtime) {
    if (rel==='marketplace.json') continue
    const cache = path.join(active.rootPath,rel.slice('zcode-swarm/'.length))
    if (!readFileSync(cache).equals(readFileSync(path.join(root,rel)))) throw Error('ZCode cache differs at '+rel)
  }
  console.log('Enabled '+plugin+' '+active.version+'\n'+active.rootPath+'\nOpen a new ZCode session and use /swarm demo.')
}

try {main()} catch (error) {
  console.error(error.message)
  process.exitCode=1
}
