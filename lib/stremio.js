import {norm} from './catalog.js'
// "movie/tt0111161/278,series/tt0903747" lists Stremio titles with their optional TMDB IDs.
export function parseRefs(text){
 const seen=new Map()
 for(const part of String(text||'').split(',').slice(0,120)){
  const m=/^(movie|series)\/(tt\d{5,12})(?:\/([1-9]\d{0,9}))?$/.exec(part)
  if(m)seen.set(m[2],{type:m[1],imdb:m[2],key:m[3]?'t:'+(m[1]==='movie'?'movie':'tv')+':'+m[3]:null})
 }
 return [...seen.values()]
}
const keyOf=row=>String(row.identity_key).split(':').slice(0,3).join(':')
const firstPart=rows=>rows.toSorted((a,b)=>(a.part??0)-(b.part??0)||a.id-b.id)[0]
// A TMDB ID is the better evidence, because IMDb IDs are sometimes missing or mistyped.
export function matchRefs(refs,rows){
 return refs.flatMap(ref=>{
  const row=firstPart(rows.filter(r=>ref.key&&keyOf(r)===ref.key))||firstPart(rows.filter(r=>r.data.imdb===ref.imdb))
  return row?[{...row,ref:ref.imdb}]:[]
 })
}
const bare=name=>norm(String(name||'').replace(/\s*[(:-]?\s*(?:season|phần|mùa)\s*\d+\)?\s*$/i,''))
// Without a shared ID, the title, year and format must agree and point to one title only.
export function matchTitle(ref,name,year,rows){
 const wanted=norm(name)
 if(!wanted)return []
 const found=rows.filter(r=>{
  if(String(r.data.year)!==year||r.data.imdb&&r.data.imdb!==ref.imdb)return false
  const id=/^t:(movie|tv):/.exec(r.identity_key)?.[1]
  if(id&&ref.key)return false
  const tv=id?id==='tv':r.data.kind==='Phim bộ'?true:r.data.kind==='Phim lẻ'?false:null
  return tv===(ref.type==='series')&&[r.data.original,r.data.name].some(n=>bare(n)===wanted)
 })
 const titles=new Set(found.map(r=>r.family||r.id))
 return titles.size===1?[{...firstPart(found),ref:ref.imdb}]:[]
}
