import { dashboard, runnerRoute, apiLanding } from './dashboard.js';
import { wantsHTML } from '../../shared/portal-theme.mjs';
import { renderOpenAPI } from './openapi.js';
import { readCatalog, CatalogError } from './catalog.js';

const KINDS = new Set(['packages','versions','patches','fixes']);
const STATES = new Set(['pending','approved','rejected','withdrawn']);
const SCOPES = new Set(['submissions:read','submissions:write','submissions:review','submissions:publish','submissions:run']);
const FIELDS = ['title','package','summary','version','sourceURL','issueURL','cveTags','patchURL','mode'];
const MAX_BODY = 16 * 1024;

class HTTPError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
function fail(status, code, message) { throw new HTTPError(status, code, message); }
function response(data, status = 200, extraHeaders = {}) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  }});
}
function exposeError(err) {
  if (err instanceof HTTPError || err instanceof CatalogError) return response({error:{code:err.code,message:err.message}}, err.status,
    err.status === 401 ? {'WWW-Authenticate':'Bearer realm="GoPorted"'} : err.status === 429 ? {'Retry-After':'60'} : {});
  console.error('GoPorted API request failed');
  return response({error:{code:'internal_error',message:'Request could not be completed'}}, 500);
}

async function enforceRate(binding, key) {
  if (!binding || typeof binding.limit !== 'function') fail(503,'unavailable','Rate limiting is not configured');
  let result;
  try { result = await binding.limit({key}); }
  catch { fail(503,'unavailable','Rate limiting is temporarily unavailable'); }
  if (!result?.success) fail(429,'rate_limited','Request rate limit exceeded');
}
async function digest(value) {
  const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(t => t.toString(16).padStart(2,'0')).join('');
}
async function auth(req, db) {
  const token = req.headers.get('Authorization')?.match(/^Bearer (gptd_[A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) fail(401,'unauthorized','A valid bearer token is required');
  const hash = await digest(token);
  const row = await db.prepare('SELECT principal_id,scopes,expires_at,revoked_at FROM api_tokens WHERE token_hash=?').bind(hash).first();
  if (!row || row.revoked_at || !(Date.parse(row.expires_at) > Date.now())) fail(401,'unauthorized','A valid bearer token is required');
  let scopes;
  try { scopes = JSON.parse(row.scopes); } catch { fail(401,'unauthorized','A valid bearer token is required'); }
  if (!Array.isArray(scopes)) fail(401,'unauthorized','A valid bearer token is required');
  return {id:row.principal_id, scopes:[...new Set(scopes.filter(scope => SCOPES.has(scope)))]};
}
function requireScope(actor, scope) {
  if (!actor.scopes.includes(scope)) fail(403,'forbidden','This token lacks the required scope');
}
async function jsonBody(req) {
  if (req.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    fail(415,'unsupported_media_type','Use application/json');
  const reader = req.body?.getReader();
  if (!reader) fail(400,'invalid_json','JSON object required');
  const decoder = new TextDecoder('utf-8',{fatal:true});
  let received = 0, text = '';
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > MAX_BODY) {
        await reader.cancel();
        fail(413,'body_too_large','Request body exceeds 16 KiB');
      }
      text += decoder.decode(value,{stream:true});
    }
    text += decoder.decode();
    const parsed = JSON.parse(text);
    if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object') throw Error();
    return parsed;
  } catch(err) {
    if (err instanceof HTTPError) throw err;
    fail(400,'invalid_json','JSON object required');
  } finally { reader.releaseLock(); }
}

