import {readFileSync} from 'node:fs'

export const boardResource = {
  uri:'ui://super-swarm/board.html',name:'Super Swarm',mimeType:'text/html;profile=mcp-app'
}
const url = {type:'string',maxLength:128,description:'Private loopback URL returned by board(view="live") in this server. Never send roleKey.'}
const annotations = {readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true}
const open = {
  name:'open_board',title:'Super Swarm',annotations,
  description:'Open the Super Swarm dashboard in Antigravity and return a local browser link. Pass only the URL from board(live). Empty arguments show an isolated example.',
  inputSchema:{type:'object',properties:{url},additionalProperties:false},
  _meta:{
    ui:{resourceUri:boardResource.uri},
    'com.google.antigravity/ui':{entrypoints:[
      {type:'aux_pane',title:'Super Swarm'}, {type:'global',title:'Super Swarm'}
    ]}
  }
}
const read = {
  name:'panel_read',description:'Read one authorized page of the dashboard.',annotations,
  inputSchema:{type:'object',properties:{url,after:{type:'integer',minimum:0}},required:['url'],additionalProperties:false},
  _meta:{ui:{visibility:['app']}}
}
export const appTools = ui => ui ? [open,read] : [open]

export async function appCall(engine,name,args) {
  const schema = name === 'open_board' ? open.inputSchema : read.inputSchema
  if (typeof args !== 'object' || Array.isArray(args) || Object.keys(args).some(k => !Object.hasOwn(schema.properties,k)))
    throw new Error('Invalid dashboard arguments')
  if (name === 'panel_read') {
    const structuredContent = engine.view(args.url,args.after)
    return {content:[],structuredContent}
  }
  const demo = !Object.hasOwn(args,'url')
  const {url} = demo ? await engine.call('board',{view:'demo'}) : args
  const {title} = engine.view(url)
  const text = JSON.stringify({title,url,description:demo?'隔离示例，未读取用户项目。':'仅在本机查看，请勿分享此链接。'})
  return {content:[{type:'text',text}],structuredContent:{url}}
}

// An MCP App must be a single, offline document. Its scripts and images come
// from the plugin only. No board data or role credential is interpolated.
export function boardHtml() {
  const asset = (file,encoding = 'utf8') => readFileSync(new URL('../ui/' + file,import.meta.url),encoding)
  const images = Object.fromEntries(['portraits.png','yes.png','no.png'].map(file =>
    [file,'data:image/png;base64,'+asset(file,'base64')]))
  const script = file => '<script>' + asset(file).replace(/<\/script/gi,'<\\/script') + '</script>'
  const html = asset('index.html')
    .replace('<link rel="icon" href="./yes.png">','')
    .replace('<link rel="stylesheet" href="./style.css">',() => '<style>'+asset('style.css')+'</style>')
    .replace('<script src="./ui.js" defer></script>','')
    .replace('</body>',() => '<script>window.swarmAssets='+JSON.stringify(images)+'</script>' +
      script('host.js') + script('ui.js') + '</body>')
  if (Buffer.byteLength(html) > 10*1024*1024) throw new Error('Antigravity HTML size limit exceeded')
  return html
}
