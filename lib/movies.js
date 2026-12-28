const types={'phim-le':'Phim lẻ','phim-bo':'Phim bộ','hoat-hinh':'Hoạt hình','tv-shows':'TV Shows'}
export async function json(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(8500)})
 if(!r.ok)throw Error('Provider unavailable')
 return r.json()
}
const identity=m=>m.tmdb?.id?m.tmdb.type+'-'+m.tmdb.id+'-'+(m.tmdb.season||1):null
export async function refresh(sql){
 const extra=new Map(),rows=new Map()
 const jobs=Object.keys(types).flatMap(type=>[1,2,3].map(page=>({type,page})))
 const load=async({type,page})=>{
  const path=type+'?page='+page
  const [nc,kk]=await Promise.allSettled([json('https://phim.nguonc.com/api/films/danh-sach/'+path),json('https://phimapi.com/v1/api/danh-sach/'+path)])
  for(const m of nc.value?.items||[])if(identity(m))extra.set(identity(m),m)
  for(const m of kk.value?.data?.items||[]){
   if(!/vietsub/i.test(m.lang)||!/^[a-z0-9-]+$/.test(m.slug)||/trailer/i.test(m.episode_current)||m.category.some(c=>/18\+|người lớn/i.test(c.name)))continue
   const image=m.thumb_url?.replace(/^https:\/\/phimimg.com\//,'')
   if(!/^uploads\/[\w./-]+$/.test(image)||!Date.parse(m.modified?.time))continue
   const kind=m.type==='hoathinh'?'Hoạt hình':m.type==='single'?'Phim lẻ':m.type==='series'?'Phim bộ':types[type]
   rows.set(m.slug,{slug:m.slug,modified:m.modified.time,data:{name:m.name,original:m.origin_name,kind,year:m.year,image:'https://phimimg.com/'+image,genre:m.category.map(c=>c.name).join(' · '),country:m.country.map(c=>c.name).join(', '),progress:m.episode_current,key:identity(m)}})
  }
 }
 await Promise.all(Array.from({length:6},async()=>{while(jobs.length)await load(jobs.shift())}))
 const batch=[...rows.values()]
 for(const {data} of batch){
  const n=extra.get(data.key)
  if(n&&Number(n.year)===Number(data.year))data.description=n.description?.slice(0,650)
 }
 if(batch.length)await sql`insert into kphim_titles(slug,modified,data)
 select slug,modified,data from jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) as t(slug text,modified timestamptz,data jsonb)
 on conflict(slug) do update set data=excluded.data,modified=excluded.modified,checked=now()
 where kphim_titles.modified<=excluded.modified`
 return {titles:batch.length,nguonc:batch.filter(x=>x.data.description).length}
}
