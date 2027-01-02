export const norm = v => String(v||'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
const validSlug = s => typeof s==='string' && /^[\p{L}\p{N}\p{M}\p{Zs}_-]+$/u.test(s)
const names = arr => (arr||[]).map(c=>c.name).filter(Boolean)
const isTrailer = x => /trailer|teaser|sắp chiếu|coming soon/i.test([x.current_episode,x.episode_current,x.quality].join(' '))
const viet = x => /vi[eệ]t\s*sub/i.test(x.language||x.lang)
function keys(x){
 const tv=x.tmdb?.type==='tv'
 const season=x.tmdb?.season??x.name?.match(/(?:phần|mùa|season)\s*(\d+)/i)?.[1]??1
 const suffix=':'+Number(season)
 const t=x.tmdb?.id&&x.tmdb.type?'t:'+x.tmdb.type+':'+x.tmdb.id+suffix:null
 const im=/^tt\d+$/.test(x.imdb?.id)?'i:'+x.imdb.id+suffix:null
 const title=norm(x.original_name||x.origin_name||x.name)
 const alias=x.year&&title?'n:'+title+':'+x.year+suffix:null
 return {t,im,alias,season:tv?Number(season):null}
}
// Providers often name a franchise differently but keep the film's own title, as in
// "Detective Conan Movie 22: Zero The Enforcer" and "Case Closed: Zero the Enforcer".
const both=x=>[x.name,x.original_name||x.origin_name||x.original].map(s=>String(s||''))
export const subtitles=x=>both(x).flatMap(s=>s.split(/[,/]/)).flatMap(s=>{
 const cut=s.search(/[:–]| - /)
 const text=cut<0?'':s.slice(cut+1).replace(/^[\s-]+/,'').trim()
 const key=norm(text).replace(/^the /,'')
 return key.length>=8&&key.includes(' ')&&!/^(?:phan|mua|season|movie|tap|part)\b/.test(key)?[{text,key}]:[]
})
const minutes=v=>{
 const [,h]=String(v||'').match(/(\d+)\s*(?:giờ|h)/i)||[],[,m]=String(v||'').match(/(\d+)\s*(?:phút|m)/i)||[]
 return Number(h||0)*60+Number(m||0)
}
const counts={one:1,two:2,three:3,i:1,ii:2,iii:3,iv:4}
const volume=x=>both(x).map(s=>norm(s).match(/\b(?:part|phan) (\d+|one|two|three|iv|i{1,3})\b/)?.[1]).filter(Boolean).map(v=>counts[v]||Number(v))[0]
function franchise(x,key){
 const own=new Set(key.split(' '))
 const series=both(x).flatMap(s=>s.split(/[,/]/)).map(s=>s.split(/[:–]| - /)[0])
 return new Set(series.flatMap(s=>norm(s).split(' ')).filter(w=>w.length>=4&&!/^\d+$/.test(w)&&!['movie','phim','phan','part','season'].includes(w)&&!own.has(w)))
}
function sameFilm(item,m,key){
 const d=item.data,a=minutes(d.duration),b=minutes(m.time)
 if(d.tmdb&&m.tmdb?.id&&String(d.tmdb)!==String(m.tmdb.id))return false
 if(d.imdb&&m.imdb?.id&&d.imdb!==m.imdb.id)return false
 if(a&&b&&Math.abs(a-b)>12||(volume(d)||1)!==(volume(m)||1))return false
 const names=franchise(d,key)
 return [...franchise(m,key)].some(w=>names.has(w))
}
function picture(...values){
 return values.find(v=>typeof v==='string'&&/^https:\/\/(?:img\.nguonc\.com|phim\.nguonc\.com|phimimg\.com)\/[\w./%-]+$/i.test(v))||''
}
export function buildCatalog(input,others,loose=true){
 const report={input:input.length,trailers:0,invalid:0,merged:0}
 const curated=new Map()
 const movies=[],index=new Map(),slugs=new Set()
 const find=(m,k)=>{
  for(const key of [k.t,k.im,k.alias]){
   if(!key)continue
   const item=index.get(key)
   if(!item)continue
   if(k.t&&item.keys.t&&k.t!==item.keys.t)continue
   if(key===k.alias&&k.im&&item.keys.im&&k.im!==item.keys.im)continue
   if(key===k.alias&&key.length<12&&norm(m.name)!==norm(item.data.name))continue
   return item
  }
 }
 const register=(item,k)=>{
  for(const key of [k.t,k.im,k.alias])if(key&&!index.has(key))index.set(key,item)
 }
 const attach=(item,provider,slug)=>{
  if(!slugs.has(provider+':'+slug)){
   item.sources.push({provider,slug})
   slugs.add(provider+':'+slug)
  }
 }
 for(const m of input){
  if(isTrailer(m)){report.trailers++;continue}
  if(!viet(m)||!validSlug(m.slug)||!m.name){report.invalid++;continue}
  if(slugs.has('nc:'+m.slug)){report.merged++;continue}
  const k=keys(m)
  const existing=find(m,k)
  if(existing){
   report.merged++
   attach(existing,'nc',m.slug)
   register(existing,k)
   continue
  }
  const single=m.tmdb?.type==='movie'||(m.tmdb?.type!=='tv'&&(/full/i.test(m.current_episode)||+m.total_episodes===1))
  const data={name:m.name,original:m.original_name,year:m.year,kind:single?'Phim lẻ':'Phim bộ',
   image:picture(m.thumb_url_webp,m.thumb_url,m.poster_url),poster:picture(m.poster_url_webp,m.poster_url),
   description:String(m.description||'').replace(/<[^>]*>/g,'').slice(0,1400),progress:m.current_episode,
   total:m.total_episodes,quality:m.quality,duration:m.time,language:m.language,casts:m.casts,director:m.director,
   tmdb:m.tmdb?.id,imdb:m.imdb?.id,season:k.season,created:m.created}
  const item={key:k.t||k.im||k.alias||'s:'+m.slug,keys:k,data,modified:Date.parse(m.modified)?m.modified:'1970-01-01',sources:[]}
  attach(item,'nc',m.slug)
  if(m.slug==='hanh-tinh-cat-phan-hai'&&norm(m.original_name)==='dune part two')curated.set(m.slug,item)
  movies.push(item)
  register(item,k)
 }
 const films=new Map()
 for(const item of movies){
  if(item.data.kind!=='Phim lẻ')continue
  for(const {key} of subtitles(item.data)){
   const at=key+':'+item.data.year
   films.set(at,(films.get(at)||new Set()).add(item))
  }
 }
 const bySubtitle=m=>{
  if(m.tmdb?.type==='tv'||m.type!=='single'&&!/^full/i.test(m.episode_current))return
  const hits=new Set(subtitles(m).flatMap(({key})=>[...films.get(key+':'+m.year)||[]].filter(item=>sameFilm(item,m,key))))
  if(hits.size===1)return [...hits][0]
 }
 for(const m of others){
  if(!viet(m)||isTrailer(m)||!validSlug(m.slug))continue
  const curatedTitle=curated.get(m.slug)
  const item=find(m,keys(m))||(curatedTitle&&norm(m.origin_name)==='dune part two'?curatedTitle:null)||(loose?bySubtitle(m):null)
  if(!item)continue
  const d=item.data
  if(curatedTitle===item){d.year=m.year;d.duration=m.time}
  if(m.category?.some(c=>/18\+|người lớn/i.test(c.name))){d.adult=true;continue}
  if(!d.genre){
   d.genre=names(m.category).join(' · ')
   d.country=names(m.country).join(', ')
   if(m.type==='hoathinh')d.kind='Hoạt hình'
   if(m.type==='tvshows')d.kind='TV Shows'
   d.image=picture(m.thumb_url,d.image)
  }
  attach(item,'kk',m.slug)
 }
 for(const item of movies){
  const d=item.data
  item.search=norm([d.name,d.original,d.year,d.genre,d.country,d.director,d.casts].join(' '))
  item.playable=item.sources.some(s=>s.provider==='kk')
  delete item.keys
 }
 return {movies,report:{...report,titles:movies.length,matched:movies.filter(m=>m.playable).length}}
}
export async function saveBatch(sql,rows){
 if(!rows.length)return
 await sql`WITH batch AS (
 SELECT * FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
 AS b(key text, modified timestamptz, data jsonb, search text, playable boolean, sources jsonb)
 ), inserted AS (
 INSERT INTO movies(identity_key,modified,data,search_text,playable)
 SELECT key,modified,data,search,playable FROM batch
 ON CONFLICT(identity_key) DO UPDATE SET
 modified=greatest(excluded.modified,movies.modified),
 data=movies.data||excluded.data,
 search_text=excluded.search_text,
 playable=movies.playable OR excluded.playable
 RETURNING id,identity_key
 )
 INSERT INTO movie_sources(provider,slug,movie_id)
 SELECT s.provider,s.slug,i.id FROM batch b JOIN inserted i ON b.key=i.identity_key
 CROSS JOIN LATERAL jsonb_to_recordset(b.sources) s(provider text,slug text)
 ON CONFLICT(provider,slug) DO UPDATE SET movie_id=excluded.movie_id
 WHERE movie_sources.movie_id<>excluded.movie_id`
}
export async function size(sql){
 const [row]=await sql`select pg_database_size(current_database())::int bytes`
 if(row.bytes>=390000000)throw Error('Storage safety threshold')
 return row.bytes
}


