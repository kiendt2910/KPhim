import {annotate} from './annotate.js'
import {relink,revive} from './relink.js'
import {buildCatalog,saveBatch,size,norm,subtitles} from './catalog.js'

export async function json(url,timeout=7500){
 const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(timeout)})
 if(!r.ok)throw Error('Provider returned '+r.status)
 return r.json()
}

// Nguồn C only lets approved sites embed its player. Look for the same release on PhimAPI,
// by TMDB ID and by the names it may use, then apply the importer's identity rules.
export async function replacement(movie,known=[]){
 const words=[...new Set([...subtitles(movie).map(s=>s.text),movie.name])].slice(0,3)
 const urls=words.map(w=>'https://phimapi.com/v1/api/tim-kiem?keyword='+encodeURIComponent(w)+'&limit=24')
 if(/^(?:movie|tv)$/.test(movie.tmdb?.type)&&/^\d+$/.test(movie.tmdb.id))urls.unshift('https://phimapi.com/tmdb/'+movie.tmdb.type+'/'+movie.tmdb.id)
 // PhimAPI limits how often it can be asked, so try the most telling lookups first and stop at a match.
 const items=[]
 for(let i=0;i<urls.length;i+=2){
  const found=await Promise.all(urls.slice(i,i+2).map(url=>json(url,5000).catch(e=>{if(/429/.test(e.message))throw e})))
  items.push(...found.flatMap(d=>d?.data?.items||(d?.movie?[d.movie]:[])))
  const match=buildCatalog([movie],items).movies[0]
  const source=match?.sources.find(s=>s.provider==='kk'&&!known.some(k=>k.slug===s.slug))
  if(source)return {...match,slug:source.slug}
 }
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
 const old=await sql`select s.slug,m.identity_key,m.data->>'kind' kind,m.data->>'genre' genre,m.data->>'country' country,m.playable from movie_sources s join movies m on m.id=s.movie_id where s.provider='nc' and s.slug=any(${slugs}::text[])`
 const bySlug=new Map(old.map(o=>[o.slug,o]))
 // The daily PhimAPI list only holds recent updates, so look up the remaining titles one by one.
 const queue=movies.filter(m=>!m.playable&&!m.sources.some(s=>bySlug.get(s.slug)?.playable))
 const inputs=new Map(nc.result.map(m=>[m.slug,m]))
 let linked=0
 await Promise.all([1,2].map(async()=>{
  while(queue.length&&Date.now()<now+38000){
   const item=queue.shift()
   const match=await replacement(inputs.get(item.sources[0].slug)).catch(e=>{if(/429/.test(e.message))queue.length=0})
   if(!match)continue
   item.sources.push({provider:'kk',slug:match.slug})
   Object.assign(item,{data:match.data,search:match.search,playable:true})
   linked++
  }
 }))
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
  if(prior){prior.sources.push(...item.sources);prior.playable||=item.playable}
  else unique.set(item.key,item)
 }
 await saveBatch(sql,[...unique.values()])
 await annotate(sql,nc.result)
 const relinked=await relink(sql).catch(()=>null),revived=await revive(sql,kk.result).catch(()=>null)
 const summary={...report,linked,relinked,revived,mode:'daily',complete:nc.complete,secondaryComplete:kk.complete}
 await sql`insert into sync_logs(report) values(${JSON.stringify(summary)}::jsonb)`
 return summary
}
