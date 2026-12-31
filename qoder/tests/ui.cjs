const {connect,close,temp,manifest,out}=require('./client.cjs')
const path=require('node:path'),assert=require('node:assert/strict')
const {chromium}=require('playwright')
let browser
;(async()=>{
 const [client,app]=await Promise.all([connect(),connect(true)])
 const {resources}=await app.rpc('resources/list')
 assert.equal(resources.length,1)
 assert.equal(resources[0].name,manifest.displayName)
 const {tools}=await app.rpc('tools/list')
 assert.equal(tools.find(t=>t.name==='open_board').title,manifest.displayName)
 const {contents:[resource]}=await app.rpc('resources/read',{uri:resources[0].uri})
 assert.equal(resource._meta['qoder/ui'].preferredDisplayMode,'fullscreen')
 assert(!/src="\.\/|href="\.\/|<script src/i.test(resource.text))
 const browserErrors=[]
 browser=await chromium.launch({executablePath:process.env.TEST_BROWSER,headless:true})
 const page=await browser.newPage({viewport:{width:1140,height:780}})
 page.setDefaultTimeout(4700)
 page.on('pageerror',error=>{browserErrors.push(error.message);console.error(error.message)})
 page.on('request',r=>{if(!/^(data:|blob:|about:)/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:'))browserErrors.push('unexpected network')})
 // Navigate before assigning srcdoc so Chromium can isolate the sandboxed frame.
 const host='http://127.0.0.1:8089/host'
 await page.route(host,route=>route.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}iframe{border:0;width:100%;height:100vh;display:block}</style><iframe sandbox="allow-scripts"></iframe>'}))
 await page.goto(host)
 let appInfo
 await page.exposeFunction('toHost',async({method,params})=>{
   if(method!=='ui/initialize') return app.rpc(method,params)
   appInfo=params.appInfo
   return {protocolVersion:'2026-01-26',hostCapabilities:{serverTools:{}},hostContext:{theme:'light'}}
 })
 await page.evaluate(html=>{
   const frame=document.querySelector('iframe')
   window.onmessage=async event=>{
     if(event.source!==frame.contentWindow) return
     const r=event.data
     if(!r.id || !r.method) return
     const result=await window.toHost(r)
     event.source.postMessage({jsonrpc:'2.0',id:r.id,result},'*')
   }
   frame.srcdoc=html
 },resource.text)
 const frame=page.frameLocator('iframe')
 await frame.locator('.first-run').waitFor()
 assert.deepEqual(appInfo,{name:manifest.name,version:manifest.version})
 await page.screenshot({path:path.join(out,'app-empty.png')})
 const make=title=>client.use('start',{title,workspace:temp,goal:'使用已知样例比对两份清单的行数。'},null,{})
 const run=await make('核对清单')
 const go=(name,args={},roleKey=run.roleKey)=>client.use(name,{id:run.id,roleKey,...args})
 const a=await go('assign',{name:'tests',brief:'核对清单条数'})
 const member=await client.use('work',{action:'join',id:run.id,invite:a.invite})
 await go('post',{to:['coordinator'],kind:'question',text:'这份清单需要计入表头吗？'},member.roleKey)
 await go('post',{to:['tests'],kind:'decision',text:'只计数据行，表头单独核对。'})
 await go('work',{action:'block',task:'tests',revision:1,text:'发现空行，正在确认。'},member.roleKey)
 await go('work',{action:'submit',task:'tests',revision:1,text:'两份清单的有效行数一致。',evidence:['去掉表头与空行后均为 8 行']},member.roleKey)
 const v=await go('assign',{name:'verifier',brief:'独立核对原表行数'})
 const rev=await client.use('work',{action:'join',id:run.id,invite:v.invite})
 await go('work',{action:'review',round:rev.round,verdict:'pass',text:'已核对原表。',evidence:['逐行核对两份样例，均为 8 行']},rev.roleKey)
 await frame.locator('.run-top .text-btn').click()
 if(await frame.locator('dialog[open]').count())await frame.locator('.run-row').first().click()
 await frame.locator('#content').waitFor()
 assert.equal(await frame.locator('#title').textContent(),run.title||'核对清单')
 const waitFaces=async fr=>{
   const faces=fr.locator('#feed canvas.avatar')
   await faces.first().waitFor()
   await faces.first().evaluate(canvas=>new Promise((resolve,reject)=>{
     const start=performance.now()
     function ready(){
       const all=[...canvas.ownerDocument.querySelectorAll('#feed canvas.avatar')]
       if(all.length && all.every(c=>c.width===c.height && c.width>1 &&
         c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n!==0))) return resolve()
       if(performance.now()-start>4000) return reject(Error('Avatar rendering timed out'))
       requestAnimationFrame(ready)
     }
     ready()
   }))
   return faces.evaluateAll(items=>items.map(c=>Number(c.dataset.face)))
 }
 const cells=await waitFaces(frame)
 assert([2,0,5,6,7,8].every(k=>cells.includes(k)),JSON.stringify(cells))
 const snap=async name=>page.screenshot({path:path.join(out,name+'.png')})
 assert.equal(await frame.locator('.brand span').textContent(),manifest.displayName)
 await snap('app-desktop')
 for(const view of ['members','tasks','knowledge','graph','board']){
   await frame.locator('[data-view="'+view+'"]').click()
   await frame.locator('#'+view).waitFor()
 }
 await page.setViewportSize({width:360,height:740})
 await frame.locator('#theme').click()
 await page.waitForTimeout(210)
 await snap('app-mobile')
 assert(await frame.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth))
 const alt=await make('第二个任务')
 await frame.locator('button.brand').click()
 await frame.getByRole('button',{name:/第二个任务/}).click()
 await frame.locator('#title').filter({hasText:'第二个任务'}).waitFor()
 assert(!(await frame.locator('#feed').textContent()).includes('这份清单需要计入表头吗'))
 assert.equal(await frame.locator('#feed [data-seq]').count(),1)
 await frame.locator('button.brand').click()
 await frame.getByRole('button',{name:/核对清单/}).click()
 await frame.locator('#title').filter({hasText:'核对清单'}).waitFor()
 await go('control',{action:'finish',text:'验收完成'})
 await frame.locator('#connection').filter({hasText:'已归档'}).waitFor()
 const {url}=await go('board',{view:'live'})
 await page.setViewportSize({width:1130,height:800})
 await page.goto(url)
 const live=await waitFaces(page)
 assert(live.includes(2)&&live.includes(7))
 assert.equal(browserErrors.length,0,browserErrors.join('\n'))
 console.log('PASS: local browser + sandboxed MCP app, empty, light/dark, 1140px & 360px, 5 views, swap boards, live update, role and event sprites',cells.join(','))
})().finally(async()=>{await browser?.close();await close()}).catch(e=>{console.error(e.message,e.stack?.split('\n').slice(1,4));process.exitCode=1})
