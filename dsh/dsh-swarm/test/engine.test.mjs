import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {createEngine,tools} from '../lib/engine.mjs'
import {registerTools} from '../adapter/toolset.mjs'
import {dashboardAssets} from '../lib/dashboard.mjs'
import {dataFile} from '../lib/store.mjs'

const owner = 'dsh-test-main'
const worker = 'dsh-test-worker'
const reviewer = 'dsh-test-reviewer'
const workspace = process.cwd()
const initial = {workspace,title:'协作测试',goal:'核对分工、提交和独立复核'}
const evidence = ['test-output: 1 case passed']

async function fixture(t,filename = ':memory:') {
  const engine = createEngine({filename,guide:'Test guide'})
  t.after(() => engine.close())
  const {id} = await engine.call('start',initial,owner)
  const call = (who,name,args) => engine.call(name,{id,...args},who)
  const assign = (name,opts) => call(owner,'assign',{name,brief:'Check '+name,...opts})
  const join = (who,invite,opts) => call(who,'work',{action:'join',invite,...opts})
  const board = (who,view,opts) => call(who,'board',{view,...opts})
  return {engine,id,call,assign,join,board}
}

test('DSH identifies the caller independently of tool arguments and only lists its boards',async t => {
  assert.deepEqual(tools.map(tool => tool.name),['start','assign','task','work','post','board','control'])
  assert.equal(dataFile().endsWith(path.join('storages','dsh-swarm','boards.sqlite')),true)
  const {engine,id,call,assign,join,board} = await fixture(t)
  await assert.rejects(board('','status'),/session ID/)
  await assert.rejects(board(worker,'status',{sessionId:owner}),/Unexpected field/)
  await assert.rejects(board(worker,'brief'),/no role/)
  assert.deepEqual(engine.list(worker),[])
  assert.deepEqual((await board(worker,'list',{workspace})).runs,[])
  const {invite} = await assign('build',{files:['src']})
  assert.equal(engine.memberSession(id,owner,'build'),null)
  await assert.rejects(call(owner,'post',{text:'Invite '+invite}),/credential or invite/)
  await assert.rejects(join(owner,invite),/independent/)
  const packet = await join(worker,invite,{guide:true})
  assert.equal(packet.guide,'Test guide')
  assert.equal(packet.you.name,'build')
  await assert.rejects(join(reviewer,invite),/already claimed/)
  await assert.rejects(call(worker,'control',{action:'pause',text:'No'}),/coordinator/)
  assert.equal(engine.memberSession(id,owner,'build'),worker)
  assert.throws(() => engine.memberSession(id,worker,'build'),/coordinator/)
  assert.deepEqual(engine.list(worker,workspace).map(run => run.id),[id])
  const publicJSON = JSON.stringify([packet,engine.snapshot(id,owner),await board(owner,'feed')])
  for (const privateValue of [owner,worker,invite]) assert.equal(publicJSON.includes(privateValue),false)
  const replacement = await assign('build',{replace:true,files:['src']})
  assert.deepEqual(engine.list(worker),[])
  await assert.rejects(join(worker,replacement.invite),/independent/)
  await join('replacement',replacement.invite)
  assert.equal(engine.memberSession(id,owner,'build'),'replacement')
})

test('the verifier guard defers shell authorization to the host only on a running board',() => {
  // Capture the guard through normal registration. No host tools are executed here.
  const agent = {}, modes = new Map()
  let guard
  const ctx = {
    effect:fn=>fn(),
    tools:{include(){},guard:fn=>{guard=fn}}
  }
  const api = {AgentToolRegistry:class {register(){}},defineTool:definition=>definition}
  registerTools(ctx,api,modes)
  const decision = name=>guard({agent,name})

  modes.set(agent,{you:'verifier',state:'running'})
  for (const name of ['bash','pwsh']) assert.equal(decision(name),undefined,name)
  for (const name of ['write','edit','subagent','swarm_assign']) assert.match(decision(name),/\S/,name)
  for (const state of ['paused','finished','stopped']) {
    modes.set(agent,{you:'verifier',state})
    for (const name of ['bash','pwsh']) assert.match(decision(name),/\S/,state+' '+name)
  }
})

