import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync, rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Worker} from 'node:worker_threads'
import {Store} from '../plugins/swarm/lib/store.mjs'
import {Swarm} from '../plugins/swarm/lib/swarm.mjs'
import {validate} from '../plugins/swarm/lib/tools.mjs'

function setup(t, disk=false) {
  const dir = mkdtempSync(join(tmpdir(),'swarm-tasks-'))
  const db = disk ? join(dir,'tasks.sqlite') : ':memory:'
  const store = new Store(db)
  t.after(() => {store.close();rmSync(dir,{recursive:true,force:true})})
  const team = new Swarm(store)
  const start = {workspace:dir,title:'核对网页',goal:'检查三项计算',slots:3}
  const {id,plan} = team.call('start',start,'coordinator')
  const call = (tool, args={}, sender='coordinator') => {
    validate(tool,{id,...args})
    return team.call(tool,{id,...args},sender)
  }
  const board = (view='brief',who) => call('board',{view},who)
  const packet = who => board('packet',who)
  const work = (sender,action,args={}) => call('work',{action,...args},sender)
  const add = (name,args={}) => {
    const {invite} = call('assign',{name,brief:'Role ' + name,...args})
    return work(name,'join',{invite})
  }
  const task = (task,args={}) => call('task',{action:'create',task,brief:'Check ' + task,...args}).task
  const edit = (action,task,args={}) => call('task',{action,task,text:'Change scope',...args})
  const submit = (name,args={}) => work(name,'submit',{text:'worker result',evidence:['worker observation'],...args})
  const review = (args={}) => work('verifier','review',{text:'Checked',verdict:'pass',evidence:['independent result'],...args})
  const finish = () => call('control',{action:'finish',text:'All checked'})
  return {store,db,team,id,plan,start,call,board,packet,work,add,task,edit,submit,review,finish}
}

test('idle members can claim work, submit, receive new tasks and choose among open assignments',t=>{
  const {id,plan,team,call,board,packet,add,task,work,submit}=setup(t)
  assert.deepEqual(board().plan,plan)
  assert.equal(plan.profile,'frontend')
  assert.throws(()=>add('unscoped',{memberOnly:true,files:['src']}),/memberOnly/)
  const a=add('ui',{memberOnly:true})
  assert.equal(a.you.state,'idle')
  assert.equal(a.you.label,'前端工程师')
  add('api',{memberOnly:true})
  task('page',{files:['src/page']})
  task('route',{needs:['page']})
  assert.deepEqual(packet('ui').ready,['page'])
  assert.throws(()=>call('task',{task:'x',action:'create',brief:'X'},'ui'),/coordinator/)
  assert.throws(()=>work('ui','claim',{task:'route'}),/ready/)
  const {task:first}=work('ui','claim')
  assert.equal(first.assignee,'ui')
  assert.throws(()=>work('api','claim',{task:'page'}),/ready/)
  assert.throws(()=>work('api','progress',{task:'page',revision:first.revision,text:'Other'}),/owner/)
  assert.throws(()=>submit('ui',{task:'page'}),/revision/)
  const result=submit('ui',{task:'page',revision:first.revision})
  assert.deepEqual(result.released,['route'])
  assert.equal(board().members[0].state,'submitted')
  const next=work('ui','claim',{task:'route'}).task
  assert.equal(board().members[0].state,'working')
  assert.deepEqual(packet('ui').you.files,[])
  assert.equal(packet('ui').you.summary,undefined)
  task('copy',{assignee:'ui'})
  assert.throws(()=>submit('ui'),/Specify a task/)
  submit('ui',{task:next.id,revision:next.revision})
  submit('ui',{task:'copy',revision:1})
  assert.equal(board().members[0].state,'submitted')
  task('last',{assignee:'ui'})
  assert.equal(board().members[0].state,'working')
  submit('ui',{task:'last',revision:1})
  const data=team.snapshot(id,'coordinator')
  assert.equal(data.submitted,4)
  assert.equal(data.total,4)
  assert.equal(data.reviewed,0)
  assert.deepEqual(data.tasks,board('tasks').tasks)
  assert.ok(!/swi_|"thread"|"owner"|"participants"|invitation/.test(JSON.stringify(data)))
})

