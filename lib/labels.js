import {norm} from './catalog.js'

// Collections are keyed by the individual film IDs, not by a shared title or release year.
const series=[
 ['Toy Story • Câu Chuyện Đồ Chơi',[862,863,10193,301528]],
 ['Harry Potter',[671,672,673,674,675,767,12444,12445]],
 ['Chúa Tể Những Chiếc Nhẫn • The Lord of the Rings',[120,121,122]],
 ['Ma Trận • The Matrix',[603,604,605,624860]],
 ['Trở Về Tương Lai • Back to the Future',[105,165,196]],
 ['Người Sắt • Iron Man',[1726,10138,68721]],
 ['Gia Đình Siêu Nhân • The Incredibles',[9806,260513]],
 ['John Wick',[245891,324552,458156,603692]],
 ['Kỵ Sĩ Bóng Đêm • The Dark Knight',[272,155,49026]],
 ['Biệt Đội Siêu Anh Hùng • Avengers',[24428,99861,299536,299534]],
 ['Cướp Biển Vùng Caribbean • Pirates of the Caribbean',[22,58,285,1865,166426]]
]
const filmMap=new Map(series.flatMap(([label,ids])=>ids.map((id,n)=>[id,{family:'film:'+ids[0],label,part:n+1}])))
const aliases=new Map(Object.entries({
 'gia tuong':'Giả tưởng','hai huoc':'Hài hước','chien tranh':'Chiến tranh',
 'war politics':'Chiến tranh và chính trị','soap':'Phim dài kỳ','bi an':'Bí ẩn',
 'vien tuong':'Viễn tưởng','vo thuat':'Võ thuật','am nhac':'Âm nhạc',
 'animation':'Hoạt hình','cartoon':'Hoạt hình','anime':'Hoạt hình','hoat hinh':'Hoạt hình','hanh dong':'Hành động','hai':'Hài hước'
}))
export function genres(values){
 const out=new Map()
 for(const v of values.flatMap(s=>String(s||'').normalize('NFC').split(/[·,|]/))){
  const text=v.replace(/\s+/g,' ').trim()
  if(!text||/18\+|người lớn/i.test(text)||['chua co the loai','dang cap nhat','khac','khong ro','null','undefined','tv shows','chuong trinh truyen hinh','phim ngan','phim le','phim bo','unknown','n a'].includes(norm(text)))continue
  const canonical=aliases.get(norm(text))||text.charAt(0).toUpperCase()+text.slice(1).toLowerCase()
  out.set(norm(canonical),canonical)
 }
 return [...out.values()]
}
const marker=/\s*[-:(\[]?\s*(?:phần|mùa|season|part)\s*(\d{1,3})\s*[)\]]?\s*$/iu
export function group(m){
 const t=m?.tmdb
 if(!Number.isSafeInteger(+t?.id)||Number(t.id)<=0)return null
 if(t.type==='movie')return filmMap.get(+t.id)||null
 if(t.type!=='tv')return null
 const n=(m.name||'').match(marker),o=(m.original_name||'').match(marker)
 const part=Number(t.season??n?.[1]??o?.[1])
 if(!Number.isInteger(part)||part<1||[n,o].some(match=>match&&Number(match[1])!==part))return null
 const label=(m.name||m.original_name||'').replace(marker,'').trim()
 return label?{family:'tv:'+t.id,part,label}:null
}
export function finalize(rows){
 const groups=new Map()
 for(const r of rows){
  if(!r.family)continue
  if(!groups.has(r.family))groups.set(r.family,[])
  groups.get(r.family).push(r)
 }
 for(const members of groups.values()){
  members.sort((a,b)=>a.part-b.part)
  const valid=members.length>=2&&new Set(members.map(m=>m.part)).size===members.length
  for(const m of members){
   if(!valid){m.family=null;m.part=null;m.label=null;continue}
   m.label=members[0].label
  }
 }
 return rows
}