test('assignments, dependencies, claims and reopened revisions constrain writes',async t => {
  const {call,assign,join,board} = await fixture(t)
  await assert.rejects(assign('escape',{files:['../outside']}),/relative files/)
  const build = await assign('build',{files:['lib']})
  await assert.rejects(assign('overlap',{files:['lib/item.mjs']}),/overlaps/)
  const check = await assign('check',{needs:['build']})
  await assert.rejects(join('checker',check.invite),/dependencies/)
  await join(worker,build.invite)
  await call(owner,'task',{action:'create',task:'pooled',brief:'Additional tests',needs:['build']})
  await join('helper',(await assign('helper',{memberOnly:true})).invite)
  await assert.rejects(call('helper','work',{action:'claim',task:'pooled',revision:1}),/ready task/)
  const done = await call(worker,'work',{action:'submit',task:'build',revision:1,text:'Built',evidence})
  assert.deepEqual(done.released,['check','pooled'])
  await join('checker',check.invite)
  const claim = await call('helper','work',{action:'claim',task:'pooled',revision:1})
  assert.equal(claim.task.revision,2)
  await assert.rejects(call(worker,'work',{action:'claim',task:'pooled',revision:1}),/ready task/)
  await assert.rejects(call('helper','work',{action:'progress',task:'pooled',revision:1,text:'Old'}),/Stale/)
  await call(owner,'task',{action:'reopen',task:'build',text:'Recheck changes'})
  const updated = (await board('helper','packet')).tasks[0]
  assert.equal(updated.revision,3)
  assert.equal(updated.state,'waiting')
  await assert.rejects(call(worker,'work',{action:'submit',text:'Stale implicit update',evidence}),/Stale/)
  await assert.rejects(call('helper','work',{action:'submit',task:'pooled',revision:3,text:'Done',evidence}),/dependencies/)
})

test('directed delivery, partial acknowledgements and knowledge corrections preserve history',async t => {
  const {call,assign,join,board} = await fixture(t)
  await join(worker,(await assign('build')).invite)
  const first = await call(owner,'post',{to:['build'],kind:'handoff',text:'One'})
  assert.deepEqual(first.routes,[{recipient:'build',via:'native',action:true,through:first.seq}])
  const next = await call(owner,'post',{to:['build'],text:'Two'})
  const page = await board(worker,'inbox',{limit:1})
  assert.equal(page.more,true)
  assert.equal(page.through,first.seq)
  assert.equal((await call(worker,'work',{action:'ack',through:page.through})).unread,1)
  assert.deepEqual((await board(worker,'inbox')).inbox.map(item => item.seq),[next.seq])
  assert.equal((await call(worker,'work',{action:'ack',through:next.seq})).unread,0)
  await assert.rejects(call(worker,'post',{kind:'fact',text:'Unsubstantiated'}),/evidence/)
  const old = await call(owner,'post',{kind:'fact',task:'build',text:'Previous',evidence})
  const correction = {kind:'fact',text:'Corrected',tags:['run'],supersedes:old.seq,evidence}
  await assert.rejects(call(worker,'post',correction),/author/)
  await call(owner,'post',correction)
  const current = (await board(worker,'knowledge',{task:'build',tag:'RUN'})).knowledge
  assert.deepEqual(current.map(item => item.text),['Corrected'])
  assert.equal((await board(worker,'feed')).posts.find(item => item.seq===old.seq).text,'Previous')
})

test('a blind verifier can return revisions and only a fresh pass unlocks finish',async t => {
  const {engine,id,call,assign,join,board} = await fixture(t)
  await join(worker,(await assign('build')).invite)
  await assert.rejects(assign('verifier'),/Wait for submissions/)
  await call(worker,'post',{text:'Hidden detail from the discussion'})
  const submit = revision => call(worker,'work',{action:'submit',task:'build',revision,
    text:'Hidden worker conclusion',evidence,artifacts:['src']})
  await submit(1)
  const {invite} = await assign('verifier')
  await assert.rejects(join(worker,invite),/independent/)
  const neutral = await join(reviewer,invite)
  assert.equal(JSON.stringify(neutral).includes('Hidden'),false)
  assert.equal(JSON.stringify(neutral).includes(evidence[0]),false)
  assert.deepEqual(neutral.assignments[0].artifacts,['src'])
  for (const view of ['brief','live','feed','knowledge','inbox','tasks'])
    await assert.rejects(board(reviewer,view),/Blind review/)
  assert.throws(() => engine.snapshot(id,reviewer),/Blind review/)
  const review = (who,revision,verdict) => call(who,'work',{action:'review',task:'build',
    revision,verdict,text:'Independent check',evidence})
  const finish = () => call(owner,'control',{action:'finish',text:'Done'})
  await assert.rejects(review(worker,1,'pass'),/independent verifier/)
  await assert.rejects(finish(),/independent pass/)
  const changes = await review(reviewer,1,'changes')
  assert.deepEqual(changes.reopened,['build'])
  assert.equal(changes.routes.find(route => route.recipient==='build').action,true)
  await submit(2)
  await assert.rejects(review(reviewer,1,'pass'),/Stale/)
  assert.equal((await review(reviewer,2,'pass')).verified,true)
  assert.equal((await finish()).state,'finished')
  await assert.rejects(call(worker,'post',{text:'Closed'}),/closed/)
})

