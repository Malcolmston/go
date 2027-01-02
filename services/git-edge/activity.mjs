const DAY=86400000
export function contributionData(commits,now=Date.now(),limit=1000){
 const end=Math.floor(now/DAY)*DAY
 const start=end-364*DAY
 const days=new Map(),authors=new Map(),seen=new Set()
 for(const c of commits.slice(0,limit)){
  if(!/^[a-f0-9]{40}$/.test(c.hash)||seen.has(c.hash))continue
  seen.add(c.hash)
  const t=Number(c.authoredAt)*1000
  if(!Number.isFinite(t)||t<start||t>=end+DAY)continue
  const day=Math.floor(t/DAY)*DAY
  days.set(day,(days.get(day)||0)+1)
  const author=typeof c.author?.name==='string'&&c.author.name.trim()?c.author.name.slice(0,120):'Unknown author'
  authors.set(author,(authors.get(author)||0)+1)
 }
 const cells=Array.from({length:365},(_,i)=>{
  const day=start+i*DAY,count=days.get(day)||0
  return {date:new Date(day).toISOString().slice(0,10),count,level:count===0?0:count===1?1:count<=3?2:count<=7?3:4}
 })
 return {start:new Date(start).toISOString().slice(0,10),end:new Date(end).toISOString().slice(0,10),leading:new Date(start).getUTCDay(),cells,total:[...days.values()].reduce((a,b)=>a+b,0),activeDays:days.size,contributors:[...authors.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),limited:commits.length>=limit}
}
const e=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export function activityPanel(data,branch){
 const blanks=Array.from({length:data.leading},()=>'<span class="activity-empty" aria-hidden="true"></span>').join('')
 const cells=data.cells.map(d=>'<span class="activity-cell level-'+d.level+'" title="'+e(d.date+': '+d.count+' '+(d.count===1?'commit':'commits'))+'"><span class="visually-hidden">'+e(d.date+': '+d.count)+'</span></span>').join('')
 const authors=data.contributors.slice(0,30).map(([name,n])=>'<li class="row"><span class="symbol" aria-hidden="true">'+e(name.slice(0,2).toUpperCase())+'</span><strong class="repo-name">'+e(name)+'</strong><span class="meta">'+n+' '+(n===1?'commit':'commits')+'</span></li>').join('')
 return '<div class="count"><span>Contribution activity</span><span>'+e(branch)+'</span></div><div class="pad activity-panel"><div class="activity-stats"><div><strong>'+data.total+'</strong><span>Commits</span></div><div><strong>'+data.activeDays+'</strong><span>Active days</span></div><div><strong>'+data.contributors.length+'</strong><span>Contributors by author name</span></div></div><h2>Last 365 days</h2><div class="activity-scroll" tabindex="0" aria-label="Daily commit contribution calendar"><div class="activity-calendar">'+blanks+cells+'</div></div><div class="activity-caption"><span>'+e(data.start)+' – '+e(data.end)+' · UTC</span><span>Less <i class="activity-cell level-0"></i><i class="activity-cell level-1"></i><i class="activity-cell level-2"></i><i class="activity-cell level-3"></i><i class="activity-cell level-4"></i> More</span></div><p class="caption">First-parent commit history on the selected reference, grouped by author date. '+(data.limited?'History is capped at the latest 1,000 commits; counts may be incomplete.':'Counts include the available history in this period.')+'</p></div><div class="count">Contributors</div><ul class="list">'+(authors||'<li class="row muted">No commits in this period.</li>')+'</ul>'
}
