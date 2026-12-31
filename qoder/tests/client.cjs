const fs=require('node:fs'),path=require('node:path'), assert=require('node:assert/strict')
const {spawn}=require('node:child_process'), {createInterface}=require('node:readline')
const root=process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname,'../qoder-swarm')
const out=path.resolve(__dirname,'../.check')
fs.mkdirSync(out,{recursive:true})
const get=f=>fs.readFileSync(path.join(root,f),'utf8')
const manifest=JSON.parse(get('.qoder-plugin/plugin.json'))
assert.equal(manifest.name,'qoder-swarm')
assert.equal(manifest.version,require('../package.json').version)
assert.equal(manifest.displayName,'SuperSwarm')
assert(fs.existsSync(path.join(root,'assets/logo.png')))
for(const field of ['skills','mcpServers']) assert(fs.existsSync(path.resolve(root,manifest[field])))
for(const name of ['skills/swarm','members/member']){
 const header=get(name+'/SKILL.md').match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n/)[1]
 assert.ok(header.includes('name: '+path.basename(name)))
 assert.ok(JSON.parse(header.match(/^description: (".*")$/m)[1]).length>10)
}
const config=JSON.parse(get(manifest.mcpServers)).mcpServers.swarm
const args=config.args.map(s=>s.replace('$'+'{QODER_PLUGIN_ROOT}',root))
assert.ok(fs.statSync(args.at(-1)).isFile())
const temp=fs.mkdtempSync(path.join(out,'test-'))
const clients=new Set()
let seq=0
async function connect(app=false) {
 const child=spawn(config.command,args,{windowsHide:true,cwd:temp,env:{...process.env,QODER_CONFIG_DIR:temp,CODEX_HOME:path.join(temp,'must-not-write')}})
 clients.add(child)
 const pending=new Map()
 let stderr=''
 child.stderr.on('data',d=>stderr+=d.toString())
 child.on('exit',code=>{for(const task of pending.values())task.reject(Error('Host exited '+code+' '+stderr));clients.delete(child)})
 const reader=createInterface({input:child.stdout})
 reader.on('line',data=>{
   const {id,result,error}=JSON.parse(data), p=pending.get(id); assert.ok(p)
   pending.delete(id);clearTimeout(p.t)
   if(error)p.reject(Error(error.message));else p.resolve(result)
 })
 const rpc=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++seq, t=setTimeout(()=>reject(Error(method+' timed out '+stderr)),10000)
   pending.set(id,{resolve,reject,t});child.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')
 })
 const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:app?{extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html;profile=mcp-app']}}}:{}})
 child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n')
 assert.equal(init.serverInfo.version,manifest.version)
 const {tools}=await rpc('tools/list')
 assert.equal(tools.length,app?9:7)
 const call=(name,args,meta)=>rpc('tools/call',{name,arguments:args,_meta:meta})
 const use=async(name,args={},failure=null,meta={'com.qoder/turnContext':{sessionId:'mock-chat'}})=>{
   const result=await call(name,args,meta),v=JSON.parse(result.content[0].text)
   if(failure){assert.equal(result.isError,true,name+' should fail');assert.match(v.error,failure)}
   else assert.ok(!result.isError,name+' '+(v.error||''))
   return v
 }
 return {tools,use,call,rpc,child}
}
async function close() {
 const active=[...clients]
 await Promise.all(active.map(c=>new Promise((resolve,reject)=>{c.on('close',code=>code===0?resolve():reject(Error('server failed '+code)));c.stdin.end()})))
 assert.equal(fs.existsSync(path.join(temp,'must-not-write')),false)
 assert.equal(path.dirname(fs.realpathSync(temp)),fs.realpathSync(out))
 fs.rmSync(temp,{recursive:true,maxRetries:4})
}
module.exports={connect,close,manifest,temp,out,root,get}
