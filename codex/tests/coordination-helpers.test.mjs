import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

// Run the actual examples shipped to Codex. A separate implementation could drift.
const reference = new URL('../plugins/swarm/skills/swarm/references/coordination.md',import.meta.url)
const examples = readFileSync(reference,'utf8').split('\x60\x60\x60js').slice(1)
function example(index,name) {
  const source = examples[index].split('\x60\x60\x60')[0]
  return runInNewContext(source+'\n'+name,{}, {filename:name+'.js'})
}
const teamCapacity = example(0,'teamCapacity')
const turnStatus = example(1,'turnStatus')
const id='sw_1234567890abcdef'
function state(){
 let now=1800000000000, requests=0, writes=0
 const vals=new Map()
 const fixture={ordinaryUsageAllowed:true,accountId:'private',rateLimitsByLimitId:{one:{primary:{usedPercent:21.2,resetsAt:1800005000},secondary:{usedPercent:38,resetsAt:1800003000}}}}
 let sample={content:[{type:'text',text:JSON.stringify(fixture)}]}
 const tools={mcp__codex_app__get_usage_limits:async()=>{requests++;return sample},
 mcp__swarm__work:async a=>{
   assert.equal(a.action,'capacity')
   assert.equal(Object.keys(a).every(k=>['id','action','sampledAt','remainingPct','resetsAt'].includes(k)),true)
   writes++
   return {structuredContent:{capacity:a.sampledAt?{runId:a.id,sampledAt:a.sampledAt,expiresAt:a.sampledAt+30000,atLeastPct:Math.floor(a.remainingPct/10)*10}:null}}
 }}
 const api={tools,store:(k,v)=>vals.set(k,v),load:k=>vals.get(k),now:()=>now}
 const read=teamCapacity(api), main=(opts={})=>read({id,leader:true,...opts})
 return {read,api,main,step:ms=>{now+=ms},fixture,replace:r=>sample=r,counts:()=>[requests,writes],saved:()=>[...vals.values()]}
}
test('coordinator collapses concurrent checks, shares a coarse result, does not leak raw state',async()=>{
 const {read,api,main,step,counts,saved}=state()
 const results=await Promise.all(Array.from({length:17},()=>main()))
 assert.ok(results.every(m=>m.atLeastPct===60))
 assert.deepEqual(counts(),[1,1])
 const hint=results[0]
 assert.equal((await read({id,hint})).atLeastPct,60)
 assert.equal(await read({id}),null)
 assert.equal(await read({id:'sw_0000000000000001',hint}),null)
 assert.equal(await read({id,hint:{...hint,atLeastPct:110}}),null)
 assert.equal(await read({id,hint:{...hint,atLeastPct:63}}),null)
 const later=teamCapacity(api)
 step(29999);assert.equal((await later({id,leader:true})).atLeastPct,60)
 assert.deepEqual(counts(),[1,1])
 step(1);assert.equal(await read({id,hint}),null)
 await main()
 assert.deepEqual(counts(),[2,2])
 await main({refresh:true})
 assert.deepEqual(counts(),[3,3])
 assert.doesNotMatch(JSON.stringify(saved()),/private|accountId|resetsAt|usedPercent|rateLimits/)
 await main({id:'sw_0000000000000001'})
 assert.deepEqual(counts(),[4,4])
})

test('near reset, critical, unavailable, disabled, invalid or malformed windows are not cached',async()=>{
 for(const c of [{usedPercent:90,resetsAt:1800001000},{usedPercent:null,resetsAt:1800001000},{usedPercent:12,resetsAt:1800000010},{usedPercent:-1,resetsAt:1800003000}]){
  const {main,replace}=state()
  replace({structuredContent:{ordinaryUsageAllowed:true,rateLimits:{primary:c}}})
  assert.equal(await main(),null)
 }
 const {fixture,main,replace,counts}=state()
 await main()
 fixture.ordinaryUsageAllowed=false;replace({structuredContent:fixture})
 assert.equal(await main({refresh:true}),null)
 replace({isError:true})
 await assert.rejects(main())
 assert.deepEqual(counts(),[3,2])
})

test('a real inactive-turn message suppresses optional duplicate attempts only',async()=>{
 const {api}=state()
 let n=0,mode='Up Next is only available during an active regular turn'
 api.tools.mcp__codex_app__update_up_next=async args=>{
    n++
    if(mode==='throw')throw Error('temporary disconnect')
    return mode?{isError:true,content:[{type:'text',text:mode}]}:{isError:false}
 }
 const update=turnStatus(api,'turn-one'),opt=()=>update({status:'I will check progress.'},{mandatory:false})
 assert.equal((await opt()).isError,true)
 assert.equal((await opt()).sent,false)
 assert.equal(n,1)
 await update({status:'Required wait'})
 await update({status:null},{mandatory:false})
 await update({status:'Ready',result_ready:true},{mandatory:false})
 assert.equal(n,4)
 mode=''
 await update({status:'Required'})
 assert.equal((await opt()).isError,false)
 mode='no active tasks here'
 const next=turnStatus(api,'turn-two')
 await next({status:'A'},{mandatory:false})
 await next({status:'A'},{mandatory:false})
 assert.equal(n,8)
 mode='throw';await assert.rejects(next({status:'B'}),/disconnect/)
 await assert.rejects(next({status:'X'.repeat(91)}),/90/)
 await assert.rejects(next({status:'ok',history_summary:'X'.repeat(301)}),/300/)
 assert.equal(n,9)
})

test('refresh takes precedence over cached values and discards extra host fields',async()=>{
  const {main,read,counts,saved,replace}=state()
  const hint={...await main(),accountId:'redacted'}
  assert.equal(Object.hasOwn(await read({id,hint}),'accountId'),false)
  assert.equal(Object.hasOwn(await main({hint}),'accountId'),false)
  assert.doesNotMatch(JSON.stringify(saved()),/redacted/)
  replace({structuredContent:{ordinaryUsageAllowed:false}})
  const fresh=main({refresh:true})
  const pending=main({hint})
  assert.equal(await main({refresh:true}),null)
  assert.equal(await fresh,null)
  assert.equal(await pending,null)
  assert.deepEqual(counts(),[2,2])
})