function checkedString(v, field, maxLength, required = false) {
  if (v == null && !required) return null;
  if (typeof v !== 'string') fail(400,'validation_error',field+' must be a string');
  const trimmed = v.trim();
  if (!trimmed || trimmed.length > maxLength || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(trimmed))
    fail(400,'validation_error',field+' must contain 1–'+maxLength+' characters');
  return trimmed;
}
function httpsURL(v, field) {
  v = checkedString(v, field, 2048);
  if (v == null) return null;
  let url;
  try { url = new URL(v); } catch { fail(400,'validation_error',field+' must be an HTTPS URL'); }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.'))
    fail(400,'validation_error',field+' must be an HTTPS URL without credentials');
  if (field === 'issueURL' && (url.hostname !== 'github.com' ||
    !/^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/issues\/[1-9][0-9]*\/?$/.test(url.pathname) || url.search))
    fail(400,'validation_error','issueURL must be a GitHub issue URL');
  return url.href;
}
function validate(raw, kind, existing = null) {
  for (const k of Object.keys(raw)) if (!FIELDS.includes(k)) fail(400,'validation_error','Unsupported field: '+k);
  const input = {...(existing || {}), ...raw};
  const title = checkedString(input.title, 'title', 160, true);
  const pkg = checkedString(input.package, 'package', 240, true);
  if (!/^[A-Za-z0-9][A-Za-z0-9._~-]*(\/[A-Za-z0-9][A-Za-z0-9._~-]*)*$/.test(pkg) || pkg.split('/').some(x => x === '.' || x === '..'))
    fail(400,'validation_error','package must be an import path');
  const summary = checkedString(input.summary,'summary',2000,true);
  const version = checkedString(input.version,'version',100,kind === 'versions');
  if (version && !/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(version)) fail(400,'validation_error','Invalid version');
  const cveTags = input.cveTags ?? [];
  if (!Array.isArray(cveTags) || cveTags.length > 10 || !cveTags.every(tag => typeof tag === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{1,63}$/.test(tag)))
    fail(400,'validation_error','cveTags must contain up to 10 issue tag identifiers');
  if (kind !== 'fixes' && (cveTags.length || input.mode != null))
    fail(400,'validation_error','mode and cveTags are available only for fixes');
  const mode = kind === 'fixes' ? input.mode ?? 'request' : null;
  if (kind === 'fixes' && !['request','propose'].includes(mode)) fail(400,'validation_error','mode must be request or propose');
  if (mode === 'propose' && !input.patchURL) fail(400,'validation_error','patchURL is required for a proposed fix');
  return {title, package:pkg, summary, version, sourceURL:httpsURL(input.sourceURL,'sourceURL'),
    issueURL:httpsURL(input.issueURL,'issueURL'), cveTags:[...new Set(cveTags)], patchURL:httpsURL(input.patchURL,'patchURL'), mode};
}
function render(row) {
  return {id:row.id,kind:row.kind,ownerId:row.owner_id,title:row.title,package:row.package,summary:row.summary,
    version:row.version,sourceURL:row.source_url,issueURL:row.issue_url,cveTags:JSON.parse(row.cve_tags),
    patchURL:row.patch_url,mode:row.mode,state:row.state,reviewerNote:row.reviewer_note,revision:row.revision,
    createdAt:row.created_at,updatedAt:row.updated_at};
}
function etag(row) { return '"'+row.revision+'"'; }
async function load(db, kind, id) {
  return db.prepare('SELECT * FROM submissions WHERE kind=? AND id=?').bind(kind,id).first();
}
function owned(row, actor, allowReviewer = false) {
  if (!row || (row.owner_id !== actor.id && !(allowReviewer && actor.scopes.includes('submissions:review'))))
    fail(404,'not_found','Submission not found');
}
function checkRevision(req,row) {
  const expected = req.headers.get('If-Match');
  if (expected && expected !== etag(row) && expected !== '*') fail(412,'revision_conflict','Submission was changed; reload before updating');
}
function checkUpdatedRow(row) {
  // D1 change counts can include audit-trigger inserts; RETURNING is authoritative.
  // A conditional UPDATE that matched no row returns null, independent of trigger side effects.
  if (!row) fail(409,'revision_conflict','Submission changed; reload and try again');
  return row;
}
function integerParam(params, key, def, min, max) {
  const value = params.get(key);
  if (value === null) return def;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max)
    fail(400,'validation_error','Invalid '+key);
  return Number(value);
}
async function list(req, db, kind, actor, search) {
  requireScope(actor,'submissions:read');
  const p = new URL(req.url).searchParams;
  const limit = integerParam(p,'limit',25,1,100), offset = integerParam(p,'offset',0,0,10000);
  const conditions = ['kind=?'], args = [kind];
  if (p.get('review') === '1') requireScope(actor,'submissions:review');
  else { conditions.push('owner_id=?'); args.push(actor.id); }
  const status = p.get('state');
  if (status) {
    if (!STATES.has(status)) fail(400,'validation_error','Invalid state');
    conditions.push('state=?'); args.push(status);
  } else conditions.push("state!='withdrawn'");
  const q = p.get('q')?.trim();
  if (search && !q) fail(400,'validation_error','Search requires q');
  if (q) {
    if (q.length > 240) fail(400,'validation_error','Search query exceeds 240 characters');
    const like = '%'+q.replace(/[\\%_]/g, ch => '\\'+ch)+'%';
    conditions.push("(title LIKE ? ESCAPE '\\' OR package LIKE ? ESCAPE '\\' OR summary LIKE ? ESCAPE '\\' OR version LIKE ? ESCAPE '\\' OR cve_tags LIKE ? ESCAPE '\\')");
    args.push(like,like,like,like,like);
  }
  const clause = conditions.join(' AND ');
  const result = await db.prepare('SELECT * FROM submissions WHERE '+clause+' ORDER BY updated_at DESC,id DESC LIMIT ? OFFSET ?').bind(...args,limit,offset).all();
  const total = await db.prepare('SELECT count(*) AS total FROM submissions WHERE '+clause).bind(...args).first();
  return response({items: result.results.map(render), total: total.total, limit, offset});
}
async function create(req, db, kind, actor) {
  requireScope(actor,'submissions:write');
  const data = validate(await jsonBody(req),kind);
  const now = new Date().toISOString(), id = crypto.randomUUID();
  const row = await db.prepare(`INSERT INTO submissions (id,kind,owner_id,title,package,summary,version,source_url,issue_url,cve_tags,patch_url,mode,created_at,updated_at,last_actor)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`).bind(id,kind,actor.id,data.title,data.package,data.summary,data.version,data.sourceURL,data.issueURL,
      JSON.stringify(data.cveTags),data.patchURL,data.mode,now,now,actor.id).first();
  if (!row) fail(500,'internal_error','Submission could not be created');
  return response(render(row),201,{'Location':'/v1/'+kind+'/'+id,'ETag':etag(row)});
}

