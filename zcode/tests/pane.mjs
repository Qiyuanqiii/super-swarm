// Emulate only the host-side MCP Apps handshake. The frame uses the bundled
// SDK, the packaged HTML and the real Super Swarm stdio process.
import assert from 'node:assert/strict'
import {mkdtempSync,realpathSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {chromium} from 'playwright'
import {connect} from './client.mjs'

const parent=realpathSync(tmpdir())
const cwd=mkdtempSync(path.join(parent,'super-swarm-pane-'))
const client=await connect(cwd,{ui:true})
let browser
try {
  const launch=args=>client.rpc('tools/call',{name:'open_board',arguments:args})
  const demo=await launch({})
  const {resources}=await client.rpc('resources/list')
  const {contents}=await client.rpc('resources/read',{uri:resources[0].uri})
  browser=await chromium.launch({executablePath:process.env.TEST_BROWSER})
  const page=await browser.newPage({viewport:{width:410,height:810},reducedMotion:'reduce'})
  page.setDefaultTimeout(8000)
  // Use a committed origin for Chromium's isolated sandboxed frame.
  const host='http://127.0.0.1:8089/host'
  await page.route(host,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}iframe{border:0;width:100%;height:100vh;display:block}</style><iframe sandbox="allow-scripts"></iframe>'}))
  await page.goto(host)
  const errors=[],calls=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(!r.url().startsWith('data:')) errors.push('Unexpected network request')})
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text().slice(0,180))})
  await page.exposeFunction('readResource',async params=>{
    assert.match(params.uri,/^swarm:\/\/board\/[a-f0-9]{48}\/\d+$/)
    calls.push('read')
    return client.rpc('resources/read',params)
  })
  await page.evaluate(html=>{
    const frame=document.querySelector('iframe')
    const post=msg=>frame.contentWindow.postMessage({jsonrpc:'2.0',...msg},'*')
    window.deliver=result=>post({method:'ui/notifications/tool-result',params:result})
    window.theme=theme=>post({method:'ui/notifications/host-context-changed',params:{theme}})
    addEventListener('message',async e=>{
      if(e.source!==frame.contentWindow) return
      const {method,id,params}=e.data
      if(method==='ui/initialize') {
        post({id,result:{protocolVersion:params.protocolVersion,hostInfo:{name:'test',version:'1.0.0'},
          hostCapabilities:{serverResources:{},experimental:{'zcode/surface':{id:'board'}}},
          hostContext:{theme:'dark',displayMode:'fullscreen'}}})
      } else if(method==='ui/notifications/initialized') {
        // Direct launch through the sidebar has no tool input or result.
      } else if(method==='resources/read') {
        post({id,result:await window.readResource(params)})
      } else if(method==='tools/call') {
        throw Error('Unexpected tool invocation')
      } else if(id!==undefined) post({id,error:{code:-32601,message:'Unsupported host method'}})
    })
    const csp="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:;"
    frame.srcdoc=html.replace('<head>','<head><meta http-equiv="Content-Security-Policy" content="'+csp+'">')
  },contents[0].text)
  const app=page.frameLocator('iframe')
  const deliver=result=>page.evaluate(result=>window.deliver(result),result)
  try {
    await app.locator('#title').filter({hasText:'示例 · 核对安装清单'}).waitFor()
    assert.deepEqual(calls,[])
    assert.equal(await app.locator('html').getAttribute('data-theme'),'dark')
    await app.locator('#show-stickers').click()
    await app.getByRole('dialog').getByRole('button',{name:'退回修改'}).click()
    await app.locator('#sticker-preview img').evaluate(img=>img.decode())
    await app.locator('#hide-stickers').click()
    assert.deepEqual(calls,[])
    for(const event of ['pass','changes']){
      const img=app.locator('#feed li:has([data-kind="'+event+'"]) img').first()
      await img.waitFor()
      assert(await img.evaluate(async el=>{await el.decode();return el.naturalWidth>=1024}))
    }
    const overflow=await app.locator('body').evaluate(el=>el.scrollWidth-el.clientWidth)
    assert(overflow<=1)
    await app.locator('#query').fill('示例')
    await app.locator('[data-view=graph]').click()
    await app.locator('#back').click()
    await page.evaluate(()=>window.theme('light'))
    await app.locator('html[data-theme=light]').waitFor()
    const {id,roleKey}=await client.call('start',{workspace:cwd,title:'实际任务',goal:'查看共享看板'})
    const main=(name,args)=>client.call(name,{id,roleKey,...args})
    const {url}=await main('board',{view:'live'})
    const live=await launch({url})
    await deliver(live)
    await app.locator('#title').filter({hasText:'实际任务'}).waitFor()
    assert.equal(await app.locator('#query').inputValue(),'')
    assert.equal(await app.locator('#feed img.reaction').count(),0)
    assert.equal(await app.locator('#feed li').count(),1)
    await main('post',{text:'<img src=x onerror=alert(1)> 增量消息'})
    await app.locator('#feed').getByText(/增量消息/).waitFor()
    assert.equal(await app.locator('img[src=x]').count(),0)
    await main('control',{action:'stop',text:'本次验收结束'})
    await app.locator('#feed').getByText(/本次验收结束/).waitFor()
    await deliver(demo)
    await app.locator('#title').filter({hasText:'示例 · 核对安装清单'}).waitFor()
    assert(!await app.locator('#feed').getByText(/增量消息/).count())
    assert(calls.length>=4)
    assert.deepEqual(errors,[])
    console.log('PASS sandboxed MCP Apps frame: SDK handshake, dark/light, both stickers, replay, run switching, live updates, no external requests')
  } catch(error) {
    console.error({calls,errors,loading:await app.locator('#loading').textContent({timeout:1000}).catch(()=>null)})
    throw error
  }
} finally {
  await browser?.close()
  await client.close()
  assert.equal(realpathSync(cwd),cwd)
  assert.equal(path.dirname(cwd),parent)
  rmSync(cwd,{recursive:true,maxRetries:5})
}
