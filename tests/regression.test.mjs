import assert from 'node:assert/strict'
import {join} from 'node:path'
import {test} from 'node:test'
import {pathToFileURL} from 'node:url'
import {clientRoot,clients,fixture} from './client.mjs'

const report = (worker,action,ref) => worker('work',{action,text:'Report '+action,...ref,
  ...(action === 'submit' && {evidence:['Checked output'],artifacts:['output.txt']})})
const submit = (worker,task,revision) => report(worker,'submit',{task,revision})
const review = (verifier,revision,verdict) => verifier('work',{
  action:'review',task:'a',revision,verdict,text:'Review '+revision,evidence:['Read output']
})

async function snapshot(owner) {
  const {tasks,seq,round} = await owner('board',{view:'tasks'})
  const {posts} = await owner('board',{view:'feed',after:0,limit:100})
  return {tasks,seq,round,posts}
}

async function rejectUpdates(owner,worker,refs) {
  const before = await snapshot(owner)
  try {
    for (const ref of refs) for (const action of ['submit','progress','block']) {
      await assert.rejects(report(worker,action,ref),/task|revision/i,action+' '+JSON.stringify(ref))
    }
  } finally {
    assert.deepEqual(await snapshot(owner),before)
  }
}

// A 1.x board stored work on its members and had no tasks array.
for (const client of ['codex','qoder','dsh']) test(client+' preserves legacy member updates only on projected 1.x boards',async () => {
  const {loadTasks,selectTask} = await import(pathToFileURL(join(clientRoot(client),'lib/tasks.mjs')))
  for (const round of [1,2]) {
    const member = {name:'a',role:'worker',state:'working',files:[],needs:[]}
    const board = loadTasks({seq:round+2,round,members:[member]})
    const select = ref => selectTask(board,'a',ref)
    assert.equal(select({revision:round}).id,'a')
    if (client === 'dsh' && round === 2) assert.throws(() => select({}),/revision/i)
    else assert.equal(select({}).revision,round)
    assert.throws(() => select({task:'a'}),/revision/i)
    if (round === 2) for (const ref of [{revision:1},{task:'a',revision:1}]) {
      assert.throws(() => select(ref),/revision/i)
    }
    delete board.legacySeq
    assert.throws(() => select({revision:round}),/task/i)
  }
})

for (const client of clients) {
  test(client+' rejects late A@1 without submitting B or releasing C',async t => {
    const {start} = await fixture(t,client)
    const {owner,add} = await start()
    const worker = await add('a')
    await submit(worker,'a',1)
    await owner('task',{action:'create',task:'b',brief:'Build',assignee:'a'})
    await owner('task',{action:'create',task:'c',brief:'Check build',assignee:'coordinator',needs:['b']})
    const states = async () => (await owner('board',{view:'tasks'})).tasks.map(item => item.state)
    assert.deepEqual(await states(),['submitted','working','waiting'])
    await rejectUpdates(owner,worker,[{revision:1},{task:'b'},{},{task:'b',revision:2}])
    await assert.rejects(submit(worker,'a',1),/already recorded/i)
    assert.deepEqual((await submit(worker,'b',1)).released,['c'])
    assert.deepEqual(await states(),['submitted','submitted','working'])
    await submit(owner,'c',1)
  })

  for (const returned of [false,true]) test(client+' requires task and revision on '+(returned ? 'returned' : 'initial')+' assignments',async t => {
    const {start} = await fixture(t,client)
    const {owner,add} = await start()
    const worker = await add('a')
    if (returned) {
      await submit(worker,'a',1)
      await review(await add('verifier'),1,'changes')
    }
    const revision = returned ? 2 : 1
    const [current] = (await worker('board',{view:'packet'})).tasks
    assert.equal(current.revision,revision)
    await rejectUpdates(owner,worker,[{},{task:'a'},{revision},{task:'a',revision:returned ? 1 : 2}])
    await submit(worker,'a',revision)
  })

  test(client+' accepts the current revision and requires a fresh pass after reopen',async t => {
    const {start} = await fixture(t,client)
    const {owner,control,add} = await start()
    const worker = await add('a')
    for (const action of ['block','progress','submit']) await report(worker,action,{task:'a',revision:1})
    const verifier = await add('verifier')
    assert.deepEqual((await review(verifier,1,'changes')).reopened,['a'])
    await assert.rejects(submit(worker,'a',1),/revision/i)
    await submit(worker,'a',2)
    await assert.rejects(review(verifier,1,'pass'),/stale/i)
    assert.equal((await review(verifier,2,'pass')).verified,true)
    await owner('task',{action:'reopen',task:'a',text:'Inspect new output'})
    await assert.rejects(control('finish'),/independent/i)
    await submit(worker,'a',3)
    assert.equal((await review(verifier,3,'pass')).verified,true)
    assert.equal((await control('finish')).state,'finished')
  })

  test(client+' preserves active boards and write scopes beyond 30 closed boards',async t => {
    const {start:create,list,recent} = await fixture(t,client)
    async function start(actor) {
      const run = await create(actor)
      // One DSH member sees the complete history while each owner stays isolated.
      if (client === 'dsh') await run.add('observer',{memberOnly:true})
      return run
    }
    const paused = await start('paused')
    await paused.owner('assign',{name:'holder',brief:'Own folder',files:['src']})
    await paused.control('pause')
    const active = [paused.id]
    for (let i=0;i<30;i++) active.push((await start('other-'+i)).id)
    const current = await start('current')
    active.push(current.id)
    const closed = [], limit = client === 'qoder' ? 60 : 30
    for (let i=0;i<=limit;i++) {
      const old = await start('archive')
      if (i === limit) {
        await submit(await old.add('a'),'a',1)
        await review(await old.add('verifier'),1,'pass')
        await old.control('finish')
      } else await old.control('stop')
      const {id,updated} = await old.owner('board',{view:'status'})
      closed.unshift([id,updated])
    }
    const {runs} = await paused.list()
    const records = rows => rows.map(row => [row.id,row.updated])
    function checkList(rows,cap) {
      const open = rows.slice(0,active.length)
      assert.deepEqual(open.map(run => run.id),active.toReversed())
      assert.ok(open.every((run,i) => !i || run.updated <= open[i-1].updated))
      assert.deepEqual(records(rows.slice(active.length)),closed.slice(0,cap))
    }
    if (client === 'dsh') {
      const observer = (await list('observer')).runs
      checkList(observer,30)
      assert.ok(observer.every(run => run.you === 'observer'))
      assert.deepEqual(runs.map(run => run.id),[paused.id])
      assert.deepEqual((await current.list()).runs.map(run => run.id),[current.id])
      assert.deepEqual((await list('other-session')).runs,[])
      assert.deepEqual(records((await list('archive')).runs),closed.slice(0,30))
    } else {
      checkList(runs,30)
      assert.ok(runs.every(run => run.you === (run.id === paused.id ? 'coordinator' : null)))
      if (client === 'qoder') checkList(await recent(),60)
    }
    await assert.rejects(current.owner('board',{id:paused.id,view:'brief'}),/no role|角色/i)
    const assign = () => current.owner('assign',{name:'next',brief:'Change file',files:['src/item']})
    await assert.rejects(assign(),/another open board/)
    await paused.control('stop')
    assert.equal((await assign()).name,'next')
  })
}
