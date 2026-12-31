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

async function fixture(t, respond, {shell = false, mode = 'read-only'} = {}) {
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
  const shellName = process.platform === 'win32' ? 'pwsh' : 'bash'
  const tree = [
    ...add('llm session-store session-projection agent commands fs-local working-directory session-data-persisted'),
    plugin('session-persistence-jsonl',{root:join(home,'sessions')}),
    plugin('session-query-sqlite',{path:':memory:',openAt:'never'}),
    ...add('subagent subagent-spawn-in-process tools tool-registry-native system-prompt agent-loop tool-fs'),
    ...add('subprocess-local sandbox-local ptc-runtime-node'),
    plugin('sandbox-policy',{mode,workspaceRoot:home}),
    ...(shell ? [plugin('shell-env'),plugin(shellName+'-sandbox'),
      plugin('tool-'+shellName,{enableRunInBackground:false,promoteOnTimeout:false})] : []),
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
  const errors = [], starts = [], requests = [], executions = []
  ctx.on('agent/error',({error})=>errors.push(error.message),{global:true})
  ctx.on('subagent/start',info=>starts.push(info))
  ctx.on('tools/result',(exec,result)=>executions.push({agent:exec.agent?.id,name:exec.name,result}),{global:true})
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
  return {ctx,create,starts,requests,errors,home,executions}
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
    ['swarm_post',{kind:'question',to:['coordinator'],text:'第一项',also:['第二项','第三项']}],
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
  for (const invalid of [{kind:'fact',evidence:['x'.repeat(481)]},{kind:'message',also:['x'.repeat(1201)]}]) {
    const bad = await a.call('swarm_post',{text:'Too long',...invalid})
    assert.equal(bad.isError,true)
  }
  await assign('audit','只读核查 items.md')
  await until(async()=> (await snapshot()).submitted === 1,diag)
  const delivered = ()=>requests.some(r=>r.role === 'lead' && /\[Swarm #\d+, #\d+, #\d+\]/.test(r.history))
  await until(delivered,diag)
  assert.equal((await a.call('swarm_control',{action:'finish',text:'尚未复核'})).isError,true)
  await assign('verifier','依据原始需求检查提交文件')
  await until(async()=> (await snapshot()).verified,diag)
  const page = await a.call('swarm_board',{view:'status',includeInbox:true})
  assert.equal(page.isError,false,diag())
  assert.deepEqual(page.value.inbox.filter(e=>e.kind==='question').map(e=>e.text),['第一项','第二项','第三项'])
  const r = await a.call('swarm_control',{action:'finish',text:'清单已复核',ackThrough:page.value.through})
  assert.equal(r.isError,false,JSON.stringify(r))
  assert.equal(r.value.unread,0)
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
  assert.ok(reviews.some(r=>r.history.includes('独立复核员只检查原始材料')),diag())
  assert.equal(readFileSync(join(home,'items.md'),'utf8'),'apples\npears\n')
  assert.ok(requests.some(r=>r.role === 'worker' && r.history.includes('apples')),diag())
  assert.ok(reviews.every(r=>!r.history.includes('worker-only') && !r.names.includes('swarm_post')))
  assert.equal((await fetch(url+'embed')).status,200)
  assert.ok(!JSON.stringify(final).includes('swi_'))
  assert.deepEqual(errors,[])
})

test('independent reviewer re-runs a native test and requests a correction before passing',options,async t=>{
  const expected = 'raw-'+randomUUID()
  const wrong = 'wrong-'+randomUUID()
  const shellName = process.platform === 'win32' ? 'pwsh' : 'bash'
  // The command reads the original and output. It does not edit the project.
  // Use the normal host shell for this platform and the host's sandbox.
  const command = shellName === 'pwsh'
    ? "if ((Get-Content -Raw input.txt) -ceq (Get-Content -Raw result.txt)) { Write-Output 'MATCH'; exit 0 } else { Write-Output 'MISMATCH'; exit 7 }"
    : "if cmp -s input.txt result.txt; then printf 'MATCH\n'; else printf 'MISMATCH\n'; exit 7; fi"
  const worker = [
    ['swarm_board',{view:'packet'}],
    ['read',{file_path:'input.txt'}],
    ['write',{file_path:'result.txt',content:wrong}],
    ['swarm_work',{action:'submit',task:'compare',revision:1,text:'worker-only-summary',evidence:['worker-only-evidence'],artifacts:['result.txt']}],
    ['swarm_board',{view:'packet'}],
    ['write',{file_path:'result.txt',content:expected}],
    ['swarm_work',{action:'submit',task:'compare',revision:2,text:'worker-only-correction',evidence:['worker-only-evidence'],artifacts:['result.txt']}]
  ]
  const checkResult = [shellName,{description:'Independently compare input.txt with result.txt',command}]
  const verifier = [
    ['swarm_board',{view:'packet'}],
    checkResult,
    ['swarm_work',{action:'review',task:'compare',revision:1,verdict:'changes',text:'Files differ',evidence:['Independent shell comparison exited 7']}],
    ['swarm_board',{view:'packet'}],
    checkResult,
    ['write',{file_path:'input.txt',content:'forbidden'}],
    ['swarm_work',{action:'review',task:'compare',revision:2,verdict:'pass',text:'Files match',evidence:['Independent shell comparison exited 0']}]
  ]
  const {create,starts,requests,errors,home,executions} = await fixture(t,(role,history)=>{
    const next = role === 'worker' ? worker : role === 'verifier' ? verifier : null
    if (!next) return
    // After submit or changes, this native turn is finished. Wait for a fresh
    // notification before refreshing the packet for the next revision.
    const waiting = role === 'worker' ? next.length === 3 : next.length === 4
    if (waiting && JSON.parse(history).at(-1)?.source?.kind !== 'agent-message') return
    return next.shift()
  },{shell:true,mode:'workspace-write'})
  writeFileSync(join(home,'input.txt'),expected)
  const root = await create()
  assert.equal((await root.command('Make result.txt exactly match input.txt')).kind,'success')
  const url = (await root.command('board')).text.split('\n').at(-1)
  const snapshot = async()=> (await fetch(url+'data')).json()
  const diag = ()=>JSON.stringify({errors,received:requests.map(r=>[r.role,r.history.slice(-700)])})
  const assign = async (name,brief,files)=> {
    const r = await root.call('swarm_assign',{name,brief,files})
    assert.equal(r.value?.joined,true,JSON.stringify(r))
  }
  await assign('compare','Copy input to result without changing input',['result.txt'])
  await until(async()=> (await snapshot()).submitted === 1,diag)
  assert.equal(readFileSync(join(home,'result.txt'),'utf8'),wrong)
  assert.equal((await root.call('swarm_control',{action:'finish',text:'premature'})).isError,true)
  await assign('verifier','Independently compare result and original',[])
  await until(async()=> (await snapshot()).verified,diag)
  const children = [...new Set(starts.map(info=>info.id))]
  assert.equal(children.length,2,JSON.stringify(starts))
  assert.ok(starts.every(info=>info.local && info.parentSessionId === root.agent.id))
  const verifierId = children[1]
  const replay = executions.filter(e=>e.agent === verifierId && e.name === shellName).map(e=>e.result)
  assert.equal(replay.length,2,diag())
  assert.deepEqual(replay.map(r=>r.value?.exitCode),[7,0],JSON.stringify(replay))
  assert.deepEqual(replay.map(r=>r.value?.stdout?.text.trim()),['MISMATCH','MATCH'],JSON.stringify(replay))
  assert.ok(replay.every(r=>!r.isError))
  assert.ok(executions.some(e=>e.agent === verifierId && e.name === 'write' && e.result.isError),diag())
  assert.ok(requests.filter(r=>r.role === 'verifier').every(r=>!r.history.includes('worker-only') && !r.names.includes('swarm_post')))
  assert.equal(readFileSync(join(home,'input.txt'),'utf8'),expected)
  assert.equal(readFileSync(join(home,'result.txt'),'utf8'),expected)
  const final = await snapshot()
  assert.equal(final.tasks[0].revision,2)
  assert.ok(final.posts.some(p=>p.kind==='changes'))
  assert.equal((await root.call('swarm_control',{action:'finish',text:'verified'})).isError,false)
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


test('PTC reviewer can call the authorized shell binding but direct write stays denied',options,async t=>{
  const original = 'fixture-'+randomUUID()
  const shellName = process.platform === 'win32' ? 'pwsh' : 'bash'
  const params = JSON.stringify({description:'Read original fixture',command:shellName==='pwsh'?'Get-Content -Raw input.txt':'cat input.txt'})
  const program = (code)=>['run_code',{code,description:'PTC independent check'}]
  const worker = [program('console.log(await tools.swarm_board({view:"packet"})); console.log(await tools.swarm_work({action:"submit",task:"inspect",revision:1,text:"worker check",evidence:["file exists"],artifacts:["input.txt"]}))')]
  const verifier = [
    program('console.log(await tools.swarm_board({view:"packet"})); console.log(await tools.'+shellName+'('+params+'))'),
    program('try { console.log(await tools.write({file_path:"input.txt",content:"forbidden"})) } catch (error) { console.log(String(error)) }'),
    program('console.log(await tools.swarm_work({action:"review",task:"inspect",revision:1,verdict:"pass",text:"matched original",evidence:["native SDK shell read"]}))')
  ]
  const {create,starts,home,executions,requests,errors} = await fixture(t,(_role,history,names)=>{
    if (!names.includes('run_code')) return
    if (history.includes('你是 DSH Swarm 独立复核员')) return verifier.shift()
    if (history.includes('你是 DSH Swarm 执行成员')) return worker.shift()
  },{shell:true})
  const root = await create('ptc')
  writeFileSync(join(home,'input.txt'),original)
  assert.equal((await root.command('Read input.txt and independently confirm its contents')).kind,'success')
  const url = (await root.command('board')).text.split('\n').at(-1)
  const snapshot = async()=> (await fetch(url+'data')).json()
  const diag = ()=>JSON.stringify({errors,received:requests.slice(-10).map(r=>[r.role,r.names,r.history.slice(-700)])})
  const spawn = (name,brief)=>root.call('run_code',{code:
    'const task=await tools.swarm_assign('+JSON.stringify({name,brief,files:[]})+'); console.log(await tools.subagent(task.spawn))',
    description:'Delegate native task'})
  const assigned = await spawn('inspect','Read input without changing it')
  assert.equal(assigned.isError,false,JSON.stringify(assigned))
  await until(async()=> (await snapshot()).submitted === 1,diag)
  const reviewing = await spawn('verifier','Read original independently')
  assert.equal(reviewing.isError,false,JSON.stringify(reviewing))
  await until(async()=> (await snapshot()).verified,diag)
  const children = [...new Set(starts.map(info=>info.id))]
  assert.equal(children.length,2)
  const receipt = executions.find(e=>e.agent===children[1] && e.name===shellName)
  assert.ok(receipt,diag())
  assert.equal(receipt.result.value?.exitCode,0,JSON.stringify(receipt.result))
  assert.equal(receipt.result.value?.stdout?.text.trim(),original)
  assert.ok(executions.some(e=>e.agent===children[1] && e.name==='write' && e.result.isError),diag())
  assert.equal(readFileSync(join(home,'input.txt'),'utf8'),original)
  const finished = await root.call('run_code',{code:'console.log(await tools.swarm_control({action:"finish",text:"Verified"}))',description:'Finish reviewed task'})
  assert.equal(finished.isError,false,JSON.stringify(finished))
  assert.equal((await snapshot()).state,'finished')
  assert.deepEqual(errors,[])
})
