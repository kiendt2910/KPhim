import {neon} from '@neondatabase/serverless'
export default async function handler(req,res){
 try{
  const sql=neon(process.env.DATABASE_URL.trim())
  const rows=await sql`select id,code,title,channel,genre,lang,published from kphim_videos order by published desc limit 2500`
  res.setHeader('Cache-Control','public, s-maxage=900, stale-while-revalidate=3600')
  res.json(rows)
 }catch{res.status(503).json({error:'Catalog unavailable'})}
}
