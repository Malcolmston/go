import {test} from 'node:test'
import assert from 'node:assert/strict'
import {contributionData,activityPanel} from '../activity.mjs'
import {releasesPanel} from '../releases.mjs'
const now=Date.parse('2027-01-01T12:00:00Z')
const entry=(hash,day,name)=>({hash:hash.repeat(40),authoredAt:Date.parse(day)/1000,author:{name}})
test('calendar contains 365 real UTC days, deduplicates commits, never invents contributions',()=>{
 const commits=[entry('a','2027-01-01','Alice'),entry('b','2027-01-01','Alice'),entry('c','2026-12-31','<script>'),entry('a','2027-01-01','Alice'),entry('d','2020-01-01','Old')]
 const data=contributionData(commits,now)
 assert.equal(data.cells.length,365)
 assert.equal(data.total,3)
 assert.equal(data.activeDays,2)
 assert.deepEqual(data.contributors,[['Alice',2],['<script>',1]])
 assert.equal(data.cells.at(-1).count,2)
 const html=activityPanel(data,'main')
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/)
 assert.equal((html.match(/class="activity-cell level-/g)||[]).length,370)
 assert.match(activityPanel(contributionData([],now),'main'),/No commits in this period/)
 assert.equal(contributionData(commits,now,2).limited,true)
})
test('release pages distinguish historical versions from published artifacts, paginate and do not expose other repositories',()=>{
 const modules=[{path:'goported.com/express',latest:'v1.1.0',versions:[{version:'v1.1.0',source:'published-r2'},{version:'v1.0.0-RC.1',source:'public-go-proxy'}]},{path:'goported.com/react',versions:[{version:'v9.9.9',source:'published-r2'}]}]
 const html=releasesPanel('express',modules)
 assert.match(html,/v1.1.0/);assert.match(html,/Published GoPorted registry artifact/)
 assert.match(html,/Historical public Go proxy version/)
 assert.match(html,/v1.0.0-!r!c.1.zip/)
 assert.doesNotMatch(html,/v9.9.9|goported.com\/react/)
 assert.match(releasesPanel('missing',modules),/No published module versions/)
})
