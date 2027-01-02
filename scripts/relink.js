// Link hidden Nguồn C titles to the same release on PhimAPI, using the snapshots from scripts/download.js.
// node scripts/relink.js          only count the matches
// node scripts/relink.js --apply  write them, with DATABASE_URL set
import fs from 'node:fs'
import {neon} from '@neondatabase/serverless'
import {buildCatalog,size} from '../lib/catalog.js'

export const relinkSQL=`WITH incoming AS (
 SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(nc text,kk text,data jsonb,search text)
), target AS (
 SELECT DISTINCT ON (x.kk) m.id,x.* FROM incoming x
 JOIN movie_sources s ON s.provider='nc' AND s.slug=x.nc
 JOIN movies m ON m.id=s.movie_id
 WHERE NOT m.playable AND m.data->>'adult' IS NULL
 AND NOT EXISTS (SELECT 1 FROM movie_sources o WHERE o.provider='kk' AND o.slug=x.kk)
 ORDER BY x.kk,m.id
), linked AS (
 INSERT INTO movie_sources(provider,slug,movie_id) SELECT 'kk',kk,id FROM target
 ON CONFLICT(provider,slug) DO NOTHING RETURNING movie_id
)
UPDATE movies SET playable=true,data=movies.data||jsonb_strip_nulls(target.data),search_text=target.search
 FROM target WHERE movies.id=target.id AND movies.id IN (SELECT movie_id FROM linked) RETURNING movies.id`
export function relinkRows(movies){
 return movies.flatMap(({sources,data,search})=>{
  const kk=sources.find(s=>s.provider==='kk')
  const {genre,country,kind,image}=data
  return kk?sources.filter(s=>s.provider==='nc').map(s=>({nc:s.slug,kk:kk.slug,data:{genre,country,kind,image},search})):[]
 })
}
const read=dir=>fs.readdirSync(dir).filter(f=>/^\d+\.json$/.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(dir+'/'+f,'utf8')).items)
if(process.argv[1]?.endsWith('relink.js')){
 const rows=relinkRows(buildCatalog(read('node_modules/.kphim-cache'),read('node_modules/.kk-cache')).movies)
 console.log('Matches in the snapshots:',rows.length)
 if(process.argv.includes('--apply')){
  const sql=neon(process.env.DATABASE_URL.trim())
  await size(sql)
  let linked=0
  for(let i=0;i<rows.length;i+=400)linked+=(await sql.query(relinkSQL,[JSON.stringify(rows.slice(i,i+400))])).length
  console.log('Titles now visible:',linked)
 }
}
