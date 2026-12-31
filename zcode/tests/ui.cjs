const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require('playwright')
const {createEngine} = require(path.resolve(process.env.ZCODE_SWARM_ROOT || path.join(__dirname,'../zcode-swarm'),'lib/engine.mjs'))

async function example(engine) {
  const {id,roleKey} = await engine.call('start',{
    workspace:__dirname, title:'核对两份清单', goal:'核对导出前后的数据行数，确认表头与空行的处理方式。'
  })
  const as = key => (name,args) => engine.call(name,{id,roleKey:key,...args})
  const main = as(roleKey)
  async function join(name,brief) {
    const {invite} = await main('assign',{name,brief})
    const member = await engine.call('work',{action:'join',id,invite})
    return as(member.roleKey)
  }
  const worker = await join('tests','逐行核对导出前后的清单。')
  await worker('post',{kind:'question',to:['coordinator'],text:'是否计入表头？'})
  await main('post',{kind:'decision',to:['tests'],tags:['计数规则'],text:'只计数据行，跳过表头和空行。'})
  const submit = {action:'submit',task:'tests',revision:1,text:'两份清单的数据行数一致。',evidence:['两份清单各有 8 行数据。']}
  await worker('work',submit)
  const reviewer = await join('verifier','独立核对原始清单。')
  await reviewer('work',{action:'review',task:'tests',revision:1,verdict:'changes',
    text:'请补充空行的位置。',evidence:['第二份清单中有一处空行，核对记录尚未标明。']})
  const {url} = await main('board',{view:'live'})
  return {url,async finish() {
    const {tasks:[{revision}]} = await worker('board',{view:'packet'})
    await worker('work',{...submit,revision,text:'第 5 行为空，已从计数中排除。',evidence:['清单一 8 行，清单二跳过第 5 行后为 8 行。']})
    const {round} = await reviewer('board',{view:'packet'})
    await reviewer('work',{action:'review',round,verdict:'pass',text:'已按原始清单复核，行数一致。',evidence:['两份清单均有 8 行有效数据。']})
    await main('control',{action:'finish',text:'清单核对完成。'})
  }}
}

async function checkPortraits(page) {
  // Exercise the board's own canvas renderer at native size. An inked border
  // would cut off the character or include part of a neighbouring tile.
  const result=await page.evaluate(async()=>{
    await atlasReady
    const size=sheet.naturalWidth/3
    const faces=Array.from({length:9},(_,index)=>{
      const tile=avatar('coordinator')
      tile.dataset.face=index
      tile.style.cssText='position:fixed;top:0;left:0;visibility:hidden;width:'+size+'px;height:'+size+'px'
      document.body.append(tile)
      return tile
    })
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    return faces.map(tile=>{
      const {width:w,height:h}=tile
      const pixels=tile.getContext('2d').getImageData(0,0,w,h).data
      let ink=0,edge=0
      for(let i=0;i<w*h;i++){
        if(!pixels[i*4+3] || Math.min(pixels[i*4],pixels[i*4+1],pixels[i*4+2])>175) continue
        ink++
        if(i<w || i>=w*(h-1) || i%w===0 || i%w===w-1) edge++
      }
      tile.remove()
      return {w,h,ink,edge}
    })
  })
  for(const [i,tile] of result.entries()){
    assert(tile.w>=350 && tile.h===tile.w && tile.ink>1000,'Empty portrait '+i)
    assert.equal(tile.edge,0,'Portrait '+i+' touches a sheet boundary')
  }
}

async function exercise(page,width,height) {
  await page.setViewportSize({width,height})
  const select = async view => {
    await page.locator('[data-view="'+view+'"]').click()
    await page.locator('#'+view).waitFor()
    const overflow = await page.evaluate(() => [...document.querySelectorAll('body,.top,.primary,nav,.view:not([hidden]),.view:not([hidden]) > *')]
      .filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id || el.className || el.tagName))
    assert.deepEqual(overflow,[],width+'px '+view+' horizontal overflow: '+overflow)
  }
  const shot = async name => {
    if(process.env.TEST_SCREENSHOTS) await page.screenshot({path:path.join(process.env.TEST_SCREENSHOTS,name+'-'+width+'.png')})
  }
  const query = page.locator('#query')
  await select('board')
  await shot('board')
  await page.locator('#task-toggle').click()
  assert.match(await page.locator('#goal').innerText(),/导出前后/)
  await page.keyboard.press('Escape')
  await page.keyboard.press('/')
  assert(await query.evaluate(node=>node===document.activeElement))
  await query.fill('是否计入')
  assert.equal(await page.locator('#feed li').count(),1)
  assert.equal(await page.locator('#feed mark').innerText(),'是否计入')
  await page.locator('#clear').click()

  await select('tasks')
  await page.selectOption('#task-status','passed')
  assert.match(await page.locator('#pool').innerText(),/复核通过/)
  await query.fill('第 5 行')
  await page.locator('#pool .list mark').waitFor()
  await select('knowledge')
  await query.fill('计数规则')
  assert.match(await page.locator('#notes').innerText(),/跳过表头和空行/)
  await select('members')
  await page.locator('#people [data-key="tests"] .icon-btn').click()
  assert.equal(await page.inputValue('#filter'),'tests')
  await page.locator('#unfilter').click()
  if(width<=880) {
    await page.locator('#panel-toggle').click()
    await page.getByRole('dialog').waitFor()
    await page.keyboard.press('Escape')
    assert(await page.locator('#side').isHidden())
  }
  await select('graph')
  assert.equal(await page.locator('#canvas .point').count(),3)
  const last = Number(await page.inputValue('#step'))
  await page.locator('#back').click()
  assert.equal(Number(await page.inputValue('#step')),last-1)
  assert.match(await page.locator('#current').innerText(),/复核通过/)
  await shot('graph')
  await page.locator('#latest').click()
  assert.equal(Number(await page.inputValue('#step')),last)
  await page.locator('#canvas [data-point="tests"]').press('Enter')
  assert.equal(await page.inputValue('#filter'),'tests')
  await page.locator('#unfilter').click()
}

