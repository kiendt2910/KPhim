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
async function fromKK(slug){
 const d=await json('https://phimapi.com/phim/'+encodeURIComponent(slug))
 const server=d.episodes?.find(s=>vi(s)&&s.server_data?.some(e=>player(e.link_embed,'kk')))
 const items=(server?.server_data||[]).filter(e=>player(e.link_embed,'kk')&&!/trailer|teaser/i.test(e.name)).map(e=>({name:e.name,url:e.link_embed}))
 return {items,provider:'PhimAPI',description:clean(d.movie?.content)}
}
async function permitted(url){
 try{
  const r=await fetch(url,{signal:AbortSignal.timeout(4000),redirect:'error'})
  await r.body?.cancel()
  return r.ok&&!r.headers.get('x-frame-options')&&!/frame-ancestors/i.test(r.headers.get('content-security-policy')||'')
 }catch{return false}
}
async function original(row,secondary=false){
 const sources=row.sources||[]
 const known=sources.filter(s=>s.provider==='kk')
 for(const s of known.slice(0,2)){
  const result=await fromKK(s.slug).catch(()=>null)
  if(result?.items.length)return result
 }
 const nc=sources.find(s=>s.provider==='nc')
 if(!nc)return {items:[]}
 const d=await json('https://phim.nguonc.com/api/film/'+encodeURIComponent(nc.slug)).catch(()=>null)
 const movie=d?.movie
 if(!movie)return {items:[]}
 const server=movie.episodes?.find(s=>vi(s)&&s.items?.length)
 const items=(server?.items||[]).filter(e=>player(e.embed,'nc')&&!/trailer|teaser/i.test(e.name)).map(e=>({name:e.name,url:e.embed}))
 if(items.length&&await permitted(items[0].url))return {items,provider:'Nguồn C',description:clean(movie.description)}
 if(secondary)return {items:[]}
 // Fall back only to matching releases using the same identity rules as the importer.
 const search=await json('https://phimapi.com/v1/api/tim-kiem?keyword='+encodeURIComponent(movie.name)+'&limit=24').catch(()=>null)
 const match=buildCatalog([movie],search?.data?.items||[]).movies[0]?.sources.find(s=>s.provider==='kk'&&!known.some(k=>k.slug===s.slug))
 if(match){
  const result=await fromKK(match.slug).catch(()=>null)
  if(result?.items.length)return result
 }
 return {items:[],description:clean(movie.description)}
}

function episodeKey(name){
 const text=String(name).trim().toLowerCase()
 const n=text.match(/^(?:tập\s*|ep\s*)?0*(\d+)$/)
 return n?'ep:'+n[1]:text
}
export function combine(results){
 const groups=results.filter(g=>g?.items?.length)
 if(!groups.length)return {items:[]}
 const items=[],seen=new Map()
 for(const group of groups){
  for(const {name,url} of group.items){
   const key=episodeKey(name)
   if(!seen.has(key)){
    const item={name,url,options:[]}
    items.push(item);seen.set(key,item)
   }
   const options=seen.get(key).options
   if(!options.some(o=>o.url===url))options.push({provider:group.provider,url})
  }
 }
 return {items,provider:groups[0].provider,description:groups[0].description}
}
export async function resolve(row){
 const extra=['vod','vs'].map(provider=>row.sources.find(s=>s.provider===provider)).filter(Boolean)
 if(!extra.length)return original(row)
 const existing=original(row,true).catch(()=>null)
 const additional=await Promise.all(extra.map(async s=>{
  const result=await partner(s).catch(()=>null)
  return result?.record.key===row.identity_key?result:null
 }))
 if(!additional.some(Boolean)){
  const base=await existing
  return base?.items?.length?base:original(row)
 }
 // A slow legacy source should not hold up an available alternative.
 let timer
 const base=await Promise.race([existing,new Promise(done=>{timer=setTimeout(done,2200)})])
 clearTimeout(timer)
 return combine([base,...additional])
}
