import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Store} from '../plugins/swarm/lib/store.mjs'
import {Swarm} from '../plugins/swarm/lib/swarm.mjs'
import {validate} from '../plugins/swarm/lib/tools.mjs'
import {acknowledge, knowledgeForBoard, recordSignals, signalSummary, signalView} from '../plugins/swarm/lib/signals.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'swarm-signals-'))
  const file = join(dir,'test.sqlite')
  let store = new Store(file)
  t.after(() => { store.close(); rmSync(dir,{recursive:true,force:true}) })
  const id = 'sw_0123456789abcdef'
  const members = ['a','b','verifier'].map(name => ({name, role:name === 'verifier' ? name : 'worker',
    thread:'private-' + name, state:'working'}))
  store.save({id,workspace:dir,seq:0,updated:10,progress:9,state:'running',members,tasks:[{id:'src'},{id:'doc'}]},[])
  const read = () => store.get(id)
  const write = fn => store.transaction(true, () => {
    const board = read()
    const entries = []
    const result = fn(board,entries)
    store.save(board,entries)
    return result
  })
  const send = (event, args = {}, n = 1) => write((b,entries) => {
    for (let i=0; i<n; i++) entries.push({seq:++b.seq, at:b.seq, kind:'message', from:'a', to:['b'], text:'note', ...event})
    recordSignals(b,entries,args)
    return b.seq
  })
  const view = (view, extra={}, sender='b') => signalView(read(),sender,{view,...extra},store)
  return {read,write,send,view,
    restart:() => { store.close(); store = new Store(file) },
    history:() => store.history(id,0,100),
    summary:(name='coordinator') => signalSummary(read(),name),
    ack:(through,name='b') => write(b => acknowledge(b,name,through,store))}
}

test('frozen recipients, partial cumulative acknowledgements, restart and no progress side effects',t=>{
  const {read,write,send,view,restart,summary,ack,history} = fixture(t)
  const one = send({to:['all','a','b']})
  const other = send({to:['coordinator']})
  const two = send({kind:'handoff'})
  write(b => b.members.push({name:'c',role:'worker',state:'working'}))
  assert.deepEqual(summary(),{unread:2,pending:[{name:'b',count:2,through:two}]})
  assert.deepEqual(summary('b'),{unread:2,pending:[]})
  for (const name of ['a','c','verifier']) assert.equal(summary(name).unread,0)
  const {inbox,through,more} = view('inbox',{limit:1})
  assert.deepEqual([inbox.length,through,more],[1,one,true])
  assert.deepEqual(view('inbox',{after:through}).inbox.map(x => x.seq),[two])
  assert.equal(summary('b').unread,2)
  for (const invalid of [other,0,-1,1.5,two+1]) assert.throws(()=>ack(invalid),/inbox/)
  for (const role of ['verifier','outsider','c']) assert.throws(()=>ack(one,role))
  ack(through)
  ack(through)
  restart()
  assert.deepEqual(summary(),{unread:2,pending:[{name:'b',count:1,through:two}]})
  assert.equal(view('inbox').through,two)
  ack(two)
  assert.throws(()=>ack(one),/stale/)
  assert.equal(view('inbox').inbox.length,0)
  assert.deepEqual(summary(),{unread:2,pending:[]})
  ack(other,'coordinator')
  assert.equal(summary().unread,0)
  assert.equal(history().length,two)
  assert.deepEqual([read().seq,read().updated,read().progress],[two,10,9])
  assert.doesNotMatch(JSON.stringify(history()),/private-|thread/)
})

test('large sparse inbox remains complete across pages with constant-size board counters',t=>{
  const {read,send,view,ack,summary,restart} = fixture(t)
  send({text:'first'})
  const before = JSON.stringify(read()).length
  send({to:['coordinator']},{},241)
  const last = send({text:'long backlog '.repeat(80)},{},202)
  assert.ok(JSON.stringify(read()).length < before + 100)
  restart()
  const first = view('inbox',{limit:100})
  assert.deepEqual([first.inbox.length,first.through,first.more],[100,341,true])
  ack(first.through)
  const second = view('inbox',{limit:100})
  assert.deepEqual([second.inbox.length,second.through,second.more],[100,441,true])
  assert.deepEqual(view('inbox',{after:second.through}).inbox.map(p=>p.seq),[442,443,last])
  assert.equal(summary('b').unread,103)
  ack(last)
  assert.equal(summary('b').unread,0)
  assert.equal(summary().unread,241)
})

test('review changes, dependency readiness and pooled tasks are actionable without exposing a blind inbox',t=>{
  const {send,view,summary,write,ack} = fixture(t)
  send({kind:'join',to:['coordinator']},{invite:'private-invite'})
  send({kind:'progress',to:['coordinator']})
  send({kind:'checkpoint',to:['all']})
  send({kind:'create',from:'coordinator',to:['workers'],task:'doc'})
  send({kind:'submit',task:'src',to:['b','coordinator','verifier'],evidence:['worker observation']})
  send({kind:'changes',from:'verifier',to:['b','coordinator'],fix:['src']})
  assert.deepEqual(view('inbox').inbox.map(e=>e.kind),['create','submit','changes'])
  assert.deepEqual(view('inbox',{},'coordinator').inbox.map(e=>e.kind),['submit','changes'])
  assert.deepEqual(view('inbox',{},'verifier').inbox,[])
  write(b=>{b.members[1].state='retired'})
  assert.deepEqual(summary().pending.map(x=>x.name),['a'])
  assert.throws(()=>ack(6),/active worker/)
})

