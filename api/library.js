import {neon} from '@neondatabase/serverless'
import {norm} from '../lib/catalog.js'
import {genres} from '../lib/labels.js'
const kinds=['Phim lẻ','Phim bộ','Hoạt hình','TV Shows']
export default async function handler(req,res){
 const sql=neon(process.env.DATABASE_URL.trim())
 const {kind,q,page,ids,familyOf}=req.query
 const text=norm(String(q||'').slice(0,100))
 const index=Math.max(0,Math.min(2000,parseInt(page)||0))
 const genre=String(req.query.genre||'').slice(0,64)
 const country=String(req.query.country||'').slice(0,64)
 const year=String(req.query.year||'').slice(0,4)
 const type=kinds.includes(kind)?kind:''
 const selected=String(ids||'').split(',').filter(s=>/^\d{7,9}$/.test(s)).slice(0,100).map(Number)
 const parts=Number(familyOf)
 if(familyOf!==undefined&&(!Number.isSafeInteger(parts)||parts<1000000||parts>2147483647))return res.status(400).end()
 try{
  if(req.query.facets==='1'){
   const [values]=await sql`select
    array(select distinct unnest(genres) from catalog_meta order by 1) genres,
    array(select name from countries order by name) countries,
    array(select distinct data->>'year' from movies where data->>'year' ~ '^(19|20)[0-9]{2}$' order by 1 desc) years`
   res.setHeader('Cache-Control','public, s-maxage=3600')
   return res.json(values)
  }
  if(req.query.spotlight==='1'){
   const rows=await sql`select m.id,m.data,m.playable,s.slug,c.genres,c.family,c.label,c.part from movies m join movie_sources s on s.movie_id=m.id
    left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
    where s.provider='nc' and s.slug in ('hanh-tinh-cat-phan-hai','robot-hoang-da','nguoi-ve-tu-coi-chet','toi-pham-nhan-ban-2049','bien-tinh-lang','ke-danh-cap-giac-mo','ho-den-tu-than','furiosa-cau-chuyen-tu-max-dien') and m.playable`
   res.setHeader('Cache-Control','public, s-maxage=1800')
   return res.json({rows})
  }
  const single=parts||selected.length
  const where=parts?sql`c.family=(select family from catalog_meta where movie_id=${parts})`:
   selected.length?sql`m.id=any(${selected}::int[])`:sql`
   (${type}='' or m.data->>'kind'=${type})
   and (${genre}='' or c.genres @> array[${genre}]::text[])
   and (${country}='' or string_to_array(m.data->>'country',', ') @> array[${country}]::text[])
   and (${year}='' or m.data->>'year'=${year})
   and (${text}='' or strpos(m.search_text,${text})>0 or strpos(c.aliases,${text})>0)`
  const rank=single?sql`1`:sql`row_number() over(partition by coalesce(c.family,m.id::text) order by c.part,m.id)`
  const order=parts?sql`p.part,p.id`:sql`p.playable desc,p.modified desc,p.id`
  const rows=await sql`with ranked as (
    select m.id,m.modified,m.playable,c.part,${rank} as rn
    from movies m left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
    where m.data->>'adult' is null and ${where}
   ), picks as (
    select * from ranked p where p.rn=1 order by ${order}
    limit ${parts?500:selected.length||41} offset ${single?0:index*40}
   )
   select m.id,m.playable,c.genres,c.family,c.label,c.part,jsonb_build_object('name',data->>'name','kind',data->>'kind',
    'year',data->>'year','image',data->>'image','progress',data->>'progress',
    'country',data->>'country','genre',data->>'genre','original',data->>'original') as data
   from picks p join movies m on m.id=p.id
   left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key order by ${order}`
  for(const row of rows)row.genres??=genres([row.data.genre])
  res.setHeader('Cache-Control',selected.length?'private, max-age=60':'public, s-maxage=900, stale-while-revalidate=1800')
  res.json({rows:single?rows:rows.slice(0,40),more:!single&&rows.length>40})
 }catch(e){console.warn('Library unavailable',e.code);res.status(503).json({error:'Library unavailable'})}
}
