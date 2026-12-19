import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
import {pathToFileURL} from 'node:url'
import {randomUUID} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'

// Invoked by tools/test-desktop.ps1. No live model, network adapter, account
// service or personal profile is loaded into this test host.
const desktop = Boolean(process.versions.electron && process.resourcesPath)
const pluginPath = process.env.DSH_SWARM_TEST_ENTRY || join(import.meta.dirname,'..','host.mjs')
const options = {skip:!desktop && 'Run tools/test-desktop.ps1 with the installed desktop runtime.'}

async function fixture(t, respond) {
  const home = mkdtempSync(join(tmpdir(),'dsh-swarm-runtime-'))
  const original = process.env.DSH_HOME
  process.env.DSH_HOME = home
  const handles = []
  let ctx
  t.after(async ()=>{
    for (const h of handles) await h.dispose()
    if (ctx) await ctx.fiber.dispose()
    if (original === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = original
    rmSync(home,{recursive:true,force:true,maxRetries:4})
  })
  const modules = join(process.resourcesPath,'app.asar','dsh','node_modules','@deepseek-ai')
  const dsh = pkg => pathToFileURL(join(modules,'dsh-'+pkg,'lib','index.js')).href
  const {boot} = await import(dsh('app-boot'))
  const {LlmAdapter} = await import(dsh('llm'))
  const plugin = (id,config) => ({id,name:dsh(id),...(config ? {config} : {})})
  const add = names => names.split(' ').map(n=>plugin(n))
  const tree = [
    ...add('llm session-store session-projection agent commands fs-local working-directory session-data-persisted'),
    plugin('session-persistence-jsonl',{root:join(home,'sessions')}),
    plugin('session-query-sqlite',{path:':memory:',openAt:'never'}),
    ...add('subagent subagent-spawn-in-process tools tool-registry-native system-prompt agent-loop tool-fs'),
    ...add('subprocess-local sandbox-local ptc-runtime-node'),
    plugin('sandbox-policy',{mode:'read-only',workspaceRoot:home}),
    plugin('tool-subagent-control',{interrupt:false}),
    plugin('agent-preset-registry',{default:'development'}),
    ...['development','standard','ctf','minimal','ptc'].map(id=>({
      id:'preset-'+id,name:dsh('agent-preset'),config:{id,name:id,
        plugins:id === 'minimal' ? [] : [plugin('tool-subagent',{provider:'spawn',toolName:'subagent'}),
          ...(id === 'ptc' ? add('tool-registry-ptc') : [])]}
    })),
    {id:'local-engineering-swarm',name:pathToFileURL(resolve(pluginPath)).href}
  ]
  const file = join(home,'cordis.yml')
  writeFileSync(file,JSON.stringify(tree,null,2))
  ctx = await boot('swarm-check',file)
  const errors = [], starts = [], requests = []
  ctx.on('agent/error',({error})=>errors.push(error.message),{global:true})
  ctx.on('subagent/start',info=>starts.push(info))
  class Local extends LlmAdapter {
    async *stream(input) {
      const names = input.tools?.map(t=>t.name) || []
      const role = names.includes('swarm_assign') ? 'lead' : names.includes('swarm_work')
        ? names.includes('swarm_post') ? 'worker' : 'verifier' : 'normal'
      const history = JSON.stringify(input.messages)
      requests.push({role,names,history})
      if (requests.length > 50) throw new Error('Unexpected wake loop')
      const call = await respond?.(role,history,names,input.signal)
      const block = call ? {type:'tool-call',id:randomUUID(),name:call[0],arguments:JSON.stringify(call[1])}
        : {type:'text',text:'Offline fixture returned.'}
      yield {type:'block-start',index:0,blockType:block.type}
      yield call ? {type:'tool-call-delta',index:0,id:block.id,name:block.name,argumentsDelta:block.arguments}
        : {type:'text-delta',index:0,text:block.text}
      yield {type:'block-end',index:0,block}
      yield {type:'finish',reason:{kind:call?'tool-calls':'stop'}}
    }
  }
  ctx.llm.registerAdapter(['local-fixture'],new Local())
  async function create(preset='development') {
    const handle = await ctx.agents.create({
      sessionId:randomUUID(),meta:{cwd:home,agentPreset:preset},
      agentOptions:{provider:'local-fixture',model:'script'},
      setup:async scope=>{await ctx.agentPresets.mount(scope,preset)}
    })
    handles.push(handle)
    const {agent} = handle
    const tools = ()=>ctx.tools.getAll(agent).map(t=>t.name)
    const command = async (args='')=>(await ctx.commands.execute(agent,'/swarm '+args,[],AbortSignal.timeout(5000))).result
    const call = async (name,args={})=>(await ctx.tools.execute({agent,signal:AbortSignal.timeout(7000),
      calls:[{type:'tool-call',id:randomUUID(),name,arguments:JSON.stringify(args)}]})).results[0].result
    return {agent,tools,command,call}
  }
  return {ctx,create,starts,requests,errors,home}
}
async function until(fn, diagnostic) {
  for (let i=0;i<150;i++) {
    if (await fn()) return
    await delay(25)
  }
  assert.fail('DSH runtime timed out. ' + diagnostic())
}

test('real DSH loads /swarm, isolates sessions and respects the active preset',options,async t=>{
  const {create,errors} = await fixture(t)
  const a = await create()
  assert.ok(a.tools().includes('swarm_start'))
  assert.ok(!a.tools().includes('swarm_assign'))
  assert.match((await a.command('board')).text,/暂无协作/)
  const example = await a.command('demo')
  assert.equal(example.kind,'success',example.text)
  const sample = await (await fetch(example.text.split('\n').at(-1)+'data')).json()
  assert.equal(sample.state,'finished')
  assert.equal(sample.reviewed,2)
  assert.ok(sample.posts.some(p=>p.kind==='changes'))
  assert.match((await a.command('list')).text,/还没有协作记录/)
  assert.match((await a.command()).text,/下一条/)
  const user = await a.call('swarm_start',{title:'本机清单',goal:'核对清单'})
  assert.equal(user.isError,false,JSON.stringify(user))
  assert.ok(a.tools().includes('swarm_assign'))
  const other = await create('ctf')
  assert.ok(!other.tools().some(n=>n.startsWith('swarm_')))
  assert.equal((await other.command('board '+user.value.id)).kind,'error')
  assert.equal((await other.command('on')).kind,'success')
  assert.ok(other.tools().includes('swarm_start'))
  assert.equal((await other.command('off')).kind,'success')
  assert.ok(!other.tools().includes('swarm_start'))
  const minimal = await create('minimal')
  assert.equal((await minimal.command('on')).kind,'error')
  assert.equal((await a.call('swarm_control',{action:'finish',text:'premature'})).isError,true)
  assert.equal((await a.call('swarm_work',{action:'join'})).isError,true)
  assert.equal((await a.call('swarm_board',{id:'user-selected'})).isError,true)
  assert.equal((await a.command('pause')).kind,'success')
  assert.ok(!a.tools().includes('swarm_assign'))
  assert.equal((await a.command('resume')).kind,'success')
  assert.ok(a.tools().includes('swarm_assign'))
  assert.equal((await a.command('off')).kind,'success')
  assert.match((await a.command('status')).text,/已停止/)
  assert.deepEqual(errors,[])
})

test('native spawn, submission, independent review, delivery and finish with a scripted offline adapter',options,async t=>{
  const worker = [
    ['swarm_board',{view:'packet'}],
    ['read',{file_path:'items.md'}],
    ['swarm_post',{kind:'fact',text:'两份清单可读',evidence:['离线测试清单'],tags:['清单']}],
    ['swarm_work',{action:'submit',task:'audit',revision:1,text:'worker-only-summary',evidence:['worker-only-evidence'],artifacts:['items.md']}]
  ]
  const verifier = [
    ['swarm_board',{view:'packet'}],
    ['read',{file_path:'items.md'}],
    ['write',{file_path:'items.md',content:'unwanted change'}],
    ['swarm_work',{action:'review',task:'audit',revision:1,verdict:'pass',text:'独立比对一致',evidence:['fixture 读取 items.md']}]
  ]
  const {create,starts,requests,errors,home} = await fixture(t,role=>role === 'worker' ? worker.shift() : role === 'verifier' ? verifier.shift() : null)
  writeFileSync(join(home,'items.md'),'apples\npears\n')
  const a = await create()
  const task = await a.command('只读核对两份清单')
  assert.equal(task.kind,'success',task.text)
  const command = await a.command('board')
  const url = command.text.split('\n').at(-1)
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/[a-f\d]{48}\/$/)
  const snapshot = async ()=> (await fetch(url+'data')).json()
  const diag = ()=>JSON.stringify({errors,received:requests.map(r=>[r.role,r.history.slice(-240)])})
  const assign = async (name,brief)=>{
    const r = await a.call('swarm_assign',{name,brief,files:[]})
    assert.equal(r.isError,false,JSON.stringify(r))
    assert.equal(r.value.joined,true)
    assert.ok(!JSON.stringify(r).includes('swi_'))
  }
  await assign('audit','只读核查 items.md')
  await until(async()=> (await snapshot()).submitted === 1,diag)
  const delivered = ()=>requests.some(r=>r.role === 'lead' && r.history.includes('[Swarm #'))
  await until(delivered,diag)
  assert.equal((await a.call('swarm_control',{action:'finish',text:'尚未复核'})).isError,true)
  await assign('verifier','依据原始需求检查提交文件')
  await until(async()=> (await snapshot()).verified,diag)
  const r = await a.call('swarm_control',{action:'finish',text:'清单已复核'})
  assert.equal(r.isError,false,JSON.stringify(r))
  const final = await snapshot()
  assert.equal(final.state,'finished')
  assert.equal(final.reviewed,1)
  assert.equal(final.knowledge.length,1)
  assert.equal(starts.length,2)
  assert.ok(starts.every(m=>m.provider === 'spawn' && m.local && m.parentSessionId === a.agent.id))
  assert.ok(requests.some(r=>r.role === 'worker' && r.history.includes('只读核查 items.md')))
  const reviews = requests.filter(r=>r.role === 'verifier')
  assert.ok(reviews.some(r=>r.history.includes('items.md')))
  assert.ok(reviews.some(r=>r.history.includes('pears')),diag())
  assert.ok(reviews.some(r=>r.history.includes('独立复核员仅读取')),diag())
  assert.equal(readFileSync(join(home,'items.md'),'utf8'),'apples\npears\n')
  assert.ok(requests.some(r=>r.role === 'worker' && r.history.includes('apples')),diag())
  assert.ok(reviews.every(r=>!r.history.includes('worker-only') && !r.names.includes('swarm_post')))
  assert.equal((await fetch(url+'embed')).status,200)
  assert.ok(!JSON.stringify(final).includes('swi_'))
  assert.deepEqual(errors,[])
})

