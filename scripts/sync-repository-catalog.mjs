// Derive the standalone package directory's summaries from the primary catalog.
import { readFile, writeFile } from 'node:fs/promises';
import { LIBS } from '../src/data.ts';
const clean = (text, max) => String(text ?? '').replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|apos|#39);/g, x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&#39;':"'"})[x]).replace(/\s+/g,' ').trim().slice(0,max);
const metadata = Object.fromEntries(LIBS.map(x=>[x.id,{name:clean(x.name,100),summary:clean(x.tagline,240),description:clean(x.blurb,600),ecosystem:clean(x.source||'Node.js',50),tool:x.tool===true,keywords:(x.tags||[]).slice(0,12).map(y=>clean(y,80))}]).sort(([a],[b])=>a.localeCompare(b)));
const output=JSON.stringify(metadata,null,2)+'\n';
const file=new URL('../services/git-edge/repository-catalog.json',import.meta.url);
if(process.argv.includes('--check')) {
 if(await readFile(file,'utf8')!==output) throw Error('Repository catalog is out of sync');
} else await writeFile(file,output);