test('parallel connections can claim one available task exactly once',async t=>{
  const {db,id,board,add,task}=setup(t,true)
  add('red',{memberOnly:true})
  add('blue',{memberOnly:true})
  task('shared')
  const source=`
    const {workerData:d,parentPort:port}=require('node:worker_threads')
    Promise.all([import(d.store),import(d.team)]).then(([{Store},{Swarm}])=>{
      const db=new Store(d.db)
      const swarm=new Swarm(db)
      port.once('message',()=>{
        try {
          const result=swarm.call('work',{id:d.id,action:'claim',task:'shared'},d.name)
          port.postMessage({claimed:result.task.assignee})
        } catch (err) {port.postMessage({error:err.message})}
        finally {db.close()}
      })
      port.postMessage('ready')
    })
  `
  const pair=['red','blue'].map(name=>new Worker(source,{eval:true,workerData:{db,id,name,
    store:new URL('../plugins/swarm/lib/store.mjs',import.meta.url).href,
    team:new URL('../plugins/swarm/lib/swarm.mjs',import.meta.url).href}}))
  try {
    await Promise.all(pair.map(w=>once(w,'message')))
    const outputs=Promise.all(pair.map(w=>once(w,'message')))
    pair.forEach(w=>w.postMessage('claim'))
    const results=(await outputs).flat()
    assert.equal(results.filter(r=>r.claimed).length,1)
    assert.match(results.find(r=>r.error).error,/ready/)
    assert.equal(board().tasks[0].assignee,results.find(r=>r.claimed).claimed)
    assert.equal(board('feed').posts.filter(p=>p.kind==='claim').length,1)
  } finally {await Promise.all(pair.map(w=>w.terminate()))}
})

test('reassignment revokes old write claims and stale work, including a round trip to the same worker',t=>{
  const {add,task,edit,packet,work,submit,board}=setup(t)
  add('one',{memberOnly:true})
  add('two',{memberOnly:true})
  const first=task('area',{assignee:'one',files:['src']})
  task('child',{assignee:'two',needs:['area']})
  assert.deepEqual(packet('one').you.files,['src'])
  assert.throws(()=>work('two','claim',{task:'area'}),/ready/)
  const reset=edit('reassign','area')
  assert.deepEqual(reset.affected,['area','child'])
  assert.deepEqual(packet('one').you.files,[])
  const claimed=work('two','claim',{task:'area'}).task
  assert.throws(()=>submit('one',{task:'area',revision:first.revision}),/owner/)
  assert.throws(()=>submit('two',{task:'area',revision:first.revision}),/revision/)
  edit('reassign','area',{assignee:'one'})
  assert.throws(()=>submit('two',{task:'area',revision:claimed.revision}),/owner/)
  assert.throws(()=>submit('one',{task:'area',revision:first.revision}),/revision/)
  assert.throws(()=>submit('one'),/revision/)
  const current=packet('one').tasks[0]
  submit('one',{task:'area',revision:current.revision})
  assert.equal(board().members[1].state,'working')
  assert.throws(()=>submit('two',{task:'child',revision:1}),/revision/)
  submit('two',{task:'child',revision:packet('two').tasks[0].revision})
})

test('a late result for the previous task cannot be routed to the only remaining task',t=>{
  const {store,id,add,task,submit,work}=setup(t)
  add('worker')
  submit('worker',{task:'worker',revision:1,artifacts:['first.txt']})
  task('next',{assignee:'worker'})
  const before=store.get(id)
  for (const ref of [{},{revision:1},{task:'next'},{task:'worker',revision:1}]) {
    for (const action of ['progress','block','submit']) {
      assert.throws(()=>work('worker',action,{...ref,text:'Late',evidence:['Old check'],artifacts:['late.txt']}),
        ref.task==='worker' ? /already recorded/ : /revision/)
    }
  }
  assert.deepEqual(store.get(id),before)
  assert.deepEqual(store.history(id,before.seq,100),[])
  submit('worker',{task:'next',revision:1})
})

test('default assignments require a current task and revision even after worker-level reopen',t=>{
  const {add,call,board,work,submit,edit}=setup(t)
  add('ui')
  assert.throws(()=>submit('ui',{task:'ui'}),/revision/)
  submit('ui',{task:'ui',revision:1})
  edit('reopen','ui')
  const before=board().seq
  for (const ref of [{},{task:'ui'},{task:'ui',revision:1},{revision:1},{revision:2}]) {
    assert.throws(()=>work('ui','progress',{...ref,text:'Outdated progress'}),/revision/)
    assert.throws(()=>work('ui','block',{...ref,text:'Outdated blocker'}),/revision/)
    assert.throws(()=>submit('ui',ref),/revision/)
  }
  assert.equal(board().seq,before)
  work('ui','progress',{task:'ui',revision:2,text:'Current progress'})
  submit('ui',{task:'ui',revision:2})
  call('control',{action:'reopen',name:'ui',text:'Worker follow-up'})
  assert.throws(()=>submit('ui'),/revision/)
  work('ui','progress',{task:'ui',revision:3,text:'Fresh progress'})
  submit('ui',{task:'ui',revision:3})
  assert.equal(board().submitted,1)
  assert.equal(board().tasks[0].revision,3)
})

