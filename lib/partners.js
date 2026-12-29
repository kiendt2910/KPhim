import {norm,size} from './catalog.js'
import {genres} from './labels.js'
const providers={
 vod:{name:'VodPhim',base:'https://api.xink.pro/api/content',recent:'/phim-moi-cap-nhat/page/1?limit=24',
  embed:/^https:\/\/playembed\.vip\/player\/[\w-]+(?:\/sub)?$/},
 vs:{name:'VSMOV',base:'https://vsmov.com/api',recent:'/danh-sach/phim-moi-cap-nhat?page=1',
  embed:/^https:\/\/[vs]\d+\.streamvsmov\.com\/video\/[\w-]+$/}
}
const valid=s=>typeof s==='string'&&/^[\p{L}\p{M}\d_-]{1,220}$/u.test(s)
const preview=/trailer|teaser|coming soon|sắp chiếu|preview/i
const image=v=>/^https:\/\/(?:(?:team\.)?vsmov\.com|node-img-akm-cache\.onflixcdn\.com)\/[\w./%-]+$/.test(v)?v:''
async function read(url,end){
 const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(5000,end-Date.now())))})
 if(!r.ok)throw Error(String(r.status))
 return r.json()
}
export function parsePartner(provider,slug,d){
 const p=providers[provider],m=d?.movie
 if(!p||!valid(slug)||!m?.name||m.slug!==slug||d.status===false)return
 const tmdb=m.tmdb||{}
 const id=/^[1-9]\d{0,9}$/.test(tmdb.id)?String(tmdb.id):null
 const type=['movie','tv'].includes(tmdb.type)?tmdb.type:
  m.type==='single'?'movie':m.type==='series'?'tv':null
 const imdb=/^tt\d{5,12}$/.test(m.imdb?.id)?m.imdb.id:null
 const numbers=[m.name,m.origin_name].flatMap(x=>[...String(x).matchAll(/(?:mùa|season|phần)\s*(\d{1,3})\b/giu)].map(m=>Number(m[1])))
 if(tmdb.season!=null)numbers.push(Number(tmdb.season))
 const verified=numbers.length&&numbers.every(n=>n===numbers[0]&&n>0&&n<1000)
 const part=type==='tv'?(verified?numbers[0]:null):type==='movie'?1:null
 // Unresolved seasons and conflicting metadata must never be attached to season one.
 const key=id&&part?'t:'+type+':'+id+':'+part:
  !id&&imdb&&type==='movie'?'i:'+imdb+':1':'source:'+provider+':'+slug
 const category=(m.category||[]).map(c=>c.name).filter(Boolean)
 if(m.adult||/18\+|người lớn|adult/i.test(category.join(' '))||preview.test([m.status,m.episode_current,m.quality,m.name,m.origin_name,slug].join(' ')))return
 const server=d.episodes?.find(s=>/vi[eệ]t\s*sub/i.test(s.server_name)&&s.server_data?.some(e=>p.embed.test(e.link_embed)))
 const items=(server?.server_data||[]).filter(e=>e.name&&!preview.test([e.name,e.slug,e.filename].join(' '))&&p.embed.test(e.link_embed))
  .map(e=>({name:String(e.name).trim(),url:e.link_embed}))
 if(!items.length)return
 const data={name:m.name,original:m.origin_name,year:m.year,kind:type==='tv'?'Phim bộ':type==='movie'?'Phim lẻ':'Chưa phân loại',
  tmdb:id,imdb,season:type==='tv'?part:null,language:'Vietsub',progress:m.episode_current,
  quality:m.quality,duration:m.time,genre:category.join(' · '),country:(m.country||[]).map(c=>c.name).join(', '),
  image:image(m.thumb_url),poster:image(m.poster_url),description:String(m.content||'').replace(/<[^>]*>/g,'').slice(0,900)}
 const record={key,provider,slug,data,genres:genres(category),
  modified:new Date(Date.parse(m.modified?.time)||0).toISOString(),
  search:norm([data.name,data.original,data.year,data.genre,data.country].join(' '))}
 return {record,provider:p.name,items}
}
export async function partner({provider,slug},end=Date.now()+5000){
 if(!Object.hasOwn(providers,provider)||!valid(slug))return
 return parsePartner(provider,slug,await read(providers[provider].base+'/phim/'+encodeURIComponent(slug),end))
}
export async function collectPartners(end=Date.now()+30000){
 const records=[],report={}
 await Promise.all(Object.entries(providers).map(async([provider,p])=>{
  const counts=report[provider]={listed:0,accepted:0,errors:0}
  try{
   const list=await read(p.base+p.recent,end)
   const queue=list.items.slice(0,24)
   counts.listed=queue.length
   async function next(){
    while(queue.length&&Date.now()<end){
     const {slug,modified}=queue.shift()
     try{
      const hit=await partner({provider,slug},end)
      if(hit){
       const stamp=Date.parse(modified?.time||modified)
       if(stamp&&hit.record.modified.startsWith('1970'))hit.record.modified=new Date(stamp).toISOString()
       records.push(hit.record);counts.accepted++
      }
     }catch{counts.errors++}
    }
   }
   await Promise.all([next(),next()])
   counts.pending=queue.length
  }catch{counts.errors++}
 }))
 return {records,report}
}

