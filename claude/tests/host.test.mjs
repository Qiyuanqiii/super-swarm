import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import path from 'node:path'
import {executable,profile,messages,plugin,root} from './claude.mjs'
import {tools} from '../claude-swarm/lib/engine.mjs'

const id='super-swarm@super-swarm-local'
const prefix='mcp__plugin_super-swarm_swarm__'
const toolNames=tools.map(t=>prefix+t.name).sort()
const read=file=>readFileSync(path.join(plugin,file),'utf8')
const manifest=JSON.parse(read('.claude-plugin/plugin.json'))

test('local marketplace names the plugin, public skill and native agents consistently',()=>{
  const market=JSON.parse(read('../.claude-plugin/marketplace.json'))
  const [entry]=market.plugins
  assert.equal(entry.name+'@'+market.name,id)
  assert.equal(manifest.version,entry.version)
  assert.equal(manifest.name,entry.name)
  assert.equal(path.resolve(root,entry.source),plugin)
  assert(existsSync(path.resolve(plugin,manifest.icon)))
  const skill=read('skills/swarm/SKILL.md')
  assert(skill.includes('$ARGUMENTS'))
  assert(skill.includes(prefix))
  for(const role of ['worker','verifier']) {
    assert(skill.includes('super-swarm:'+role))
    const agent=read('agents/'+role+'.md')
    assert(agent.includes('name: '+role+'\n'))
    assert(agent.includes('model: inherit'))
    assert(!/^(permissionMode|hooks|mcpServers):/m.test(agent))
  }
  assert.equal(read('agents/verifier.md').match(/^tools: (.*)$/m)[1],
    'Read, Glob, Grep, ToolSearch, '+prefix+'work, '+prefix+'board')
  assert.equal(JSON.parse(read('.mcp.json')).mcpServers.swarm.args[0],'${CLAUDE_PLUGIN_ROOT}/server.mjs')
})

const cli={skip:!executable && 'Set CLAUDE_EXE to test a real Claude Code client'}
const prompt=(command,more=[])=>[...more,'--setting-sources','user','--model','claude-sonnet-4-6',
  '--no-session-persistence','--permission-mode','dontAsk','--allowedTools','Agent,Read,ToolSearch,SendMessage,Write,'+toolNames.join(','),
  '--output-format','stream-json','--verbose','-p',command]

async function invoke(p,args) {
  let out
  try { out=(await p.claude(args)).stdout }
  catch(e) { throw new Error('Client exited '+e.code+' '+e.stderr?.slice(0,180)) }
  const events=out.trim().split('\n').map(JSON.parse)
  const init=events.find(e=>e.subtype==='init')
  assert.deepEqual(init?.tools?.filter(x=>x.startsWith(prefix)).sort(),toolNames)
  assert(init.mcp_servers.some(x=>x.name==='plugin:super-swarm:swarm' && x.status==='connected'))
  assert(init.skills.includes('super-swarm:swarm'))
  assert.deepEqual(init.agents.filter(x=>x.startsWith('super-swarm:')).sort(),['super-swarm:verifier','super-swarm:worker'])
  const result=events.findLast(x=>x.type==='result')
  assert.equal(result?.is_error,false)
  assert.equal(result.result,'FIXTURE_COMPLETE')
  return events
}

test('CLI loads the full command from a plugin directory',cli,async t=>{
  const p=profile()
  t.after(()=>p.close())
  let matched=false
  const server=await messages(body=>{
    if(body.tools?.length) {
      const text=JSON.stringify(body.messages)
      matched=text.includes('Super Swarm · Claude Code') && text.includes('board')
    }
    return {type:'text',text:'FIXTURE_COMPLETE'}
  })
  t.after(()=>server.close())
  p.env.ANTHROPIC_BASE_URL=server.url
  await invoke(p,prompt('/super-swarm:swarm board',['--plugin-dir',plugin]))
  assert(matched)
})

