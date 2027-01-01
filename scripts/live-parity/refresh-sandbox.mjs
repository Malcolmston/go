/** Refresh a previously verified snapshot with missing harnesses. Run only by an operator. */
import {Sandbox} from '@vercel/sandbox';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'../..'), lang=process.argv[2];
const missing={node:['socket.io'],python:[],java:['quartz'],elixir:['oban'],c:[],ruby:[],rust:[]};
if(!Object.hasOwn(missing,lang))throw Error('unsupported refresh');
const filename=path.join(root,'live-parity-artifacts','sandbox-'+lang+'.json');
const prev=JSON.parse(await readFile(filename,'utf8'));
const s=await Sandbox.create({source:{type:'snapshot',snapshotId:prev.snapshotId},networkPolicy:'allow-all',persistent:false,timeout:15*60_000,resources:{vcpus:2}});
let snapped=false;
try{
 const cwd='/vercel/sandbox/repo';
 const update=process.argv.includes('--current');
 const current=update?execFileSync('git',['rev-parse','origin/main'],{cwd:root,encoding:'utf8'}).trim():prev.sourceCommit;
 const changed=update?execFileSync('git',['diff','--name-only',prev.sourceCommit,current],{cwd:root,encoding:'utf8'}).trim().split('\n'):[];
 const rerun=prev.verified.filter(id=>changed.some(p=>p===id||p.startsWith('parity/'+id+'/')));
 const newIds=missing[lang].filter(id=>!prev.verified.includes(id));
 if(update){
  for(const [cmd,args] of [['git',['fetch','--depth','1','origin',current]],['git',['checkout','--detach','--force',current]],['git',['submodule','update','--init','--depth','1','--jobs','4','--force','--',...new Set([...prev.verified,...missing[lang]])]]]){
   const c=await s.runCommand({cmd,args,cwd,timeoutMs:180000});if(c.exitCode!==0)throw Error('source refresh failed: '+(await c.stderr()).slice(-500));
  }
 }
 await s.writeFiles(await Promise.all(['scripts/run-live-parity.py','scripts/live-parity/sandbox_driver.py'].map(async f=>({path:(lang==='elixir'?'/workspace/repo/':'/vercel/sandbox/repo/')+f,content:await readFile(path.join(root,f))}))));
 if(lang==='python'){
  const c=await s.runCommand('sh',['-c','sudo dnf install -y mesa-libGL glib2'],{timeoutMs:180000});
  if(c.exitCode!==0)console.log('OpenCV library setup failed', (await c.stderr()).slice(-400));
 }
 const added=[];
 for(const id of [...newIds,...rerun]){
  try{
   const c=await s.runCommand({cmd:'python3',args:['scripts/live-parity/sandbox_driver.py',lang,id,'--warm'],cwd,timeoutMs:180000});
   console.log('WARM',id,(await c.stdout()).slice(-500));
   if(c.exitCode===0)added.push(id);
   else{const f=await s.readFileToBuffer({path:'/tmp/live-parity-output/'+id+'/run.log'});if(f)console.log(f.toString().split('\n').filter(x=>x.includes('[ERROR]')).slice(0,12).join('\n').slice(0,1600),f.toString().slice(-1800));}
  }catch(e){console.log('WARM FAILED',id,e.message);}
 }
 if(!added.length&&!update)throw Error('no additional harness warmed');
 await s.updateNetworkPolicy('deny-all');
 const verified=[];
 for(const id of new Set([...prev.verified,...added])){
  try{
   const c=await s.runCommand({cmd:'python3',args:['scripts/live-parity/sandbox_driver.py',lang,id],cwd,timeoutMs:120000});
   console.log('OFFLINE',id,(await c.stdout()).slice(-500));
   if(c.exitCode===0)verified.push(id);
  }catch(e){console.log('OFFLINE FAILED',id,e.message);}
 }
 if((!update&&verified.length<=prev.verified.length)||!verified.length||(!update&&prev.verified.some(id=>!verified.includes(id))))throw Error('no safe coverage improvement');
 await s.runCommand('rm',['-rf','/tmp/live-parity-output']);
 const snapshot=await s.snapshot({expiration:30*24*60*60_000});snapped=true;
 const next={...prev,sourceCommit:current,snapshotId:snapshot.snapshotId,createdAt:new Date().toISOString(),verified};
 await writeFile(filename,JSON.stringify(next,null,2)+'\n');console.log('REPLACEMENT',lang,snapshot.snapshotId,'PREVIOUS',prev.snapshotId,verified);
}finally{if(!snapped)await s.stop()}
