import {App} from '@modelcontextprotocol/ext-apps'
import {version} from '../super-swarm/plugin.json'

// Only the opaque read link crosses the iframe boundary. The view never needs
// a coordinator key, access to the filesystem, or a network connection.
const app = new App({name:'Super Swarm',version},{},{autoResize:false})
window.swarmApp = {
  async start(open,theme,error) {
    const apply = ({theme:mode} = {}) => { if(mode === 'light' || mode === 'dark') theme(mode) }
    app.onhostcontextchanged = apply
    app.ontoolresult = result => {
      const url = result.structuredContent?.url
      if (result.isError || typeof url !== 'string') return error()
      open(url)
    }
    app.ontoolcancelled = error
    await app.connect()
    apply(app.getHostContext())
    if (!app.getHostCapabilities()?.serverTools) error()
  },
  async read(url,after) {
    const result = await app.callServerTool({name:'panel_read',arguments:{url,after}})
    if (result.isError || !result.structuredContent) throw Error('Expired')
    return result.structuredContent
  }
}