test('incremental review stays blind, accepts an unchanged revision and rejects stale batches',t=>{
  const {id,team,call,board,packet,add,task,work,submit,review,finish}=setup(t)
  add('analysis')
  task('owner-work',{assignee:'coordinator'})
  call('post',{kind:'fact',text:'hidden opinion',evidence:['private observation']})
  submit('analysis',{task:'analysis',revision:1,artifacts:['measurements.csv']})
  const v=add('verifier')
  assert.equal(v.allSubmitted,false)
  assert.equal(v.assignments.length,1)
  assert.equal(v.assignments[0].name,'analysis')
  assert.deepEqual(v.assignments[0].artifacts,['measurements.csv'])
  assert.doesNotMatch(JSON.stringify(v),/worker result|worker observation|hidden opinion|private observation/)
  assert.throws(()=>review({round:v.round}),/incomplete/)
  assert.throws(()=>review({task:'analysis'}),/Stale/)
  assert.throws(()=>review({task:'analysis',revision:1,verdict:'changes',fix:['owner-work']}),/task IDs/)
  work('verifier','block',{text:'Waiting for the original artifact'})
  submit('coordinator',{task:'owner-work',revision:1})
  assert.match(board().attention,/Blocked: verifier/)
  work('verifier','progress',{text:'Found the original artifact'})
  assert.throws(()=>review({task:'analysis',revision:1,round:v.round}),/Stale/)
  review({task:'analysis',revision:1})
  assert.equal(board().reviewed,1)
  assert.equal(board().verified,false)
  assert.throws(()=>finish(),/independent/)
  for(const view of ['live','brief','feed','tasks','knowledge','inbox','status']) assert.throws(()=>board(view,'verifier'),/Blind/)
  assert.throws(()=>team.snapshot(id,'verifier'),/Blind/)
  assert.throws(()=>work('verifier','ack',{through:1}),/Blind/)
  assert.throws(()=>call('post',{text:'new',supersedes:1},'verifier'),/Blind/)
  assert.throws(()=>call('post',{to:['verifier'],text:'opinion'}),/neutral/)
  const last=packet('verifier')
  assert.deepEqual(last.assignments.map(t=>t.id),['owner-work'])
  assert.doesNotMatch(JSON.stringify(last),/worker result|worker observation|independent result/)
  review({round:last.round})
  assert.equal(board('knowledge','verifier').knowledge.length,1)
  finish()
})

test('compact status provides actionable IDs without briefs, checkpoints or review material',t=>{
  const {id,team,call,add,task,work,submit,board}=setup(t)
  add('backend',{brief:'Sensitive outline'})
  add('ui')
  call('assign',{name:'later',memberOnly:true,brief:'Unstarted role'})
  call('control',{action:'checkpoint',text:'Do not repeat this checkpoint'})
  task('todo')
  task('pending',{needs:['todo']})
  work('ui','block',{task:'ui',revision:1,text:'Waiting on a private check'})
  submit('backend',{task:'backend',revision:1})
  const status=board('status')
  assert.deepEqual(status.ready,['todo'])
  assert.deepEqual(status.reviewable,['backend'])
  assert.deepEqual(status.blocked,['ui'])
  assert.deepEqual(status.invited,['later'])
  assert.equal(status.counts.waiting,1)
  assert.equal(status.submitted,1)
  assert.equal(status.total,4)
  assert.equal(status.reviewed,0)
  assert.ok(status.unread>0)
  assert.deepEqual(board('status','ui').ready,['todo'])
  assert.equal(team.snapshot(id,'ui').you,'ui')
  assert.doesNotMatch(JSON.stringify(status),/Sensitive|private|Do not repeat|worker result|worker observation|Unstarted role/)
  for (const key of ['goal','plan','tasks','members','checkpoint','evidence','posts']) assert.ok(!(key in status))
})

test('peer delivery uses the request type regardless of whether the recipient is idle or working',t=>{
  const {call,add,task,board,work,submit}=setup(t)
  add('sender')
  add('peer',{memberOnly:true})
  const send=(kind,to=['peer'])=>call('post',{kind,to,text:'One update',...(kind==='fact'?{evidence:['Table 1']}:{})},'sender')
  for(const state of ['idle','working','submitted']) {
    assert.equal(board().members.find(m=>m.name==='peer').state,state)
    for(const kind of ['message','fact','hypothesis','decision','lead','reference','failure','question','handoff']) {
      const reply=send(kind,['peer','@peer'])
      const via=['question','handoff'].includes(kind)?'followup_task':'send_message'
      assert.deepEqual(reply.routes,[{recipient:'peer',via,through:reply.seq}])
      assert.doesNotMatch(reply.delivery,/check.*(idle|running)|wake idle/i)
    }
    assert.equal(send('question',['workers']).routes,undefined)
    assert.equal(send('handoff',['all']).routes,undefined)
    assert.equal(send('question',['coordinator']).routes[0].via,'send_message')
    assert.equal(board('status').pending.some(r=>r.relayThrough),false)
    const inbox=board('inbox','peer')
    work('peer','ack',{through:inbox.through})
    if(state==='idle')task('docs',{assignee:'peer'})
    if(state==='working')submit('peer',{task:'docs',revision:1})
  }
})