test('only direct handoffs from members lacking peer tools need a coordinator relay until acknowledged',t=>{
  const {write,send,summary,ack,restart,history} = fixture(t)
  const direct = {to:[' @B ']}
  send({kind:'question'},direct)
  write(b=>{b.members[0].peerTools=true})
  send({kind:'handoff'},direct)
  write(b=>{b.members[0].peerTools=false})
  for (const to of [undefined,[' @ALL '],[' @Workers '],['b','@test-* ']]) {
    send({kind:'handoff'},{to})
  }
  assert.equal(summary().pending[0].relayThrough,undefined)
  const question = send({kind:'question'},direct)
  assert.equal(summary().pending[0].relayThrough,question)
  const handoff = send({kind:'handoff'},direct)
  const ordinary = send({kind:'message'},direct)
  restart()
  ack(question)
  assert.deepEqual(summary().pending,[{name:'b',count:2,through:ordinary,relayThrough:handoff}])
  assert.deepEqual(summary('b').pending,[])
  assert.doesNotMatch(JSON.stringify(history()),/relayThrough|peerTools/)
  ack(handoff)
  assert.deepEqual(summary().pending,[{name:'b',count:1,through:ordinary}])
  ack(ordinary)
  assert.deepEqual(summary().pending,[])
})

test('released dependencies and review changes relay to active owners only',t=>{
  const {write,send,read,summary,ack} = fixture(t)
  write(b=>{
    b.members[0].peerTools=false
    b.members[2].peerTools=false
    b.members.push({name:'c',role:'worker',state:'retired'})
  })
  const to = ['coordinator','b','c','verifier']
  const submit = send({kind:'submit',to,task:'src'})
  assert.deepEqual(summary().pending,[{name:'b',count:1,through:submit,relayThrough:submit}])
  ack(submit)
  const changes = send({kind:'changes',from:'verifier',to,fix:['src']})
  assert.deepEqual(summary().pending,[{name:'b',count:1,through:changes,relayThrough:changes}])
  assert.deepEqual(read().receipts.filter(r=>r.relayThrough).map(r=>r.name),['b'])
  ack(changes)
  assert.deepEqual(summary().pending,[])
})

test('replacement and reopen notify each affected owner once without clearing earlier handoffs',t=>{
  const {write,send,view,ack,summary,restart} = fixture(t)
  write(b=>{
    b.members.push({name:'c',role:'worker',state:'waiting'}, {name:'other',role:'worker',state:'working',peerTools:false})
  })
  const previous = send({kind:'submit',to:['b','c']})
  ack(previous)
  ack(previous,'c')
  const handoff = send({kind:'handoff',from:'other',to:['b']},{to:['b']})
  const unrelated = send({to:['other']})
  write(b=>{b.members[0]={name:'a',role:'worker',state:'invited'}})
  const to = ['a','b','c','b']
  const replace = send({kind:'replace',from:'coordinator',to},{name:'a',replace:true})
  restart()
  assert.deepEqual(summary().pending,[
    {name:'a',count:1,through:replace},
    {name:'b',count:2,through:replace,relayThrough:handoff},
    {name:'c',count:1,through:replace},
    {name:'other',count:1,through:unrelated}
  ])
  assert.deepEqual(view('inbox').inbox.map(p=>p.seq),[handoff,replace])
  assert.deepEqual(view('inbox',{},'c').inbox.map(p=>p.kind),['replace'])
  ack(replace,'c')
  const reopen = send({kind:'reopen',from:'coordinator',to})
  assert.deepEqual(view('inbox',{},'c').inbox.map(p=>p.seq),[reopen])
  assert.deepEqual(view('inbox',{},'other').inbox.map(p=>p.seq),[unrelated])
})