test('SQLite restart preserves membership and limits takeover to a fresh same-workspace session',async t => {
  const dir = mkdtempSync(path.join(tmpdir(),'dsh-swarm-test-'))
  const filename = path.join(dir,'boards.sqlite')
  const {engine,id,assign,join,call} = await fixture(t,filename)
  const restored = createEngine({filename})
  t.after(() => {
    restored.close()
    rmSync(dir,{recursive:true,force:true})
  })
  await join(worker,(await assign('helper')).invite)
  await call(owner,'control',{action:'pause',text:'Pause for restart'})
  engine.close()
  assert.throws(() => engine.list(owner),/closed/)
  assert.equal(restored.list(worker)[0].state,'paused')
  assert.equal(restored.memberSession(id,owner,'helper'),worker)
  await assert.rejects(restored.call('post',{id,text:'Not yet'},owner),/Paused/)
  const recovery = {id,action:'resume',takeover:true,workspace,text:'Resume in a new session'}
  await assert.rejects(restored.call('control',{...recovery,workspace:dir},'fresh'),/same workspace/)
  await assert.rejects(restored.call('control',recovery,worker),/coordinator/)
  const result = await restored.call('control',recovery,'fresh')
  assert.equal(result.state,'running')
  assert.deepEqual(restored.list(owner),[])
  assert.throws(() => restored.snapshot(id,owner),/no longer a member/)
  assert.equal(restored.memberSession(id,'fresh','helper'),worker)
  assert.deepEqual(restored.snapshot(id,'fresh').posts.slice(-2).map(item => item.kind),['transfer','resume'])
})

test('the local dashboard shares a listener, checks privileges and serves incremental events',async t => {
  const {engine,id,call,assign,join,board} = await fixture(t)
  await join(worker,(await assign('build')).invite)
  const [main,same,other] = await Promise.all([board(owner,'live'),board(owner,'live'),board(worker,'live')])
  assert.match(main.url,/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{48}\/$/)
  assert.equal(main.url,same.url)
  assert.equal(new URL(main.url).host,new URL(other.url).host)
  assert.notEqual(main.url,other.url)
  assert.deepEqual([...dashboardAssets.keys()],['','style.css','ui.js','yes.jpg','no.jpg','portraits.png'])
  for (const [route,[name,type]] of dashboardAssets) {
    const asset = await fetch(main.url+route)
    assert.equal(asset.status,200)
    assert.equal(asset.headers.get('content-type'),type)
    assert.deepEqual(Buffer.from(await asset.arrayBuffer()),readFileSync(new URL('../ui/'+name,import.meta.url)))
  }
  const data = main.url+'data'
  const response = await fetch(data)
  assert.equal(response.status,200)
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/)
  assert.equal(await response.text(),JSON.stringify(engine.snapshot(id,owner)))
  const post = await call(worker,'post',{text:'Updated'})
  const after = await (await fetch(data+'?after='+main.seq)).json()
  assert.deepEqual(after.posts.map(event => event.seq),[post.seq])
  for (const [url,options] of [
    [data,{method:'POST'}],[data,{headers:{origin:'https://other.invalid'}}],
    [new URL('/data',main.url)],[main.url+'engine.mjs'],[data+'?after=-1']
  ]) assert.equal((await fetch(url,options)).status,404)
  await call(owner,'control',{action:'retire',name:'build',text:'End assignment'})
  assert.equal((await fetch(other.url+'data')).status,404)
  assert.equal((await fetch(data)).status,200)
})

test('only the token-scoped embed document permits the DSH app as a frame ancestor',async t => {
  const {board} = await fixture(t)
  const {url} = await board(owner,'live')
  const embed = url+'embed'
  const app = {headers:{origin:'dsh-app://app'}}
  const html = await (await fetch(url)).text()
  for (const options of [undefined,app]) {
    const response = await fetch(embed,options)
    assert.equal(response.status,200)
    assert.equal(await response.text(),html)
    assert.equal(response.headers.get('x-frame-options'),null)
    assert.match(response.headers.get('content-security-policy'),/frame-ancestors dsh-app:\/\/app$/)
    assert.equal(response.headers.get('access-control-allow-origin'),null)
  }
  for (const route of ['', 'data','ui.js']) {
    const normal = await fetch(url+route)
    assert.equal(normal.headers.get('x-frame-options'),'DENY')
    assert.match(normal.headers.get('content-security-policy'),/frame-ancestors 'none'$/)
    assert.equal((await fetch(url+route,app)).status,404)
  }
  for (const origin of ['https://other.invalid','dsh-app://app.invalid','null'])
    assert.equal((await fetch(embed,{headers:{origin}})).status,404)
  for (const target of [new URL('/embed',url),embed+'/',embed+'?after=1',url+'embed.html'])
    assert.equal((await fetch(target,app)).status,404)
  assert.equal((await fetch(embed,{...app,method:'POST'})).status,404)
})