test('one CTF /swarm command drives correction, native wake-ups and final approval',options,async t=>{
  // Only the fixture model chooses tools. The test does not directly assign,
  // deliver, review or finish on behalf of an agent.
  const steps = {lead:0,worker:0,verifier:0}
  const {create,starts,requests,errors} = await fixture(t,(role,history)=>{
    const step = steps[role]
    const notified = history.includes('[Swarm #')
    const plain = history.replaceAll('\\','')
    function next(name,args) { steps[role]++; return [name,args] }
    if (role === 'lead') {
      if (step === 0) return next('swarm_assign',{name:'docs',brief:'只读核对说明',files:[]})
      if (step === 1 && notified) return next('swarm_assign',{name:'verifier',brief:'独立检查说明',files:[]})
      if (step === 2 && plain.includes('"verified":true')) return next('swarm_control',{action:'finish',text:'修订通过复核'})
      if (step === 2 && steps.verifier === 4) return ['swarm_board',{view:'status'}]
    }
    if (role === 'worker' || role === 'verifier') {
      if (step === 0 || (step === 2 && notified)) return next('swarm_board',{view:'packet'})
      const revision = step === 1 ? 1 : step === 3 ? 2 : 0
      if (!revision || !plain.includes('"revision":'+revision)) return
      const info = {task:'docs',revision,evidence:['offline check '+revision]}
      if (role === 'worker') return next('swarm_work',{...info,action:'submit',text:'资料核对 '+revision})
      return next('swarm_work',{...info,action:'review',verdict:revision===1?'changes':'pass',text:'核验 '+revision})
    }
  })
  const root = await create('ctf')
  const initial = await root.command('请分工核对说明，独立复核')
  assert.equal(initial.kind,'success',initial.text)
  const url = (await root.command('board')).text.split('\n').at(-1)
  const board = async ()=> (await fetch(url+'data')).json()
  await until(async()=> (await board()).state === 'finished',()=>JSON.stringify({
    steps,errors,recent:requests.slice(-6).map(r=>[r.role,r.history.slice(-320)])}))
  const result = await board()
  assert.equal(starts.length,2)
  assert.equal(result.reviewed,1)
  assert.equal(result.tasks[0].revision,2)
  assert.ok(result.posts.some(p=>p.kind==='changes'))
  assert.ok(requests.filter(r=>r.role==='verifier').every(r=>!r.history.includes('资料核对')))
  assert.deepEqual(errors,[])
})

