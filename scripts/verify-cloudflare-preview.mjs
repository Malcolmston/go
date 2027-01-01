// Read-only smoke test: confirms the docs and core APIs are available.
// The separate live parity and playground harnesses are mandatory before cutover.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] || 'http://127.0.0.1:8787');
const request = async (path) => {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(30_000) });
  assert.equal(response.status, 200, path + ': HTTP ' + response.status);
  return response;
};

const graph = JSON.parse(await readFile('api/_data/graph.json', 'utf8'));
// The first request can hit the previous routing table during activation.
async function readHealth() {
  for (let attempt = 1; ; attempt++) {
    try {
      return await (await request('/api/health')).json();
    } catch (error) {
      if (attempt >= 4 || ![404, 502, 503, 504].includes(error.actual)) throw error;
      await new Promise(resolve => setTimeout(resolve, attempt * 1000));
    }
  }
}
const health = await readHealth();
assert.equal(health.data.ok, true);
assert.equal(health.data.libraries, graph.libraries.length);
assert.equal(health.data.examples, graph.libraries.length);
assert.ok(health.data.symbols > 0);
const search = await (await request('/api/search?q=react&first=1')).json();
assert.ok(search.hits.length > 0);
if (base.hostname === 'goported.com') {
  assert.equal(health.search, 'd1');
  const scoped = await (await request('/api/search?q=Listen&library=express&kind=method&first=3')).json();
  assert.equal(scoped.backend, 'd1');
  assert.ok(scoped.hits.some(hit => hit.name === 'Application.Listen'));
  const catalog = await (await request('/api/repository')).json();
  assert.ok(catalog.modules.includes('express'));
  const releases = await (await request('/api/repository?module=express')).json();
  assert.ok(releases.versions.includes(releases.latest));
  const tree = await (await request('/api/git?repo=express')).json();
  assert.ok(tree.entries.some(entry => entry.name === 'go.mod'));
  const file = await (await request('/api/git?repo=express&view=file&path=go.mod')).json();
  assert.match(file.text, /^module\s+goported\.com\/express\s/m);
  console.log('Verified Git tree and file preview.');
  console.log('Verified Cloudflare D1 full-text search and', catalog.modules.length, 'Go modules.');
}
const gql = await (await request('/api/graphql?query=' + encodeURIComponent('{ libraries { id name } }'))).json();
assert.equal(gql.data.libraries.length, graph.libraries.length);

for (const path of ['/', '/about', '/explore', '/parity', '/security', '/releases', '/ai', '/ask', '/howto', '/developers', '/git', '/repository']) {
  await (await request(path)).arrayBuffer();
}
const routes = JSON.parse(await readFile('.next/prerender-manifest.json', 'utf8')).routes;
const libraryPaths = Object.keys(routes).filter(path => /^\/lib\/[^/]+$/.test(path));
assert.equal(libraryPaths.length, graph.libraries.length);
for (const path of libraryPaths) await (await request(path)).arrayBuffer();

const modules = JSON.parse(await readFile('app/api/module-discovery/modules.json', 'utf8'));
for (const [id, repo] of Object.entries(modules)) {
  const html = await (await request('/' + id + '?go-get=1')).text();
  assert.ok(html.includes('name="go-import"') && html.includes('goported.com/' + id + ' git ' + repo), id);
}
console.log('Verified core APIs, ' + libraryPaths.length + ' library routes and ' + Object.keys(modules).length + ' Go vanity import paths.');
