import {genres,group,finalize} from './labels.js'
import {norm} from './catalog.js'

// Only annotate records tied to a verified source slug. Never change movie or source IDs.
export async function annotate(sql,input){
 if(!input.length)return
 const incoming=new Map(input.map(m=>[m.slug,m]))
 const rows=await sql`select distinct on (m.id) m.id as movie_id,m.identity_key,s.slug,m.data->>'genre' genre,
  c.family,c.label,c.part,c.genres from movie_sources s join movies m on m.id=s.movie_id
  left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
  where s.provider='nc' and s.slug=any(${[...incoming.keys()]}::text[]) and m.data->>'adult' is null
  order by m.id,s.slug`
 const families=new Set()
 for(const row of rows){
  row.genres=genres([...(row.genres||[]),row.genre])
  const meta=incoming.get(row.slug)
  const part=group(meta)
  if(!row.family&&part&&row.identity_key.startsWith('t:'+meta.tmdb.type+':'+meta.tmdb.id+':'))Object.assign(row,part)
  if(row.family)families.add(row.family)
 }
 const siblings=families.size?await sql`select movie_id,family,label,part from catalog_meta where family=any(${[...families]}::text[])`:[]
 const ids=new Set(rows.map(r=>r.movie_id))
 const occupied=new Map(siblings.map(r=>[r.family+':'+r.part,r.movie_id]))
 for(const row of rows){
  const other=occupied.get(row.family+':'+row.part)
  if(other&&other!==row.movie_id)row.family=row.label=row.part=null
 }
 finalize([...rows,...siblings.filter(r=>!ids.has(r.movie_id))])
 for(const row of rows)row.aliases=norm([row.label,...row.genres].join(' '))
 if(rows.length)await sql`insert into catalog_meta(movie_id,identity_key,genres,family,label,part,aliases)
 select * from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
 as p(movie_id integer,identity_key text,genres text[],family text,label text,part integer,aliases text)
 on conflict(movie_id) do update set identity_key=excluded.identity_key,genres=excluded.genres,family=excluded.family,label=excluded.label,part=excluded.part,aliases=excluded.aliases`
}

