import assert from 'node:assert/strict'
import {join} from 'node:path'
import test from 'node:test'
import {pathToFileURL} from 'node:url'
import {clients,clientRoot,fixture} from './client.mjs'

const note = {to:['reader'],kind:'question',text:'First item'}
const submit = {action:'submit',task:'reader',revision:1,text:'Worker conclusion',evidence:['Checked in fixture']}
const review = {action:'review',task:'reader',revision:1,verdict:'pass',text:'Reviewed',evidence:['Compared original']}

for (const client of clients) {
  test(client+' exposes the shared options and keeps account tools local to Codex', async t => {
    const {definitions,start} = await fixture(t,client)
    const schema = Object.fromEntries((await definitions()).map(tool => [tool.name,tool.inputSchema.properties]))
    for (const name of ['post','assign','task','work','control']) assert.ok(schema[name].ackThrough)
    for (const name of ['post','assign','task','work','board']) assert.equal(schema[name].includeInbox.type,'boolean')
    assert.equal(schema.post.also.maxItems,7)
    assert.equal(schema.work.evidence.items.maxLength,480)
    assert.equal(schema.board.ifUnchanged.type,'string')
    const hasQuota = client === 'codex'
    assert.equal(schema.board.view.enum.includes('capacity'),hasQuota)
    assert.equal(schema.work.action.enum.includes('capacity'),hasQuota)
    assert.equal('remainingPct' in schema.work,hasQuota)
    const {owner,add} = await start()
    const reader = await add('reader')
    const before = await owner('board',{view:'status'})
    if (!hasQuota) {
      await assert.rejects(owner('work',{action:'capacity'}))
      await assert.rejects(owner('board',{view:'capacity'}))
    }
    await assert.rejects(owner('board',{view:'feed',includeInbox:true}))
    await assert.rejects(owner('board',{view:'knowledge',ifUnchanged:'stale'}))
    await assert.rejects(owner('post',{...note,also:[]}))
    await assert.rejects(owner('post',{...note,also:Array(8).fill('too many')}))
    await assert.rejects(owner('post',{...note,also:['ok','   ']}))
    await assert.rejects(owner('post',{...note,also:['ok','x'.repeat(1201)]}))
    await assert.rejects(owner('post',{...note,also:['ok','swi_'+'x'.repeat(24)]}))
    await assert.rejects(owner('post',{...note,kind:'fact',evidence:['observed'],also:['second']}))
    await assert.rejects(owner('post',{...note,also:['second'],artifacts:['a.txt']}))
    const {inbox} = await reader('board',{view:'packet',includeInbox:true})
    assert.deepEqual(inbox,[])
    assert.equal((await owner('board',{view:'status'})).seq,before.seq)
  })

  test(client+' preserves order, atomic acknowledgement and independent review across pages',async t => {
    const {start} = await fixture(t,client)
    const {owner,add} = await start()
    const reader = await add('reader')
    const post = await owner('post',{...note,also:['Second','Third']})
    assert.equal(post.routes.length,1)
    const [route] = post.routes
    assert.equal(route.recipient,'reader')
    assert.deepEqual(route.events,post.events)
    assert.equal(route.through,post.events.at(-1))
    if (client === 'codex') {
      assert.equal(route.via,'followup_task')
      assert.match(post.delivery,/once per recipient.*all events/)
    } else assert.equal(route.via,'native')
    const page = {view:'packet',includeInbox:true,limit:2}
    const first = await reader('board',page)
    assert.equal(first.more,true)
    assert.deepEqual(first.inbox.map(m=>m.seq),post.events.slice(0,2))
    assert.equal((await reader('board',{...page,ifUnchanged:first.tag})).unchanged,true)
    const status = await owner('board',{view:'status'})
    await assert.rejects(reader('work',{...submit,revision:5,ackThrough:first.through}))
    assert.equal((await reader('board',{view:'inbox'})).unread,3)
    const next = await reader('work',{action:'ack',through:first.through,includeInbox:true})
    assert.equal(next.more,false)
    assert.deepEqual(next.inbox.map(m=>m.seq),[post.events[2]])
    const current = await owner('board',{view:'status',ifUnchanged:status.tag})
    assert.equal(current.seq,status.seq)
    assert.notEqual(current.tag,status.tag)
    assert.equal(current.pending.find(p=>p.name==='reader').count,1)
    await owner('post',{...note,text:'Arrived after page'})
    const sent = await reader('work',{...submit,ackThrough:next.through,includeInbox:true})
    assert.equal(sent.unread,1)
    assert.deepEqual(sent.inbox.map(m=>m.text),['Arrived after page'])
    await reader('work',{action:'ack',through:sent.through})
    const summary = await owner('board',{view:'status',includeInbox:true})
    const verifier = await add('verifier',{ackThrough:summary.through})
    const blind = await verifier('board',{view:'packet'})
    assert.doesNotMatch(JSON.stringify(blind),/Worker conclusion|Checked in fixture|First item|Arrived after page|sw[ik]_/)
    await assert.rejects(verifier('board',{view:'packet',includeInbox:true}))
    await assert.rejects(verifier('work',{...review,includeInbox:true}))
    assert.equal((await verifier('board',{view:'packet',ifUnchanged:blind.tag})).unchanged,true)
    assert.ok((await verifier('work',review)).verified)
    const final = await owner('board',{view:'status',includeInbox:true})
    assert.equal(final.inbox.length,1)
    assert.equal((await owner('control',{action:'finish',text:'Complete',ackThrough:final.through})).unread,0)
  })

  test(client+' sends twelve observations in four notifications with the same reviewed result',async t => {
    async function flow(combined) {
      let calls = 0, routes = 0
      const {start} = await fixture(t,client,(name,result)=>{
        calls++
        if (name==='start') {
          assert.match(result.coordination,/ackThrough/)
          assert.equal(result.coordination.includes('get_usage_limits'),client==='codex')
        }
        if (result.you?.name==='verifier') assert.equal(result.coordination,undefined)
      })
      const {owner,add} = await start()
      const reader = await add('reader')
      if (combined && client==='codex') {
        const now = Date.now()
        await owner('work',{action:'capacity',sampledAt:now,remainingPct:68,resetsAt:Math.floor(now/1000)+300})
      }
      async function receive(who,view) {
        const info = await who('board',combined ? {view,includeInbox:true} : {view})
        if (combined) return info
        const page = await who('board',{view:'inbox'})
        await who('work',{action:'ack',through:page.through})
        return page
      }
      const ack = page => combined ? {ackThrough:page.through} : {}
      const observations = []
      let pending = {}
      for (let i=0;i<4;i++) {
        const notes = [1,2,3].map(n=>'Observation '+i+'.'+n)
        for (const group of combined ? [notes] : notes.map(n=>[n])) {
          const result = await owner('post',{...note,...pending,text:group[0],...(combined && {also:group.slice(1)})})
          routes += result.routes.length
          pending = {}
        }
        const page = await receive(reader,'packet')
        observations.push(...page.inbox.map(m=>m.text))
        if (i<3) await reader('post',{to:['coordinator'],text:'Processed '+i,...ack(page)})
        else await reader('work',{...submit,...ack(page)})
        const response = await receive(owner,'status')
        assert.equal(response.inbox.length,1)
        pending = ack(response)
      }
      const verifier = await add('verifier',pending)
      await verifier('work',review)
      const last = await receive(owner,'status')
      const finished = await owner('control',{action:'finish',text:'Done',...ack(last)})
      assert.equal(finished.state,'finished')
      assert.equal(finished.unread,0)
      return {calls,routes,observations}
    }
    const baseline = await flow(false)
    const optimized = await flow(true)
    assert.equal(baseline.observations.length,12)
    assert.deepEqual(optimized.observations,baseline.observations)
    assert.deepEqual([baseline.routes,optimized.routes],[12,4])
    assert.equal(baseline.calls,50)
    assert.equal(optimized.calls,client==='codex' ? 25 : 24)
    t.diagnostic('Board calls '+baseline.calls+' -> '+optimized.calls+', notification routes 12 -> 4')
  })

  test(client+' leaves pre-upgrade boards on their original workflow',async t => {
    const load = name => import(pathToFileURL(join(clientRoot(client),'lib',name+'.mjs')))
    const {Store} = await load('store')
    const {Swarm} = await load('swarm')
    const db = new Store(':memory:')
    t.after(()=>db.close())
    const engine = new Swarm(db)
    const {id} = engine.call('start',{title:'Old',workspace:process.cwd(),goal:'Compatibility'},'lead')
    const record = db.get(id)
    delete record.coordination
    db.save(record,[])
    const call = (name,args,actor='lead')=>engine.call(name,{id,...args},actor)
    const {invite} = call('assign',{name:'reader',brief:'Read input'})
    const joined = call('work',{action:'join',invite},'reader')
    assert.equal(joined.coordination,undefined)
    assert.throws(()=>call('post',{...note,also:['extra']}),/original workflow/)
    assert.throws(()=>call('board',{view:'packet',includeInbox:true},'reader'),/original workflow/)
    call('post',note)
    const page = call('board',{view:'inbox'},'reader')
    assert.equal(page.inbox.length,1)
    assert.equal(call('board',{view:'status'}).tag,undefined)
    assert.equal(call('work',{action:'ack',through:page.through},'reader').unread,0)
    assert.equal(db.get(id).coordination,undefined)
  })
}
