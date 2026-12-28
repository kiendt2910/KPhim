import fs from 'node:fs'
import {mergeSQL} from '../lib/partners.js'
const [, ,provider='vod',from='0',limit='100']=process.argv
if(!['vod','vs'].includes(provider))throw Error('Unknown provider')
const runID=process.env.KPHIM_SNAPSHOT||''
if(!/^[a-z0-9-]{0,40}$/i.test(runID))throw Error('Invalid run ID')
const root='node_modules/.partner-snapshot'+(runID?'-'+runID:'')+'/'+provider+'/'
const lines=fs.readFileSync(root+'details.ndjson','utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
const rows=[...new Map(lines.map(x=>[x.slug,x])).values()]
const invalid={}
const records=[]
for(const row of rows){
 let reason=row.reason
 if(!reason){
  const d=row.data
  const parts=[d.name,d.original].flatMap(x=>[...String(x).matchAll(/(?:mùa|season|phần)\s*(\d{1,3})\b/giu)].map(m=>Number(m[1])))
  if(d.season&&parts.some(n=>n!==d.season)){
   row.key='source:'+row.provider+':'+row.slug
   d.season=null
  }
  if(/trailer|teaser|coming soon|sắp chiếu|preview/i.test([d.original,d.name,d.progress,d.quality,row.slug].join(' ')))reason='preview'
  if(/18\+|người lớn/i.test(d.genre))reason='adult'
 }
 if(reason){invalid[reason]=(invalid[reason]||0)+1;continue}
 records.push(row)
}
const batch=records.slice(Number(from),Number(from)+Number(limit))
if(process.argv.includes('--sql')){
 console.log(mergeSQL.replace('INSERT INTO movie_sources',' , added AS ( INSERT INTO movie_sources')+
 ') SELECT (SELECT count(*) FROM safe) AS safe,(SELECT count(*) FROM saved) AS saved,(SELECT count(*) FROM added) AS added,pg_database_size(current_database()) AS bytes')
}else{
 console.log(JSON.stringify({total:rows.length,accepted:records.length,invalid,keys:new Set(records.map(r=>r.key)).size,batch}))
}
