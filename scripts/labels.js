import fs from 'node:fs'
import {neon} from '@neondatabase/serverless'
import {size,norm} from '../lib/catalog.js'
import {finalize,group,genres} from '../lib/labels.js'
const sql=neon(process.env.DATABASE_URL.trim())
function read(dir){
 const base='node_modules/.'+dir+'-cache/'
 return fs.readdirSync(base).filter(f=>/^\d+\.json$/.test(f)).flatMap(f=>JSON.parse(fs.readFileSync(base+f)).items)
}
const trusted=m=>m.tmdb?.id&&m.tmdb.type==='movie'?'movie:'+m.tmdb.id:
 m.tmdb?.type==='tv'&&m.tmdb.id&&Number(m.tmdb.season)>0?'tv:'+m.tmdb.id+':'+m.tmdb.season:null
const nc=new Map(read('kphim').map(x=>[x.slug,x]))
const supplement=new Map()
for(const m of read('kk')){
 const k=trusted(m)
 if(!k||m.category?.some(c=>/18\+|người lớn/i.test(c.name)))continue
 if(!supplement.has(k))supplement.set(k,[])
 supplement.get(k).push(m)
}
const labels=[]
let added=0,previous=0,linked=0
for(let cursor=0;;){
 const rows=await sql`SELECT m.id,m.identity_key,m.data->>'tmdb' tmdb,m.data->>'genre' genre,
  (SELECT array_agg(slug) FROM movie_sources WHERE movie_id=m.id AND provider='nc') slugs
  FROM movies m WHERE m.id>${cursor} AND m.data->>'adult' IS NULL ORDER BY m.id LIMIT 4000`
 if(!rows.length)break
 for(const row of rows){
  const m=row.slugs?.map(s=>nc.get(s)).find(x=>x&&x.tmdb?.id&&row.identity_key.startsWith('t:'+x.tmdb.type+':'+x.tmdb.id+':'))
  const matches=m?(supplement.get(trusted(m))||[]).filter(x=>!x.imdb?.id||!m.imdb?.id||x.imdb.id===m.imdb.id):[]
  const original=genres([row.genre])
  const all=genres([row.genre,...matches.flatMap(x=>x.category?.map(c=>c.name)||[])])
  if(original.length)previous++
  if(all.length&&!original.length)added++
  if(all.length>original.length)linked++
  labels.push({movie_id:row.id,identity_key:row.identity_key,genres:all,...group(m)})
  cursor=row.id
 }
}
finalize(labels)
const titles=new Map()
for(const m of labels)if(m.family)titles.set(m.family,m.label)
for(const m of labels)m.aliases=norm([m.label,...m.genres].join(' '))
console.log({total:labels.length,previous,added,linked,series:titles.size,members:labels.filter(m=>m.family).length})
if(!process.argv.includes('--apply'))process.exit()
for(let i=0;i<labels.length;i+=1000){
 if(i%5000===0)await size(sql)
 await sql`INSERT INTO catalog_meta(movie_id,identity_key,genres,family,label,part,aliases)
 SELECT * FROM jsonb_to_recordset(${JSON.stringify(labels.slice(i,i+1000))}::jsonb)
 AS p(movie_id integer,identity_key text,genres text[],family text,label text,part integer,aliases text)
 ON CONFLICT(movie_id) DO UPDATE SET identity_key=excluded.identity_key,genres=excluded.genres,family=excluded.family,label=excluded.label,part=excluded.part,aliases=excluded.aliases`
}
console.log('Database bytes',await size(sql))

