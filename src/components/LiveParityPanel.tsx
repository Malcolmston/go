'use client';
import { useEffect,useState,useRef } from 'react';
import { caseScore } from './ParityData';
import { withBase } from '../basePath';
import type { LiveResult } from '../../api/_lib/live-parity';
interface Runner {id:string;group:string;upstream:string;goModule:string;gitSha:string;cases:number}
type Event = {type:'stage';stage:string}|{type:'result';result:LiveResult}|{type:'error';message:string};
const messages:Record<string,string>={accepted:'Request accepted',preparing:'Preparing pinned runners',running:'Running the original library and Go port',comparing:'Validating fresh case results'};
export function LiveParityPanel({library}:{library:string}){
  const [runner,setRunner]=useState<Runner|null|undefined>(undefined);
  const [status,setStatus]=useState(''); const [busy,setBusy]=useState(false);
  const [result,setResult]=useState<LiveResult|null>(null); const [error,setError]=useState('');
  const active=useRef<AbortController|null>(null);
  useEffect(()=>{
    const c=new AbortController();
    fetch(withBase('api/parity/live/catalog'),{signal:c.signal,cache:'no-store'})
      .then(r=>{if(!r.ok)throw Error('catalog unavailable');return r.json();})
      .then(d=>setRunner(d.runners?.[library]??null))
      .catch(()=>{if(!c.signal.aborted)setRunner(null);});
    return()=>{c.abort();active.current?.abort();};
  },[library]);
  async function run(){
    if(!runner||busy)return;
    const c=new AbortController();active.current=c;setBusy(true);setResult(null);setError('');setStatus('Starting live comparison');
    try{
      const res=await fetch(withBase('api/parity/live/'+runner.group),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library}),signal:c.signal,cache:'no-store'});
      if(!res.ok){let d;try{d=await res.json();}catch{}throw Error(d?.error||'Live runner unavailable');}
      if(!res.body)throw Error('Live stream unavailable');
      const reader=res.body.getReader(),decoder=new TextDecoder();let buffer='',finished=false;
      function event(line:string){
        if(!line.trim())return;
        const e=JSON.parse(line) as Event;
        if(e.type==='stage')setStatus(messages[e.stage]||'Running');
        if(e.type==='result'){setResult(e.result);setStatus('Live comparison completed');finished=true;}
        if(e.type==='error')throw Error(e.message);
      }
      for(;;){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});
        const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)event(line);
        if(buffer.length>8*1024*1024)throw Error('Live response too large');
      }
      buffer+=decoder.decode();if(buffer.trim())event(buffer);
      if(!finished)throw Error('The live run ended before a result was returned.');
    }catch(e){setError(c.signal.aborted?'Run cancelled. No result recorded.':e instanceof Error?e.message:'Live run unavailable');setStatus('');}
    finally{setBusy(false);active.current=null;}
  }
  const score = result && caseScore({ total: result.cases, match: result.match, mismatch: result.mismatch });
  return <section className="parity-live" aria-label="Live parity">
    <div className="parity-live-heading"><div><h3>Live parity</h3><p className="muted">Run the pinned upstream and Go implementation on the server against the same case set. This does not change the saved report.</p></div>
      {runner&&<button type="button" className="parity-live-button" disabled={busy} onClick={()=>void run()}>{busy?'Running…':'Run live parity'}</button>}
    </div>
    {runner===undefined&&<p className="muted">Checking live runner availability…</p>}
    {runner===null&&<p className="muted">{library === "reactcli" ? "React CLI is a Go-specific toolchain without a direct upstream equivalent. Its integration tests are separate from library parity." : "A deployment-ready live runner is not available for this library yet. If available, the recorded report remains historical."}</p>}
    {runner&&<p className="muted">{runner.upstream} · {runner.cases > 0 ? runner.cases + " cases · " : ""}Go commit <code>{runner.gitSha.slice(0,12)}</code></p>}
    {busy&&<div role="status" aria-live="polite" className="parity-live-progress"><span>{status}</span><button type="button" onClick={()=>active.current?.abort()}>Cancel</button></div>}
    {error&&<p role="alert">{error}</p>}
    {result&&score&&<div aria-live="polite" className="parity-live-result">
      <strong>Fresh run · Original vs Go · {score.label}</strong>
      <div className="parity-live-stats"><span>{result.match} of {score.compared} matched</span><span>{score.unscored} unscored</span><span>{result.mismatch} mismatched</span><span>{result.deviations} deviations</span><span>{(result.durationMs/1000).toFixed(2)} seconds</span></div>
      <p className="muted">Completed {new Date(result.completedAt).toLocaleString()} · Run <code>{result.runId.slice(0,8)}</code></p>
      {result.caseResults.length > 0 ? <details><summary>Case results ({result.caseResults.length})</summary><ul className="parity-live-cases">{result.caseResults.map(c=><li key={c.id}><code>{c.id}</code><span className={`parity-status is-${c.status}`}>{c.status}</span></li>)}</ul></details> : <p className="muted">This harness publishes aggregate counts rather than individual verdicts.</p>}
    </div>}
  </section>;
}
