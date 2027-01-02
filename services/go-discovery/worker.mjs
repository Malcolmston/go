// A route in front of the existing GoPorted custom domain. Only intercept Go
// discovery for hosted modules. Normal requests continue to the site unchanged.
import repositories from '../git-edge/hosted-repos.json' with {type:'json'}
const hosted = new Set(repositories)

export default {
  async fetch(request) {
    const url = new URL(request.url)
    const name = url.pathname.split('/')[1]
    if (url.hostname!=='goported.com' || !['GET','HEAD'].includes(request.method) ||
        url.searchParams.get('go-get')!=='1' || !hosted.has(name)) return fetch(request)
    const prefix='goported.com/'+name
    const origin='https://git.goported.com/'+name+'.git'
    const html='<!doctype html><html><head><meta name="go-import" content="'+prefix+' git '+origin+'"></head><body>'+prefix+'</body></html>'
    return new Response(request.method==='HEAD'?null:html,{headers:{
      'content-type':'text/html; charset=utf-8','cache-control':'public, max-age=120',
      'x-content-type-options':'nosniff','x-goported-discovery':'hosted'
    }})
  }
}