test('knowledge filters search current typed records and preserve corrections in the original feed',t=>{
  const {send,read,view,restart,history} = fixture(t)
  const old = send({kind:'hypothesis',text:'待验证'}, {task:'src',tags:['回归']})
  send({kind:'failure',text:'尝试失败',evidence:['Case 37']},{task:'doc',tags:['回归','UI']})
  send({kind:'reference',text:'原始资料'},{artifacts:['docs\\note.md']})
  send({kind:'lead'})
  send({kind:'decision'})
  const current = send({kind:'fact',text:'已验证',evidence:['ok']},{supersedes:old,tags:['回归','UI','UI']})
  restart()
  const first = view('knowledge',{limit:1,tag:'ui'})
  assert.equal(first.knowledge[0].kind,'failure')
  assert.equal(first.more,true)
  const next = view('knowledge',{after:first.through,tag:'UI',task:'src',q:'已验证',kind:'fact'})
  assert.deepEqual([next.knowledge.length,next.through,next.more],[1,current,false])
  assert.deepEqual(next.knowledge[0].tags,['回归','UI'])
  assert.equal(next.knowledge[0].supersedes,old)
  assert.equal(view('knowledge',{q:'case 37'}).knowledge[0].task,'doc')
  assert.deepEqual(view('knowledge',{q:'NOTE'}).knowledge[0].artifacts,['docs/note.md'])
  assert.equal(view('knowledge',{q:'待验证'}).knowledge.length,0)
  assert.deepEqual(knowledgeForBoard(read()).map(item=>item.kind),['failure','reference','lead','decision','fact'])
  assert.deepEqual(history().map(item=>item.seq),[1,2,3,4,5,6])
  assert.equal(history()[0].text,'待验证')
  assert.throws(()=>send({kind:'decision'},{supersedes:old}),/current/)
  assert.throws(()=>send({kind:'decision',from:'b'},{supersedes:current}),/author/)
  send({kind:'decision',from:'coordinator'},{supersedes:current})
  assert.equal(view('knowledge',{task:'src'}).knowledge[0].from,'coordinator')
})

test('invalid metadata and corrections are rejected without changing the board',t=>{
  const {read,send,view} = fixture(t)
  const old = send({kind:'lead'},{task:'src'})
  const before = read()
  for (const args of [{task:'bad'},{task:'constructor'},{tags:['x'.repeat(41)]},{tags:['password=123456789']},
    {tags:Array(13).fill('a')},{artifacts:['../bad']},{supersedes:old,task:'doc'},{supersedes:999}]) {
    assert.throws(()=>send({kind:'decision'},args))
  }
  assert.throws(()=>send({kind:'question'},{supersedes:old}),/knowledge/)
  for (const args of [{after:-1},{limit:0},{limit:101},{kind:'message'},{q:' '},{tag:' '}]) {
    assert.throws(()=>view('knowledge',args))
  }
  assert.throws(()=>view('inbox',{kind:'message'}),/filtered/)
  assert.deepEqual(read(),before)
})

test('Swarm calls keep group routing, corrections, dashboard and receipts consistent',t=>{
  const store = new Store(':memory:')
  t.after(()=>store.close())
  let now = 1000
  const team = new Swarm(store,()=>now)
  const {id} = team.call('start',{workspace:tmpdir(),title:'消息',goal:'核对资料'},'main')
  const call = (name,args,actor='main') => {
    validate(name,{id,...args})
    return team.call(name,{id,...args},actor)
  }
  const add = name => {
    const {invite} = call('assign',{name,brief:'核对 ' + name})
    return call('work',{action:'join',invite},name)
  }
  add('test-1')
  add('test-2')
  const post = {task:'test-1',to:['@test-*','test-2'],text:'待验证',kind:'hypothesis'}
  const first = call('post',post,'test-1')
  assert.equal(first.unread,0)
  const correction = {...post,kind:'fact',text:'已复核',tags:['文档'],supersedes:first.seq}
  assert.throws(()=>call('post',correction,'test-1'),/evidence/)
  const second = call('post',{...correction,evidence:['第 3 页'],artifacts:['out.txt']},'test-1')
  const saved = store.get(id)
  const knowledge = call('board',{view:'knowledge',task:'test-1',tag:'文档',q:'out.txt'}).knowledge
  assert.deepEqual(knowledge.map(k=>k.seq),[second.seq])
  assert.deepEqual(team.snapshot(id,'main').knowledge,knowledge)
  assert.deepEqual(call('board',{}).pending,[{name:'test-2',count:2,through:second.seq}])
  const page = call('board',{view:'inbox',limit:1},'test-2')
  assert.equal(page.through,first.seq)
  assert.equal(page.more,true)
  now += 600000
  const result = call('work',{action:'ack',through:page.through},'test-2')
  assert.deepEqual([result.unread,result.seq],[1,second.seq])
  const current = store.get(id)
  assert.deepEqual([current.progress,current.updated],[saved.progress,saved.updated])
  assert.deepEqual(team.snapshot(id,'main',second.seq).pending,[{name:'test-2',count:1,through:second.seq}])
  assert.throws(()=>call('work',{action:'ack',through:second.seq},'outsider'),/no role/)
  call('work',{action:'submit',task:'test-1',revision:1,text:'完成',evidence:['第 3 页']},'test-1')
  const packet = add('verifier')
  assert.doesNotMatch(JSON.stringify(packet),/第 3 页|已复核|pending|unread/)
  assert.throws(()=>call('work',{action:'ack',through:second.seq},'verifier'),/Blind review/)
  call('control',{action:'stop',text:'存档'})
  assert.deepEqual(team.snapshot(id,'main').pending,[])
  assert.deepEqual(call('board',{view:'inbox'},'test-2').inbox.map(e=>e.seq),[second.seq])
})
