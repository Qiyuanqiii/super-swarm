import assert from 'node:assert/strict'
import {test} from 'node:test'
import {clients,fixture} from './client.mjs'

const brief = 'Check the original requirements independently'
const submit = (actor,task,text) => actor('work',{
  action:'submit',task,revision:1,text,evidence:['Observed: '+text],artifacts:['README.md']
})
const review = (verifier,ref) => verifier('work',{
  action:'review',verdict:'pass',text:'Independently checked',evidence:['Read the original artifact'],...ref
})

for (const client of clients) {
  test(client+' permits independent same-brief read-only tasks without merging their identities or reviews',async t => {
    const {start} = await fixture(t,client)
    const {owner,add,control} = await start()
    const a = await add('reader-a',{brief,files:[]})
    const b = await add('reader-b',{brief,files:[]})
    // An explicitly registered task is just as independent as an implicit one.
    await owner('task',{action:'create',task:'reader-c',assignee:'coordinator',
      brief:brief.toUpperCase(),files:[]})
    assert.deepEqual((await a('board',{view:'packet'})).tasks.map(x => [x.id,x.revision,x.files]),[['reader-a',1,[]]])
    assert.deepEqual((await b('board',{view:'packet'})).tasks.map(x => [x.id,x.revision,x.files]),[['reader-b',1,[]]])
    await assert.rejects(submit(b,'reader-a','Wrong owner'),/assigned owner/i)

    await submit(a,'reader-a','First independent finding')
    const verifier = await add('verifier')
    const packet = () => verifier('board',{view:'packet'})
    assert.deepEqual((await packet()).assignments.map(x => x.id),['reader-a'])
    await review(verifier,{task:'reader-a',revision:1})
    await assert.rejects(control('finish'),/independent/i)

    await submit(b,'reader-b','Second independent finding')
    await submit(owner,'reader-c','Third independent finding')
    const remaining = await packet()
    assert.deepEqual(remaining.assignments.map(x => [x.id,x.revision]),[['reader-b',1],['reader-c',1]])
    for (const item of remaining.assignments) {
      assert.ok(!Object.hasOwn(item,'summary'))
      assert.ok(!Object.hasOwn(item,'evidence'))
    }
    assert.deepEqual((await owner('board',{view:'tasks'})).tasks.map(x => x.state),['passed','submitted','submitted'])
    await review(verifier,{round:remaining.round})
    assert.equal((await control('finish')).state,'finished')
  })

  test(client+' permits same-brief disjoint write scopes but preserves ID and path conflicts',async t => {
    const {start} = await fixture(t,client)
    const {owner,add} = await start()
    await add('writer-a',{brief,files:['src']})
    await add('writer-b',{brief,files:['docs/notes.txt']})
    await owner('task',{action:'create',task:'writer-c',brief,files:['reports']})
    const before = await owner('board',{view:'tasks'})
    await assert.rejects(owner('task',{action:'create',task:'WRITER-C',brief,files:['other.txt']}),/Task ID already used/i)
    await assert.rejects(owner('assign',{name:'writer-a',brief,files:[]}),/Name already in use/i)
    await assert.rejects(owner('assign',{name:'collision',brief,files:['src/item.txt']}),/Write scope overlaps writer-a/i)
    await assert.rejects(owner('task',{action:'create',task:'collision',brief,files:['docs']}),/Write scope overlaps writer-b/i)
    assert.deepEqual(await owner('board',{view:'tasks'}),before)

    const other = await start('other-owner')
    await assert.rejects(other.owner('assign',{name:'other-writer',brief,files:['src/nested/item.txt']}),/another open board/i)
    assert.equal((await other.owner('assign',{name:'other-writer',brief,files:['separate.txt']})).name,'other-writer')
    assert.deepEqual(await owner('board',{view:'tasks'}),before)
  })
}
