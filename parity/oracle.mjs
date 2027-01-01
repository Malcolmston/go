
import JSZip from 'jszip';
const sorted=entries=>entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
async function encode(i){const z=new JSZip();for(const e of i.entries){const n=e.dir?e.name.replace(/\/$/,'')+'/':e.name;z.file(n,e.dir?'':Buffer.from(e.data,'base64'),{dir:e.dir,createFolders:false});}return (await z.generateAsync({type:'nodebuffer',compression:i.deflate?'DEFLATE':'STORE'})).toString('base64')}
async function decode(b){const z=await JSZip.loadAsync(Buffer.from(b,'base64'),{checkCRC32:true});return sorted(await Promise.all(Object.values(z.files).map(async e=>({name:e.name.replace(/\/$/,''),dir:e.dir,data:e.dir?'':(await e.async('nodebuffer')).toString('base64')}))))}
export async function prepare(c){return c.fn==='decode'?{...c,input:{...c.input,archive:await encode(c.input)}}:c}
export async function upstream(c,p){return decode(c.fn==='encode'?await encode(c.input):p.input.archive)}
export async function normalize(c,v){return c.fn==='encode'&&typeof v==='string'?decode(v):v}