// Each native agent must recover its invitation and results from its own prompts.
// Never pass the coordinator's identity or author conclusions to the verifier.
function scenario(workspace) {
  let n=0, url, done=false
  const log=[]
  const issue=(name,input)=>({type:'tool_use',id:'toolu_mock_'+(++n),name,input})
  const swarm=(name,input)=>issue(prefix+name,input)
  const end=text=>({type:'text',text})
  const route=async body=>{
    if(!body.tools?.length) return end('fixture')
    const available=body.tools.map(t=>t.name)
    const blocks=body.messages.flatMap(m=>Array.isArray(m.content)?m.content:[{type:'text',text:m.content}])
    const first=blocks.filter(b=>b.type==='text').map(b=>b.text).join('\n')
    const incoming=first.match(/FIXTURE_INVITE (worker|verifier) (sw_[\w-]+) (swi_[\w-]+)/)
    const resumed=first.match(/FIXTURE_RESUME (worker|verifier)\b/)
    const role=incoming?.[1]??resumed?.[1]??'main'
    const uses=blocks.filter(b=>b.type==='tool_use' && b.name!=='ToolSearch')
    const replies=blocks.filter(b=>b.type==='tool_result')
    const last=uses.at(-1)?.name?.replace(prefix,'')||'begin'
    const label=role+' '+last
    log.push(label)
    if(process.env.SWARM_TRACE) console.log(label,uses.length,uses.length?'':available.filter(t=>t.startsWith('mcp')||['Agent','Bash','Read','Write','ToolSearch','SendMessage'].includes(t)))
    assert(log.length<46,'Unexpected tool loop')
    const result=use=>{
      const r=replies.find(b=>b.tool_use_id===use?.id)
      assert(r,'Missing tool result for '+label)
      const text=Array.isArray(r.content)?r.content.find(b=>b.type==='text')?.text:r.content
      assert(!r.is_error,'Tool error at '+label+': '+String(text).slice(0,130).replace(/sw[ki]_[\w-]+/g,'[private]'))
      return text
    }
    const data=use=>JSON.parse(result(use))
    const required=(role==='main'?['start','assign','board','control']:['work','board']).map(n=>prefix+n)
    if(role==='main') required.push('SendMessage')
    if(!uses.length && !required.every(name=>available.includes(name))) {
      assert(available.includes('ToolSearch'),'Missing tool discovery for '+role)
      assert(!blocks.some(b=>b.type==='tool_use'&&b.name==='ToolSearch'),'Tools not returned by ToolSearch for '+role)
      return issue('ToolSearch',{query:'select:'+required.join(',')})
    }
    if(role!=='main') {
      assert(available.includes(prefix+'work'))
      assert(available.includes(prefix+'board'))
      assert(available.includes('Read'))
      if(role==='verifier') {
        assert(!available.some(n=>['Write','Edit','Agent','Bash','WebFetch',prefix+'post',prefix+'control'].includes(n)))
        assert(!JSON.stringify(body.messages).includes('WORKER_PRIVATE_FINDING'))
      }
      if(!uses.length) return swarm('work',{id:incoming[2],invite:incoming[3],action:'join',guide:true,peerTools:false})
      const {id,roleKey,guide}=data(uses[0])
      assert(guide.includes('执行成员'))
      const checks=uses.filter(u=>u.name===prefix+'board')
      if(last==='work' && checks.length<(resumed?2:1)) return swarm('board',{id,roleKey,view:'packet'})
      const packet=data(checks.at(-1))
      const [assignment]=role==='worker'?packet.tasks:packet.assignments
      assert.equal(assignment.id,'count')
      if(last==='board') {
        if (assignment.revision===2 && role==='worker') return issue('Write',{file_path:path.join(workspace,'total.txt'),content:'20\n'})
        return issue('Read',{file_path:path.join(workspace,assignment.revision===1?'sample.txt':'total.txt')})
      }
      if(last==='Read'||last==='Write') {
        const sample=result(uses.at(-1))
        if(assignment.revision===1)assert(sample.includes('pear,8')&&sample.includes('apple,12'))
        else if(role==='verifier') assert(sample.includes('20'))
        const common={id,roleKey,task:'count',revision:assignment.revision,evidence:['8 + 12 = 20']}
        return swarm('work',role==='worker'?
          {...common,action:'submit',text:'WORKER_PRIVATE_FINDING',artifacts:assignment.revision===1?['sample.txt']:['sample.txt','total.txt']}:
          {...common,action:'review',verdict:assignment.revision===1?'changes':'pass',text:assignment.revision===1?'Please include total.txt as requested.':'Independently counted 20.'})
      }
      data(uses.at(-1))
      return end(role+'_DONE_'+assignment.revision)
    }
    assert(first.includes('Super Swarm · Claude Code') && first.includes('fixture_count'))
    if(!uses.length) return swarm('start',{workspace,title:'Local fixture',goal:'Sum quantity in sample.txt and write total.txt',slots:3})
    const {id,roleKey}=data(uses[0])
    const asMain=(name,args)=>swarm(name,{id,roleKey,...args})
    const previous=uses.at(-1)
    if(last==='start') return asMain('board',{view:'live'})
    if(last==='board' && previous.input.view==='live') {
      url=data(previous).url
      assert.equal(new URL(url).hostname,'127.0.0.1')
      assert.equal((await fetch(url)).status,200)
      return asMain('assign',{name:'count',files:['total.txt'],brief:'Check quantities and provide total.txt'})
    }
    if(last==='assign') {
      const reviewer=previous.input.name==='verifier'
      const kind=reviewer?'verifier':'worker'
      return issue('Agent',{subagent_type:'super-swarm:'+kind,description:'Local '+kind+' check',
        prompt:['FIXTURE_INVITE',kind,id,data(previous).invite].join(' ')})
    }
    if(last==='SendMessage') {
      const target=previous.input.message.includes('RESUME worker')?'worker':'verifier'
      if (!first.includes(target+'_DONE_2')&&!result(previous).includes(target+'_DONE_2')) return end('Awaiting native notification')
      return asMain('board',{view:'status'})
    }
    if(last==='Agent') {
      const reviewer=previous.input.subagent_type.endsWith(':verifier')
      const answer=result(previous)
      const marker=(reviewer?'verifier':'worker')+'_DONE_1'
      // Claude Code may deliver the actual result in a later task notification.
      if(!answer.includes(marker) && !first.includes(marker)) {
        assert(answer.includes('Async agent launched'))
        return end('Awaiting native notification')
      }
      if(!reviewer) return asMain('assign',{name:'verifier',files:[],brief:'Check quantity independently'})
      return asMain('board',{view:'status'})
    }
    if(last==='board') {
      const status=data(previous)
      if(!status.verified) {
        const name=status.counts.working?'worker':'verifier'
        const task=uses.find(x=>x.name==='Agent' && x.input.subagent_type.endsWith(':'+name))
        const agentId=result(task).match(/agentId: (\w+)/)?.[1]
        assert(agentId)
        return issue('SendMessage',{to:agentId,summary:'Check the new revision',message:id+' #'+status.seq+' FIXTURE_RESUME '+name})
      }
      return asMain('control',{action:'finish',text:'Independent quantity check complete.'})
    }
    assert.equal(last,'control')
    assert.equal(data(previous).state,'finished')
    assert.equal((await fetch(url+'data')).status,200)
    done=true
    return end('FIXTURE_COMPLETE')
  }
  return {route,check(){
    assert(done)
    assert.equal(log.filter(x=>x.endsWith(' Read')).length,3)
    assert.equal(log.filter(x=>x==='worker Write').length,1)
  }}
}

test('installed /swarm resumes a native worker and blind reviewer after a correction request',cli,async t=>{
  const p=profile()
  t.after(()=>p.close())
  await p.claude(['plugin','marketplace','add',process.env.SWARM_PACKAGE_DIR||root,'--scope','user','--json'])
  await p.claude(['plugin','install',id,'--scope','user','--json'])
  const job=scenario(p.cwd)
  const server=await messages(job.route)
  p.env.ANTHROPIC_BASE_URL=server.url
  try {await invoke(p,prompt('/swarm fixture_count'))} finally {server.close()}
  job.check()
  assert.equal(readFileSync(path.join(p.cwd,'total.txt'),'utf8').trim(),'20')
})