async function change(req, db, kind, id, actor) {
  requireScope(actor,'submissions:write');
  const row = await load(db,kind,id);
  owned(row,actor);
  checkRevision(req,row);
  if (row.state !== 'pending') fail(409,'invalid_state','Only pending submissions can be changed or withdrawn');
  const now = new Date().toISOString();
  if (req.method === 'DELETE') {
    const updated = await db.prepare("UPDATE submissions SET state='withdrawn',revision=revision+1,updated_at=?,last_actor=? WHERE id=? AND revision=? AND state='pending' RETURNING *")
      .bind(now,actor.id,id,row.revision).first();
    checkUpdatedRow(updated);
    return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
  }
  const body = await jsonBody(req);
  if (req.method === 'PATCH' && Object.keys(body).length === 0) fail(400,'validation_error','At least one field is required');
  const data = validate(body,kind,req.method === 'PATCH' ? render(row) : null);
  const updated = await db.prepare(`UPDATE submissions SET title=?,package=?,summary=?,version=?,source_url=?,issue_url=?,cve_tags=?,patch_url=?,mode=?,
    revision=revision+1,updated_at=?,last_actor=? WHERE id=? AND revision=? AND state='pending' RETURNING *`)
    .bind(data.title,data.package,data.summary,data.version,data.sourceURL,data.issueURL,JSON.stringify(data.cveTags),data.patchURL,data.mode,now,actor.id,id,row.revision).first();
  checkUpdatedRow(updated);
  return response(render(updated),200,{'ETag':etag(updated)});
}
async function review(req, db, kind, id, actor) {
  requireScope(actor,'submissions:review');
  const row = await load(db,kind,id);
  if (!row) fail(404,'not_found','Submission not found');
  if (row.owner_id === actor.id) fail(403,'forbidden','A reviewer may not approve or reject their own submission');
  checkRevision(req,row);
  if (row.state !== 'pending') fail(409,'invalid_state','Only pending submissions can be reviewed');
  const body = await jsonBody(req);
  if (!['approved','rejected'].includes(body.state) || Object.keys(body).some(x=>x!=='state'&&x!=='reviewerNote'))
    fail(400,'validation_error','state must be approved or rejected');
  const note = checkedString(body.reviewerNote,'reviewerNote',1000,body.state === 'rejected');
  const updated = await db.prepare("UPDATE submissions SET state=?,reviewer_note=?,revision=revision+1,updated_at=?,last_actor=? WHERE id=? AND revision=? AND state='pending' RETURNING *")
    .bind(body.state,note,new Date().toISOString(),actor.id,id,row.revision).first();
  checkUpdatedRow(updated);
  return response(render(updated),200,{'ETag':etag(updated)});
}