test('a reassignment wakes the new owner only and a pending dependency waits for release',t=>{
  const {add,call,task,edit,submit}=setup(t)
  for (const name of ['prior','next'])add(name,{memberOnly:true})
  task('job',{assignee:'prior'})
  const moved=edit('reassign','job',{assignee:'next'})
  assert.deepEqual(moved.routes.map(r=>[r.recipient,r.via]),[['prior','send_message'],['next','followup_task']])
  const waiting=call('task',{action:'create',task:'dependent',brief:'Check results',assignee:'prior',needs:['job']})
  assert.deepEqual(waiting.routes.map(r=>[r.recipient,r.via]),[['prior','send_message']])
  const ready=submit('next',{task:'job',revision:moved.task.revision})
  assert.equal(ready.routes.find(r=>r.recipient==='prior').via,'followup_task')
  assert.equal(ready.routes.some(r=>r.via==='coordinator'),false)
})

test('hosts without sibling tools request coordinator relay until the recipient acknowledges',t=>{
  const {id,team,store,call,work,packet,add,board}=setup(t)
  const {invite}=call('assign',{name:'sender',brief:'Compare inputs'})
  assert.throws(()=>work('sender','join',{invite,peerTools:'false'}),/peerTools/)
  const joined=work('sender','join',{invite,peerTools:false})
  assert.equal(joined.you.name,'sender')
  add('reader')
  const members=store.get(id).members
  assert.equal(members[0].peerTools,false)
  assert.ok(!Object.hasOwn(members[1],'peerTools'))
  const info=call('post',{kind:'message',to:['reader'],text:'Synced notes.'},'sender')
  assert.equal(info.routes,undefined)
  assert.equal(board('status').pending.find(p=>p.name==='reader').relayThrough,undefined)
  const escalation=call('post',{kind:'question',to:['coordinator'],text:'Scope?'},'sender')
  assert.equal(escalation.routes,undefined)
  assert.equal(board('inbox').inbox.at(-1).seq,escalation.seq)
  const question=call('post',{kind:'question',to:['reader'],text:'Which document?'},'sender')
  assert.equal(question.routes[0].via,'coordinator')
  assert.equal(question.routes[0].recipient,'reader')
  const pending=()=>board('status').pending.find(p=>p.name==='reader')
  assert.equal(pending().relayThrough,question.seq)
  const inbox=board('inbox','reader')
  assert.equal(inbox.through,question.seq)
  assert.equal(pending().relayThrough,question.seq)
  work('reader','ack',{through:inbox.through})
  assert.equal(pending(),undefined)
  const direct=call('post',{kind:'handoff',to:['sender'],text:'Use the signed copy.'},'reader')
  assert.equal(direct.routes[0].via,'followup_task')
  assert.equal(board('status').pending[0].relayThrough,undefined)
  for (const result of [joined,packet('sender'),board(),board('feed'),team.snapshot(id,'coordinator')]) {
    assert.doesNotMatch(JSON.stringify(result),/peerTools/)
  }
})

test('coordinator relay covers released dependencies and changes from a blind verifier',t=>{
  const {call,work,task,submit,review,board}=setup(t)
  const joinMember = (name,peerTools) => {
    const {invite}=call('assign',{name,brief:'Role ' + name,memberOnly:name==='dependent'})
    return work(name,'join',{invite,peerTools})
  }
  joinMember('source',false)
  joinMember('dependent',true)
  task('followup',{assignee:'dependent',needs:['source']})
  const release=submit('source',{task:'source',revision:1})
  assert.equal(release.routes.find(r=>r.recipient==='dependent').via,'coordinator')
  assert.equal(board('status').pending.find(r=>r.name==='dependent').relayThrough,release.seq)
  work('dependent','ack',{through:release.seq})
  const verifier=joinMember('verifier',false)
  assert.doesNotMatch(JSON.stringify(verifier),/peerTools|relayThrough|worker result/)
  const changes=review({task:'source',revision:1,verdict:'changes'})
  assert.deepEqual(changes.reopened,['source','followup'])
  assert.ok(changes.routes.every(r=>r.via==='coordinator'))
  const pending=board('status').pending
  assert.deepEqual(pending.map(r=>r.name),['source','dependent'])
  assert.ok(pending.every(r=>r.relayThrough===changes.seq))
  for (const r of pending) work(r.name,'ack',{through:changes.seq})
  assert.deepEqual(board('status').pending,[])
})

