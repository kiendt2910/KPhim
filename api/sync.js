import {collectPartners,savePartners} from '../lib/partners.js'
import {refresh} from '../lib/movies.js'
import {relink} from '../lib/relink.js'
import {neon} from '@neondatabase/serverless'
import {collect,feeds} from '../lib/feed.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 const key=process.env.CRON_SECRET?.trim()
 if(!key||req.headers.authorization!=='Bearer '+key)return res.status(401).end()
 const sql=neon(process.env.DATABASE_URL.trim())
 const cleanup=sql`delete from kp_watch_history where watched_at<=now()-interval '30 days'`.then(()=>true,()=>false)
 const incoming=collectPartners()
 const movies=refresh(sql).catch(()=>({titles:0}))
 const {success,rows}=await collect(async({id,owner})=>{
  const response=await fetch('https://www.youtube.com/feeds/videos.xml?'+(id===owner?'channel_id':'playlist_id')+'='+id,{signal:AbortSignal.timeout(6500)})
  if(!response.ok)throw Error()
  return response.text()
 })
 const report=await movies
 report.relinked=await relink(sql).catch(()=>null)
 report.partners=await savePartners(sql,await incoming).catch(()=>({error:'Sync failed'}))

 if(rows.length)await sql`insert into kphim_videos(code,title,channel,genre,lang,published)
 select code,title,channel,genre,lang,published from jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
 as x(code text,title text,channel text,genre text,lang text,published timestamptz)
 on conflict(code) do update set title=excluded.title,checked=now(),genre=excluded.genre,lang=excluded.lang,channel=excluded.channel`
 report.historyCleaned=await cleanup
 const healthy=report.historyCleaned&&['vod','vs'].every(k=>report.partners[k]?.listed>0&&!report.partners[k].pending&&report.partners[k].errors<report.partners[k].listed)
 res.status(rows.length&&report.titles&&healthy?200:503).json({...report,success,total:feeds.length,count:rows.length})
}