function notAllowed(...allowed) {
  return response({error:{code:'method_not_allowed',message:'Method not allowed'}},405,{'Allow':allowed.join(', ')});
}
async function handle(req, env) {
    try {
      await enforceRate(env.API_RATE_LIMIT,req.headers.get('CF-Connecting-IP') || 'no-client-ip');
      const url = new URL(req.url);
      const path = url.pathname;
      if (path === '/' || path === '/health') {
        if (req.method !== 'GET') return notAllowed('GET');
        if (!env.DB || typeof env.API_MUTATION_LIMIT?.limit !== 'function') fail(503,'unavailable','Submission database or rate limiter is not configured');
        try {
          await env.DB.prepare('SELECT 1 FROM submissions LIMIT 1').bind().first();
          await env.DB.prepare('SELECT 1 FROM api_tokens LIMIT 1').bind().first();
        } catch { fail(503,'unavailable','Submission database is not ready'); }
        if(path==='/'&&wantsHTML(req)) return apiLanding();
        return response({service:'goported-api',version:'v1',status:'ok',database:'ready',openapi:'/openapi.json'},200,path==='/'?{'Vary':'Accept'}:{});
      }
      if (path === '/openapi.json') {
        if (req.method !== 'GET') return notAllowed('GET');
        return response(renderOpenAPI());
      }
      if (path.startsWith('/v1/catalog/')) {
        if (req.method !== 'GET') return notAllowed('GET');
        return response(await readCatalog(url),200,{'Cache-Control':'public, max-age=60'});
      }
      const db = env.DB;
      if (!db) fail(503,'unavailable','Submission database is not configured');
      if (path === '/v1/auth/me') {
        if (req.method !== 'GET') return notAllowed('GET');
        return response(await auth(req,db));
      }
      if (path === '/dashboard' || path.startsWith('/dashboard/')) return await dashboard(req,env,{rate:enforceRate,create,review});
      if (path.startsWith('/v1/publication/')) {
        const actor=await auth(req,db);
        await enforceRate(env.API_MUTATION_LIMIT,actor.id);
        return await runnerRoute(req,env,actor,jsonBody);
      }
      const match = path.match(/^\/v1\/([a-z]+)(?:\/([a-z0-9-]+))?(?:\/(review))?\/?$/);
      if (!match || !KINDS.has(match[1])) fail(404,'not_found','Route not found');
      const [,kind,id,reviewAction] = match;
      const actor = await auth(req,db);
      if (['POST','PUT','PATCH','DELETE'].includes(req.method)) await enforceRate(env.API_MUTATION_LIMIT,actor.id);
      if (!id) {
        if (req.method === 'GET') return await list(req,db,kind,actor,false);
        if (req.method === 'POST') return await create(req,db,kind,actor);
        return notAllowed('GET','POST');
      }
      if (id === 'search' && !reviewAction) {
        if (req.method !== 'GET') return notAllowed('GET');
        return await list(req,db,kind,actor,true);
      }
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id)) fail(404,'not_found','Submission not found');
      if (reviewAction) {
        if (req.method !== 'POST') return notAllowed('POST');
        return await review(req,db,kind,id,actor);
      }
      if (req.method === 'GET') {
        requireScope(actor,'submissions:read');
        const row = await load(db,kind,id);
        owned(row,actor,url.searchParams.get('review')==='1');
        return response(render(row),200,{'ETag':etag(row)});
      }
      if (['PUT','PATCH','DELETE'].includes(req.method)) return await change(req,db,kind,id,actor);
      return notAllowed('GET','PUT','PATCH','DELETE');
    } catch (err) { return exposeError(err); }
}

export default {
  async fetch(req,env) {
    const origin = req.headers.get('Origin');
    const catalog = new URL(req.url).pathname.startsWith('/v1/catalog/');
    const allowed = catalog || origin === 'https://goported.com' || origin === 'https://www.goported.com';
    let result;
    if (req.method === 'OPTIONS' && origin) {
      try {
        await enforceRate(env.API_RATE_LIMIT,req.headers.get('CF-Connecting-IP') || 'no-client-ip');
        if (!allowed) fail(403,'forbidden','Origin not allowed');
        result = new Response(null,{status:204});
      } catch (err) { result = exposeError(err); }
    } else {
      result = await handle(req,env);
    }
    if (allowed && origin) {
      const headers = new Headers(result.headers);
      headers.set('Access-Control-Allow-Origin',catalog ? '*' : origin);
      headers.set('Access-Control-Allow-Methods',catalog ? 'GET, OPTIONS' : 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      headers.set('Access-Control-Allow-Headers',catalog ? 'Content-Type' : 'Authorization, Content-Type, If-Match');
      headers.set('Access-Control-Expose-Headers','ETag, Location, Retry-After');
      headers.set('Vary','Origin');
      return new Response(result.body,{status:result.status,headers});
    }
    return result;
  }
};
