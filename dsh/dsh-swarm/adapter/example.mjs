import {createEngine} from '../lib/engine.mjs'

// A read-only walkthrough for an empty session. It never looks up a user
// workspace, uses a real session ID, or writes into the user's board database.
export function exampleBoard(ctx) {
  let demo, pending
  ctx.effect(()=>()=>demo?.close(),'dsh-swarm.example')
  async function build() {
    demo = createEngine({filename:':memory:'})
    const lead = 'demo-lead'
    const {id} = await demo.call('start',{
      workspace:import.meta.dirname,title:'示例 · 核对安装清单',slots:4,
      goal:'核对安装说明和依赖清单，再由独立成员复查。本例仅用于预览看板，不会调用模型或读取你的项目。'
    },lead)
    const call = (actor,method,args)=>demo.call(method,{id,...args},actor)
    async function add(name,label,brief,specialty) {
      const {invite} = await call(lead,'assign',{name,label,brief,files:[],specialty})
      await call(name,'work',{action:'join',invite})
    }
    const submit = (task,text,revision=1)=>call(task,'work',{action:'submit',task,revision,text,evidence:[text]})
    const review = (task,verdict,text,revision=1)=>call('verifier','work',{action:'review',task,revision,verdict,text,evidence:[text]})
    await add('docs','文档核对','整理 README 中的安装步骤。','research')
    await add('build','依赖核对','核对项目声明的运行环境。','engineer')
    await call('build','post',{to:['docs'],kind:'fact',text:'项目要求 Node.js 24 或更新版本。',tags:['依赖'],evidence:['package.json 的 engines.node 为 >=24。']})
    await submit('docs','安装步骤列出了依赖安装和启动命令。')
    await submit('build','项目清单要求 Node.js 24，安装说明未标出最低版本。')
    await add('verifier','复核员','对照原始文件核实版本和安装步骤。','test')
    await review('docs','changes','请在核对结论里补充运行时版本要求。')
    await review('build','pass','项目清单的版本要求与核对结果一致。')
    await submit('docs','已列出 Node.js 24 的最低要求及两条安装、启动命令。',2)
    await review('docs','pass','版本要求和命令均已核实。',2)
    const {through} = await call(lead,'board',{view:'inbox'})
    await call(lead,'work',{action:'ack',through})
    await call(lead,'control',{action:'finish',text:'两项复核通过。建议在安装步骤前明确 Node.js 的版本要求。'})
    return call(lead,'board',{view:'live'})
  }
  return ()=>pending ??= build().catch(error=>{
    demo?.close()
    pending = undefined
    throw error
  })
}
