import {copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync} from 'node:fs'
import {createHash, randomUUID} from 'node:crypto'
import {homedir} from 'node:os'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const source = join(import.meta.dirname,'..')
const manifest = '.dsh-swarm-install.json'
const packageName = '@local/dsh-swarm'
const read = path => readFileSync(path,'utf8')
const json = path => JSON.parse(read(path))
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const at = (dir,rel) => pathToFileURL(join(dir,rel,'host.mjs')).href
const entry = /^([ \t]*- id:[ \t]*['"]?local-engineering-swarm['"]?[ \t]*\r?\n[ \t]+name:[ \t]*)(['"]?)(file:\/\/\/[^'"\r\n ]+)\2(?=[ \t]*(?:#.*)?\r?$)/gm

function ensure(value,message) {
  if (!value) throw new Error(message)
}
function noLink(path) {
  ensure(!lstatSync(path,{throwIfNoEntry:false})?.isSymbolicLink(),'拒绝改写链接目录或文件 ' + path)
}
function files(dir, selected = readdirSync(dir)) {
  const out = {}
  for (const name of selected.sort()) {
    const path = join(dir,name)
    noLink(path)
    if (lstatSync(path).isDirectory()) {
      for (const [sub,hash] of Object.entries(files(path))) out[name+'/'+sub] = hash
    } else if (name !== manifest) out[name] = digest(path)
  }
  return out
}

export function configure(action, dshHome, payload = source) {
  const home = resolve(dshHome)
  const profile = join(home,'profiles','desktop')
  const patch = join(profile,'cordis.patch.yml')
  const parent = join(profile,'addons')
  const dest = join(parent,'swarm')
  const installed = join(dest,manifest)
  const uri = at(parent,'swarm')
  ensure(['install','status','uninstall'].includes(action),'未知安装操作。')
  ensure(existsSync(patch) && json(join(profile,'package.json')).dsh?.profile?.bundles?.includes('@deepseek-ai/dsh-desktop-host'),
    '未找到已初始化的 DSH 桌面配置，请确认 DSH_HOME。')
  for (const path of [patch,parent,dest,installed]) noLink(path)
  const old = read(patch)
  const rows = [...old.matchAll(entry)]
  const seen = old.match(/^[ \t]*-[ \t]+id:[ \t]*['"]?local-engineering-swarm['"]?(?=\s|$)/gm) || []
  ensure(rows.length === seen.length && rows.length <= 1, '已有自定义或重复的 Swarm 声明，未修改。')
  const row = rows[0]
  const prior = existsSync(installed) ? json(installed) : null
  ensure(!existsSync(dest) || prior?.package === packageName,'目标目录包含非托管文件，已保留。')
  ensure(!row || row[3] === uri || row[3] === at(profile,'swarm'), '发现不同的自定义 Swarm 实现，未修改。')
  const intact = prior && JSON.stringify(files(dest)) === JSON.stringify(prior.files)
  const enabled = Boolean(prior && row?.[3] === uri && intact)
  const info = {profile,directory:dest,version:prior?.version,enabled}
  if (action === 'status') return info
  if (action === 'uninstall' && !prior && row?.[3] !== uri) return {...info,changed:false}
  ensure(!prior || intact, '已安装目录中有额外文件或本地改动，请先保留这些改动。')
  ensure(prior ? row?.[3] === uri : row?.[3] !== uri,'安装清单与当前配置不匹配，未覆盖。')

  let next, stage, meta
  if (action === 'install') {
    const pkg = json(join(payload,'package.json'))
    ensure(pkg.name === packageName,'插件包身份不匹配。')
    const hashes = files(payload,['package.json','host.mjs','client.js','LICENSE','adapter','lib','ui'])
    for (const item of ['adapter/runtime.mjs','lib/engine.mjs','lib/coordination.mjs','ui/index.html','ui/ui.js','ui/style.css','ui/portraits.png','ui/yes.jpg','ui/no.jpg']) {
      ensure(hashes[item],'安装文件缺失 ' + item)
    }
    if (enabled && JSON.stringify(hashes) === JSON.stringify(prior.files)) return {...info,changed:false}
    const nl = old.includes('\r\n') ? '\r\n' : '\n'
    // A newly initialized profile may have a flow-style empty YAML list.
    // Appending a block sequence after [] would create an invalid document.
    const empty = old.trim() === '[]'
    const base = empty ? old.replace('[]','') : old
    const first = base.replace(/^\uFEFF/,'').replace(/^[ \t]*#.*$/gm,'').trim()
    ensure(row || !first || /^-\s/.test(first),'无法识别桌面配置的列表格式，未修改。')
    const added = (base.endsWith('\n') ? '' : nl) + ['# DSH Swarm','- insert:','    - id: local-engineering-swarm','      name: ' + uri,''].join(nl)
    next = row ? old.replace(entry,(_,prefix,quote)=>prefix+quote+uri+quote) : base + added
    const original = prior?.original || (row ? {uri:row[3]} : {added,...(empty && {empty:old})})
    meta = {package:packageName,version:pkg.version,original,files:hashes}
    mkdirSync(parent,{recursive:true})
    stage = mkdtempSync(join(parent,'.swarm-stage-'))
    for (const rel of Object.keys(hashes)) {
      const path = join(stage,rel)
      mkdirSync(join(path,'..'),{recursive:true})
      copyFileSync(join(payload,rel),path)
      ensure(digest(path) === hashes[rel],'文件校验失败 ' + rel)
    }
    writeFileSync(join(stage,manifest),JSON.stringify(meta,null,2)+'\n')
  } else if (prior.original?.uri === at(profile,'swarm')) {
    ensure(existsSync(join(profile,'swarm','host.mjs')),'旧版入口缺失，未切换配置。')
    next = old.replace(entry,(_,prefix,quote)=>prefix+quote+prior.original.uri+quote)
  } else {
    const block = prior.original?.added
    ensure(block && block.includes(uri) && old.includes(block) && block.trimStart().startsWith('# DSH Swarm'),
      '插件配置块已手动调整，未覆盖。')
    next = old.replace(block,'')
    if (prior.original.empty?.trim() === '[]' && !next.trim()) next = prior.original.empty
  }

  const backupParent = join(home,'backups')
  noLink(backupParent)
  mkdirSync(backupParent,{recursive:true})
  const backup = mkdtempSync(join(backupParent,'dsh-swarm-'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'-'))
  const previous = join(backup,'swarm')
  copyFileSync(patch,join(backup,'cordis.patch.yml'))
  const pending = patch+'.swarm-'+randomUUID()+'.tmp'
  if (old !== next) writeFileSync(pending,next,{flag:'wx'})
  ensure(read(patch) === old,'配置在安装过程中发生变化，请重试。')
  if (prior) renameSync(dest,previous)
  try {
    if (stage) renameSync(stage,dest)
    if (old !== next) renameSync(pending,patch)
  } catch (error) {
    if (stage && existsSync(dest) && !existsSync(stage)) renameSync(dest,stage)
    if (prior) renameSync(previous,dest)
    throw error
  }
  return {...info,changed:true,backup,enabled:action==='install',version:meta?.version}
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [action='install', home=process.env.DSH_HOME || join(homedir(),'.dsh')] = process.argv.slice(2)
    console.log(JSON.stringify(configure(action.toLowerCase(),home),null,2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
