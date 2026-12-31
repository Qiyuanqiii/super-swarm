import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import runtime from '../tools/runtime.json' with {type:'json'}
import catalog from '../marketplace.json' with {type:'json'}
import {manifest,root,read} from './client.mjs'

const installer = path.resolve(import.meta.dirname,'../tools/install.mjs')
const market = 'super-swarm-zcode', plugin='super-swarm@'+market
const frontmatter=source=>{
  const header=source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1]
  assert.notEqual(header,undefined,'Missing role frontmatter')
  return header
}
const excluded=source=> (frontmatter(source).match(/^disallowedTools: (.*)$/m)?.[1]??'')
  .replace(/^\[|\]$/g,'').split(',').map(t=>t.trim()).filter(Boolean).sort()

test('ZCode resolves a namespaced skill, slash command, two agents and session sidebar',()=>{
  assert.equal(catalog.name,market)
  assert.equal(catalog.plugins.length,1)
  const [listing]=catalog.plugins
  assert.equal(listing.source,'./zcode-swarm')
  assert.equal(listing.version,manifest.version)
  assert.equal(listing.name,manifest.name)
  assert.equal(listing.displayName,'SuperSwarm')
  assert.deepEqual(listing.displayName_i18n,{en:'SuperSwarm','zh-CN':'SuperSwarm'})
  assert.deepEqual(listing.displayName_i18n,manifest.ui.surfaces[0].title)
  assert.deepEqual(listing.description_i18n,manifest.description_i18n)
  const files = readdirSync(root,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
    .map(f=>'zcode-swarm/'+path.relative(root,path.join(f.parentPath,f.name)).split(path.sep).join('/'))
  assert.deepEqual([...runtime].sort(),['marketplace.json',...files].sort())
  assert.match(read('commands/swarm.md'),/^skills: super-swarm:swarm$/m)
  assert.match(read('commands/swarm.md'),/\$ARGUMENTS/)
  assert.match(read('skills/swarm/SKILL.md'),/^name: swarm$/m)
  for (const name of ['verifier','worker']) {
    const agent=read('agents/'+name+'.md')
    const header=frontmatter(agent)
    assert.match(header,new RegExp('^name: '+name+'$','m'))
    assert.match(agent,/guide=true/)
    assert.doesNotMatch(header,/^(model|permissionMode|tools):/m)
    // Do not accidentally deny the host's Shell or discovery tools.
    assert.deepEqual(excluded(agent),name==='worker'?['Agent']:['Agent','Edit','NotebookEdit','Write'])
  }
  const [surface]=manifest.ui.surfaces
  assert.equal(surface.availability,'session')
  assert.deepEqual(manifest.mcpServers[surface.server].args,['${ZCODE_PLUGIN_ROOT}/server.mjs'])
  assert.equal(manifest.mcpServers[surface.server].cwd,'${ZCODE_PROJECT_DIR}')
  assert.equal(manifest.mcpServers[surface.server].env.ZCODE_PLUGIN_DATA,'${ZCODE_PLUGIN_DATA}')
})

// Model just the CLI registry boundary for CI machines without ZCode.
function fixture(t){
  const parent=realpathSync(tmpdir())
  const home=mkdtempSync(path.join(parent,'ZCode 测试 '))
  t.after(()=>{
    assert.equal(path.dirname(realpathSync(home)),parent)
    rmSync(home,{recursive:true,maxRetries:4})
  })
  const fake=path.join(home,'zcode.cjs')
  const db=path.join(home,'registry.json')
  const source=path.join(home,'.zcode','local-marketplaces',market)
  const save=value=>writeFileSync(db,JSON.stringify(value))
  save({})
  writeFileSync(fake,`
    const fs=require('node:fs'),p=require('node:path'),a=require('node:assert/strict')
    const db='registry.json',s=JSON.parse(fs.readFileSync(db)),args=process.argv.slice(2)
    const id='super-swarm@super-swarm-zcode',market='super-swarm-zcode'
    a.equal(args.shift(),'plugins')
    const op=args.shift()
    if(op==='marketplace'){
      const sub=args.shift()
      if(sub==='add')s.market={id:market,source:{source:'directory',path:args[0]}}
      else if(sub==='list')console.log(JSON.stringify(s.market?[s.market]:[]))
      else {a.equal(sub,'remove');a.equal(args[0],market);delete s.market}
    } else if(op==='list')console.log(JSON.stringify(s.plugin?[s.plugin]:[]))
    else if(op==='validate')a(fs.existsSync(args[0]))
    else {
      a.deepEqual(args.slice(0,3),[id,'-s','user'])
      if(op==='uninstall'){
        a(args.includes('--keep-data'))
        delete s.plugin
      } else if(op==='enable')s.plugin.enabled=true
      else {
        a(['install','update'].includes(op))
        const rootPath=p.join(s.market.source.path,'zcode-swarm')
        const {version}=JSON.parse(fs.readFileSync(p.join(rootPath,'.zcode-plugin','plugin.json')))
        s.plugin={id,version,rootPath,enabled:true,commandRootCount:1,skillCount:1,mcpServerNames:['plugin:super-swarm:team']}
      }
    }
    fs.writeFileSync(db,JSON.stringify(s))
  `)
  const run=(op,fail=false)=>{
    const result=spawnSync(process.execPath,[installer,op,fake],{
      encoding:'utf8',windowsHide:true,env:{...process.env,HOME:home,USERPROFILE:home}
    })
    assert.equal(result.status,fail?1:0,result.stderr)
    return fail?result.stderr:result.stdout
  }
  return {home,source,run,save,state:()=>JSON.parse(readFileSync(db))}
}

test('installer uses the user CLI, retains changed sources and leaves board data on uninstall',t=>{
  const {home,source,run,state,save}=fixture(t)
  const sentinel=path.join(home,'.zcode/cli/plugins/data',plugin,'boards.sqlite')
  mkdirSync(path.dirname(sentinel),{recursive:true})
  writeFileSync(sentinel,'keep')
  run('Install')
  assert.equal(JSON.parse(run('Status')).enabled,true)
  assert.equal(state().market.source.path,source)
  assert(!existsSync(path.join(source,'node_modules')))
  const current=state()
  current.plugin.enabled=false
  save(current)
  run('Install')
  assert.equal(state().plugin.enabled,true)
  assert.deepEqual(readdirSync(path.dirname(source)),[market])
  writeFileSync(path.join(source,'zcode-swarm/server.mjs'),'old')
  run('Install')
  const backup=readdirSync(path.dirname(source)).find(p=>p.includes('.previous-'))
  assert.equal(readFileSync(path.join(source,'../',backup,'zcode-swarm/server.mjs'),'utf8'),'old')
  run('Uninstall')
  assert.deepEqual(state(),{})
  assert.equal(readFileSync(sentinel,'utf8'),'keep')
})

test('installer refuses to replace unrelated directories and marketplaces',t=>{
  const {source,run,save,state}=fixture(t)
  mkdirSync(source,{recursive:true})
  const userFile=path.join(source,'note')
  writeFileSync(userFile,'keep')
  assert.match(run('Install',true),/Another directory/)
  const other={market:{id:market,source:{source:'url',url:'https:\/\/example.invalid'}}}
  save(other)
  assert.match(run('Uninstall',true),/Another marketplace/)
  assert.deepEqual(state(),other)
  assert.equal(readFileSync(userFile,'utf8'),'keep')
})
