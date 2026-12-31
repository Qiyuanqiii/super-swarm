import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {Store} from '../plugins/swarm/lib/store.mjs'
import {Swarm} from '../plugins/swarm/lib/swarm.mjs'
import {validate} from '../plugins/swarm/lib/tools.mjs'

function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'codex-team-test-'))
  const file=join(root,'boards.sqlite')
  const db=new Store(file), other=new Store(file)
  t.after(()=>{other.close(); db.close();rmSync(root,{recursive:true,force:true})})
  let now=1800000000000
  const server=new Swarm(db,()=>now), second=new Swarm(other,()=>now)
  const params={workspace:root,title:'Timing check',goal:'Verify a small example'}
  const {id}=server.call('start',params,'main')
  function call(name,args={},thread='main',run=id) {
    const opts={id:run,...args}
    validate(name,opts)
    return (thread==='main'?server:second).call(name,opts,thread)
  }
  function invite(name) {
    const {invite}=call('assign',{name,brief:'Read fixture independently'})
    return call('work',{action:'join',invite},name)
  }
  invite('alice')
  const sample=(fields={},sender)=>call('work',{action:'capacity',remainingPct:78,
    sampledAt:now,resetsAt:Math.floor(now/1000)+600,...fields},sender)
  return {db,server,id,call,sample,invite,params,advance:ms=>{now+=ms}}
}
const inbox={view:'inbox'}, ack=through=>({action:'ack',through})
const submit={action:'submit',task:'alice',revision:1,text:'All done',evidence:['fixture passed']}
const note={to:['alice'],text:'first item'}

test('ack and next page cover each event once, including concurrent arrivals',t=>{
  const {call}=fixture(t)
  for (let n=0;n<7;n++) call('post',{...note,also:['two','three','four','five','six','seven','eight']})
  let page=call('board',{view:'status',includeInbox:true},'alice')
  assert.equal(page.inbox.length,20)
  const seen=[]
  call('post',note)
  while(page.inbox.length) {
    seen.push(...page.inbox.map(e=>e.seq))
    page=call('work',{...ack(page.through),includeInbox:true},'alice')
  }
  assert.equal(seen.length,57)
  assert.equal(new Set(seen).size,57)
  assert.equal(page.unread,0)
})

test('whole-page acknowledgements work on task, assign, post and control',t=>{
  const {call}=fixture(t)
  for (const [method,args] of [['post',note],['assign',{name:'reader',brief:'Read input'}],
        ['task',{action:'create',task:'extra',brief:'Another unit'}],['control',{action:'checkpoint',text:'Next unit'}]]) {
    call('post',{to:['coordinator'],text:'delivered'},'alice')
    const {through}=call('board',inbox)
    assert.equal(call(method,{...args,ackThrough:through}).unread,0)
  }
})

test('a changed acknowledgement invalidates status even with the same seq and round',t=>{
  const {call,advance}=fixture(t)
  call('post',note)
  const initial=call('board',{view:'status'})
  const next=()=>call('board',{view:'status',ifUnchanged:initial.tag})
  assert.equal(next().unchanged,true)
  assert.equal(call('board',{view:'status',ifUnchanged:initial.tag},'alice').unchanged,undefined)
  call('work',ack(call('board',inbox,'alice').through),'alice')
  assert.notEqual(next().tag,initial.tag)
  const normal=call('board',{view:'status'})
  advance(610000)
  const stale=call('board',{view:'status',ifUnchanged:normal.tag})
  assert.notEqual(stale.tag,normal.tag)
  assert.match(stale.attention,/progress/)
})

test('quota hint is coarse, run scoped, monotonic, private and expires exactly at 30s',t=>{
  const {call,sample,advance,server,params}=fixture(t)
  const before=call('board',{view:'status'})
  const data=sample()
  assert.equal(data.seq,before.seq)
  assert.equal(data.capacity.atLeastPct,70)
  assert.deepEqual(Object.keys(data.capacity).sort(),['atLeastPct','expiresAt','runId','sampledAt'])
  assert.throws(()=>sample({},'alice'),/coordinator/)
  assert.throws(()=>call('board',{view:'capacity'},'stranger'),/role/)
  assert.throws(()=>sample({sampledAt:data.capacity.sampledAt-1}),/order/)
  const next=server.call('start',params,'main2')
  assert.equal(call('board',{view:'capacity'},'main2',next.id).capacity,null)
  const packet=call('board',{view:'packet'},'alice')
  assert.deepEqual(packet.capacity,data.capacity)
  const read=()=>call('board',{view:'packet',ifUnchanged:packet.tag},'alice')
  advance(29999);assert.equal(read().unchanged,true)
  advance(1);assert.notEqual(read().tag,packet.tag)
  assert.equal(read().capacity,undefined)
  assert.equal(call('board',{view:'capacity'},'alice').capacity,null)
  assert.throws(()=>sample({sampledAt:data.capacity.sampledAt}),/fresh/)
})

