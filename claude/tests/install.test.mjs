import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import {existsSync,mkdirSync,readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {profile,root,executable} from './claude.mjs'
import runtime from '../tools/runtime.json' with {type:'json'}

const market='super-swarm-local'
const id='super-swarm@'+market
const windows=process.platform==='win32'
const cli={skip:!executable && 'Set CLAUDE_EXE to test installation in a temporary profile'}

function installer(p,folder=root) {
  return action=>windows?p.run('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(folder,'install.ps1'),
    '-Action',action,'-ClaudeExe',executable]):
    p.run(process.execPath,[path.join(folder,'tools/install.mjs'),action,executable])
}

test('only self-contained runtime assets are copied to the Claude marketplace',()=>{
  const files=readdirSync(path.join(root,'claude-swarm'),{recursive:true,withFileTypes:true})
    .filter(f=>f.isFile()).map(f=>path.relative(root,path.join(f.parentPath,f.name)).replaceAll('\\','/'))
  assert.deepEqual([...runtime].sort(),[...files,'.claude-plugin/marketplace.json'].sort())
  assert(runtime.every(file=>!/(node_modules|sqlite|\.env|\.log|\.jsonl|^tests\/)/i.test(file)))
})

test('CLI installs, checks, repeats and uninstalls without losing data or private settings',cli,async t=>{
  const p=profile()
  t.after(()=>p.close())
  const config=p.env.CLAUDE_CONFIG_DIR
  const source=path.join(config,'plugin-sources',market)
  const settings=path.join(config,'settings.json')
  const prefs={language:'chinese',permissions:{deny:['Read(./.env)']},env:{SWARM_TEST_SETTING:'keep'}}
  writeFileSync(settings,JSON.stringify(prefs))
  const keep=()=>{
    const saved=JSON.parse(readFileSync(settings))
    for(const [key,value] of Object.entries(prefs)) assert.deepEqual(saved[key],value)
  }
  const install=installer(p,process.env.SWARM_PACKAGE_DIR||root)
  const plugins=async()=>JSON.parse((await p.claude(['plugin','list','--json'])).stdout).filter(i=>i.id===id)
  await install('Install')
  keep()
  const [item]=await plugins()
  assert.equal(item.enabled,true)
  assert.equal(item.scope,'user')
  assert.equal(item.readFromFolder,path.join(source,'claude-swarm'))
  for(const file of runtime) assert(readFileSync(path.join(source,file)).equals(readFileSync(path.join(root,file))),file)
  assert(!existsSync(path.join(source,'node_modules')))
  assert.match((await install('Status')).stdout,/"enabled": true/)
  await install('Install')
  assert.equal((await plugins()).length,1)
  assert.deepEqual(readdirSync(path.dirname(source)),[market])
  const data=path.join(config,'plugins','data',id.replace('@','-'),'example.txt')
  mkdirSync(path.dirname(data),{recursive:true})
  writeFileSync(data,'keep')
  await install('Uninstall')
  assert.equal((await plugins()).length,0)
  assert.equal(readFileSync(data,'utf8'),'keep')
  keep()
  await install('Uninstall')
  assert.equal(readFileSync(data,'utf8'),'keep')
})

test('installer refuses an existing unrelated source',cli,async t=>{
  const p=profile()
  t.after(()=>p.close())
  const location=path.join(p.env.CLAUDE_CONFIG_DIR,'plugin-sources',market)
  mkdirSync(location,{recursive:true})
  writeFileSync(path.join(location,'personal.txt'),'keep')
  await assert.rejects(installer(p)('Install'),err=>/unrelated source/.test(err.stderr))
  assert.deepEqual(readdirSync(location),['personal.txt'])
})