test('coordinator-only work requires independent review and may be returned to its owner',t=>{
  const {id,call,add,task,packet,board,submit,review,finish}=setup(t)
  const t1=task('merged',{assignee:'coordinator',files:['bundle']})
  assert.throws(()=>call('assign',{name:'worker',brief:'Spread',files:['bundle/part']}),/overlaps/)
  assert.throws(()=>task('support',{assignee:'verifier'}),/existing worker/)
  assert.throws(()=>task('future',{needs:['future']}),/earlier/)
  assert.throws(()=>task('future',{needs:['unknown']}),/earlier/)
  assert.throws(()=>finish(),/independent/)
  submit('coordinator',{task:t1.id,revision:t1.revision})
  assert.throws(()=>call('work',{id,action:'review',task:'merged',revision:1,verdict:'pass',text:'Done',evidence:['I checked']}),/independent/)
  assert.throws(()=>finish(),/independent/)
  const v=add('verifier')
  assert.equal(v.assignments[0].name,'coordinator')
  const changed=review({task:'merged',revision:1,verdict:'changes'})
  assert.deepEqual(changed.notify,['coordinator'])
  assert.deepEqual(changed.reopened,['merged'])
  assert.equal(packet('coordinator').tasks[0].state,'working')
  assert.throws(()=>submit('coordinator',{task:'merged'}),/revision/)
  assert.throws(()=>submit('coordinator',{task:'merged',revision:1}),/revision/)
  submit('coordinator',{task:'merged',revision:2})
  assert.throws(()=>review({task:'merged',revision:1}),/Stale/)
  review({task:'merged',revision:2})
  assert.equal(board().verified,true)
  assert.equal(finish().state,'finished')
})

test('reopening invalidates dependent passes transitively while keeping unrelated approvals',t=>{
  const {add,task,edit,work,submit,review,finish,board,packet}=setup(t)
  for (const id of ['a','b','c','d']) add(id,{memberOnly:true})
  task('base',{assignee:'a'})
  task('middle',{assignee:'b',needs:['base']})
  task('top',{assignee:'c',needs:['middle']})
  task('separate',{assignee:'d'})
  submit('a',{task:'base',revision:1})
  submit('b',{task:'middle',revision:1})
  submit('c',{task:'top',revision:1})
  submit('d',{task:'separate',revision:1})
  const v=add('verifier')
  review({round:v.round})
  assert.equal(board().reviewed,4)
  const invalidated=edit('reopen','base')
  assert.deepEqual(invalidated.affected,['base','middle','top'])
  assert.deepEqual(invalidated.notify,['a','b','c'])
  assert.equal(board().reviewed,1)
  assert.equal(board().submitted,1)
  assert.equal(board().verified,false)
  assert.throws(()=>finish(),/independent/)
  assert.throws(()=>work('c','progress',{task:'top',revision:2,text:'Checking'}),/dependencies/)
  assert.throws(()=>edit('retire','base'),/dependent/)
  assert.equal(packet('verifier').assignments.length,0)
  assert.equal(packet('b').tasks[0].evidence,undefined)
  assert.deepEqual(submit('a',{task:'base',revision:2}).released,['middle'])
  assert.throws(()=>review({task:'base',revision:1}),/Stale/)
  review({task:'base',revision:2})
  assert.equal(board().reviewed,2)
  submit('b',{task:'middle',revision:2})
  submit('c',{task:'top',revision:2})
  const result=review({task:'middle',revision:2,verdict:'changes'})
  assert.deepEqual(result.reopened,['middle','top'])
  assert.deepEqual(result.notify,['coordinator','b','c'])
  assert.equal(board().reviewed,2)
  submit('b',{task:'middle',revision:3})
  submit('c',{task:'top',revision:3})
  const packet2=packet('verifier')
  assert.deepEqual(packet2.assignments.map(t=>t.id),['middle','top'])
  review({round:packet2.round})
  assert.equal(board().reviewed,4)
  finish()
})

test('scope cancellation is disclosed neutrally and cannot turn a requested change into approval',t=>{
  const {call,add,task,edit,submit,review,finish,board,packet}=setup(t)
  add('calculation')
  task('extra',{assignee:'coordinator'})
  submit('calculation',{task:'calculation',revision:1})
  submit('coordinator',{task:'extra',revision:1})
  add('verifier')
  review({task:'calculation',revision:1})
  review({task:'extra',revision:1,verdict:'changes'})
  assert.throws(()=>call('task',{action:'retire',task:'extra'}),/reason/)
  edit('retire','extra')
  assert.throws(()=>finish(),/independent/)
  assert.equal(board().total,1)
  assert.equal(board().reviewed,0)
  const fresh=packet('verifier')
  assert.deepEqual(fresh.cancelled.map(t=>t.id),['extra'])
  assert.doesNotMatch(JSON.stringify(fresh),/Change scope|worker observation|independent result/)
  assert.throws(()=>review({task:'calculation',revision:1}),/Stale/)
  review({round:fresh.round})
  assert.equal(board().verified,true)
  call('control',{action:'retire',name:'calculation',text:'Remove final item'})
  assert.equal(board().total,0)
  assert.throws(()=>finish(),/independent/)
})

