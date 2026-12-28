import {neon} from '@neondatabase/serverless'
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST')return res.status(405).end()
 // This is an anonymous aggregate, not an account or unique-viewer record.
 try{
  const origin=new URL(req.headers.origin||'');
  if(origin.host!==req.headers.host||!['http:','https:'].includes(origin.protocol))return res.status(403).end()
 }catch{return res.status(403).end()}
 const body=typeof req.body==='string'?(()=>{try{return JSON.parse(req.body)}catch{return null}})():req.body
 const id=body?.id
 if(!Number.isSafeInteger(id)||id<1000000||id>2147483647)return res.status(400).end()
 try{
  const sql=neon(process.env.DATABASE_URL.trim())
  await sql`insert into movie_view_daily(movie_id,day,starts)
   select id,(now() at time zone 'Asia/Ho_Chi_Minh')::date,1
   from movies where id=${id} and playable and data->>'adult' is null
   on conflict(day,movie_id) do update set starts=movie_view_daily.starts+1`
  return res.status(204).end()
 }catch(e){
  // Until the migration is applied, no counters or errors are shown to viewers.
  if(e.code==='42P01')return res.status(503).end()
  console.warn('Popularity unavailable',e.code);return res.status(503).end()
 }
}
