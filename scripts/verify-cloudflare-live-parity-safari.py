#!/usr/bin/env python3
"""Verify all pinned production GoPorted live comparisons in Safari on macOS.

Requires Safari > Develop > Allow JavaScript from Apple Events. This performs
real billed/rate-limited public requests, one at a time, and checks the fresh
response and visible result. Use --confirm-production deliberately.
"""
import argparse, subprocess,json,time,pathlib,fcntl,datetime,sys
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--confirm-production',action='store_true',required=True)
parser.add_argument('--output',required=True,type=pathlib.Path,help='Path for JSON run evidence')
parser.add_argument('--lock-file',type=pathlib.Path,help='Optional shared lock for coordination with a deployment or another operator process')
parser.add_argument('--resume',action='store_true',help='Continue a recent incomplete verification campaign; never reuse stale evidence')
args=parser.parse_args()
out=args.output.resolve()
out.parent.mkdir(parents=True,exist_ok=True)
lockfile=(args.lock_file or out.with_suffix('.lock')).resolve()
lockfile.parent.mkdir(parents=True,exist_ok=True)
root=pathlib.Path(__file__).resolve().parents[1]
pins={k:v for row in json.loads((root/'data/cloudflare-parity-pins.json').read_text()) for k,v in row['verified'].items()}
if not pins:raise SystemExit('Pin manifest has no comparison harnesses')
if out.exists():
 if not args.resume:raise SystemExit('Evidence file already exists; use a new path or explicitly --resume')
 state=json.loads(out.read_text())
 age=time.time()-state.get('campaignStartedAt',0)
 if not 0<=age<=7200:raise SystemExit('Previous verification campaign is stale; start a fresh evidence file')
 if not isinstance(state.get('verified'),dict) or not isinstance(state.get('failures'),dict):
  raise SystemExit('Invalid prior evidence')
 seen=set()
 for id,entry in state['verified'].items():
  r=entry['response'];p=pins.get(id)
  completed=datetime.datetime.fromisoformat(r['completedAt'].replace('Z','+00:00')).timestamp()
  if not p or r['mode']!='live' or r['library']!=id or r['gitSha']!=p['gitSha'] or r['upstream']!=p['upstream'] or r['goModule']!=p['goModule'] or r['cases']!=r['match']+r['mismatch']+r['deviations'] or r['cases']<=0 or not state['campaignStartedAt']-5<=completed<=time.time()+5 or r['runId'] in seen or 'Fresh run' not in entry.get('safariText','') or not {'accepted','running','comparing'}.issubset(entry.get('stages',[])):
   raise SystemExit('Previous evidence is not valid for the current verification campaign')
  seen.add(r['runId'])
else:
 state={'campaignStartedAt':time.time(),'lastStartAt':0,'verified':{},'failures':{}}
order=['react']+[x for x in pins if x!='react']
def save():
 tmp=out.with_suffix('.tmp');tmp.write_text(json.dumps(state,indent=2)+'\n');tmp.replace(out)
def app(code):return subprocess.check_output(['osascript','-'],input=code,text=True,timeout=35).strip()
def query_catalog():
 q=subprocess.run(['curl','-fsS','--max-time','15','https://goported.com/api/parity/live/catalog'],capture_output=True,text=True)
 if q.returncode:return {}
 return json.loads(q.stdout).get('runners',{})
w=app('tell application "Safari"\n make new document with properties {URL:"https://goported.com/lib/react"}\n return id of front window\nend tell')
print('Dedicated Safari window',w,flush=True)
def js(code):return app('tell application "Safari" to do JavaScript '+json.dumps(code)+' in current tab of window id '+w)
def goto(id):
 slug={'socket.io':'socketio'}.get(id,id)
 app('tell application "Safari" to set URL of current tab of window id '+w+' to '+json.dumps('https://goported.com/lib/'+slug))
 for _ in range(25):
  time.sleep(2)
  x=js('JSON.stringify({path:location.pathname,tab:!!document.getElementById('+json.dumps(id+'-tab-parity')+'),fallback:[...document.querySelectorAll("[role=tab]")].some(x=>x.textContent.trim()==="Parity")})')
  d=json.loads(x)
  if d['path']=='/lib/'+slug and (d['tab'] or d['fallback']):break
 else:raise RuntimeError('Parity tab did not load')
 js('(()=>{const b=document.getElementById('+json.dumps(id+'-tab-parity')+')||[...document.querySelectorAll("[role=tab]")].find(x=>x.textContent.trim()==="Parity");b.click();return "clicked tab"})()')
 for _ in range(25):
  time.sleep(1)
  d=json.loads(js('JSON.stringify({button:!!document.querySelector(".parity-live-button"),pin:document.querySelector(".parity-live")?.innerText})'))
  if d['button'] and pins[id]['gitSha'][:12] in d['pin']:return
 raise RuntimeError('Live runner unavailable or pin mismatch')