for (const action of ['replace','reopen']) test(action+' notifies downstream owners and clears old results without exposing the invite',t=>{
  const {id,team,add,call,work,packet,task,submit,review,board,edit}=setup(t)
  for (const name of ['builder','tester','publisher','other']) add(name,{memberOnly:true})
  task('core',{assignee:'builder'})
  task('joint',{assignee:'tester',needs:['core']})
  task('release',{assignee:'publisher',needs:['joint']})
  task('archive',{assignee:'coordinator',needs:['release']})
  task('queued',{needs:['joint']})
  submit('builder',{task:'core',revision:1})
  submit('tester',{task:'joint',revision:1,text:'Done joint',artifacts:['out/joint']})
  add('verifier')
  review({task:'core',revision:1})
  review({task:'joint',revision:1})
  for (const name of ['builder','tester','publisher','other']) {
    const inbox=board('inbox',name)
    work(name,'ack',{through:inbox.through})
  }
  const result=action==='replace'
    ? call('assign',{name:'builder',brief:'Replace builder',replace:true,memberOnly:true})
    : edit('reopen','core')
  assert.deepEqual(result.affected,['core','joint','release','archive','queued'])
  assert.deepEqual(result.notify,['builder','tester','publisher','coordinator'])
  const recipients=action==='replace' ? ['tester','publisher'] : ['builder','tester','publisher']
  assert.deepEqual(result.routes,recipients.map(recipient=>({recipient,via:'followup_task',through:result.seq})))
  assert.equal(board().reviewed,0)
  assert.equal(board('inbox','other').unread,0)
  for (const name of ['tester','publisher']) {
    const {inbox,unread}=board('inbox',name)
    assert.equal(unread,1)
    assert.equal(inbox[0].kind,action)
    assert.deepEqual(inbox[0].to,result.notify)
    assert.equal(inbox[0].seq,result.seq)
    assert.equal(packet(name).you.state,'waiting')
    assert.equal(packet(name).tasks[0].revision,2)
    assert.doesNotMatch(JSON.stringify(packet(name)),/Done joint|worker observation|out\/joint/)
    work(name,'ack',{through:result.seq})
  }
  assert.throws(()=>board('inbox','verifier'),/Blind/)
  assert.deepEqual(packet('verifier').assignments,[])
  assert.doesNotMatch(JSON.stringify([result.routes,packet('verifier'),team.snapshot(id,'coordinator')]),/swi_|invitation/)
  if (action==='replace') {
    assert.throws(()=>packet('builder'),/no role/)
    work('replacement','join',{invite:result.invite})
    assert.deepEqual(board('inbox','replacement').inbox[0].affected,result.affected)
  }
})

test('queued scope is reserved across boards, replacement reopens all work and revokes the previous thread',t=>{
  const {team,start,call,add,task,edit,packet,submit,work}=setup(t)
  add('qa',{memberOnly:true})
  task('folder',{files:['src']})
  const {id}=team.call('start',start,'second')
  const competing=()=>team.call('task',{id,action:'create',task:'other',brief:'Other',files:['src/item']},'second')
  assert.throws(competing,/another open board/)
  edit('retire','folder')
  competing()
  task('check-a',{assignee:'qa'})
  task('check-b',{assignee:'qa',needs:['check-a']})
  submit('qa',{task:'check-a',revision:1})
  submit('qa',{task:'check-b',revision:1})
  const {invite}=call('assign',{name:'qa',brief:'Replace QA',replace:true,memberOnly:true})
  assert.throws(()=>packet('qa'),/no role/)
  const replacement=work('new-qa','join',{invite})
  assert.deepEqual(replacement.tasks.map(t=>t.state),['working','waiting'])
  assert.throws(()=>submit('new-qa',{task:'check-a',revision:1}),/revision/)
  submit('new-qa',{task:'check-a',revision:2})
  submit('new-qa',{task:'check-b',revision:2})
})

test('replacing the reviewer preserves pending work and has no worker notification or public invite',t=>{
  const {call,add,submit,board,work,packet}=setup(t)
  add('api')
  submit('api',{task:'api',revision:1})
  const initial=add('verifier')
  const swap=call('assign',{name:'verifier',brief:'Independent recheck',replace:true})
  assert.deepEqual(swap.affected,[])
  assert.deepEqual(swap.notify,['verifier'])
  assert.equal(swap.routes,undefined)
  assert.equal(board('inbox','api').unread,0)
  assert.throws(()=>packet('verifier'),/no role/)
  const fresh=work('new-verifier','join',{invite:swap.invite})
  assert.deepEqual(fresh.assignments,initial.assignments)
  assert.doesNotMatch(JSON.stringify(fresh),/worker result|worker observation|swi_|invitation/)
  assert.throws(()=>board('feed','new-verifier'),/Blind/)
})

