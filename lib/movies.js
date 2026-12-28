const types={'phim-le':'Phim lẻ','phim-bo':'Phim bộ','hoat-hinh':'Hoạt hình','tv-shows':'TV Shows'}
export async function json(url){
 const r=await fetch(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(8500)})
 if(!r.ok)throw Error('Provider unavailable')
 return r.json()
}
const identity=m=>m.tmdb?.id?m.tmdb.type+'-'+m.tmdb.id+'-'+(m.tmdb.season??1):null
async function vietsub(extra){
 const deadline=Date.now()+14000
 let last=1
 for(let page=1;page<=Math.min(12,last)&&Date.now()<deadline;page++){
  const data=await json('https://phim.nguonc.com/api/films/ngon-ngu/vietsub?page='+page)
  if(data.status!=='success'||!Array.isArray(data.items))break
  last=Number(data.paginate?.total_page)||1
  for(const m of data.items){
   const key=identity(m)
   if(!key||/trailer/i.test(m.current_episode)||!m.slug||extra.has(key))continue
   extra.set(key,m)
  }
 }
}
export async function refresh(sql){
 const extra=new Map(),rows=new Map()
 const vi=vietsub(extra).catch(()=>console.warn('Nguon C unavailable'))
 const jobs=Object.keys(types).flatMap(type=>[1,2,3].map(page=>({type,page})))
 const load=async({type,page})=>{
  const path=type+'?page='+page
  const kk=await json('https://phimapi.com/v1/api/danh-sach/'+path).catch(()=>null)
  for(const m of kk?.data?.items||[]){
   if(!/vietsub/i.test(m.lang)||!/^[a-z0-9-]+$/.test(m.slug)||/trailer/i.test(m.episode_current)||m.category.some(c=>/18\+|người lớn/i.test(c.name)))continue
   const image=m.thumb_url?.replace(/^https:\/\/phimimg.com\//,'')
   if(!/^uploads\/[\w./-]+$/.test(image)||!Date.parse(m.modified?.time))continue
   const kind=m.type==='hoathinh'?'Hoạt hình':m.type==='single'?'Phim lẻ':m.type==='series'?'Phim bộ':types[type]
   rows.set(m.slug,{slug:m.slug,modified:m.modified.time,data:{name:m.name,original:m.origin_name,kind,year:m.year,image:'https://phimimg.com/'+image,genre:m.category.map(c=>c.name).join(' · '),country:m.country.map(c=>c.name).join(', '),progress:m.episode_current,key:identity(m)}})
  }
 }
 await Promise.all(Array.from({length:6},async()=>{while(jobs.length)await load(jobs.shift())}))
 await vi
 const batch=[...rows.values()]
 for(const {data} of batch){
  const n=extra.get(data.key)
  if(n&&Number(n.year)===Number(data.year)){data.description=n.description?.slice(0,650);data.nguonc=n.slug}
 }
 if(batch.length)await sql`insert into kphim_titles(slug,modified,data)
 select slug,modified,data from jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) as t(slug text,modified timestamptz,data jsonb)
 on conflict(slug) do update set data=(case when kphim_titles.data->>'key'=excluded.data->>'key' then kphim_titles.data else '{}'::jsonb end)||excluded.data,modified=excluded.modified,checked=now()
 where kphim_titles.modified<=excluded.modified`
 return {titles:batch.length,nguonc:batch.filter(x=>x.data.description).length}
}
