import {neon} from '@neondatabase/serverless'
import {json} from '../lib/movies.js'
export default async function handler(req,res){
 const sql=neon(process.env.DATABASE_URL.trim())
 try{
  if(!req.query.id){
   const rows=await sql`select id,data from kphim_titles order by modified desc limit 1200`
   res.setHeader('Cache-Control','public, s-maxage=600, stale-while-revalidate=600')
   return res.json(rows)
  }
  if(!/^\d{1,9}$/.test(req.query.id))return res.status(400).end()
  const [row]=await sql`select slug from kphim_titles where id=${Number(req.query.id)}`
  if(!row)return res.status(404).end()
  const {movie,episodes}=await json('https://phimapi.com/phim/'+row.slug)
  const server=episodes?.find(s=>/vietsub/i.test(s.server_name)&&s.server_data?.length)
  const items=(server?.server_data||[]).filter(e=>/^https:\/\/player\.phimapi\.com\/player\/\?url=https:\/\//.test(e.link_embed)).map(e=>({name:e.name,url:e.link_embed}))
  res.setHeader('Cache-Control','public, s-maxage=600')
  res.json({items,description:String(movie?.content||'').replace(/<[^>]*>/g,'').slice(0,650)})
 }catch{res.status(503).json({error:'Provider unavailable'})}
}
