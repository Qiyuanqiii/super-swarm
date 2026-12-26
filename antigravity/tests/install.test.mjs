import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {dirname,join,sep} from 'node:path'
import test from 'node:test'
import {manage} from '../tools/install.mjs'
import files from '../tools/runtime.json' with {type:'json'}
import {manifest,root,read} from './client.mjs'

// Only top-level YAML frontmatter configures the agent. Accept both list forms used
// for tool names; do not treat a matching example in the Markdown body as config.
const frontmatter=source=>{
  const header=source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1]
  assert.notEqual(header,undefined,'Missing role frontmatter')
  return header
}
const toolsOf=source=>{
  const header=frontmatter(source)
  assert((header.match(/^tools[ \t]*:/gm)??[]).length<=1,'Duplicate top-level tools key')
  const inline=header.match(/^tools:[ \t]*\[(.*?)\][ \t]*$/m)?.[1]
  const names=inline===undefined
    ? [...(header.match(/^tools:[ \t]*\r?\n((?:[ \t]+-[ \t]+[^\r\n]+\r?\n?)+)/m)?.[1]??'').matchAll(/^[ \t]+-[ \t]+(.+)$/gm)].map(m=>m[1])
    : inline.split(',')
  return names.map(s=>s.trim().replace(/^(['"])(.*)\1$/,'$2')).filter(Boolean).sort()
}

test('role tool definitions are read from the header, not body examples',()=>{
  assert.deepEqual(toolsOf('---\nname: role\n---\ntools:\n  - run_command'),[])
  assert.deepEqual(toolsOf('---\nname: role\ntools: ["send_message", run_command]\n---\n'),['run_command','send_message'])
  assert.deepEqual(toolsOf('---\r\nname: role\r\ntools:\r\n  - send_message\r\n  - run_command\r\n---\r\n'),['run_command','send_message'])
  assert.throws(()=>toolsOf('tools:\n  - run_command\n'),/Missing role frontmatter/)
  assert.throws(()=>toolsOf('---\ntools: [run_command]\ntools: [send_message]\n---\n'),/Duplicate top-level tools key/)
})

test('plugin has one distinct command, two subagent-only roles, one server and a complete offline runtime',()=>{
  const actual=readdirSync(root,{recursive:true,withFileTypes:true})
    .filter(e=>e.isFile()).map(e=>join(e.parentPath,e.name).slice(join(root,'/').length).split(sep).join('/'))
  assert.deepEqual([...files].sort(),actual.sort())
  assert.equal(manifest.name,'super-swarm')
  assert(files.includes(manifest.logo))
  assert.match(read('skills/super-swarm/SKILL.md'),/^---\r?\nname: super-swarm\r?\n/)
  for(const agent of ['swarm-worker','swarm-verifier']) {
    const source=frontmatter(read('agents/'+agent+'.md'))
    assert.match(source,/^mainAgent: false$/m)
    assert.match(source,/^subagent: true$/m)
    assert.match(source,/^model: inherit$/m)
  }
  assert.deepEqual(toolsOf(read('agents/swarm-worker.md')),
    ['read_file','edit_file','write_file','run_command','manage_task','search_web','send_message'].sort())
  assert.deepEqual(toolsOf(read('agents/swarm-verifier.md')),
    ['read_file','run_command','search_web','send_message'].sort())
  assert.deepEqual(Object.keys(JSON.parse(read('mcp_config.json')).mcpServers),['team'])
})

test('install, upgrade and remove only the named plugin and keep config, backups and data intact',t=>{
  const parent=realpathSync(tmpdir())
  const home=mkdtempSync(join(parent,'swarm 安装 test-'))
  t.after(()=>{
    assert.equal(realpathSync(home),home)
    assert.equal(dirname(home),parent)
    rmSync(home,{recursive:true,maxRetries:5})
  })
  const config=join(home,'.gemini/config')
  const sentinel=[join(config,'plugins/swarm/plugin.json'),join(config,'config.json'),
    join(config,'mcp_config.json'),join(home,'.gemini/antigravity/plugin_data/super-swarm/boards.sqlite')]
  for (const path of sentinel) {
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,'untouched')
  }
  const run=action=>manage(action,home)
  assert.equal(run('status').status,'not installed')
  const {target}=run('install')
  assert.equal(target,join(config,'plugins/super-swarm'))
  for(const path of files) assert.deepEqual(readFileSync(join(target,path)),readFileSync(join(root,path)))
  writeFileSync(join(target,'local.txt'),'keep')
  const upgraded=run('install')
  assert.equal(readFileSync(join(upgraded.backup,'local.txt'),'utf8'),'keep')
  assert(!existsSync(join(target,'local.txt')))
  assert.equal(run('status').status,'installed')
  const removed=run('uninstall')
  assert(existsSync(join(removed.backup,'plugin.json')))
  assert(!existsSync(target))
  assert.equal(run('uninstall').status,'not installed')
  mkdirSync(target)
  writeFileSync(join(target,'plugin.json'),'{"name":"super-swarm","repository":"other"}')
  for(const action of ['install','uninstall']) assert.throws(()=>run(action),/unrelated/)
  assert(existsSync(join(target,'plugin.json')))
  for(const path of sentinel) assert.equal(readFileSync(path,'utf8'),'untouched')
})
