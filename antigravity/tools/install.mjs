import {homedir} from 'node:os'
import {dirname,join,relative,resolve,sep} from 'node:path'
import {copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,renameSync,rmdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import files from './runtime.json' with {type:'json'}

const source = resolve(import.meta.dirname,'../super-swarm')
const read = file => JSON.parse(readFileSync(file,'utf8'))
const plugin = read(join(source,'plugin.json'))
const child = (base,file) => {
  const target = resolve(base,file)
  const local = relative(base,target)
  if (!local || local.startsWith('..') || local.split(sep).join('/')!==file)
    throw Error('Invalid runtime path: '+file)
  return target
}

export function manage(action,home = homedir()) {
  if (Number(process.versions.node.split('.')[0]) < 24) throw Error('Install Node.js 24 or later.')
  if (!['install','uninstall','status'].includes(action)) throw Error('Use install, uninstall or status')
  const config = resolve(home,'.gemini/config')
  const plugins = join(config,'plugins')
  const target = join(plugins,'super-swarm')
  const backups = join(config,'super-swarm-backups')
  if (plugin.name!=='super-swarm' || target===source) throw Error('Unexpected plugin location or name')
  const installed = existsSync(target)
  if (installed) {
    const stat=lstatSync(target)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Not an ordinary plugin directory: '+target)
    const current=read(join(target,'plugin.json'))
    if (current.name!==plugin.name || current.repository!==plugin.repository)
      throw Error('An unrelated plugin already exists: '+target)
  }
  const report = (status,backup) => ({status,target,...(backup && {backup})})
  if (action==='status' || (action==='uninstall' && !installed))
    return report(installed?'installed':'not installed')
  // Stage outside discovery. A complete folder is swapped into plugins; the
  // previous copy is preserved, including any local edits or unknown files.
  mkdirSync(backups,{recursive:true})
  const staging = mkdtempSync(join(backups,Date.now()+'-'))
  const backup = installed ? join(staging,'previous') : undefined
  const next = join(staging,'next')
  if (action==='install') {
    for (const file of files) {
      const from=child(source,file)
      const to=child(next,file)
      if (!lstatSync(from).isFile()) throw Error('Invalid plugin file: '+file)
      mkdirSync(dirname(to),{recursive:true})
      copyFileSync(from,to)
    }
    mkdirSync(plugins,{recursive:true})
  }
  if (backup) renameSync(target,backup)
  if (action==='uninstall') return report('uninstalled',backup)
  try {
    renameSync(next,target)
  } catch (error) {
    if (backup && !existsSync(target)) renameSync(backup,target)
    throw error
  }
  if (!backup) rmdirSync(staging)
  return report('installed',backup)
}

if (process.argv[1]===fileURLToPath(import.meta.url))
  console.log(JSON.stringify(manage(process.argv[2] || 'install'),null,2))
