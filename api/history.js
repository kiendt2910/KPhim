import {valid} from '../lib/auth.js'
import {db,member,sameOrigin} from '../lib/members.js'

export default async function history(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(!['GET','POST'].includes(req.method))return res.status(405).end()
 if(req.method==='POST'&&!sameOrigin(req))return res.status(403).end()
 try{
  const cookie=req.headers.cookie
  const owner=await valid(cookie)?0:(await member(cookie))?.id
  if(!Number.isInteger(owner))return res.status(401).end()
  const sql=db()
  if(req.method==='GET'){
   const rows=await sql`select media_id as id,episode,episode_name as name,seconds as t,duration as d,
    floor(extract(epoch from watched_at)*1000)::double precision as date
    from kp_watch_history where account_id=${owner} and watched_at>now()-interval '30 days'
    order by watched_at desc`
   return res.json({rows})
  }
  let body
  try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{}
  const {id,episode=0,name='',t=0,d=0}=body||{}
  if(!Number.isInteger(id)||!id||Math.abs(id)>2147483647||
     !Number.isInteger(episode)||episode<0||episode>100000||typeof name!=='string'||name.length>120||
     !Number.isInteger(t)||!Number.isInteger(d)||t<0||d<t||d>86400)return res.status(400).end()
  if(body.remove===true){
   await sql`delete from kp_watch_history where account_id=${owner} and media_id=${id}`
   return res.status(204).end()
  }
  await sql`insert into kp_watch_history(account_id,media_id,episode,episode_name,seconds,duration)
   select ${owner},${id},${episode},${name},${t},${d}
   where ${id<0?sql`exists(select 1 from movies where id=${-id} and playable)`:sql`exists(select 1 from kphim_videos where id=${id})`}
   on conflict(account_id,media_id) do update set watched_at=now(),episode=excluded.episode,
   episode_name=excluded.episode_name,seconds=excluded.seconds,duration=excluded.duration
   where kp_watch_history.watched_at<=excluded.watched_at`
  return res.status(204).end()
 }catch{return res.status(503).end()}
}
