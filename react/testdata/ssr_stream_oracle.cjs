// Run from a directory with exact React/ReactDOM 19.2.7 installed.
const {createRequire} = require('node:module');
const {resolve} = require('node:path');
const {Writable} = require('node:stream');
const load = createRequire(resolve(process.cwd(), 'package.json'));
const React = load('react');
const ReactDOM = load('react-dom');
const {renderToPipeableStream, renderToReadableStream} = load('react-dom/server');
const h = React.createElement;
const S = React.Suspense;
if (React.version !== '19.2.7' || ReactDOM.version !== '19.2.7') throw new Error('exact React/ReactDOM 19.2.7 required');
function delay(value,ms=10) { return new Promise(resolve=>setTimeout(()=>resolve(value),ms)); }
function lazyNode(p) { function Async(){return h('b',null,React.use(p))} return h(Async); }
let effects = 0;
const fixtures = {
  basic: ()=>h('div',null,h('span',null,'<&'),h('b',null,'!')),
  text: ()=>h('div',null,'a','b',2),
  rootText: ()=>'plain',
  rootPair: ()=>h(React.Fragment,null,'a','b'),
  empty: ()=>null,
  completed: ()=>h('main',null,h(S,{fallback:'loading'},h('b',null,'ready'))),
  emptyBoundary: ()=>h(S,{fallback:'loading'},null),
  delayed: ()=>h('main',null,h(S,{fallback:'wait'},lazyNode(delay('ready')))),
  nested: ()=>h('div',null,'before',h(S,{fallback:'wait'},'x',h(S,{fallback:'wait2'},'y')),'after'),
  directAsync: ()=>lazyNode(delay('ready')),
  memoAsync: ()=>{const child=lazyNode(delay('ready'));const Memo=React.memo(()=>h(S,{fallback:'wait'},child));return h(Memo)},
  document: ()=>h('html',null,h('head',null,h('title',null,'T')),h('body',null,h('p',null,'B'))),
  hoist: ()=>h('div',null,h('title',null,'Title'),h('p',null,'body')),
  effects: ()=>h(function C(){React.useEffect(()=>{effects++});React.useLayoutEffect(()=>{effects++});return h('p',null,'rendered')}),
  renderUpdate: ()=>h(function C(){const [n,setN]=React.useState(0);if(n===0)setN(1);return h('b',null,n)}),
};
function pipe(node) {
  return new Promise((resolve,reject)=>{
    let html='';
    const w=new Writable({write(c,e,cb){html+=c;cb()}});
    w.on('finish',()=>resolve(html)); w.on('error',reject);
    const s=renderToPipeableStream(node,{onAllReady(){s.pipe(w)},onError:reject,onShellError:reject});
  });
}
(async ()=>{
  const cases={};
  for(const [name,make] of Object.entries(fixtures)) {
    const p=await pipe(make());
    const r=await renderToReadableStream(make());
    await r.allReady;
    cases[name]={pipe:p,readable:await new Response(r).text()};
  }
  const failure=new Error('fixture broken');
  let shellError=false,reportedError=false;
  await new Promise(resolve=>{
    renderToPipeableStream(h(function Broken(){throw failure}),{
      onError(e){reportedError=e===failure},onShellError(e){shellError=e===failure;resolve()}
    });
  });
  let readableError=false;
  try { await renderToReadableStream(h(function Broken(){throw failure}),{onError(){}}) }
  catch(e){readableError=e===failure}
  process.stdout.write(JSON.stringify({version:React.version,cases,effects,shellError,reportedError,readableError}));
})().catch(e=>{console.error(e);process.exitCode=1});
