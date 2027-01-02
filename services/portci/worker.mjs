// Wrangler binds the shared browser module as static source for /ci/view.js.
import viewSource from '../shared/portci-view.mjs'
import { DurableObject } from 'cloudflare:workers'
import { handle, tick } from './controller.mjs'

// One fresh container and one JSON job per DO. There is no public job endpoint.
export class PortRunner extends DurableObject {
  async fetch(request) {
    const c = this.ctx.container
    const body = await request.text()
    if (body.length > 262144) return new Response(null, {status:413})
    try {
      c.start({ image:c.images.runner, instance:'standard-2', enableInternet:true })
      c.setInactivityTimeout(360000)
      const end = Date.now() + 90000
      while (true) {
        try {
          const health = await c.getTcpPort(8080).fetch('http://container/health')
          if (health.ok && (await health.json()).ok) break
        } catch {}
        if (Date.now() > end) throw Error('Container startup timeout')
        await new Promise(resolve => setTimeout(resolve, 1000))
      }
      const response = await c.getTcpPort(8080).fetch('http://container/run', {
        method:'POST', headers:{'content-type':'application/json'}, body,
        signal:AbortSignal.timeout(260000)
      })
      const bytes = await response.arrayBuffer()
      if (bytes.byteLength > 20 * 1024 * 1024) return new Response(null, {status:413})
      return new Response(bytes, {status:response.status, headers:{'content-type':'application/json'}})
    } catch (e) {
      console.error('PortCI container', String(e).slice(0,220))
      return Response.json({ok:false,error:'Runner unavailable'}, {status:503})
    } finally {
      if (c.running) await c.destroy()
    }
  }
}

export default {
  async fetch(req, env) {
    try { return await handle(req, env, viewSource) }
    catch (e) {
      console.error('PortCI request failed', e.name)
      return Response.json({error:'PortCI temporarily unavailable'}, {status:503})
    }
  },
  async scheduled(event, env) { await tick(env, event.scheduledTime) }
}