// Preserve existing titles, IDs and history. Never move a slug between titles.
export const mergeSQL=`WITH incoming AS (
 SELECT * FROM jsonb_to_recordset($1::jsonb)
 AS x(key text,provider text,slug text,data jsonb,modified timestamptz,search text,genres text[])
 WHERE pg_database_size(current_database())<390000000
), safe AS (
 SELECT i.* FROM incoming i WHERE NOT EXISTS (
 SELECT 1 FROM movie_sources s JOIN movies m ON m.id=s.movie_id
 WHERE s.provider=i.provider AND s.slug=i.slug AND m.identity_key<>i.key)
), picked AS (
 SELECT DISTINCT ON (key) * FROM safe ORDER BY key,modified DESC,provider
), saved AS (
 INSERT INTO movies(identity_key,data,modified,search_text,playable)
 SELECT key,data,modified,search,true FROM picked
 ON CONFLICT(identity_key) DO UPDATE SET playable=true,
 modified=greatest(movies.modified,excluded.modified),
 data=CASE WHEN movies.modified<excluded.modified THEN movies.data||jsonb_strip_nulls(jsonb_build_object('progress',excluded.data->>'progress')) ELSE movies.data END
 WHERE movies.data->>'adult' IS NULL
 RETURNING id,identity_key
), labelled AS (
 INSERT INTO catalog_meta(movie_id,identity_key,genres,aliases,family,label,part)
 SELECT id,key,p.genres,'',c.family,c.label,CASE WHEN c.family IS NOT NULL THEN (p.data->>'season')::int END
 FROM saved JOIN picked p ON p.key=saved.identity_key
 LEFT JOIN LATERAL (
  SELECT family,label FROM catalog_meta WHERE family='tv:'||(p.data->>'tmdb')
  AND p.data->>'season' IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM catalog_meta x WHERE x.family='tv:'||(p.data->>'tmdb') AND x.part=(p.data->>'season')::int
  ) ORDER BY part LIMIT 1
 ) c ON true
 ON CONFLICT(movie_id) DO NOTHING
)
INSERT INTO movie_sources(movie_id,provider,slug)
 SELECT id,provider,slug FROM saved JOIN safe ON key=identity_key
 ON CONFLICT(provider,slug) DO NOTHING RETURNING provider,movie_id`
export async function savePartners(sql,batch){
 if(!batch.records.length)return batch.report
 await size(sql)
 const added=await sql.query(mergeSQL,[JSON.stringify(batch.records)])
 return {...batch.report,added:added.length}
}
