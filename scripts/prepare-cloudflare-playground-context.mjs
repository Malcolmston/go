// Materialize only fixed, generated repository examples into a small Docker
// context. Runtime requests must never enter this build step.
import { mkdir, readdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { join, resolve, dirname } from 'node:path';
const root = resolve('public/example-projects');
const context = resolve(process.argv[2] || '.cloudflare-playground-build');
const entries = (await readdir(root)).filter(x => x.endsWith('.json')).sort();
const expected = new Set((await readdir('examples', {withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name));
if (!entries.length) throw Error('Generate example projects before building the image');
await mkdir(context, {recursive:true});
await copyFile('docker/cloudflare-playground/Dockerfile',join(context,'Dockerfile'));
for (const file of entries) {
  const doc = JSON.parse(await readFile(join(root,file),'utf8'));
  const id = doc.library;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9.-]*$/.test(id) || file !== id+'.json' || !expected.delete(id) || !doc.goMod || !doc.goSum || !doc.code) throw Error('Invalid pinned example: '+file);
  const assets = {'main.go':doc.code, 'go.mod':doc.goMod, 'go.sum':doc.goSum};
  for (const f of doc.files || []) {
    if (Object.hasOwn(assets,f.name)) throw Error('Duplicate example asset');
    assets[f.name] = f.content;
  }
  for (const [name,content] of Object.entries(assets)) {
    if (name.split('/').some(part=>!/^[\w-][\w.-]*$/.test(part)) || typeof content!=='string') throw Error('Invalid example asset');
    const dest = join(context,'projects',id,name);
    await mkdir(dirname(dest),{recursive:true});
    await writeFile(dest,content);
  }
}
if (expected.size) throw Error('Missing projects: '+[...expected].join(', '));
console.log('Prepared',entries.length,'pinned example projects');