test('critical, unknown or soon resetting results and pause invalidate the hint',t=>{
  const {call,sample,advance}=fixture(t)
  const start=sample()
  advance(10);assert.equal(sample({remainingPct:10}).capacity,null)
  advance(10);assert.equal(sample({resetsAt:start.capacity.sampledAt/1000+23}).capacity,null)
  assert.throws(()=>sample({remainingPct:101}))
  assert.throws(()=>sample({sampledAt:start.capacity.sampledAt+99}))
  assert.throws(()=>call('work',{action:'capacity',remainingPct:50}))
  sample()
  assert.equal(call('work',{action:'capacity'}).capacity,null)
  sample()
  call('control',{action:'pause',text:'temporary hold'})
  call('control',{action:'resume',text:'continue'})
  assert.equal(call('board',{view:'capacity'}).capacity,null)
})

test('no private inbox, task evidence or quota to a blind reviewer',t=>{
  const {call,sample,invite}=fixture(t)
  sample();call('work',submit,'alice')
  const v=invite('verifier')
  assert.equal(v.coordination,undefined)
  assert.equal(v.capacity,undefined)
  assert.throws(()=>call('board',{view:'packet',includeInbox:true},'verifier'),/neutral/)
  assert.throws(()=>call('board',{view:'capacity'},'verifier'),/Blind/)
  const packet=call('board',{view:'packet'},'verifier')
  assert.doesNotMatch(JSON.stringify(packet),/fixture passed|All done|atLeastPct|capacity/)
  const review={action:'review',task:'alice',revision:1,verdict:'pass',text:'OK',evidence:['independent check']}
  assert.throws(()=>call('work',{...review,includeInbox:true},'verifier'),/neutral/)
  assert.equal(call('board',{view:'packet',ifUnchanged:packet.tag},'verifier').unchanged,true)
  call('work',review,'verifier')
  assert.equal(call('control',{action:'finish',text:'done'}).state,'finished')
  assert.equal(call('board',{view:'capacity'}).capacity,null)
})

test('pre-upgrade boards and existing callers keep original semantics',t=>{
  const {db,call,id,sample}=fixture(t)
  const b=db.get(id)
  delete b.coordination
  db.save(b,[])
  assert.throws(()=>sample(),/original workflow/)
  assert.throws(()=>call('post',{...note,also:['extra']}),/original workflow/)
  assert.throws(()=>call('board',{view:'packet',includeInbox:true},'alice'),/original workflow/)
  call('post',note)
  const page=call('board',inbox,'alice')
  assert.equal(page.inbox.length,1)
  assert.equal(call('board',{view:'status'}).tag,undefined)
  assert.equal(call('work',ack(page.through),'alice').unread,0)
  assert.equal(db.get(id).coordination,undefined)
})

test('Windows sub-millisecond rounding is clamped and cannot extend quota TTL',t=>{
  const {call,sample,advance}=fixture(t)
  const now=1800000000000
  assert.throws(()=>sample({sampledAt:now+3}),/fresh/)
  const first=sample({sampledAt:now+2}).capacity
  assert.equal(first.sampledAt,now)
  assert.equal(first.expiresAt,now+30000)
  advance(29999)
  assert.equal(call('board',{view:'capacity'}).capacity.atLeastPct,70)
  advance(1)
  assert.equal(call('board',{view:'capacity'}).capacity,null)
  assert.throws(()=>sample({sampledAt:now}),/fresh/)
})

test('a coordinator taking over a board cannot reuse a previous sample or acknowledge as its predecessor',t=>{
  const {call,sample,params}=fixture(t)
  const previous=sample().capacity
  const resume={action:'resume',takeover:true,workspace:params.workspace,text:'Resume in another thread'}
  assert.throws(()=>call('control',{...resume,ackThrough:1},'replacement'),/separate/)
  assert.deepEqual(call('board',{view:'capacity'}).capacity,previous)
  const result=call('control',resume,'replacement')
  assert.equal(result.state,'running')
  assert.equal(call('board',{view:'capacity'},'replacement').capacity,null)
  assert.throws(()=>call('board',{view:'capacity'}),/no role/)
})
