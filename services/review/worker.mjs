import {api} from './api.mjs'
import {accountAPI} from './account-api.mjs'
import {accountPage} from './account-page.mjs'
import accountClient from './account-client.js'
import accountStyle from './account-style.css'
import reviewer from './account-review.js'
import {page} from './page.mjs'
import names from '../git-edge/hosted-repos.json' with {type:'json'}
import client from './client.js'
import style from './style.css'
import { portalServiceCss } from '../shared/portal-theme.mjs'

const frames=['https://goported.com','https://www.goported.com']
const origins=new Set(['https://git.goported.com',...frames])
const csp="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'self' "+frames.join(' ')
function reply(body,type='text/plain',status=200) {
  return new Response(body,{status,headers:{
    'content-type':type+'; charset=utf-8','x-content-type-options':'nosniff',
    'content-security-policy':csp,'referrer-policy':'no-referrer','cache-control':'no-store'
  }})
}
export default {
  async fetch(request,env) {
    const {pathname,origin}=new URL(request.url)
    if(origin!=='https://git.goported.com') return reply('Invalid origin','text/plain',400)
    const caller=request.headers.get('origin')
    const read=request.method==='GET'||request.method==='HEAD'
    if(!read && caller && caller!==origin) return reply('Wrong origin','text/plain',403)
    const personal=pathname.startsWith('/review/account/api/')
    if(personal || pathname.startsWith('/review/api/')) {
      const limit=read?env.READS:env.WRITES
      if(!(await limit.limit({key:request.headers.get('cf-connecting-ip') || 'unknown'})).success)
        return Response.json({error:'Too many requests. Try again in one minute.'},{status:429})
      if (personal) {
        if (!read && ['/review/account/api/register/options','/review/account/api/repos'].includes(pathname) &&
            !(await env.PROVISION.limit({key:request.headers.get('cf-connecting-ip') || 'unknown'})).success)
          return Response.json({error:'Please wait a minute before creating another account or repository.'},{status:429})
        return accountAPI(request,env)
      }
      const response=await api(request,env)
      if(read && pathname.endsWith('/summary') && caller && origins.has(caller)) {
        response.headers.set('access-control-allow-origin',caller)
        response.headers.set('vary','Origin')
      }
      return response
    }
    if(!read)return reply('Method not allowed','text/plain',405)
    if(pathname==='/review/account' || pathname==='/review/account/review') {
      const html=accountPage(pathname.endsWith('/review'))
      const res=reply(html,'text/html')
      res.headers.set('content-security-policy',csp.split('frame-ancestors')[0]+"frame-ancestors 'none'")
      res.headers.set('permissions-policy','publickey-credentials-create=(self), publickey-credentials-get=(self)')
      return res
    }
    if(pathname==='/review/account.js')return reply(accountClient,'text/javascript')
    if(pathname==='/review/account-review.js')return reply(reviewer,'text/javascript')
    if(pathname==='/review/account.css')return reply(accountStyle+'\n'+portalServiceCss,'text/css')
    if(pathname==='/review/client.js')return reply(client,'text/javascript')
    if(pathname==='/review/style.css')return reply(style+'\n'+portalServiceCss,'text/css')
    const path=pathname.match(/^\/review\/([a-z0-9_-]+)\/(?:issues|pulls|stacks)(?:\/[1-9]\d{0,8})?\/?$/)
    return path && names.includes(path[1]) ? reply(page(),'text/html') : reply('Not found','text/plain',404)
  }
}
