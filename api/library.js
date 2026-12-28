import {neon} from '@neondatabase/serverless'
import {norm} from '../lib/catalog.js'
const kinds=['Phim lẻ','Phim bộ','Hoạt hình','TV Shows']
export default async function handler(req,res){
 const sql=neon(process.env.DATABASE_URL.trim())
 const {kind,q,page,ids}=req.query
 const text=norm(String(q||'').slice(0,100))
 const index=Math.max(0,Math.min(2000,parseInt(page)||0))
 const type=kinds.includes(kind)?kind:''
 const selected=String(ids||'').split(',').filter(s=>/^\d{7,9}$/.test(s)).slice(0,100).map(Number)
 try{
  if(req.query.spotlight==='1'){
   const rows=await sql`select m.id,m.data,m.playable,s.slug from movies m join movie_sources s on s.movie_id=m.id
    where s.provider='nc' and s.slug in ('hanh-tinh-cat-phan-hai','robot-hoang-da','nguoi-ve-tu-coi-chet','toi-pham-nhan-ban-2049','bien-tinh-lang','ke-danh-cap-giac-mo','ho-den-tu-than','furiosa-cau-chuyen-tu-max-dien') and m.playable`
   res.setHeader('Cache-Control','public, s-maxage=1800')
   return res.json({rows})
  }
  const where=selected.length?sql`id=any(${selected}::int[])`:sql`
   (data->>'adult') is null
   and (${type}='' or data->>'kind'=${type})
   and (${text}='' or strpos(search_text,${text})>0)`
  const rows=await sql`
   select id,playable,jsonb_build_object('name',data->>'name','kind',data->>'kind',
    'year',data->>'year','image',data->>'image','progress',data->>'progress',
    'country',data->>'country','genre',data->>'genre','original',data->>'original') as data
   from movies where ${where}
   order by playable desc,modified desc,id
   limit ${selected.length||41} offset ${selected.length?0:index*40}`
  res.setHeader('Cache-Control',selected.length?'private, max-age=60':'public, s-maxage=900, stale-while-revalidate=1800')
  res.json({rows:selected.length?rows:rows.slice(0,40),more:!selected.length&&rows.length>40})
 }catch(e){console.warn('Library unavailable',e.code);res.status(503).json({error:'Library unavailable'})}
}
