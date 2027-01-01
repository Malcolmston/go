// Optional real browser end-to-end smoke with a locally built CLI.
// Usage: PLAYWRIGHT_PACKAGE=/path/to/@playwright/test CHROME_EXECUTABLE=/path/to/chrome
//      node internal/cli/testdata/dev_browser_smoke.cjs /path/to/reactcli
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawn} = require('node:child_process');
const {chromium} = require(process.env.PLAYWRIGHT_PACKAGE || '@playwright/test');
const bin = path.resolve(process.argv[2] || './reactcli');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'reactcli-dev-browser-'));
const write = (file, content) => {
  fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
  fs.writeFileSync(path.join(root,file),content);
};
const go = `package main
import("flag";"os";"path/filepath")
func main(){
 out:=flag.String("out","dist","");flag.Parse()
 if err:=os.MkdirAll(*out,0755);err!=nil{panic(err)}
 html:= "<!doctype html><html><head><link rel='stylesheet' href='/site.css'></head><body><p id='label'>page one</p><button id='counter' onclick='window.n++;this.textContent=window.n'>0</button><script>window.n=0</script></body></html>"
 if err:=os.WriteFile(filepath.Join(*out,"index.html"),[]byte(html),0644);err!=nil{panic(err)}
}
`;
const broken = 'package main\nfunc main() { syntax !!!\n';
write('go.mod','module dev-browser-fixture\n\ngo 1.24\n');
write('react.json',JSON.stringify({name:'dev-browser',entry:'.',out:'dist',static:'public'}));
write('public/site.css','#counter { color: rgb(220, 0, 0); }');
write('main.go',broken);
const child=spawn(bin,['dev','--host','127.0.0.1','--port','0'],{cwd:root,env:{...process.env,GOWORK:'off'},stdio:['ignore','pipe','pipe']});
let log='';
child.stdout.on('data',b=>{log+=b.toString()});
child.stderr.on('data',b=>{log+=b.toString()});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function ready(){
 for(let i=0;i<300;i++){
  const match=log.match(/http:\/\/127\.0\.0\.1:\d+\//);
  if(match)return match[0];
  if(child.exitCode!==null)throw Error(log);
  await delay(100);
 }
 throw Error('dev server failed to listen: '+log);
}
let browser;
(async()=>{
 const url=await ready();
 browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
 const page=await browser.newPage();
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 const connect=page.waitForResponse(r=>r.url().includes('/__react/reload')&&r.status()===200);
 const first=await page.goto(url,{waitUntil:'domcontentloaded'});
 assert.equal(first.status(),503);
 await connect;
 const overlay=page.locator('#__react_dev_overlay__');
 await overlay.waitFor({state:'visible'});
 assert.match(await overlay.innerText(),/build failed/i);
 write('main.go',go);
 const button=page.locator('#counter');
 await button.waitFor({state:'visible',timeout:30000});
 await page.waitForFunction(()=>getComputedStyle(document.getElementById('counter')).color==='rgb(220, 0, 0)');
 await button.click();
 assert.equal(await button.innerText(),'1');
 const initialTime=await page.evaluate(()=>performance.timeOrigin);
 write('public/site.css','#counter { color: rgb(0, 120, 0); }');
 await page.waitForFunction(()=>{
  const el=document.getElementById('counter');
  const links=document.querySelectorAll('link[rel=stylesheet]');
  return el&&getComputedStyle(el).color==='rgb(0, 120, 0)'&&links.length===1&&links[0].href.includes('__react_css=');
 },{},{timeout:30000});
 assert.equal(await button.innerText(),'1');
 assert.equal(await page.evaluate(()=>performance.timeOrigin),initialTime);
 write('main.go',broken);
 await overlay.waitFor({state:'visible',timeout:30000});
 assert.match(await overlay.innerText(),/build failed/i);
 assert.equal(await button.innerText(),'1');
 assert.equal(await page.evaluate(()=>performance.timeOrigin),initialTime);
 write('main.go',go);
 await overlay.waitFor({state:'detached',timeout:30000});
 assert.equal(await button.innerText(),'1');
 assert.equal(await page.evaluate(()=>performance.timeOrigin),initialTime);
 write('main.go',go.replace('page one','page two'));
 await page.waitForFunction(()=>document.getElementById('label')?.textContent==='page two',{},{timeout:30000});
 assert.equal(await button.innerText(),'0');
 assert.notEqual(await page.evaluate(()=>performance.timeOrigin),initialTime);
 assert.equal(fs.readFileSync(path.join(root,'dist/index.html'),'utf8').includes('EventSource'),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: first-build overlay/recovery; CSS hot swap kept state; failed build overlay kept page; recovery cleared overlay without reload; HTML edit reloaded; build bytes clean');
})().catch(e=>{
 console.error(e);
 console.error(log);
 process.exitCode=1;
}).finally(async()=>{
 if(browser)await browser.close();
 if(child.exitCode===null)child.kill('SIGINT');
 for(let i=0;i<50&&child.exitCode===null;i++)await delay(100);
 if(child.exitCode===null)child.kill('SIGKILL');
 fs.rmSync(root,{recursive:true,force:true});
});
