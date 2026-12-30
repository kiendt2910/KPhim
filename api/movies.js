import {neon} from '@neondatabase/serverless'
import {resolve,checkEmbed} from '../lib/playback.js'
export default async function handler(req,res){
 const sql=neon(process.env.DATABASE_URL.trim())
 try{
  const id=String(req.query.id||'')
  if(!id){
   const rows=await sql`select id,data from kphim_titles order by modified desc limit 300`
   res.setHeader('Cache-Control','public, s-maxage=600')
   return res.json(rows)
  }
  if(!/^\d{1,9}$/.test(id))return res.status(400).end()
  const [row]=Number(id)<1000000?
   await sql`select data,jsonb_build_array(jsonb_build_object('provider','kk','slug',slug)) as sources from kphim_titles where id=${Number(id)}`:
   await sql`select m.data,m.identity_key,jsonb_agg(jsonb_build_object('provider',s.provider,'slug',s.slug)) as sources
    from movies m join movie_sources s on s.movie_id=m.id where m.id=${Number(id)} group by m.id`
  if(!row)return res.status(404).end()
  const result=await resolve(row)
  if(req.query.check==='1'){
   const {episode,provider}=req.query
   if(typeof episode!=='string'||episode.length>120||typeof provider!=='string'||provider.length>40)return res.status(400).end()
   const state=await checkEmbed(result,episode,provider)
   res.setHeader('Cache-Control','public, s-maxage=45')
   return res.json({state})
  }
  res.setHeader('Cache-Control','public, s-maxage='+(result.items?.length?600:120))
  const identity=row.identity_key?.match(/^t:(movie|tv):([1-9]\d{0,9}):([1-9]\d{0,2})$/)
  const tmdb=identity&&String(row.data.tmdb)===identity[2]&&
   (identity[1]==='movie'?identity[3]==='1':Number(row.data.season)===Number(identity[3]))?identity[2]:null
  res.json({...result,tmdb,description:row.data.description||result.description,quality:row.data.quality,duration:row.data.duration,imdb:row.data.imdb,media:row.identity_key?.match(/^t:(tv|movie):/)?.[1]||(row.data.kind==='Phim lẻ'?'movie':row.data.kind==='Phim bộ'?'tv':null),season:row.data.season})
 }catch{res.status(503).json({error:'Provider unavailable'})}
}
