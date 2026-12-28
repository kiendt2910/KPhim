import {annotate} from './annotate.js'
import {buildCatalog,saveBatch,size,norm} from './catalog.js'

export async function json(url){
 const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(7500)})
 if(!r.ok)throw Error('Provider returned '+r.status)
 return r.json()
}

async function recent(url,cutoff,deadline){
 const result=[]
 let complete=false
 for(let page=1;page<=100&&Date.now()<deadline;page++){
  try{
   const d=await json(url+page)
   if(!d.items?.length)break
   result.push(...d.items)
   const last=d.items.at(-1).modified
   if(Date.parse(last?.time||last)<cutoff||page>=Number(d.paginate?.total_page||d.pagination?.totalPages)){
    complete=true
    break
   }
  }catch{break}
 }
 return {result,complete}
}

export async function refresh(sql){
 await size(sql)
 const [prev]=await sql`select max(created_at) as last from sync_logs where report->>'mode'='full' or report->>'complete'='true'`
 const now=Date.now(),deadline=now+35000
 const cutoff=Math.min(now-36*36e5,(Date.parse(prev.last)||now)-12*36e5)
 const [nc,kk]=await Promise.all([
  recent('https://phim.nguonc.com/api/films/ngon-ngu/vietsub?page=',cutoff,deadline),
  recent('https://phimapi.com/danh-sach/phim-moi-cap-nhat-v3?page=',cutoff,deadline)
 ])
 const {movies,report}=buildCatalog(nc.result,kk.result)
 const slugs=movies.flatMap(m=>m.sources.filter(s=>s.provider==='nc').map(s=>s.slug))
 const old=await sql`select s.slug,m.identity_key,m.data->>'kind' kind,m.data->>'genre' genre,m.data->>'country' country from movie_sources s join movies m on m.id=s.movie_id where s.provider='nc' and s.slug=any(${slugs}::text[])`
 const bySlug=new Map(old.map(o=>[o.slug,o]))
 const unique=new Map()
 for(const item of movies){
  const old=item.sources.map(s=>bySlug.get(s.slug)).find(Boolean)
  if(old){
   item.key=old.identity_key
   if(!item.playable){
    item.data.kind=old.kind
    item.search+=' '+[old.genre,old.country].map(norm).join(' ')
   }
  }
  const prior=unique.get(item.key)
  if(prior)prior.sources.push(...item.sources)
  else unique.set(item.key,item)
 }
 await saveBatch(sql,[...unique.values()])
 await annotate(sql,nc.result)
 const summary={...report,mode:'daily',complete:nc.complete,secondaryComplete:kk.complete}
 await sql`insert into sync_logs(report) values(${JSON.stringify(summary)}::jsonb)`
 return summary
}