test('old boards project worker assignments and labels read-only, then migrate on the next write',t=>{
  const {store,id,team,board,add,submit,review,finish}=setup(t)
  add('frontend',{files:['ui']})
  submit('frontend',{task:'frontend',revision:1,artifacts:['ui/result']})
  const legacy = passed => store.transaction(true,()=>{
    const b=store.get(id)
    for (const m of b.members) {
      const task=b.tasks.find(t=>t.id===m.name)
      if(task) Object.assign(m,{summary:task.summary,artifacts:task.artifacts,evidence:task.evidence,state:'submitted'})
      delete m.label
      delete m.specialty
    }
    delete b.tasks
    delete b.plan
    if (passed) b.passed=b.round
    store.save(b,[])
  })
  legacy(false)
  assert.equal(board().members[0].label,'前端工程师')
  assert.ok(!Object.hasOwn(board(),'plan'))
  assert.deepEqual(board().tasks[0].artifacts,['ui/result'])
  assert.equal(store.get(id).tasks,undefined)
  const v=add('verifier')
  assert.equal(store.get(id).tasks.length,1)
  assert.equal(store.get(id).plan,undefined)
  assert.doesNotMatch(JSON.stringify(v),/worker observation|worker result/)
  review({round:v.round})
  finish()
  legacy(true)
  const old=team.snapshot(id,'coordinator')
  assert.equal(old.verified,true)
  assert.ok(!Object.hasOwn(old,'plan'))
  assert.equal(old.reviewed,1)
  assert.equal(old.members[0].label,'前端工程师')
  assert.equal(old.members[1].label,'复核员')
  assert.equal(old.tasks[0].state,'passed')
  assert.equal(store.get(id).tasks,undefined)
})

// Simulate the 1.x storage contract without installing or importing an old release.
function legacyRun(t) {
  const run=setup(t)
  const {store,id}=run
  const write=change=>store.transaction(true,()=>{
    const b=store.get(id), entries=[]
    change(b,(kind,from,...to)=>entries.push({kind,from,to,seq:++b.seq}))
    store.save(b,entries)
  })
  write(b=>{delete b.tasks;delete b.plan})
  return {...run,write}
}

test('only projected 1.x assignments allow unnamed updates after corrections',t=>{
  const {add,work,submit,review,store,id}=legacyRun(t)
  add('worker')
  submit('worker')
  review({round:add('verifier').round,verdict:'changes',fix:['worker']})
  const before=store.get(id)
  assert.equal(before.tasks[0].revision,2)
  assert.throws(()=>submit('worker',{revision:1}),/revision/)
  assert.throws(()=>submit('worker',{task:'worker'}),/revision/)
  assert.deepEqual(store.get(id),before)
  work('worker','block',{text:'Need source'})
  work('worker','progress',{text:'Found source'})
  submit('worker',{artifacts:['updated.txt']})
  assert.deepEqual(store.get(id).members[0].artifacts,['updated.txt'])
})

test('mixed clients exchange submissions, retain unchanged passes and reject superseded revisions',t=>{
  const {store,id,team,write,board,packet,add,submit,review,finish,task}=legacyRun(t)
  add('new',{files:['new.md']})
  submit('new',{artifacts:['new.md']})
  const first=store.get(id).members[0]
  assert.deepEqual([first.state,first.summary,first.evidence,first.artifacts],
    ['submitted','worker result',['worker observation'],['new.md']])

  write((b,log)=>{
    b.members.push({name:'old',role:'worker',brief:'Check the second file',files:['old.md'],needs:[],
      state:'submitted',thread:'old-client',updated:b.updated,summary:'Old result',evidence:['Old check'],artifacts:['old.md']})
    b.round+=2
    log('assign','coordinator','old')
    log('join','old','coordinator')
    log('submit','old','coordinator')
  })
  assert.equal(board().submitted,2)
  assert.deepEqual(team.snapshot(id,'coordinator').tasks.map(t=>t.artifacts),[['new.md'],['old.md']])
  assert.equal(store.get(id).tasks.length,1)
  assert.throws(()=>task('collision',{files:['old.md']}),/overlaps/)
  const v=add('verifier')
  assert.deepEqual(v.assignments.map(t=>t.artifacts),[['new.md'],['old.md']])
  assert.doesNotMatch(JSON.stringify(v),/worker observation|Old result|Old check|old-client/)
  review({task:'old',revision:1})

  // The 1.x reviewer requests changes and the worker resubmits identical data
  // before any 2.x client reads it. Timestamps alone cannot detect this.
  write((b,log)=>{
    b.round+=2
    log('changes','verifier','coordinator','new')
    log('submit','new','coordinator','verifier')
  })
  assert.equal(board().reviewed,1)
  assert.deepEqual(packet('verifier').assignments.map(t=>[t.id,t.revision]),[['new',2]])
  assert.throws(()=>review({task:'new',revision:1}),/Stale/)
  review({task:'new',revision:2,verdict:'changes'})
  const returned=store.get(id).members[0]
  assert.equal(returned.state,'working')
  assert.equal(returned.artifacts,undefined)
  assert.equal(returned.evidence,undefined)
  submit('new',{revision:3,artifacts:['updated.md']})
  assert.deepEqual(store.get(id).members[0].artifacts,['updated.md'])
  review({round:packet('verifier').round})
  assert.equal(finish().state,'finished')
})

