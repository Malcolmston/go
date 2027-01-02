import { MODERN, LEGACY, VERSIONS, SERVER_INFO, CAPABILITIES, INSTRUCTIONS, MCPError, invalid, has, isObject, rpcError, readLimited, validateEnvelope, complete } from './protocol.js';
import { toolList, callTool, catalog, ToolError } from './tools.js';
import { portalServiceCss, portalHeader, wantsHTML } from '../../shared/portal-theme.mjs';

const ALLOWED_ORIGINS = ['https://goported.com', 'https://www.goported.com', 'https://mcp.goported.com'];
const MAX_REQUEST=64*1024;
const RESOURCE={uri:'goported://catalog', name:'GoPorted catalog', description:'Public library summaries and parity metadata.',mimeType:'application/json'};
const DOCS={uri:'goported://mcp-guide',name:'GoPorted MCP guide',description:'Service capabilities and review workflow instructions.',mimeType:'text/plain'};
const escapeHTML=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function landing(origin){
  const group=(readOnly)=>toolList.filter(t=>t.annotations.readOnlyHint===readOnly).map(t=>'<li><code>'+escapeHTML(t.name)+'</code><p>'+escapeHTML(t.description)+'</p></li>').join('');
  const css='*{box-sizing:border-box}a{color:var(--link)}.panel{border:1px solid var(--edge);background:var(--glass);border-radius:12px;padding:20px;margin:16px 0}p{color:var(--fg-muted)}code{overflow-wrap:anywhere}pre{overflow:auto;padding:12px;background:var(--bg-2);border-radius:7px}ul{list-style:none;padding:0}li{padding:12px 0;border-bottom:1px solid var(--edge)}li p{margin:4px 0 0}.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}@media(max-width:800px){.cols{grid-template-columns:1fr}}';
  const headers=responseHeaders(origin);
  headers.set('Content-Type','text/html; charset=utf-8');headers.set('Vary','Accept, Origin');
  headers.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GoPorted MCP</title><style>'+portalServiceCss+css+'</style></head><body class="portal-service">'+portalHeader('mcp')+'<main class="portal-service-main" id="service-main"><h1>GoPorted MCP</h1><p>Connect your MCP client to GoPorted package documentation, Git and registry metadata, and moderated contributions.</p><section class="panel"><h2>Connect a client</h2><p>Use Streamable HTTP. Public tools require no token; contribution tools require a scoped GoPorted bearer token.</p><pre>'+escapeHTML('https://mcp.goported.com/mcp')+'</pre><a href="/tools">Tool schemas (JSON)</a> · <a href="/health">Health</a> · <a href="https://api.goported.com/openapi.json">REST API specification</a></section><div class="cols"><section class="panel"><h2>Read-only tools</h2><p>Personal submission status tools require authentication.</p><ul>'+group(true)+'</ul></section><section class="panel"><h2>Contribution tools</h2><ul>'+group(false)+'</ul></section></div></main></body></html>',{headers});
}
function responseHeaders(origin) {
  const headers=new Headers({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Vary':'Origin'});
  if(origin){headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Methods','POST, GET, OPTIONS');headers.set('Access-Control-Allow-Headers','Content-Type, Authorization, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name');headers.set('Access-Control-Expose-Headers','WWW-Authenticate, MCP-Protocol-Version');}
  return headers;
}
function respond(body,status,origin,extra={}) {
  const headers=responseHeaders(origin);
  for(const [k,v] of Object.entries(extra)) headers.set(k,v);
  if(body!==null){headers.set('Content-Type','application/json; charset=utf-8');body=JSON.stringify(body);}
  return new Response(body,{status,headers});
}
async function dispatch(message,context,modern) {
  const params=message.params??{};
  switch(message.method){
    case 'initialize': {
      if(modern)throw new MCPError(-32601,'Method not found',404);
      const requested=params.protocolVersion;
      if(typeof requested!=='string'||!isObject(params.capabilities)||!isObject(params.clientInfo))throw invalid('Invalid initialization parameters.');
      return {protocolVersion:LEGACY.includes(requested)?requested:LEGACY[0],capabilities:CAPABILITIES,serverInfo:SERVER_INFO,instructions:INSTRUCTIONS};
    }
    case 'server/discover': {
      if(!modern)throw new MCPError(-32601,'Method not found');
      return {supportedVersions:VERSIONS,capabilities:CAPABILITIES,instructions:INSTRUCTIONS};
    }
    case 'ping': return {};
    case 'tools/list': return {tools:toolList};
    case 'tools/call': return callTool(params,context);
    case 'resources/list': return {resources:[RESOURCE,DOCS]};
    case 'resources/templates/list': return {resourceTemplates:[]};
    case 'resources/read': {
      if (params.uri!==RESOURCE.uri && params.uri!==DOCS.uri)throw invalid('Unknown resource URI.');
      const text=params.uri===RESOURCE.uri?JSON.stringify(await catalog()):INSTRUCTIONS;
      return {contents:[{uri:params.uri,mimeType:params.uri===RESOURCE.uri?RESOURCE.mimeType:DOCS.mimeType,text}]};
    }
    default: throw new MCPError(-32601,'Method not found',modern?404:200);
  }
}
export async function handle(request,env={}) {
  const url=new URL(request.url);
  const suppliedOrigin=request.headers.get('Origin');
  const additionalOrigins=(env.MCP_ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean);
  const origin=suppliedOrigin && [...ALLOWED_ORIGINS,...additionalOrigins].includes(suppliedOrigin) ? suppliedOrigin : null;
  if(suppliedOrigin && !origin) return respond({error:'Origin not allowed'},403,null);
  if(request.method!=='OPTIONS') {
    if(!env.MCP_RATE_LIMIT && env.MCP_REQUIRE_RATE_LIMIT==='1')return respond({error:'Service temporarily unavailable'},503,origin);
    if(env.MCP_RATE_LIMIT) {
      try {
        const rate=await env.MCP_RATE_LIMIT.limit({key: request.headers.get('CF-Connecting-IP') || 'unknown'});
        if(!rate.success)return respond({error:'Rate limit exceeded'},429,origin,{'Retry-After':'60'});
      } catch { return respond({error:'Service temporarily unavailable'},503,origin); }
    }
  }
  if (request.method==='GET' && url.pathname==='/tools')return respond({tools:toolList},200,origin);
  if (request.method==='GET' && (url.pathname==='/' || url.pathname==='/health')) {
    if(url.pathname==='/'&&wantsHTML(request))return landing(origin);
    return respond({service:'GoPorted MCP',status:'ok',endpoint:'https://mcp.goported.com/mcp',protocolVersions:VERSIONS,toolCount:toolList.length,tools:'/tools'},200,origin,url.pathname==='/'?{'Vary':'Accept, Origin'}:{});
  }
  if(url.pathname!=='/mcp' && url.pathname!=='/')return respond({error:'Not found'},404,origin);
  if(request.method==='OPTIONS') return respond(null,204,origin);
  if(request.method!=='POST')return respond({error:'Use POST; server-initiated SSE is not supported.'},405,origin,{Allow:'POST, OPTIONS'});
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')??''))return respond({error:'Expected application/json'},415,origin);
  const length=request.headers.get('Content-Length');
  if(length!==null && (!/^\d+$/.test(length)||Number(length)>MAX_REQUEST)) return respond({error:'Payload too large'},413,origin);
  let id=null;
  try {
    let message;
    try { message=JSON.parse(await readLimited(request.body,MAX_REQUEST)); }
    catch (err) { if(err instanceof MCPError)throw err;throw new MCPError(-32700,'Parse error',400); }
    if(isObject(message)&&(typeof message.id==='string'||Number.isSafeInteger(message.id)))id=message.id;
    const modern=validateEnvelope(message,request);
    if(!has(message,'id')) {
      if(!modern && ['notifications/initialized','notifications/cancelled'].includes(message.method))return respond(null,202,origin);
      throw new MCPError(-32600,'Unsupported notification',400);
    }
    const result=await dispatch(message,{env,request},modern);
    return respond({jsonrpc:'2.0',id,result:complete(result,modern)},200,origin);
  } catch(err) {
    if(err instanceof ToolError)err=new MCPError(-32000,err.message);
    if(!(err instanceof MCPError))err=new MCPError(-32603,'Internal server error',500);
    return respond(rpcError(id,err),err.status,origin,err.headers);
  }
}
export default {fetch:handle};
