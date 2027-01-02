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
 const [,h]=String(v||'').match(/(\d+)\s*(?:giờ|g|h)/i)||[],[,m]=String(v||'').match(/(\d+)\s*(?:phút|ph|p|m)/i)||[]
 return Number(h||0)*60+Number(m||0)
}
const counts={one:1,two:2,three:3,i:1,ii:2,iii:3,iv:4}
const volume=x=>both(x).map(s=>norm(s).match(/\b(?:part|phan) (\d+|one|two|three|iv|i{1,3})\b/)?.[1]).filter(Boolean).map(v=>counts[v]||Number(v))[0]
function franchise(x,key){
 const own=new Set(key.split(' '))
 const series=both(x).flatMap(s=>s.split(/[,/]/)).map(s=>s.split(/[:–]| - /)[0])
 return new Set(series.flatMap(s=>norm(s).split(' ')).filter(w=>w.length>=4&&!/^\d+$/.test(w)&&!['movie','phim','phan','part','season'].includes(w)&&!own.has(w)))
}
// Everything the looser title rules compare, for either provider.
function profile(x,tv){
 const plain=s=>norm(s.replace(/\(?\s*(?:phần|mùa|season)\s*\d+\s*\)?/gi,' ')).replace(/^the /,'')
 const [vi,en]=both(x)
 const season=both(x).map(s=>s.match(/(?:phần|mùa|season)\s*(\d+)/i)?.[1]).find(Boolean)
 // Only Nguồn C lists aliases after commas, and short pieces may belong to one title.
 const aliases=[en,...(x.origin_name?[]:en.split(/[,/]/)).filter(s=>s.trim().length>=8&&s.trim().includes(' ')),...en.split('/')]
 return {tv,volume:tv?1:volume(x)||1,vi:plain(vi),en:new Set(aliases.map(plain).filter(n=>n.length>2)),year:Number(x.year),minutes:minutes(x.time??x.duration),
  season:tv?Number(season??x.tmdb?.season??x.season??1):1,
  // PhimAPI adds suffixes to some IDs, such as 857598-2.
  tmdb:String(x.tmdb?.id??x.tmdb??'').match(/^\d+/)?.[0],imdb:String(x.imdb?.id??x.imdb??'').match(/^tt\d+$/)?.[0]}
}
// Thresholds were measured against titles whose TMDB ID is known on both sides.
function sameTitle(a,b){
 const gap=Math.abs(a.year-b.year)
 if(a.tv!==b.tv||!(gap<=1)||a.season!==b.season||a.volume!==b.volume||a.vi.length<3)return false
 const vi=a.vi===b.vi,en=[...a.en].some(n=>b.en.has(n)),cross=a.en.has(b.vi)||b.en.has(a.vi)
 const known=a.minutes&&b.minutes,diff=Math.abs(a.minutes-b.minutes)
 if(vi&&en)return !known||diff<=(a.tv?30:gap?4:10)
 if(gap||!(vi||en||cross))return false
 return a.tv?!known||diff<=30:!!known&&diff<=1
}
function sameSubtitle(item,m,a,b){
 if(a.tv||b.tv||a.year!==b.year||a.volume!==b.volume)return false
 if(a.minutes&&b.minutes&&Math.abs(a.minutes-b.minutes)>12)return false
 const keys=new Set(subtitles(item.data).map(s=>s.key))
 return subtitles(m).some(({key})=>{
  if(!keys.has(key))return false
  const names=franchise(item.data,key)
  return [...franchise(m,key)].some(w=>names.has(w))
 })
}
// Pairs the titles that the ID rules left over. A title with two candidates on either side stays unlinked.
function looseMatches(items,others){
 const index=new Map(),forItem=new Map(),pairs=[]
 const put=(name,entry)=>name.length>2&&index.set(name,(index.get(name)||new Set()).add(entry))
 for(const item of items){
  const entry={item,p:profile(item.data,item.data.kind!=='Phim lẻ')}
  for(const name of [entry.p.vi,...entry.p.en,...subtitles(item.data).map(s=>s.key)])put(name,entry)
 }
 for(const m of others){
  const tv=m.tmdb?.type?m.tmdb.type==='tv':m.type==='hoathinh'?!/^full/i.test(m.episode_current):m.type!=='single'
  const p=profile(m,tv)
  const found=new Set([p.vi,...p.en,...subtitles(m).map(s=>s.key)].flatMap(name=>[...index.get(name)||[]]))
  let hits=[...found].filter(({item,p:a})=>!(a.tmdb&&p.tmdb&&a.tmdb!==p.tmdb)&&!(a.imdb&&p.imdb&&a.imdb!==p.imdb)&&(sameTitle(a,p)||sameSubtitle(item,m,a,p)))
  if(hits.length>1)hits=hits.filter(h=>h.p.year===p.year)
  if(hits.length!==1)continue
  const {item}=hits[0],exact=hits[0].p.year===p.year
  pairs.push({item,m,exact})
  const seen=forItem.get(item)||{exact:0,all:0}
  forItem.set(item,{exact:seen.exact+Number(exact),all:seen.all+1})
 }
 return pairs.filter(({item,exact})=>forItem.get(item).all===1||exact&&forItem.get(item).exact===1)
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
 const left=[]
 for(const m of others){
  if(!viet(m)||isTrailer(m)||!validSlug(m.slug))continue
  const curatedTitle=curated.get(m.slug)
  const item=find(m,keys(m))||(curatedTitle&&norm(m.origin_name)==='dune part two'?curatedTitle:null)
  if(item)link(item,m,curatedTitle)
  else left.push(m)
 }
 if(loose)for(const {item,m} of looseMatches(movies.filter(i=>!i.sources.some(s=>s.provider==='kk')),left))link(item,m)
 function link(item,m,curatedTitle){
  const d=item.data
  if(curatedTitle===item){d.year=m.year;d.duration=m.time}
  if(m.category?.some(c=>/18\+|người lớn/i.test(c.name))){d.adult=true;return}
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


