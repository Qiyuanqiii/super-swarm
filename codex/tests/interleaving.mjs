// Requires the same .check/baseline-1.0.1 tree as tests/upgrade.py.
// Test both real engines against one in-memory database with no clock advances.
import assert from 'node:assert/strict'
import {Swarm as Legacy} from '../.check/baseline-1.0.1/plugins/swarm/lib/swarm.mjs'
import {Swarm} from '../plugins/swarm/lib/swarm.mjs'
import {Store} from '../plugins/swarm/lib/store.mjs'

function scenario({joinNew,prior,persist,steps}) {
  const db = new Store(':memory:')
  try {
    const clock = () => 8000
    const before = new Legacy(db,clock), after = new Swarm(db,clock)
    const {id} = before.call('start',{title:'Upgrade',goal:'Match records',workspace:process.cwd()},'owner')
    const run = (client,tool,args,actor='owner') => client.call(tool,{id,...args},actor)
    const review = (client,args) => run(client,'work',{action:'review',text:'Check',verdict:'pass',
      evidence:['Reviewed'],...args},'verifier')
    const packet = () => run(after,'board',{view:'packet'},'verifier')
    const invite = (name,client,actor=name,replace=false) => {
      const invitation = run(before,'assign',{name,brief:'Read '+name,replace})
      return run(client,'work',{action:'join',invite:invitation.invite},actor)
    }
    const deliver = (actor,file='original.md') => run(before,'work',{action:'submit',text:'Done',
      evidence:['Checked'],artifacts:[file]},actor)
    let owner='a', version=0
    const others=['d','c','b']
    function change(action) {
      switch(action) {
        case 'message': return run(before,'post',{text:'No new work'})
        case 'cancel': return run(before,'control',{action:'retire',name:others.shift(),text:'Remove'})
        case 'replace':
          owner='replacement'+version
          invite('a',before,owner,true)
          break
        case 'reopen':
          run(before,'control',{action:'reopen',name:'a',text:'Change'})
          break
        default: throw new Error('Unknown step')
      }
      deliver(owner,'updated-'+(++version)+'.md')
    }

    for (const name of ['a','b','c','d']) {
      invite(name,before)
      deliver(name)
    }
    invite('verifier',joinNew ? after : before)
    if (prior==='legacyPass' || prior==='currentPass') {
      review(prior==='legacyPass' ? before : after,{round:packet().round})
      change('cancel')
    } else if (prior==='reopen') change('reopen')
    else if (prior==='changes') {
      review(after,{round:packet().round,verdict:'changes',fix:['a']})
      deliver('a','corrected.md')
    }

    const first = packet().assignments.find(t=>t.id==='a')
    if (persist) run(after,'post',{kind:'message',text:'On file'})
    for (const step of steps) change(step)
    const current = packet().assignments.find(t=>t.id==='a')
    const approve = assignment => review(after,{task:assignment.id,revision:assignment.revision})
    const stale = steps.some(step=>step!=='message')
    if (stale) {
      assert.throws(()=>approve(first),/Stale/)
      approve(current)
    } else approve(first)
    for (const pending of packet().assignments) approve(pending)
    assert.equal(run(before,'control',{action:'finish',text:'Confirmed'}).state,'finished')
    assert.equal(run(after,'board',{view:'brief'}).verified,true)
    return stale
  } finally { db.close() }
}

const sequences = [
  'message','message message','cancel','cancel cancel','reopen','replace',
  'cancel replace','replace cancel','cancel reopen','reopen cancel','reopen reopen',
  'replace replace','message reopen message','cancel message cancel','reopen message reopen',
  'cancel reopen message','replace cancel message','message cancel replace',
  'reopen reopen replace','cancel reopen replace'
]
let stale=0, unchanged=0
for (const joinNew of [false,true]) for (const persist of [false,true]) {
  for (const prior of ['submitted','legacyPass','currentPass','reopen','changes']) {
    for (const sequence of sequences) {
      const input = {joinNew,prior,persist,steps:sequence.split(' ')}
      try {
        if (scenario(input)) stale++
        else unchanged++
      } catch(error) {
        console.error(input)
        throw error
      }
    }
  }
}
console.log('OK: '+stale+' stale reviews rejected, '+unchanged+' unchanged reviews accepted')
