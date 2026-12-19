import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const script = readFileSync(new URL('../client.js',import.meta.url),'utf8')
const success = text=>({kind:'success',text})
const url = 'http://127.0.0.1:54444/' + 'c'.repeat(48) + '/'
const response = address=>success('Swarm 看板 · 本机测试\n'+address)

// Exercise the DSH loader boundary without a browser or a live account.
// The desktop check covers actual layout, native dialogs and iframe loading.
function render() {
  let loaded
  const window = {__ModuleLoader__:{load(mod){loaded=mod}}}
  runInNewContext(script,{window})
  assert.equal(loaded.id,'@local/dsh-swarm')
  const react = {
    Fragment:'fragment', createElement:(tag,props,...children)=>({tag,props,children}),
    useSyncExternalStore:(_subscribe,read)=>read(),useRef:()=>({}),useEffect:()=>{},useState:v=>[v,()=>{}]
  }
  const load = name=> { assert.equal(name,'react'); return react }
  load.asset = path=>path
  const slots = {}, events = {}, commands = []
  const ctx = {
    slots:{inject:(_name,fn)=>fn(),register:({name},fn)=>{slots[name]=fn}},
    inject:(_deps,fn)=>fn(ctx),
    on:(name,fn)=>{events[name]=fn},
    remote:{commands:{async execute(id,line,attachments) {
      assert.equal(attachments.length,0)
      commands.push([id,line])
      const result = line === '/swarm board' ? success('Swarm 看板 · 暂无协作\n开始') : response(url)
      return {ok:true,value:{result}}
    }}}
  }
  loaded.factory(load).apply(ctx)
  const button = (preset,child=false) => slots['conversation.hero.options']({
    sessionId:'session-local',useProjection:()=>preset,useSession:select=>select({subagent:child ? {} : null})
  })
  const send = (result,name='swarm')=>events['command/executed']('session-local',name,result)
  const find = (tag,match=()=>true)=>{
    function walk(node) {
      if (node?.tag === tag && match(node)) return node
      return node?.children?.map(walk).find(Boolean)
    }
    return walk(slots['shell.overlay']())
  }
  return {button,send,find,commands,slots}
}

test('a root session can open its board and view the demo without sending a model request',async ()=>{
  const {button,find,commands,slots} = render()
  assert.equal(slots['conversation.hero.options'],slots['conversation.session.header.utilities'])
  assert.equal(button('minimal'),null)
  assert.equal(button('ctf',true),null)
  for (const preset of ['ctf','ptc','standard','development']) assert.equal(button(preset).tag,'button')
  await button('ctf').props.onClick()
  assert.equal(find('strong').children[0],'当前对话还没有协作')
  await find('button',el=>el.children[0]==='查看示例').props.onClick()
  assert.deepEqual(commands,[['session-local','/swarm board'],['session-local','/swarm demo']])
  assert.equal(find('iframe').props.src,url+'embed')
  assert.equal(find('iframe').props.referrerPolicy,'no-referrer')
  assert.equal(find('a').props.href,url)
  find('dialog').props.onCancel()
  assert.equal(find('dialog'),undefined)
})

test('command acknowledgments are visible, only a local board can produce an iframe',()=>{
  const {send,find} = render()
  send(response(url),'unrelated')
  assert.equal(find('dialog'),undefined)
  send(success('Swarm 已开启。下一条任务将由主控分派。'))
  assert.equal(find('div').props.role,'status')
  send(success('/swarm <任务>　测试'))
  assert.equal(find('section').children[0],'/swarm <任务>　测试')
  for (const bad of [url.replace('127.0.0.1','example.org'),url.replace('54444','99999'),
    url.replace('54444','0'),url+'embed',url+'\nextra',url.slice(0,-2)+'/']) {
    send(response(bad))
    assert.equal(find('iframe'),undefined)
    assert.equal(find('a'),undefined)
  }
  send(response(url))
  assert.equal(find('iframe').props.src,url+'embed')
})
