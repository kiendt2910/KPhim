import {partner} from './partners.js'
import {json} from './movies.js'
import {buildCatalog} from './catalog.js'
const clean = t=>String(t||'').replace(/<[^>]+>/g,'').slice(0,1400)
const vi = s=>/vi[eệ]t\s*sub/i.test(s.server_name)
export function player(url,provider){
 try{
  const u=new URL(url)
  if(u.protocol!=='https:'||u.username||u.password||u.port)return false
  if(provider==='kk')return u.hostname==='player.phimapi.com'&&u.pathname==='/player/'&&u.searchParams.get('url')?.startsWith('https://')
  return /^embed\d*\.streamc\.xyz$/.test(u.hostname)&&u.pathname==='/embed.php'&&/^[a-z0-9]+$/i.test(u.searchParams.get('hash')||'')
 }catch{return false}
}
export function directHls(value){
 if(typeof value!=='string')return
 try{
  const u=new URL(value)
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/\.m3u8$/i.test(u.pathname)&&
   /^[a-z0-9-]+\.(?:kvp1226\.com|phim1280\.tv|kkphimplayer6\.com|kkphimplayer261206\.com|cdn-player\.com)$/i.test(u.hostname))return u.href
 }catch{}
}
async function fromKK(slug){
 const d=await json('https://phimapi.com/phim/'+encodeURIComponent(slug))
 const groups=(d.episodes||[]).filter(vi).map((server,index)=>({
  provider:index?'PhimAPI '+(index+1):'PhimAPI',description:clean(d.movie?.content),
  items:(server.server_data||[]).filter(e=>player(e.link_embed,'kk')&&!/trailer|teaser/i.test(e.name))
   .map(e=>({name:e.name,url:e.link_embed,hls:directHls(e.link_m3u8)}))
 }))
 return combine(groups)
}
async function permitted(url){
 try{
  const r=await fetch(url,{signal:AbortSignal.timeout(4000),redirect:'error'})
  await r.body?.cancel()
  return r.ok&&!r.headers.get('x-frame-options')&&!/frame-ancestors/i.test(r.headers.get('content-security-policy')||'')
 }catch{return false}
}
async function fromKnown(known){
 for(const s of known.slice(0,2)){
  const result=await fromKK(s.slug).catch(()=>null)
  if(result?.items.length)return result
 }
 return {items:[]}
}
async function original(row,secondary=false){
 const sources=row.sources||[]
 const known=sources.filter(s=>s.provider==='kk')
 const nc=sources.find(s=>s.provider==='nc')
 if(!nc)return fromKnown(known)
 const other=fromNC(nc).catch(()=>({items:[],reason:'offline'}))
 const base=await fromKnown(known)
 if(!base.items.length){
  const {movie,...result}=await other
  if(!movie||secondary)return result
  return findReplacement(movie,known,result)
 }
 // Keep a responsive primary stream available when the extra embed probe hangs.
 let timer
 try{
  const extra=await Promise.race([other,new Promise(done=>{timer=setTimeout(done,1400)})])
  return combine([base,extra])
 }finally{clearTimeout(timer)}
}
async function fromNC(nc){
 const d=await json('https://phim.nguonc.com/api/film/'+encodeURIComponent(nc.slug)).catch(()=>null)
 const movie=d?.movie
 if(!movie)return {items:[],reason:'offline'}
 const server=movie.episodes?.find(s=>vi(s)&&s.items?.length)
 const items=(server?.items||[]).filter(e=>player(e.embed,'nc')&&!/trailer|teaser/i.test(e.name)).map(e=>({name:e.name,url:e.embed}))
 if(items.length&&await permitted(items[0].url))return {items,provider:'Nguồn C',description:clean(movie.description)}
 return {movie,items:[],reason:items.length?'embed':'missing',description:clean(movie.description)}
}
async function findReplacement(movie,known,result){
 // Fall back only to matching releases using the same identity rules as the importer.
 const search=await json('https://phimapi.com/v1/api/tim-kiem?keyword='+encodeURIComponent(movie.name)+'&limit=24').catch(()=>null)
 const match=buildCatalog([movie],search?.data?.items||[]).movies[0]?.sources.find(s=>s.provider==='kk'&&!known.some(k=>k.slug===s.slug))
 if(match){
  const result=await fromKK(match.slug).catch(()=>null)
  if(result?.items.length)return result
 }
 return result
}

export function episodeKey(name){
 const text=String(name).trim().toLowerCase()
 const n=text.match(/^(?:tập\s*|ep\s*)?0*(\d+)$/)
 return n?'ep:'+n[1]:text
}
// Only inspect an embed resolved by the server. A timeout or redirect alone
// cannot establish that the viewer's browser failed to play the episode.
export async function checkEmbed(result,name,provider){
 const item=result.items?.find(i=>episodeKey(i.name)===episodeKey(name))
 const url=item?.options?.find(o=>o.provider===provider)?.url
 if(!url)return 'unknown'
 try{
  const response=await fetch(url,{redirect:'manual',signal:AbortSignal.timeout(4000)})
  await response.body?.cancel()
  // VodPhim can reject the Vercel probe while the browser plays the same episode.
  // A denied probe says nothing about the viewer's own access.
  if(provider==='VodPhim'&&response.status===403)return 'unknown'
  if([401,403,404,410,451].includes(response.status)||response.status>=500)return 'failed'
  if(!response.ok)return 'unknown'
  const csp=response.headers.get('content-security-policy')||''
  if(/frame-ancestors\s+'(?:none|self)'\s*(?:;|$)/i.test(csp))return 'failed'
  if(!/frame-ancestors/i.test(csp)&&/deny|sameorigin/i.test(response.headers.get('x-frame-options')||''))return 'failed'
  return 'available'
 }catch{return 'unknown'}
}
export function combine(results){
 const groups=results.filter(g=>g?.items?.length)
 if(!groups.length)return {items:[]}
 const items=[],seen=new Map()
 for(const group of groups){
  for(const {name,url,hls,options:existing} of group.items){
   const key=episodeKey(name)
   if(!seen.has(key)){
    const item={name,url,options:[]}
    items.push(item);seen.set(key,item)
   }
   const options=seen.get(key).options
   for(const option of existing||[{provider:group.provider,url,hls}]){
    if(!options.some(o=>o.url===option.url))options.push(option)
   }
  }
 }
 return {items,provider:groups[0].provider,description:groups[0].description}
}
export async function resolve(row,patience=3000){
 const extra=['vod','vs'].map(provider=>row.sources.find(s=>s.provider===provider)).filter(Boolean)
 if(!extra.length)return original(row)
 const existing=original(row,true).catch(()=>null)
 const results=[]
 const jobs=[existing,...extra.map(async s=>{
  const result=await partner(s).catch(()=>null)
  return result?.record.key===row.identity_key?result:null
 })].map((job,i)=>job.then(result=>{results[i]=result;return result}))
 const all=Promise.all(jobs)
 // One hanging provider should not hold up the others. Wait longer only while nothing is playable.
 let timer
 await Promise.race([all,new Promise(done=>{timer=setTimeout(done,patience)})])
 clearTimeout(timer)
 if(!results.some(r=>r?.items?.length))
  await Promise.race([all,...jobs.map(job=>new Promise(done=>job.then(r=>{if(r?.items?.length)done()})))])
 const [base,...additional]=results
 if(!additional.some(Boolean)){
  return base?.items?.length?base:original(row)
 }
 return combine([base,...additional])
}
