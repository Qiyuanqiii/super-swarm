window.__ModuleLoader__.load({
  id: '@local/dsh-swarm',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const atlas = require.asset('plugins/@local/dsh-swarm/assets/portraits.png')
    const css = `
    .swarm-open,.swarm-modal button,.swarm-modal a{appearance:none;display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border:0;background:none;color:inherit;border-radius:9px;cursor:pointer;font:inherit;font-size:13px;line-height:20px;text-decoration:none;-webkit-app-region:no-drag}
    .swarm-open:hover,.swarm-modal button:hover,.swarm-modal a:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.13))}
    .swarm-open:focus-visible,.swarm-modal :focus-visible{outline:2px solid #779af7;outline-offset:1px}
    .swarm-face{width:23px;height:23px;flex:none;border-radius:50%;background-color:white;background-size:300% 300%;background-position:0 0}
    .swarm-modal{width:min(1420px,96vw);max-width:none;height:min(1000px,94vh);max-height:none;margin:auto;padding:0;color:var(--dsw-alias-label-primary,CanvasText);background:var(--dsw-alias-bg-layer-2,Canvas);border:1px solid var(--dsw-alias-border-l3,#80808050);border-radius:16px;box-shadow:0 15px 80px #0005;overflow:hidden}
    .swarm-modal[open]{display:flex;flex-direction:column}
    .swarm-modal::backdrop{background:var(--dsw-alias-bg-mask-1,rgba(7,11,20,.46))}
    .swarm-modal header{display:flex;align-items:center;gap:6px;min-height:41px;padding:3px 10px 3px 17px;border-bottom:1px solid #8883}
    .swarm-modal header span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-secondary,inherit);font-size:13px}
    .swarm-modal iframe{width:100%;flex:1;min-height:0;border:0}
    .swarm-modal.swarm-small{width:min(460px,92vw);height:fit-content}
    .swarm-modal.swarm-result{width:min(620px,92vw);height:fit-content;max-height:82vh}
    .swarm-output{overflow:auto;padding:17px 21px 22px;line-height:1.9;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere;user-select:text}
    .swarm-notice{position:fixed;z-index:9999;inset:auto auto 34px 50%;transform:translateX(-50%);max-width:min(520px,90vw);border-radius:12px;background:#262e45;color:#fff;box-shadow:0 5px 25px #0003;padding:11px 18px;pointer-events:none;font-size:14px}
    .swarm-empty{display:grid;justify-items:center;text-align:center;padding:12px 30px 38px;gap:14px}
    .swarm-empty .swarm-face{width:90px;height:90px;background-position:50% 0}
    .swarm-empty strong{font-size:18px;font-weight:600}
    .swarm-empty p{margin:0;line-height:1.65;font-size:14px;white-space:pre-wrap;overflow-wrap:anywhere}
    .swarm-empty code{padding:8px 12px;border-radius:8px;background:rgba(128,128,128,.11);font-size:13px;user-select:text}
    .swarm-empty .swarm-demo{background:rgba(109,135,230,.14);font-weight:500;padding:6px 14px}
    .swarm-empty .swarm-demo:hover{background:rgba(109,135,230,.24)}
    @media(max-width:740px){.swarm-open span:last-child{display:none}.swarm-modal{border-radius:10px;width:99vw;height:98vh}}
    `
    const face = () => h('span',{className:'swarm-face','aria-hidden':true,style:{backgroundImage:'url("' + atlas + '")'}})

    function parseBoard(result) {
      const value = result?.text || ''
      if (result?.kind === 'error') return {error:value || '无法打开看板。'}
      if (value.startsWith('Swarm 看板 · 暂无协作\n')) return {}
      // Command text can include user content. Only the plugin's exact
      // two-line reply and capability URL are eligible for a frame.
      const match = /^Swarm 看板 · ([^\r\n]+)\n(http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/[a-f0-9]{48}\/)$/.exec(value)
      if (match && Number(match[3]) <= 65535) return {title:match[1],url:match[2]}
    }

    return {
      inject:['slots'],
      apply(ctx) {
        let view = null
        const listeners = new Set()
        const subscribe = fn => { listeners.add(fn); return ()=>listeners.delete(fn) }
        const snapshot = ()=>view
        function show(next) {
          view = next
          for (const fn of listeners) fn()
        }
        function Overlay() {
          const state = React.useSyncExternalStore(subscribe,snapshot,snapshot)
          const ref = React.useRef(null)
          const modal = Boolean(state && !state.notice)
          React.useEffect(()=>{
            if (!state?.notice) return
            const timer = setTimeout(()=>{ if (view === state) show(null) },3600)
            return ()=>clearTimeout(timer)
          },[state])
          React.useEffect(()=>{
            const dialog = ref.current
            if (!modal || !dialog) return
            dialog.showModal()
            return ()=> { if (dialog.open) dialog.close() }
          },[modal])
          const close = ()=>show(null)
          return h(React.Fragment,null,h('style',null,css),
            state?.notice && h('div',{className:'swarm-notice',role:'status'},state.notice),
            modal && h('dialog',{
              className:'swarm-modal' + (state.url ? '' : state.text ? ' swarm-result' : ' swarm-small'),ref,
              'aria-label':state.text ? state.title : 'Swarm 看板',onCancel:close,
              onMouseDown:event=>{ if (event.target === event.currentTarget) close() }
            },h('header',null,h('span',null,state.title || 'Swarm'),
              state.url && h('a',{href:state.url,target:'_blank',rel:'noreferrer noopener'},'在浏览器打开'),
              h('button',{type:'button',onClick:close,'aria-label':state.text ? '关闭' : '关闭看板'},'关闭')),
            state.text ? h('section',{className:'swarm-output',tabIndex:0},state.text) : state.url ? h('iframe',{
              title:'DSH 蜂群实时看板',src:state.url + 'embed',referrerPolicy:'no-referrer',
              sandbox:'allow-scripts allow-same-origin',allow:'clipboard-write'
            }) : h('section',{className:'swarm-empty'},
              face(),h('strong',null,state.error ? '无法打开看板' : '当前对话还没有协作'),
              h('p',null,state.error || '在输入框中用 /swarm 加上任务开始协作。'),
              !state.error && h('code',null,'/swarm 核对 README 的安装步骤'),
              !state.error && h('button',{className:'swarm-demo',type:'button',onClick:state.example},'查看示例'))))
        }
        ctx.slots.inject('shell.overlay',()=>ctx.slots.register({
          name:'shell.overlay',id:'dsh-swarm.board'
        },Overlay))
        ctx.inject(['remote','remote.commands'], scope=>{
          const present = (sessionId,board)=>show({...board,example:()=>open(sessionId,'demo')})
          async function open(sessionId,action) {
            try {
              const reply = await scope.remote.commands.execute(sessionId,'/swarm ' + action,[])
              if (!reply.ok) throw new Error(reply.error.message)
              present(sessionId,parseBoard(reply.value?.result) || {error:'未收到看板地址，请确认 DSH 蜂群插件已启用。'})
            } catch (error) {
              show({error:error.message})
            }
          }
          scope.on('command/executed',(id,name,result)=>{
            if (name !== 'swarm' || result?.kind !== 'success') return
            const board = parseBoard(result)
            if (board) return present(id,board)
            // An empty desktop session has no transcript to display command results.
            const text = result.text
            if (!text) return
            if (/^(?:Swarm 已|Swarm 进行中|已关闭 Swarm|已有协作|已交给 Swarm|补充要求已交给)/.test(text)) {
              return show({notice:text})
            }
            show({title:text.startsWith('/swarm <') ? 'Swarm 命令' : 'Swarm',text})
          })
          function Button({sessionId,useSession,useProjection}) {
            const [busy,setBusy] = React.useState(false)
            const isChild = useSession(s=>s.subagent != null)
            const preset = useProjection('agentPreset')
            if (isChild || !sessionId || (preset && !['development','standard','ptc','ctf'].includes(preset))) return null
            async function onClick() {
              setBusy(true)
              try { await open(sessionId,'board') } finally { setBusy(false) }
            }
            return h('button',{type:'button',className:'swarm-open',onClick,disabled:busy,
              'aria-label':'打开 Swarm 看板','aria-haspopup':'dialog'},face(),h('span',null,'Swarm'))
          }
          for (const slot of ['conversation.hero.options','conversation.session.header.utilities']) {
            scope.slots.inject(slot,()=>scope.slots.register({name:slot,id:'dsh-swarm.open',order:40},Button))
          }
        })
      }
    }
  }
})