async function checkAlbum(page) {
  const opener=page.locator('#show-stickers')
  await opener.click()
  const dialog=page.getByRole('dialog')
  await dialog.waitFor()
  const options=dialog.locator('#sticker-choices button')
  assert.equal(await options.count(),11)
  for(let i=0;i<11;i++){
    await options.nth(i).click()
    assert.equal(await options.nth(i).getAttribute('aria-pressed'),'true')
    assert.equal(await dialog.locator('h2').textContent(),await options.nth(i).getAttribute('aria-label'))
    if(i<2) await dialog.locator('#sticker-preview img').evaluate(img=>img.decode())
    else await page.waitForFunction(index=>{
      const c=document.querySelector('#sticker-preview canvas')
      return c && Number(c.dataset.face)===index && c.width>=240 &&
        c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n)
    },i-2)
  }
  await page.keyboard.press('ArrowRight')
  await dialog.locator('#sticker-preview img[src="./yes.png"]').waitFor()
  assert(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth && d.scrollHeight<=d.clientHeight+1))
  if(process.env.TEST_SCREENSHOTS) await page.screenshot({path:path.join(process.env.TEST_SCREENSHOTS,'gallery-'+page.viewportSize().width+'.png')})
  await page.keyboard.press('Escape')
  await dialog.waitFor({state:'hidden'})
  assert(await opener.evaluate(b=>document.activeElement===b))
}

async function test(engine,browser) {
  const {url,finish} = await example(engine)
  assert.equal(new URL(url).hostname,'127.0.0.1')
  const page = await browser.newPage({viewport:{width:1320,height:840},colorScheme:'light',reducedMotion:'reduce'})
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror',err=>errors.push(err.message))
  page.on('request',req=>{if(!req.url().startsWith(url)) errors.push('Unexpected request outside board')})
  await page.goto(url)
  await page.locator('#content').waitFor()
  await checkPortraits(page)
  await checkAlbum(page)
  assert.equal(await page.title(),'核对两份清单 · SuperSwarm')
  await page.locator('#feed li:has([data-kind="changes"]) img[src="./no.png"]').waitFor()
  assert.equal(await page.locator('#feed img[src="./yes.png"]').count(),0)
  await finish()
  await page.locator('#connection').filter({hasText:'已归档'}).waitFor()
  assert(await page.locator('#pending').isHidden())
  for(const kind of ['pass','finish']) await page.locator('#feed li:has([data-kind="'+kind+'"]) img[src="./yes.png"]').waitFor()
  await page.locator('#feed img').evaluateAll(images=>Promise.all(images.map(img=>img.decode())))
  await exercise(page,1320,840)
  await page.locator('#theme').click()
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
  if(process.env.TEST_SCREENSHOTS) await page.screenshot({path:path.join(process.env.TEST_SCREENSHOTS,'board-dark-1320.png')})
  await exercise(page,360,740)
  await checkAlbum(page)
  await page.waitForFunction(()=>{
    const faces = [...document.querySelectorAll('#feed canvas.avatar')]
    return faces.length && faces.every(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(n=>n))
  })
  await page.route('**/portraits.png',route=>route.abort())
  await page.reload()
  await page.locator('#feed svg.avatar').first().waitFor()
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark')
  await page.route('**/data?after=*',route=>route.fulfill({status:404}))
  await page.reload()
  await page.locator('#loading').filter({hasText:'/swarm board'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS ZCode dashboard: review changes → pass → archive, search, filters, 5 views, replay, portraits, light/dark, 1320px & 360px')
}

;(async()=>{
  const engine = createEngine({filename:':memory:'})
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.TEST_BROWSER})
    await test(engine,browser)
  } finally {
    engine.close()
    await browser?.close()
  }
})().catch(error=>{console.error(error); process.exitCode=1})
