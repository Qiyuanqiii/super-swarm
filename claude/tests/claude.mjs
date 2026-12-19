// Exercise the native client without inheriting a real account, settings or provider.
import {execFile} from 'node:child_process'
import {mkdirSync,mkdtempSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {promisify} from 'node:util'
import assert from 'node:assert/strict'

const exec = promisify(execFile)
export const root = path.resolve(import.meta.dirname,'..')
export const plugin = path.join(root,'claude-swarm')
export const executable = process.env.CLAUDE_EXE

export function profile() {
  const parent = realpathSync(tmpdir())
  const home = mkdtempSync(path.join(parent,'super swarm 测试-'))
  const cwd = path.join(home,'project')
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(PATH|PATHEXT|COMSPEC|SYSTEMROOT|WINDIR|SYSTEMDRIVE|PROGRAMFILES(\(X86\))?|PROGRAMDATA|CLAUDE_CODE_GIT_BASH_PATH|LANG)$/i.test(key)))
  Object.assign(env,{
    HOME:home,USERPROFILE:home,APPDATA:path.join(home,'roaming'),LOCALAPPDATA:path.join(home,'local'),
    CLAUDE_CONFIG_DIR:path.join(home,'.claude'),TEMP:path.join(home,'temp'),TMP:path.join(home,'temp'),
    TMPDIR:path.join(home,'temp'),CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',DISABLE_AUTOUPDATER:'1',
    DISABLE_TELEMETRY:'1',ANTHROPIC_BASE_URL:'http://127.0.0.1:1',ANTHROPIC_API_KEY:'sk-ant-local-fixture-only',
    CLAUDE_CODE_DISABLE_FAST_MODE:'1',API_MAX_RETRIES:'0',NO_PROXY:'127.0.0.1,localhost'
  })
  for(const dir of [cwd,env.APPDATA,env.LOCALAPPDATA,env.CLAUDE_CONFIG_DIR,env.TEMP]) mkdirSync(dir)
  writeFileSync(path.join(cwd,'sample.txt'),'name,quantity\npear,8\napple,12\n')
  async function run(program,args,extra={}) {
    const pending = exec(program,args,{cwd,env:{...env,...extra},windowsHide:true,timeout:90000,maxBuffer:8*1024*1024})
    pending.child.stdin.end()
    return pending
  }
  return {cwd,home,env,run,claude:args=>run(executable,args),close() {
    assert.equal(realpathSync(home),home)
    assert.equal(path.dirname(home),parent)
    rmSync(home,{recursive:true,maxRetries:6,retryDelay:200})
  }}
}

// The only model endpoint used by the fixture is a loopback Messages API stub.
// Tool decisions are scripted. The CLI still launches its real Agents and MCP.
export async function messages(route) {
  let failure, counter = 0
  const server = createServer(async(req,res)=>{
    try {
      if(!req.url.startsWith('/v1/messages')) return res.writeHead(404).end()
      const chunks=[]
      for await(const chunk of req) chunks.push(chunk)
      const body = JSON.parse(Buffer.concat(chunks))
      if(req.url.includes('count_tokens')) return res.writeHead(200,{'content-type':'application/json'}).end('{"input_tokens":40}')
      const block = await route(body)
      const msg = {id:'msg_test_'+(++counter),type:'message',role:'assistant',model:body.model,content:[],
        stop_reason:null,stop_sequence:null,usage:{input_tokens:80,output_tokens:0}}
      const reason = block.type==='tool_use'?'tool_use':'end_turn'
      if(!body.stream) {
        res.writeHead(200,{'content-type':'application/json'})
        return res.end(JSON.stringify({...msg,content:[block],stop_reason:reason,usage:{input_tokens:80,output_tokens:20}}))
      }
      res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache'})
      const send = (type,fields={})=>res.write('event: '+type+'\ndata: '+JSON.stringify({type,...fields})+'\n\n')
      send('message_start',{message:msg})
      const isText=block.type==='text'
      send('content_block_start',{index:0,content_block:isText?{type:'text',text:''}:{...block,input:{}}})
      send('content_block_delta',{index:0,delta:isText?{type:'text_delta',text:block.text}:{type:'input_json_delta',partial_json:JSON.stringify(block.input)}})
      send('content_block_stop',{index:0})
      send('message_delta',{delta:{stop_reason:reason,stop_sequence:null},usage:{output_tokens:20}})
      send('message_stop')
      res.end()
    } catch(error) {
      failure??=error
      res.writeHead(400,{'content-type':'application/json'}).end('{"type":"error","error":{"type":"invalid_request_error","message":"fixture failed"}}')
    }
  })
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve))
  return {
    url:'http://127.0.0.1:'+server.address().port,
    close() {server.close();server.closeAllConnections();if(failure) throw failure}
  }
}
