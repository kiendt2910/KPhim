export async function trendingIds(type){
 try{
  const r=await fetch('https://v3-cinemeta.strem.io/catalog/'+type+'/top.json',{signal:AbortSignal.timeout(2800)})
  if(!r.ok)return []
  const {metas}=await r.json()
  return [...new Set(metas.filter(m=>m?.type===type&&/^tt\d{7,10}$/.test(m.id)).map(m=>m.id))].slice(0,100)
 }catch{return []}
}

export function interleaveCharts(rows,movies,series){
 const found=new Map()
 for(const r of rows){
  const key=r.chart_type+':'+r.imdb
  if(!found.has(key))found.set(key,r)
 }
 const lists=[movies.map(id=>found.get('movie:'+id)).filter(Boolean),
  series.map(id=>found.get('tv:'+id)).filter(Boolean)]
 const result=[],seen=new Set()
 for(let i=0;i<Math.max(...lists.map(l=>l.length));i++){
  for(const list of lists){
   const r=list[i]
   if(!r||seen.has(r.family||r.id))continue
   seen.add(r.family||r.id)
   result.push({...r,trend:result.length+1,recent:false})
   if(result.length===12)return result
  }
 }
 return result
}
