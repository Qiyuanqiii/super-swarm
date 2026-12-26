import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtempSync, mkdirSync, symlinkSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {Store} from '../plugins/swarm/lib/store.mjs'
import {Swarm} from '../plugins/swarm/lib/swarm.mjs'
import {validate} from '../plugins/swarm/lib/tools.mjs'
import {Dashboard} from '../plugins/swarm/lib/dashboard.mjs'

function create(t) {
  const dir = mkdtempSync(join(tmpdir(),'swarm-test-'))
  const db = join(dir,'test.sqlite')
  const store = new Store(db)
  let now = Date.now()
  const team = new Swarm(store, () => now)
  t.after(() => {store.close();rmSync(dir,{recursive:true,force:true})})
  const start = {workspace:dir,title:'核对导出',goal:'复核两份导出的内容与来源'}
  const {id} = team.call('start',start,'main')
  const call = (tool, args={}, tid='main') => {
    validate(tool,{id,...args})
    return team.call(tool,{id,...args},tid)
  }
  const assign = (name,extra={}) => call('assign',{name,brief:'核对 ' + name, ...extra})
  const claim = (name, invite) => call('work',{action:'join',invite},name)
  const add = (name,extra) => claim(name,assign(name,extra).invite)
  const submit = (name,revision=1) =>
    call('work',{action:'submit',task:name,revision,text:'worker opinion',evidence:['out.txt, observed 2 lines']},name)
  const review = (round,fix=[]) => call('work',{action:'review',round,verdict:fix.length?'changes':'pass',
    text:'independent report',evidence:['two lines checked'],fix},'verifier')
  const ctl = (action,extra={},thread) => call('control',{action,text:'checkpoint',...extra},thread)
  return {dir,db,id,team,start,call,assign,claim,add,submit,review,ctl,advance:ms => {now+=ms}}
}

test('only the owning independent thread can submit, verify and sign its round',t=>{
  const {call,assign,add,claim,submit,review,ctl}=create(t)
  const {invite} = assign('csv',{files:['src/out.csv']})
  assert.throws(()=>claim('main',invite), /independent/)
  assert.throws(()=>call('post',{text:invite}), /credential/)
  claim('csv',invite)
  assert.throws(()=>claim('rogue',invite), /claimed/)
  assert.throws(()=>call('board',{},'rogue'), /no role/)
  assert.throws(()=>call('control',{action:'finish',text:'done'},'csv'), /coordinator/)
  assert.throws(()=>call('work',{action:'submit',task:'csv',revision:1,text:'success',evidence:[]},'csv'), /artifact/)
  assert.throws(()=>assign('verifier'), /submissions/)
  call('work',{action:'submit',task:'csv',revision:1,text:'worker opinion',artifacts:['src/out.csv'],evidence:['secret result 127']},'csv')
  const v = assign('verifier')
  assert.throws(()=>claim('csv',v.invite), /independent/)
  const packet = claim('verifier',v.invite)
  assert.ok(!JSON.stringify(packet).includes('worker opinion'))
  assert.deepEqual(packet.assignments[0].artifacts,['src/out.csv'])
  assert.ok(!JSON.stringify(packet).includes('secret result 127'))
  for (const view of ['brief','live','feed']) assert.throws(()=>call('board',{view},'verifier'), /Blind review/)
  assert.ok(!JSON.stringify(call('board',{view:'packet'},'verifier')).includes('secret result'))
  assert.ok(JSON.stringify(call('board',{view:'feed'})).includes('secret result 127'))
  assert.throws(()=>call('work',{action:'review',round:packet.round,verdict:'pass',text:'ok',evidence:['ok']},'csv'))
  assert.throws(()=>ctl('finish'), /independent/)
  review(packet.round,['csv'])
  assert.equal(call('board').members[0].state,'working')
  const r = submit('csv',2)
  assert.throws(()=>review(packet.round),/Stale/)
  review(r.round)
  assert.equal(call('board').verified,true)
  ctl('reopen',{name:'csv'})
  assert.throws(()=>ctl('finish'),/independent/)
  review(submit('csv',3).round)
  ctl('finish')
  assert.equal(call('board').state,'finished')
  assert.throws(()=>add('late'), /closed/)
  assert.throws(()=>call('post',{text:'late'}), /closed/)
})

test('claims enforce dependencies, and rework invalidates transitive deliverables',t=>{
  const {add,assign,claim,submit,ctl,call}=create(t)
  add('a')
  const b=assign('b',{needs:['a']}).invite
  assert.throws(()=>claim('b',b),/dependencies/)
  submit('a')
  claim('b',b)
  submit('b')
  add('c',{needs:['b']})
  submit('c')
  assert.throws(()=>ctl('retire',{name:'a'}),/dependent/)
  assert.deepEqual(ctl('reopen',{name:'a'}).notify,['a','b','c'])
  assert.throws(()=>submit('c',2), /dependencies/)
  submit('a',2)
  assert.equal(call('board').members[1].state,'working')
  submit('b',2)
  submit('c',2)
  assert.equal(call('board').submitted,3)
})

