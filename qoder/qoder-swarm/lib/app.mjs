import {readFileSync} from 'node:fs'
import manifest from '../.qoder-plugin/plugin.json' with {type:'json'}
import {check} from './validation.mjs'

const file = name => readFileSync(new URL('../'+name,import.meta.url))
const asPNG = name => 'data:image/png;base64,'+file('assets/'+name+'.png').toString('base64')
const entry = asPNG('entry')
check(entry.length <= 65536,'App icon too large')
export const appResource = {uri:'ui://qoder-swarm/board.html',name:manifest.displayName,mimeType:'text/html;profile=mcp-app'}
const readOnly = {readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false}
export const appTools = [
  {name:'open_board',title:manifest.displayName,description:'打开本机 SuperSwarm 看板。',annotations:readOnly,
   icons:[{src:entry,mimeType:'image/png',sizes:['96x96']}],
   inputSchema:{type:'object',properties:{},additionalProperties:false},
   _meta:{ui:{resourceUri:appResource.uri,visibility:['app']},'qoder/ui':{entrypoints:[{type:'global'},{type:'thread'}]}}},
  {name:'read_board',description:'获取最近的协作或增量动态。',annotations:readOnly,
   inputSchema:{type:'object',properties:{id:{type:'string',pattern:'^sw_[0-9a-f]{16}$'},after:{type:'integer',minimum:0}},additionalProperties:false},
   _meta:{ui:{visibility:['app']}}}
]

export function readApp() {
  const info = JSON.stringify({name:manifest.name,version:manifest.version})
  const script = ["'use strict'", 'const qoderAppInfo = '+info, file('ui/host.js'), file('ui/ui.js')]
    .join('\n;\n').replaceAll('</script','<\\/script')
  const text = file('ui/index.html').toString('utf8')
    .replace('<link rel="icon" href="./swarm.png">','')
    .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+file('ui/style.css')+'</style>')
    .replace('<script src="./ui.js" defer></script>','')
    .replaceAll('./logo.png',entry)
    .replace('</body>',()=>'<script>'+script+'</script></body>')
  return {...appResource,text,_meta:{'qoder/ui':{availableDisplayModes:['fullscreen'],preferredDisplayMode:'fullscreen'}}}
}

export function readView(team,name,args) {
  check(args && typeof args==='object' && !Array.isArray(args) &&
    Object.keys(args).every(k=>name==='read_board' && (k==='id'||k==='after')),'Invalid view arguments')
  const {id,after=0}=args
  check(Number.isSafeInteger(after) && after>=0 && (!after || id),'Invalid cursor')
  const structuredContent = id===undefined ? {runs:team.store.recent()} : team.forDisplay(id,after)
  return {content:[{type:'text',text:id===undefined?'看板列表':'看板动态'}],structuredContent}
}
