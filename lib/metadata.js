import {genres} from './labels.js'
export const configured=()=>!!(process.env.TMDB_READ_TOKEN||process.env.TMDB_API_KEY||process.env.OMDB_API_KEY)
const imdb=x=>/^tt\d{5,12}$/.test(x)?x:null
const image=(path,size)=>/^\/[\w-]+\.(jpg|png|webp)$/i.test(path)?'https://image.tmdb.org/t/p/'+size+path:null
async function json(url,headers={}){
 try{
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(3200),redirect:'error'})
  return r.ok?await r.json():null
 }catch{return null}
}
function tmdb(path){
 const token=process.env.TMDB_READ_TOKEN?.trim()
 const url=new URL('https://api.themoviedb.org/3/'+path)
 url.searchParams.set('language','vi-VN')
 if(!token)url.searchParams.set('api_key',process.env.TMDB_API_KEY)
 return json(url,token?{Authorization:'Bearer '+token}:{})
}
export function identity(key){
 const m=/^t:(movie|tv):([1-9]\d{0,9})(?::\d+)?$/.exec(key)
 return m?m[1]+'/'+m[2]:null
}
export async function fetchMeta(row,allowTM,allowOM){
 const path=identity(row.identity_key),out={}
 let id=imdb(row.imdb)
 if(path&&allowTM){
  const data=await tmdb(path+'?append_to_response=external_ids,images&include_image_language=vi,en,null')
  const foreign=imdb(data?.external_ids?.imdb_id||data?.imdb_id)
  if(data&&String(data.id)===path.split('/')[1]&&!data.adult&&!(foreign&&id&&id!==foreign)){
   id=foreign||id
   const logos=data.images?.logos||[]
   const logo=['vi','en',null].map(lang=>logos.find(l=>l.iso_639_1===lang&&image(l.file_path,'w500'))).find(Boolean)
   out.tmdb=path
   out.logo=image(logo?.file_path,'w500')
   out.poster=image(data.poster_path,'w342')
   out.image=image(data.backdrop_path,'w1280')
   out.description=String(data.overview||'').slice(0,620)
   out.genres=genres((data.genres||[]).map(g=>g.name.replace(/^Phim /i,''))).slice(0,8)
   if(path.startsWith('movie/'))out.name=String(data.title||'').slice(0,150)
  }
 }
 if(id)out.imdb=id
 if(id&&allowOM){
  const data=await json('https://www.omdbapi.com/?'+new URLSearchParams({apikey:process.env.OMDB_API_KEY,i:id}))
  if(data?.Response==='True'&&data.imdbID===id){
   const score=Number(data.imdbRating),rt=data.Ratings?.find(r=>r.Source==='Rotten Tomatoes')?.Value
   if(score>0&&score<=10)out.rating=score.toFixed(1)
   if(/^(100|[1-9]?\d)%$/.test(rt))out.rt=rt
   out.omdb=true
  }
 }
 return out
}
// Reserve calls atomically across concurrent functions. Do not charge on cache hits.
async function reserve(sql,provider,count,cap){
 if(!count)return false
 const [ok]=await sql`insert into kphim_meta_budget as b(provider,day,used)
 values(${provider},current_date,${count})
 on conflict(provider) do update set day=current_date,used=case when b.day=current_date then b.used+excluded.used else excluded.used end
 where b.day<>current_date or b.used+excluded.used<=${cap} returning used`
 return !!ok
}
export async function chart(sql){
 if(!(process.env.TMDB_READ_TOKEN||process.env.TMDB_API_KEY)||!await reserve(sql,'tmdb',1,1800))return []
 const data=await tmdb('trending/all/week')
 return (data?.results||[]).filter(x=>!x.adult&&['movie','tv'].includes(x.media_type)&&Number.isSafeInteger(x.id)).map(x=>x.media_type+'/'+x.id)
}
export async function metadata(sql,ids,fill=false){
 if(!configured()||!ids.length)return []
 const rows=await sql`select m.id,m.identity_key,m.data->>'imdb' as imdb,c.payload,c.refresh_after>now() as fresh
 from movies m left join kphim_metadata c on c.slot=m.id%8192 and c.movie_id=m.id and c.identity_key=m.identity_key
 where m.id=any(${ids}::int[]) and m.playable and m.data->>'adult' is null`
 const misses=rows.filter(r=>!r.fresh&&(identity(r.identity_key)||imdb(r.imdb)))
 if(fill&&misses.length){
  const allowTM=!!(process.env.TMDB_READ_TOKEN||process.env.TMDB_API_KEY)&&await reserve(sql,'tmdb',misses.filter(r=>identity(r.identity_key)).length,1800)
  const allowOM=!!process.env.OMDB_API_KEY&&await reserve(sql,'omdb',misses.length,800)
  if(allowTM||allowOM){
   const batch=new Map()
   await Promise.all(misses.map(async r=>{
    const data=await fetchMeta(r,allowTM,allowOM)
    r.payload={...r.payload,...data}
    const complete=(!allowTM||!identity(r.identity_key)||data.tmdb)&&(!allowOM||!data.imdb||data.omdb)
    if(Buffer.byteLength(JSON.stringify(r.payload))<3800)batch.set(r.id%8192,{id:r.id,key:r.identity_key,payload:r.payload,hours:complete?168:3})
   }))
   if(batch.size)await sql`insert into kphim_metadata(slot,movie_id,identity_key,payload,refresh_after)
    select id%8192,id,key,payload,now()+hours*interval '1 hour' from jsonb_to_recordset(${JSON.stringify([...batch.values()])}::jsonb)
    as x(id int,key text,payload jsonb,hours int)
    where pg_database_size(current_database())<350000000
    on conflict(slot) do update set movie_id=excluded.movie_id,identity_key=excluded.identity_key,payload=excluded.payload,refresh_after=excluded.refresh_after`
  }
 }
 return rows.map(r=>({id:r.id,meta:r.payload||{},pending:!fill&&misses.includes(r)}))
}
export async function decorate(sql,rows){
 if(!configured())return rows
 const cache=new Map((await metadata(sql,rows.map(r=>r.id)).catch(()=>[])).map(x=>[x.id,x]))
 for(const r of rows)if(cache.has(r.id))Object.assign(r,cache.get(r.id))
 return rows
}
