// Optional post-install check. Exchange only SDK control messages with the real
// client. Do not send user content, invoke tools or print other profile details.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {executable} from './claude.mjs'
import {tools} from '../claude-swarm/lib/engine.mjs'

assert(executable,'Set CLAUDE_EXE to the Claude Code CLI path')
const child=spawn(executable,['-p','--input-format','stream-json','--output-format','stream-json',
  '--verbose','--no-session-persistence','--setting-sources','user','--permission-mode','dontAsk'],{
  cwd:import.meta.dirname,windowsHide:true,stdio:['pipe','pipe','ignore'],
  env:{...process.env,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DISABLE_AUTOUPDATER:'1'}
})
const ended=new Promise((resolve,reject)=>{
  child.once('error',reject)
  child.once('close',code=>resolve(code))
})
const send=(request_id,subtype)=>child.stdin.write(
  JSON.stringify({type:'control_request',request_id,request:{subtype}})+'\n')
const timer=setTimeout(()=>child.kill(),20000)
let initialized=false,connected=false,pending
try {
  send('init','initialize')
  for await (const line of createInterface({input:child.stdout,crlfDelay:Infinity})) {
    const event=JSON.parse(line)
    if(event.type!=='control_response') continue
    const {request_id,response}=event.response
    if(request_id==='init') {
      assert(response.commands.some(item=>item.name==='super-swarm:swarm'),'Skill missing')
      const agents=response.agents.map(a=>a.name)
      assert(agents.includes('super-swarm:worker')&&agents.includes('super-swarm:verifier'),'Agent definitions missing')
      initialized=true
      console.log('Claude Code',response.claude_code_version,'loaded super-swarm:swarm, worker and verifier.')
      send('status','mcp_status')
    } else if(request_id==='status') {
      const entry=response.mcpServers?.find(s=>s.name==='plugin:super-swarm:swarm')
      if(!entry||entry.status==='pending') {
        pending=setTimeout(()=>{if(child.stdin.writable) send('status','mcp_status')},350)
        continue
      }
      assert.equal(entry.status,'connected')
      assert.deepEqual(entry.tools.map(t=>t.name).sort(),tools.map(t=>t.name).sort())
      connected=true
      console.log('Connected to',entry.name,'with',entry.tools.length,'tools.')
      child.stdin.end()
    }
  }
  assert.equal(await ended,0)
  assert(initialized&&connected,'Client did not complete initialization')
} finally {
  clearTimeout(timer)
  clearTimeout(pending)
  if(child.exitCode===null) child.kill()
  await ended
}
