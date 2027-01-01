import names from '../git-edge/hosted-repos.json' with {type:'json'}
import {writeFileSync} from 'node:fs'
if(new Set(names).size !== 106 || names.some(n=>!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(n))) throw Error('Invalid hosted repositories')
const config={
  name:'goported-module-discovery', main:'worker.mjs', compatibility_date:'2026-12-31',
  workers_dev:false,preview_urls:false,
  routes:names.map(n=>({pattern:'https://goported.com/'+n+'*',zone_name:'goported.com'}))
}
writeFileSync(new URL('./wrangler.jsonc', import.meta.url),JSON.stringify(config,null,2)+'\n')
