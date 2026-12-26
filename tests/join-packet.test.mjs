import assert from 'node:assert/strict'
import {test} from 'node:test'
import {clients,fixture} from './client.mjs'

for (const client of clients) {
  // The packet delivered by a direct join can replace the initial board read.
  // DSH's native adapter consumes this internal result, so its agent still reads the board.
  test(client+' provides current tasks and a neutral review in the join packet',async t=>{
    const {start}=await fixture(t,client)
    const {owner,add,control}=await start()
    let joined
    const worker=await add('writer',{files:['result.txt']},p=>joined=p)
    const current=await worker('board',{view:'packet'})
    for (const key of ['tasks','dependencies','ready','workspace','goal']) {
      assert.deepEqual(joined[key],current[key],key)
    }
    const task=joined.tasks[0]
    assert.equal(task.revision,1)
    await worker('work',{action:'submit',task:'writer',revision:task.revision,
      text:'Writer self-assessment not a review',artifacts:['result.txt'],evidence:['Writer-specific check']})
    let reviewPacket
    const verifier=await add('verifier',{},p=>reviewPacket=p)
    const read=await verifier('board',{view:'packet'})
    assert.deepEqual(reviewPacket.assignments,read.assignments)
    assert.equal(reviewPacket.assignments[0].revision,1)
    assert.doesNotMatch(JSON.stringify(reviewPacket),/Writer self-assessment|Writer-specific check/)
    await owner('task',{action:'reopen',task:'writer',text:'Repeat validation'})
    await assert.rejects(verifier('work',{action:'review',task:'writer',revision:1,verdict:'pass',
      text:'Old observation',evidence:['Expired test']}),/stale|revision|submitted/i)
    const revised=await worker('board',{view:'packet'})
    assert.equal(revised.tasks[0].revision,2)
    await worker('work',{action:'submit',task:'writer',revision:2,text:'Revised artifact',evidence:['New check'],artifacts:['result.txt']})
    const renewed=await verifier('board',{view:'packet'})
    assert.equal(renewed.assignments[0].revision,2)
    assert.equal((await verifier('work',{action:'review',task:'writer',revision:2,verdict:'pass',
      text:'Independent new check',evidence:['Observed corrected result']})).verified,true)
    assert.equal((await control('finish')).state,'finished')
  })
}