# Capture only the same-origin public parity response in this dedicated tab.
hook="""(()=>{if(window.__gpHook)return "ready";window.__gpHook=true;window.__gpFresh=null;const original=window.fetch.bind(window);window.fetch=async(...args)=>{const r=await original(...args);try{const p=args[0];const url=new URL(typeof p==="string"?p:p.url,location.href);const method=(args[1]?.method||p?.method||"GET").toUpperCase();if(url.origin===location.origin&&url.pathname==="/api/parity/live/sandbox"&&method==="POST"){r.clone().text().then(t=>{let e=[];try{e=t.split("\\n").filter(Boolean).map(x=>JSON.parse(x));}catch{}window.__gpFresh={status:r.status,result:e.find(x=>x.type==="result")?.result,stages:e.filter(x=>x.type==="stage").map(x=>x.stage),error:e.find(x=>x.type==="error")?.message};}).catch(e=>{window.__gpFresh={captureError:String(e)}});}}catch{}return r};return "ready"})()"""
last_start=state.get('lastStartAt',0); deadline=time.time()+55*60
while len(state['verified'])<len(pins) and time.time()<deadline:
 try:catalog=query_catalog()
 except Exception:catalog={}
 candidates=[id for id in order if id not in state['verified'] and catalog.get(id,{}).get('gitSha')==pins[id]['gitSha'] and catalog[id].get('group')=='sandbox' and state['failures'].get(id,{}).get('attempts',0)<3]
 if not candidates:
  if len(state['verified'])+sum(1 for x in state['failures'].values() if x.get('attempts',0)>=3)==len(pins):break
  time.sleep(20);continue
 id=candidates[0]
 # Coordinate with other operator processes when they share this lock; also
 # respect the actual public per-IP 3/min rate with a conservative interval.
 with open(lockfile,'a') as lock:
  fcntl.flock(lock,fcntl.LOCK_EX)
  time.sleep(max(0,22-(time.time()-last_start)))
  start=0
  try:
   goto(id)
   js(hook);js('window.__gpFresh=null')
   start=time.time();last_start=start;state['lastStartAt']=start;save()
   q=js('(()=>{let b=document.querySelector(".parity-live-button");if(!b||b.disabled)return "not ready";b.click();return "started"})()')
   if q!='started':raise RuntimeError('Run button was not ready')
   print('Safari running',id,flush=True)
   for _ in range(68):
    time.sleep(2)
    d=json.loads(js('JSON.stringify({result:document.querySelector(".parity-live-result")?.innerText,error:document.querySelector(".parity-live [role=alert]")?.innerText,response:window.__gpFresh,progress:document.querySelector(".parity-live-progress")?.innerText})'))
    if d.get('error') or (d.get('result') and (d.get('response') or {}).get('result')):break
   if d.get('error'):raise RuntimeError(str(d['error'])[:180])
   if not d.get('result') or 'Fresh run' not in d['result']:raise RuntimeError('No fresh run appeared in Safari')
   res=(d.get('response') or {}).get('result')
   if not res or d['response'].get('status')!=200:raise RuntimeError('No successful structured fresh response')
   if not {'accepted','running','comparing'}.issubset(d['response'].get('stages',[])):raise RuntimeError('Missing live execution stages')
   p=pins[id]
   if not (res['mode']=='live' and res['library']==id and res['gitSha']==p['gitSha'] and res['upstream']==p['upstream'] and res['goModule']==p['goModule']):raise RuntimeError('Identity mismatch')
   if not (res['cases']==res['match']+res['mismatch']+res['deviations'] and res['cases']>0 and all(type(res[k]) is int and res[k]>=0 for k in ('cases','match','mismatch','deviations'))):raise RuntimeError('Invalid counts')
   completed=datetime.datetime.fromisoformat(res['completedAt'].replace('Z','+00:00')).timestamp()
   started=datetime.datetime.fromisoformat(res['startedAt'].replace('Z','+00:00')).timestamp()
   if not (start-5<=started<=completed<=time.time()+5 and abs(time.time()-completed)<180):raise RuntimeError('Not fresh')
   if not res.get('runId') or res['runId'] in [x['response']['runId'] for x in state['verified'].values()]:raise RuntimeError('Duplicate or missing run ID')
   state['verified'][id]={'response':res,'safariText':d['result'],'stages':d['response'].get('stages',[]),'verifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat()}
   state['failures'].pop(id,None);save()
   print('SAFARI VERIFIED',id,res['match'],res['mismatch'],res['deviations'],'run',res['runId'][:8],f"({len(state['verified'])}/{len(pins)})",flush=True)
  except subprocess.CalledProcessError:
   print('Safari window no longer accessible; saving evidence and stopping.',flush=True);save();raise
  except Exception as e:
   attempts=state['failures'].get(id,{}).get('attempts',0)+1
   state['failures'][id]={'attempts':attempts,'error':str(e)[:200]};save()
   print('Safari test did not complete',id,attempts,str(e)[:200],flush=True)
   if start:time.sleep(35)
print('FINAL SAFARI fresh results',len(state['verified']),'of',len(pins),'; pending',sorted(set(pins)-set(state['verified'])),flush=True)

if len(state['verified']) != len(pins):sys.exit(1)
