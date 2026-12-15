'use strict'
// Loaded only inside Qoder. The browser dashboard keeps its per-board HTTP link.
window.swarmHost = (() => {
  const pending = new Map()
  let serial=0, ready=false, disposed=false, run='', poll
  const send=msg=>parent.postMessage({jsonrpc:'2.0', ...msg},'*')
  function request(method,params) {
    if(disposed || pending.size>=4) return Promise.reject(Error('未连接'))
    const id='qs-'+(++serial)
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id); reject(Error('请求超时'))},10000)
      pending.set(id,{resolve,reject,timer})
      send({id,method,params})
    })
  }
  function dispose() {
    disposed=true
    clearTimeout(poll)
    clearTimeout(timer)
    window.removeEventListener('message',receive)
    for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('已关闭'))}
    pending.clear()
    pause()
  }
  function receive(event) {
    if(event.source!==parent || disposed || event.data?.jsonrpc!=='2.0') return
    const {method,params,id,error,result}=event.data
    if(!method && pending.has(id)) {
      const p=pending.get(id)
      clearTimeout(p.timer)
      pending.delete(id)
      return error?p.reject(Error('请求失败')):p.resolve(result)
    }
    if(method==='ui/notifications/host-context-changed' && ['light','dark'].includes(params?.theme) && !pref('theme')) theme(params.theme)
    if(method==='ui/resource-teardown') {
      send({id,result:{}})
      dispose()
    } else if(method==='ping') send({id,result:{}})
    else if(method && id!==undefined) send({id,error:{code:-32601,message:'Unsupported method'}})
  }
  async function read(args) {
    if(!ready) throw Error('未连接')
    const res=await request('tools/call',{name:'read_board',arguments:args})
    if(res?.isError || !res?.structuredContent) throw Error('无法读取看板')
    return res.structuredContent
  }
  async function connect() {
    if(ready) return
    const res=await request('ui/initialize',{protocolVersion:'2026-01-26',
      appInfo:{name:'qoder-swarm',version:'2.1.0'},appCapabilities:{availableDisplayModes:['fullscreen']}})
    if(res?.protocolVersion!=='2026-01-26' || !res.hostCapabilities?.serverTools) throw Error('此窗口未提供看板工具，请从 Qoder 桌面端打开。')
    if(['light','dark'].includes(res.hostContext?.theme) && !pref('theme')) theme(res.hostContext.theme)
    ready=true
    send({method:'ui/notifications/initialized',params:{}})
  }
  function start() {
    window.addEventListener('message',receive)
    window.addEventListener('pagehide',dispose,{once:true})
    const hub=el('dialog','run-picker')
    hub.setAttribute('aria-label','选择协作看板')
    const brand=document.querySelector('.brand')
    const button=el('button','brand')
    button.type='button'
    button.setAttribute('aria-label','切换看板')
    button.append(...brand.childNodes,icon('down'))
    brand.replaceWith(button)
    const top=el('div','run-top'), list=el('div','run-list')
    const title=el('h2','','协作看板')
    const refresh=el('button','text-btn','刷新')
    const close=el('button','icon-btn')
    close.append(icon('close'))
    close.setAttribute('aria-label','返回看板')
    close.onclick=()=>hub.close()
    top.append(title,refresh,close)
    hub.append(top,list)
    document.body.append(hub)
    hub.oncancel=e=>{if(!run)e.preventDefault()}
    hub.onclose=()=>clearTimeout(poll)
    function choose(next) {
      hub.close()
      if(next===run) return
      run=next
      resetBoard()
      update()
    }
    async function show(auto=false) {
      clearTimeout(poll)
      close.hidden=!run
      if(!hub.open) hub.showModal()
      refresh.disabled=true
      try {
        await connect()
        const {runs}=await read({})
        if(!hub.open || disposed) return
        if(auto && (runs.length===1 || (runs[0]?.state==='running' && runs[1]?.state!=='running'))) return choose(runs[0].id)
        list.replaceChildren()
        if(!runs.length) {
          const image=button.querySelector('img').cloneNode()
          image.width=image.height=96
          const empty=el('div','first-run')
          empty.append(image,el('strong','','Qoder Swarm'),el('p','','在对话中输入「用 Swarm 协作」并描述任务。'))
          list.append(empty)
          poll=setTimeout(()=>{if(!disposed && hub.open) show(true)},6000)
          return
        }
        for(const item of runs) {
          const row=el('button','run-row')
          row.setAttribute('aria-current',String(item.id===run))
          const info=el('span')
          info.append(el('strong','',item.title),el('small','',fullTime(item.updated)))
          row.append(info,el('span','',states[item.state]||item.state))
          row.onclick=()=>choose(item.id)
          list.append(row)
        }
      } catch(error) {
        if(!disposed) list.replaceChildren(el('p','empty',error.message))
      } finally { refresh.disabled=false }
    }
    refresh.onclick=button.onclick=()=>show()
    show(true)
  }
  return {start, get id(){return run},get closed(){return disposed},snapshot:(id,after)=>read({id,after})}
})()
