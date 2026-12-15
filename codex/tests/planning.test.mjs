import test from 'node:test'
import assert from 'node:assert/strict'
import {planTeam, identity} from '../plugins/swarm/lib/planning.mjs'
import {validate,tools} from '../plugins/swarm/lib/tools.mjs'
import {routeResult} from '../plugins/swarm/lib/dispatch.mjs'

test('staffing is task-specific and never exceeds the host concurrency budget',()=>{
  for(const [title,profile,specialty] of [
    ['绘制移动端页面','frontend','design'], ['设计数据库接口','backend','engineer'],
    ['调研可选浏览器','research','research'],['修复前端闪退','bugfix','test'],
    ['多模块重构','refactor','integration'],['交叉核对','general','general']
  ]){
    for(const slots of [1,2,3,4,7]) {
      const plan=planTeam({title,goal:'交付可验证的结果',slots})
      assert.equal(plan.profile,profile)
      assert.ok(plan.workers.length<=slots-1)
      assert.equal(plan.verifier.name,'verifier')
      assert.equal(new Set(plan.workers.map(w=>w.name)).size,plan.workers.length)
      if(slots===1) assert.deepEqual(plan.stages,[])
      if(slots===2) assert.equal(plan.stages[1].overlap,false)
      if(slots>=4) assert.ok(plan.workers.some(w=>w.specialty===specialty))
    }
  }
  const simple=planTeam({title:'微调一个页面',goal:'只调字号'})
  assert.equal(simple.workers.length,1)
  assert.equal(simple.stages[1].overlap,true)
  assert.equal(planTeam({title:'文献调研',goal:'页面',profile:'backend'}).profile,'backend')
  assert.equal(planTeam({title:'验收',goal:'完善后端接口'}).profile,'backend')
  assert.throws(()=>planTeam({title:'x',goal:'y',slots:0}),/slots/)
})

test('public labels and avatar specialties remain separate from stable tool IDs',()=>{
  assert.deepEqual(identity('flows'),{label:'测试工程师',specialty:'test'})
  assert.deepEqual(identity('design_2'),{label:'设计师',specialty:'design'})
  assert.deepEqual(identity('adapter',{specialty:'engineer',label:'数据工程师'}),
    {label:'数据工程师',specialty:'engineer'})
  assert.equal(identity('verifier',{label:'other'}).label,'复核员')
  assert.equal(identity('custom').label,'custom')
  assert.throws(()=>identity('custom',{label:'主控'}),/Reserved/)
  assert.throws(()=>identity('custom',{label:'asdf\u0001'}),/control/)
})

test('a single MCP schema drives validation for new and old calls',()=>{
  assert.equal(tools.length,7)
  const id='sw_0011223344556677'
  validate('task',{id,action:'create',task:'api',brief:'Create API',assignee:'coordinator'})
  validate('work',{id,action:'review',task:'api',revision:2,verdict:'pass',evidence:['checked']})
  validate('board',{id,view:'knowledge',q:'CSV',tag:'schema'})
  validate('post',{id,kind:'fact',text:'observed',evidence:['counted'],supersedes:12})
  assert.throws(()=>validate('task',{id,action:'create'}),/Missing task/)
  assert.throws(()=>validate('post',{id,text:'x',tags:[4]}),/Invalid/)
  assert.throws(()=>validate('assign',{id,name:'a',brief:'x',specialty:'verifier'}),/Invalid/)
  assert.throws(()=>validate('work',{id,action:'ack',through:-1}),/Invalid/)
})

test('routing distinguishes queued notices from actionable peer handoffs',()=>{
  const member=(name,role='worker')=>({name,role,state:'working',thread:'private'})
  const board={members:[member('a'),member('b'),member('verifier','verifier'),
    {...member('old'),state:'retired'},{name:'pending',role:'worker'}]}
  const route=(name,a,notify,sender='a')=>routeResult(board,sender,name,a,{seq:8,notify}).routes || []
  const dm={recipient:'b',via:'send_message',through:8}
  assert.deepEqual(route('post',{kind:'message'},['b']),[dm])
  for(const kind of ['question','handoff']){
    assert.deepEqual(route('post',{kind},['a','b','old','pending','verifier']),[{...dm,via:'followup_task'}])
  }
  assert.deepEqual(route('work',{action:'submit'},['b','coordinator','verifier']),
    [{...dm,via:'followup_task'},{recipient:'coordinator',via:'send_message',through:8}])
  assert.deepEqual(route('work',{action:'ack'},['b']),[])
  assert.deepEqual(route('work',{action:'review',verdict:'changes'},['b'],'verifier')
    .map(r=>r.via),['followup_task','send_message'])
  assert.deepEqual(route('post',{kind:'question',to:['all']},['all']),[])
  assert.deepEqual(route('assign',{name:'pending'},['pending'],'coordinator'),[])
  assert.deepEqual(route('assign',{name:'pending',replace:true},['pending','b','coordinator','verifier'],'coordinator'),
    [{...dm,via:'followup_task'}])
  board.members[0].peerTools=false
  assert.deepEqual(route('post',{kind:'decision',to:['workers']},['a','b']),[])
  assert.deepEqual(route('post',{kind:'message',to:['b']},['b']),[])
  assert.deepEqual(route('post',{kind:'handoff',to:['b']},['b']),[{...dm,via:'coordinator'}])
  assert.deepEqual(route('control',{action:'stop'},['all']),[])
})
