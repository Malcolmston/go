
import * as Tar from 'tar';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const sorted=entries=>entries.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
async function encode(i){const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'tar-oracle-'));try{const folder=path.join(tmp,'files');await fs.mkdir(folder);for(const e of i.entries){const f=path.join(folder,e.name);if(e.dir)await fs.mkdir(f,{recursive:true});else{await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,Buffer.from(e.data,'base64'))}}const file=path.join(tmp,'a.tar');await Tar.create({cwd:folder,file,portable:true,noDirRecurse:true},i.entries.map(e=>e.name));return (await fs.readFile(file)).toString('base64')}finally{await fs.rm(tmp,{recursive:true,force:true})}}
async function decode(b){const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'tar-oracle-'));try{const file=path.join(tmp,'a.tar'),folder=path.join(tmp,'extract');await fs.mkdir(folder);await fs.writeFile(file,Buffer.from(b,'base64'));const entries=[];await Tar.list({file,onReadEntry(e){const name=e.path.replace(/\/$/,'');if(!name||name.startsWith('/')||name.split('/').includes('..')||!['Directory','File'].includes(e.type))throw Error('unexpected fixture');entries.push({name,dir:e.type==='Directory'})}});await Tar.extract({file,cwd:folder});return sorted(await Promise.all(entries.map(async e=>({...e,data:e.dir?'':(await fs.readFile(path.join(folder,e.name))).toString('base64')}))))}finally{await fs.rm(tmp,{recursive:true,force:true})}}
export async function prepare(c){return c.fn==='decode'?{...c,input:{...c.input,archive:await encode(c.input)}}:c}
export async function upstream(c,p){return decode(c.fn==='encode'?await encode(c.input):p.input.archive)}
export async function normalize(c,v){return c.fn==='encode'&&typeof v==='string'?decode(v):v}