test('canonical write scopes, independent briefs and run isolation',t=>{
  const {dir,team,start,assign,call,ctl}=create(t)
  mkdirSync(join(dir,'lib'))
  symlinkSync(join(dir,'lib'),join(dir,'alias'),'junction')
  for (const bad of ['../x','c:/tmp','lib/../x','lib/*','/tmp','alias/x','.','\\host\\file','aux','lib. /x']) {
    assert.throws(()=>assign('x',{files:[bad]}),/relative|alias/)
  }
  assign('src',{files:['lib/']})
  assert.throws(()=>assign('y',{files:['lib\\src.js']}), /overlaps/)
  if (process.platform === 'win32') assert.throws(()=>assign('y',{files:['LIB']}), /overlaps/)
  assert.equal(assign('other',{brief:'核对 src',files:[]}).name,'other')
  assert.throws(()=>assign('other'), /Name already in use/)
  assign('lib2',{files:['lib2']})
  assert.throws(()=>team.call('start',start,'main'),/Already/)
  const {id} = team.call('start',start,'other')
  const second=()=>team.call('assign',{id,name:'parallel',files:['lib'],brief:'more'},'other')
  assert.throws(second,/another open board/)
  ctl('stop')
  second()
  assert.throws(()=>call('board',{id}), /no role/)
})

test('restart, stalled progress, replacement, private identifiers and ordered history',t=>{
  const {id,dir,db,add,call,assign,claim,ctl,advance}=create(t)
  add('task-1')
  add('task-2')
  const step = call('post',{text:'<b>untrusted</b>',kind:'lead',to:['@task-*']})
  assert.deepEqual(step.notify,['task-1','task-2'])
  assert.throws(()=>call('post',{text:'unproved',kind:'fact'}),/evidence/)
  assert.throws(()=>call('post',{text:'hi',to:['ghost']}),/recipient/)
  assert.throws(()=>call('post',{text:'api_key=abcdefghi1234'}),/credential/)
  assert.throws(()=>call('post',{text:'spoof',actor:'task-2'}),/Unexpected/)
  advance(610_000)
  call('post',{text:'still here'})
  assert.match(call('board').attention,/10 min/)
  call('work',{action:'block',task:'task-1',revision:1,text:'need an input'},'task-1')
  assert.match(call('board').attention,/task-1/)
  ctl('pause')
  assert.throws(()=>call('post',{text:'hello'}),/Paused/)
  const db2=new Store(db)
  try {
    const other=new Swarm(db2)
    assert.equal(other.call('board',{id},'main').state,'paused')
    assert.throws(()=>ctl('resume',{takeover:true,workspace:dir},'task-1'), /coordinator/)
    assert.throws(()=>ctl('resume',{takeover:true,workspace:tmpdir()},'new'),/workspace/)
    ctl('resume',{takeover:true,workspace:dir},'new')
    assert.throws(()=>call('board'), /no role/)
    const {invite}=other.call('assign',{id,name:'task-2',brief:'Retest',replace:true},'new')
    assert.throws(()=>call('board',{},'task-2'),/no role/)
    claim('new-worker',invite)
    const feed = call('board',{view:'feed',after:0,limit:100},'new')
    assert.deepEqual(feed.posts.map(p=>p.seq),Array.from({length:feed.seq},(_,i)=>i+1))
    assert.ok(!JSON.stringify(other.snapshot(id,'new')).match(/invitation|swi_|"thread"|"owner"|"participants"/))
  } finally {db2.close()}
})

test('dashboard is read-only, token scoped, isolated and serves no injected HTML',async t=>{
  const {team,id,call}=create(t)
  const board=new Dashboard(team)
  t.after(()=>board.close())
  const base=await board.link(id,'main')
  assert.ok(base.startsWith('http://127.0.0.1:'))
  assert.equal(await board.link(id,'main'),base)
  call('post',{text:'<img src=x onerror=alert(1)>'})
  const res=await fetch(base+'data?after=1')
  assert.equal(res.status,200)
  assert.ok(res.headers.get('content-security-policy').includes("frame-ancestors 'none'"))
  assert.equal((await res.json()).posts.length,1)
  for(const suffix of ['data?after=-1','unknown','../data','%2e%2e/server.mjs','data?x=1']) {
    assert.equal((await fetch(base+suffix)).status,404)
  }
  assert.equal((await fetch(base+'data',{method:'POST'})).status,404)
  assert.equal((await fetch(base+'data',{headers:{Origin:'https://example.com'}})).status,404)
  const html=await (await fetch(base)).text()
  assert.match(html, /rel="icon" href="\.\/swarm\.png"/)
  assert.match(html, /class="brand"><img src="\.\/logo\.png"/)
  for (const [name,side] of [['swarm.png',96],['logo.png',384]]) {
    const image = await fetch(base+name)
    assert.equal(image.status,200)
    assert.equal(image.headers.get('content-type'),'image/png')
    const bytes = Buffer.from(await image.arrayBuffer())
    assert.equal(bytes.readUInt32BE(16),side)
    assert.equal(bytes.readUInt32BE(20),side)
  }
})