test('pause and off interrupt active native turns without affecting another session',options,async t=>{
  let assigned = false
  const active = {}
  const {create,errors} = await fixture(t,async (role,_history,_names,signal)=>{
    if (role === 'lead' && !assigned) {
      assigned = true
      return ['swarm_assign',{name:'check',brief:'核对文件清单',files:[]}]
    }
    if (role === 'lead' || role === 'worker') {
      active[role] = signal
      await delay(2500,undefined,{signal})
    }
  })
  const root = await create('standard')
  const other = await create('standard')
  assert.equal((await root.command('核对项目文件')).kind,'success')
  await until(()=>active.lead && active.worker,()=>JSON.stringify({roles:Object.keys(active),errors}))
  const before = active.lead
  const paused = await root.command('pause')
  assert.equal(paused.kind,'success',paused.text)
  await until(()=>before.aborted && active.worker.aborted,()=>JSON.stringify(errors))
  assert.match((await root.command('status')).text,/已暂停/)
  assert.equal((await root.command('resume')).kind,'success')
  await until(()=>active.lead !== before,()=>JSON.stringify(errors))
  assert.equal((await root.command('off')).kind,'success')
  assert.ok(active.lead.aborted)
  assert.match((await root.command('status')).text,/已停止/)
  assert.match((await other.command('list')).text,/还没有协作记录/)
  assert.deepEqual(errors,[])
})

test('PTC activation goes through the preset run_code registry',options,async t=>{
  const {create,starts,errors} = await fixture(t)
  const a = await create('ptc')
  assert.ok(a.tools().includes('run_code'))
  const task = await a.command('核对 PTC 任务')
  assert.equal(task.kind,'success',task.text)
  const r = await a.call('run_code',{code:'const task=await tools.swarm_assign({name:"test",brief:"核对清单",files:[]}); console.log(await tools.subagent(task.spawn))',description:'原生委派'})
  assert.equal(r.isError,false,JSON.stringify(r))
  assert.equal(starts.length,1,JSON.stringify(r))
  assert.equal(starts[0].provider,'spawn')
  assert.match((await a.command('tasks')).text,/执行中/)
  assert.equal((await a.command('off')).kind,'success')
  assert.deepEqual(errors,[])
})