test('a legacy retirement invalidates a review of a just-resubmitted task',t=>{
  const {write,add,submit,review,packet}=legacyRun(t)
  for (const name of ['a','b']) {
    add(name)
    submit(name)
  }
  const v=add('verifier')
  review({round:v.round,verdict:'changes',fix:['a']})
  write((b,log)=>{
    Object.assign(b.members[0],{state:'submitted',summary:'Updated',evidence:['Checked'],artifacts:['a.md']})
    b.round++
    log('submit','a','coordinator','verifier')
  })
  const before=packet('verifier').assignments
  assert.deepEqual(before.map(t=>[t.id,t.revision]),[['a',2],['b',1]])
  write((b,log)=>{
    b.members[1].state='retired'
    b.round++
    log('retire','coordinator','b')
  })
  assert.throws(()=>review({task:'a',revision:before[0].revision}),/Stale/)
  const fresh=packet('verifier')
  assert.deepEqual(fresh.cancelled.map(t=>t.id),['b'])
  assert.equal(review({task:'a',revision:fresh.assignments[0].revision}).verified,true)
})

test('legacy retirement after a pass and a later reopen invalidate distinct review packets',t=>{
  const {write,add,submit,review,packet}=legacyRun(t)
  for (const name of ['a','b']) {
    add(name)
    submit(name,{artifacts:[name+'.txt']})
  }
  review({round:add('verifier').round})
  write((b,log)=>{
    b.members[1].state='retired'
    b.round++
    b.passed=null
    log('retire','coordinator','b')
  })
  const [before]=packet('verifier').assignments
  assert.deepEqual(before.artifacts,['a.txt'])
  write((b,log)=>log('message','coordinator','all'))
  assert.deepEqual(packet('verifier').assignments,[before])
  write((b,log)=>{
    b.members[0].artifacts=['changed-a.txt']
    b.round+=2
    log('reopen','coordinator','a')
    log('submit','a','coordinator','verifier')
  })
  assert.throws(()=>review({task:'a',revision:before.revision}),/Stale/)
  const [fresh]=packet('verifier').assignments
  assert.ok(fresh.revision>before.revision)
  assert.deepEqual(fresh.artifacts,['changed-a.txt'])
  assert.equal(review({task:'a',revision:fresh.revision}).verified,true)
})

test('a read-only first review packet expires after 1.x reopens and replaces its material',t=>{
  const {write,store,id,add,submit,review,packet}=legacyRun(t)
  add('a')
  submit('a',{artifacts:['before.md']})
  add('verifier')
  write(b=>{delete b.tasks;delete b.legacySeq})
  const [before]=packet('verifier').assignments
  assert.equal(store.get(id).tasks,undefined)
  write((b,log)=>{
    b.members[0].artifacts=['after.md']
    b.round+=2
    log('reopen','coordinator','a')
    log('submit','a','coordinator','verifier')
  })
  assert.throws(()=>review({task:'a',revision:before.revision}),/Stale/)
  const [fresh]=packet('verifier').assignments
  assert.deepEqual(fresh.artifacts,['after.md'])
  assert.equal(store.get(id).tasks,undefined)
  assert.equal(review({task:'a',revision:fresh.revision}).verified,true)
})

test('a 1.x pass covers only the assignments present before the next dispatch',t=>{
  const {call,write,board}=legacyRun(t)
  call('post',{text:'Beginning'})
  write((b,log)=>{
    const worker={role:'worker',files:[],needs:[],updated:b.updated}
    b.members.push({...worker,name:'first',brief:'Check first',state:'submitted',thread:'first-client',
      summary:'Finished',evidence:['Verified input']},
      {...worker,name:'verifier',role:'verifier',brief:'Review',state:'waiting',thread:'review-client'},
      {...worker,name:'second',brief:'Check second',state:'invited'})
    b.round+=3
    log('assign','coordinator','first')
    log('submit','first','coordinator')
    log('assign','coordinator','verifier')
    log('pass','verifier','coordinator')
    log('assign','coordinator','second')
  })
  assert.deepEqual(board().tasks.map(t=>t.state),['passed','waiting'])
  assert.equal(board().verified,false)
})

for (const mode of ['pool','memberOnly']) test('old member fields cannot replace tasks after opting into '+mode,t=>{
  const {add,task,write,board,submit}=legacyRun(t)
  add('worker')
  if (mode==='pool') task('extra')
  else add('idle',{memberOnly:true})
  write((b,log)=>log('message','coordinator','all'))
  assert.deepEqual(board().tasks.map(t=>t.id),mode==='pool'?['worker','extra']:['worker'])
  assert.throws(()=>submit('worker'),/Specify a task/)
  submit('worker',{task:'worker',revision:1})
})
