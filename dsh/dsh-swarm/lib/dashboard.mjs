import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFileSync} from 'node:fs'

export const dashboardAssets = new Map([
  ['', ['index.html','text/html; charset=utf-8']],
  ['style.css',['style.css','text/css; charset=utf-8']],
  ['ui.js',['ui.js','text/javascript; charset=utf-8']],
  ['yes.jpg',['yes.jpg','image/jpeg']],
  ['no.jpg',['no.jpg','image/jpeg']],
  ['portraits.png',['portraits.png','image/png']]
])
const hostname = '127.0.0.1'
const appOrigin = 'dsh-app://app'
const policy = "default-src 'none'; connect-src 'self'; script-src 'self'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors "
const shared = {
  'Cache-Control':'no-store',
  'X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Referrer-Policy':'no-referrer'
}
const headers = {
  ...shared,
  'Content-Security-Policy':policy + "'none'",
  'X-Frame-Options':'DENY'
}
const embedded = {...shared,'Content-Security-Policy':policy + appOrigin}

export class Dashboard {
  constructor(team) {
    this.team = team
    this.pages = new Map()
  }

  async link(id, thread) {
    this.team.snapshot(id,thread)
    if (!this.listening) {
      const server = createServer((req,res) => this.respond(req,res))
      // Concurrent DSH tool calls share one loopback listener, including during startup.
      this.listening = new Promise((resolve,reject) => {
        server.once('error',error => {
          this.listening = null
          reject(error)
        })
        server.listen(0,hostname,() => {
          if (!this.listening) {
            server.close()
            return reject(new Error('Dashboard closed'))
          }
          this.server = server.unref()
          this.host = hostname + ':' + server.address().port
          resolve()
        })
      })
    }
    await this.listening
    for (const [path, ref] of this.pages) {
      if (ref.id === id && ref.thread === thread) return 'http://' + this.host + path
    }
    const path = '/' + randomBytes(24).toString('hex') + '/'
    this.pages.set(path,{id,thread})
    return 'http://' + this.host + path
  }

  respond(req,res) {
    const end = (status,type,body,security = headers) => {
      res.writeHead(status, {...security,'Content-Type':type})
      res.end(body)
    }
    const reject = () => end(404,'text/plain','Not found')
    if (req.method !== 'GET' || req.headers.host !== this.host) return reject()
    const match = /^(\/[0-9a-f]{48}\/)([a-z.]*)?(?:\?after=(\d{1,10}))?$/.exec(req.url)
    const page = match && this.pages.get(match[1])
    if (!page) return reject()
    const file = match[2] || ''
    // Only the dedicated document can be framed by the DSH desktop app.
    // Its relative scripts, images and JSON still require the loopback origin.
    const embed = file === 'embed' && match[3] === undefined
    const origin = req.headers.origin
    if (origin && origin !== 'http://' + this.host && !(embed && origin === appOrigin)) return reject()
    try {
      if (file === 'data') {
        const result = this.team.snapshot(page.id,page.thread,Number(match[3] || 0))
        return end(200,'application/json; charset=utf-8',JSON.stringify(result))
      }
      const asset = dashboardAssets.get(embed ? '' : file)
      if (!asset) return reject()
      return end(200,asset[1],readFileSync(new URL('../ui/' + asset[0],import.meta.url)),embed ? embedded : headers)
    } catch { return reject() }
  }

  close() {
    this.server?.close()
    this.server?.closeAllConnections()
    this.server = null
    this.listening = null
    this.pages.clear()
  }
}
