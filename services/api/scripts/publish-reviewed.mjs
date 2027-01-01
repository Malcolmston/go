// Trusted operator runner. Never executes submitted code or checks out a worktree.
import {readFileSync,mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {parseArgs} from 'node:util';
import names from '../src/hosted-repos.json' with {type:'json'};
const {values}=parseArgs({options:{proposal:{type:'string'},'token-file':{type:'string'},'wrangler-bin':{type:'string'},'recover-commit':{type:'string'}}});
if(!/^[a-f0-9-]{36}$/.test(values.proposal||'')||!values['token-file']||(!values['wrangler-bin']&&!values['recover-commit']))throw Error('Provide --proposal UUID --token-file private-file --wrangler-bin absolute-path (or --recover-commit SHA)');
const tokenFile=resolve(values['token-file']);
if((statSync(tokenFile).mode&0o077)!==0)throw Error('Runner credential file must be private (0600)');
const apiToken=readFileSync(tokenFile,'utf8').trim();
if(!/^gptd_[A-Za-z0-9_-]{43}$/.test(apiToken))throw Error('Invalid runner credential');
async function api(action,body){
 const response=await fetch('https://api.goported.com/v1/publication/'+values.proposal+'/'+action,{method:'POST',headers:{Authorization:'Bearer '+apiToken,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error'});
 if(!response.ok)throw Error('Publication '+action+' failed (HTTP '+response.status+')');
 return response.json()
}
if(values['recover-commit']){if(!/^[a-f0-9]{40}$/.test(values['recover-commit']))throw Error('Invalid commit');console.log(await api('complete',{commit:values['recover-commit']}));process.exit(0)}
const p=await api('claim',{});
if(!names.includes(p.repository)||p.branch!=='main'||!(/^[a-f0-9]{40}$/.test(p.base))||!['add','edit'].includes(p.operation)||!p.path.split('/').every(s=>/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(s)&&!['vendor','node_modules'].includes(s))||! /\.(go|md|txt)$/.test(p.path)||typeof p.newText!=='string'||Buffer.byteLength(p.newText)>32768)throw Error('Invalid approved proposal');
const dir=mkdtempSync(join(tmpdir(),'goported-publish-'));
const safeEnv={...process.env,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0',GIT_CONFIG_COUNT:'0'};
for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_CONFIG_PARAMETERS','GIT_TRACE','GIT_TRACE_CURL','GIT_CURL_VERBOSE','GIT_TRACE_PACKET'])delete safeEnv[key];
function run(cmd,args,opts={}){
 const p=spawnSync(cmd,args,{cwd:dir,env:safeEnv,encoding:'utf8',maxBuffer:8*1024*1024,...opts});
 if(p.status!==0)throw Error(cmd+' failed; publication halted');return p.stdout.trim()
}
const git=(args,opts)=>run('git',['-c','core.hooksPath=/dev/null','-c','credential.helper=',...args],opts);
let commit;
try{
 git(['init','--bare',dir]);
 git(['fetch','--no-tags','https://git.goported.com/'+p.repository+'.git','refs/heads/main']);
 if(git(['rev-parse','FETCH_HEAD'])!==p.base)throw Error('Main moved; publication halted');
 git(['read-tree',p.base]);
 const entry=git(['ls-tree',p.base,'--',p.path]);
 const mode=p.operation==='add'?'100644':entry.split(' ')[0];
 if(p.operation==='add'?entry!==''||p.oldText!==null:!['100644','100755'].includes(mode))throw Error('File mode changed');
 if(p.operation==='edit'){
  const old=spawnSync('git',['-c','core.hooksPath=/dev/null','show',p.base+':'+p.path],{cwd:dir,env:safeEnv,encoding:'utf8',maxBuffer:65536});
  if(old.status!==0||old.stdout!==p.oldText)throw Error('Base contents changed');
 }
 const blob=git(['hash-object','-w','--stdin'],{input:p.newText});
 git(['update-index','--add','--cacheinfo',mode+','+blob+','+p.path]);
 const tree=git(['write-tree']);
 commit=git(['-c','user.name=GoPorted reviewed publisher','-c','user.email=publish@goported.com','commit-tree',tree,'-p',p.base,'-m','Reviewed GoPorted proposal '+p.id]);
 if(git(['rev-parse',commit+'^'])!==p.base||git(['diff-tree','--no-commit-id','--name-only','-r',p.base,commit])!==p.path)throw Error('Commit does not match approved change');
 // Mint a short-lived repo-scoped credential only after all validation, never print it.
 const w=resolve(values['wrangler-bin']);
 const result=JSON.parse(run(w,['artifacts','repos','issue-token',p.repository,'--namespace','goported','--scope','write','--ttl','60','--json'],{env:{...safeEnv,CLOUDFLARE_ACCOUNT_ID:'6a99ccf4cf0cc09dd8a1a91b34bf50ae'}}));
 const writeToken=(result.result||result).plaintext||(result.result||result).token;
 if(typeof writeToken!=='string'||!writeToken)throw Error('Write token unavailable');
 const privateRemote='https://6a99ccf4cf0cc09dd8a1a91b34bf50ae.artifacts.cloudflare.net/git/goported/'+p.repository+'.git';
 const pushEnv={...safeEnv,GIT_CONFIG_COUNT:'1',GIT_CONFIG_KEY_0:'http.extraHeader',GIT_CONFIG_VALUE_0:'Authorization: Bearer '+writeToken};
 // Exact-base compare-and-swap. The candidate's only parent is that base, so this
 // can never perform a non-fast-forward update or delete a branch.
 git(['push','--force-with-lease=refs/heads/main:'+p.base,privateRemote,commit+':refs/heads/main'],{env:pushEnv});
 console.log('Published candidate '+commit+'; verifying exact change with GoPorted API.');
 console.log(await api('complete',{commit}));
}finally{rmSync(dir,{recursive:true,force:true})}
