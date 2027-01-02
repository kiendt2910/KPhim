// The Stremio page lists titles from Cinemeta, Stremio's public catalogue. Titles that KPhim can play
// open as ordinary KPhim films, so resume points and history work the same way.
const cinemeta='https://v3-cinemeta.strem.io/'
const stremioItems=new Map(),stremioMatches=new Map()
let stremioRequest
const stremioTypes=()=>filter==='Phim lẻ'?['movie']:filter==='Phim bộ'?['series']:['movie','series']
const stremioPoster=url=>/^https:\/\/(?:[\w-]+\.metahub\.space|m\.media-amazon\.com)\/[\w./%@,-]+$/.test(url)?url:'/fallback.svg'
const stremioYear=m=>String(m.releaseInfo||m.year||'').match(/\d{4}/)?.[0]||''
const stremioRef=m=>m.type+'/'+m.id+(Number.isSafeInteger(Number(m.moviedb_id))&&Number(m.moviedb_id)>0?'/'+Number(m.moviedb_id):'')
async function cinemetaJson(path,signal){
 const limit=AbortSignal.timeout(9000)
 const r=await fetch(cinemeta+path+'.json',{referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([signal,limit]):limit})
 if(!r.ok)throw Error()
 return r.json()
}
function librarySwitch(){
 return '<div class="library-switch" role="group" aria-label="Kho phim">'+[[4,'KPhim'],[7,'Stremio']].map(([n,name])=>
  '<button data-library="'+n+'" aria-pressed="'+(page===n)+'">'+name+'</button>').join('')+'</div>'
}
function wireLibrarySwitch(){
 for(const b of main.querySelectorAll('[data-library]'))b.onclick=()=>{
  const text=query,target=Number(b.dataset.library)
  if(target===page)return
  filter='Tất cả';clearFacets();page=target;sortMode=defaultSort();query=text
  syncAddress(true,null);render()
  main.querySelector('[data-library][aria-pressed=true]')?.focus({preventScroll:true})
 }
}
function renderStremio(){
 if(!['Phim lẻ','Phim bộ'].includes(filter))filter='Tất cả'
 main.innerHTML='<div class="page"><h2>Stremio</h2>'+librarySwitch()+
  '<input type="search" aria-label="Tìm trong Stremio" placeholder="Tìm phim trong Stremio…">'+
  '<div class="kind-row"><div class="filters" role="group" aria-label="Định dạng phim">'+['Tất cả','Phim lẻ','Phim bộ'].map(k=>
   '<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'" class="'+(filter===k?'selected':'')+'">'+k+'</button>').join('')+'</div></div>'+
  '<p class="stremio-note">Danh mục từ Stremio. Phim có nhãn “Có trên KPhim” xem được ngay và lưu vào lịch sử.</p>'+
  '<div id="stremioResults" class="grid"></div><div id="pager" aria-live="polite"></div></div>'
 wireLibrarySwitch()
 for(const b of main.querySelectorAll('[data-filter]'))b.onclick=()=>{
  filter=b.dataset.filter;syncAddress();render()
  main.querySelector('[data-filter][aria-pressed=true]')?.focus({preventScroll:true})
 }
 const input=main.querySelector('input')
 input.value=query
 input.oninput=()=>{
  query=input.value;syncAddress()
  stremioRequest?.abort();clearTimeout(searchTimer)
  searchTimer=setTimeout(()=>browseStremio(0),350)
 }
 browseStremio(0)
}
async function browseStremio(offset){
 stremioRequest?.abort()
 const request=stremioRequest=new AbortController(),grid=main.querySelector('#stremioResults'),pager=$('#pager')
 if(!grid)return
 const text=query.trim(),shown=offset?grid.childElementCount:0,follow=offset>0&&pager.contains(document.activeElement)
 if(!offset)grid.replaceChildren()
 pager.textContent='Đang tải phim…'
 try{
  const extra=text?'/search='+encodeURIComponent(text):offset?'/skip='+offset:''
  const lists=await Promise.allSettled(stremioTypes().map(type=>cinemetaJson('catalog/'+type+'/top'+extra,request.signal)))
  if(request.signal.aborted||!grid.isConnected)return
  if(lists.every(l=>l.status==='rejected'))throw Error()
  const metas=lists.map(l=>(l.value?.metas||[]).map(m=>({...m,id:m.id||m.imdb_id})).filter(m=>/^tt\d{5,12}$/.test(m.id)&&/^(movie|series)$/.test(m.type)&&m.name))
  const have=new Set([...grid.children].map(c=>c.dataset.stremio)),items=[]
  for(let n=0;n<Math.max(...metas.map(l=>l.length));n++)for(const list of metas){
   const m=list[n]
   if(m&&!have.has(m.id)){have.add(m.id);items.push(m);stremioItems.set(m.id,m)}
  }
  // Titles still open one by one when this lookup fails.
  if(items.length)await matchStremio({stremio:items.map(stremioRef).join(',')},request.signal).catch(()=>{})
  if(request.signal.aborted||!grid.isConnected)return
  grid.insertAdjacentHTML('beforeend',items.map(stremioCard).join(''))
  if(follow)grid.children[shown]?.focus({preventScroll:true})
  pager.textContent=grid.childElementCount?'':'Stremio không có phim phù hợp. Thử tên tiếng Anh.'
  if(!text&&items.length){
   pager.innerHTML='<button>Tải thêm phim</button>'
   pager.firstChild.onclick=()=>browseStremio(offset+50)
  }
 }catch{
  if(request.signal.aborted||!grid.isConnected)return
  pager.innerHTML='<button>Chưa tải được Stremio · Thử lại</button>'
  pager.firstChild.onclick=()=>browseStremio(offset)
 }
}
async function matchStremio(params,signal){
 const {rows}=await fetchLibrary(params,signal)
 registerMovies(rows)
 for(const r of rows)stremioMatches.set(r.ref,-r.id)
}
function stremioCard(m){
 const kind=m.type==='series'?'Phim bộ':'Phim lẻ'
 return '<button class="card" data-stremio="'+m.id+'" onclick="openStremio(\''+m.id+'\')"><span class="art"><img loading="lazy" referrerpolicy="no-referrer" src="'+stremioPoster(m.poster)+'" alt="" onerror="this.onerror=null;this.src=\'/fallback.svg\'">'+
  (stremioMatches.has(m.id)?'<em>Có trên KPhim</em>':'')+'</span><strong>'+escapeText(String(m.name))+'</strong><small>'+[stremioYear(m),kind].filter(Boolean).join(' · ')+'</small></button>'
}
async function openStremio(id){
 if(stremioMatches.has(id))return details(stremioMatches.get(id))
 const item=stremioItems.get(id)
 if(!item)return
 box.innerHTML='<div class="stremio-detail"><h2 tabindex="-1">'+escapeText(String(item.name))+'</h2><p role="status">Đang tìm bản xem trên KPhim…</p></div>'
 if(!modal.open)modal.showModal()
 const panel=box.firstElementChild
 panel.querySelector('h2').focus({preventScroll:true})
 const full=await cinemetaJson('meta/'+item.type+'/'+id).then(d=>d?.meta?.id===id?{...item,...d.meta}:item).catch(()=>item)
 let failed=false
 if(panel.isConnected)await matchStremio({stremio:stremioRef(full),name:String(full.name).slice(0,100),year:stremioYear(full)}).catch(()=>{failed=true})
 if(!panel.isConnected)return
 if(stremioMatches.has(id)){
  main.querySelector('[data-stremio="'+id+'"] .art:not(:has(em))')?.insertAdjacentHTML('beforeend','<em>Có trên KPhim</em>')
  return details(stremioMatches.get(id))
 }
 const trailer=(full.trailerStreams||[]).map(t=>t?.ytId).find(y=>/^[\w-]{11}$/.test(y))
 const rating=Number(full.imdbRating)
 const facts=[stremioYear(full),full.type==='series'?'Phim bộ':'Phim lẻ',full.runtime,rating>0&&rating<=10?'★ '+rating.toFixed(1)+' IMDb':''].filter(Boolean).map(v=>escapeText(String(v))).join(' · ')
 panel.innerHTML='<img referrerpolicy="no-referrer" src="'+stremioPoster(full.poster)+'" alt=""><div><h2 tabindex="-1">'+escapeText(String(full.name))+'</h2><div class="meta">'+facts+'</div>'+
  '<p role="status">'+(failed?'Chưa kiểm tra được nguồn phát. Hãy thử lại.':'KPhim chưa có nguồn phát cho phim này.')+'</p>'+
  '<div class="stremio-actions">'+(failed?'<button type="button">Thử lại</button>':'')+
  '<a href="https://web.stremio.com/#/detail/'+full.type+'/'+id+'" target="_blank" rel="noopener noreferrer">Mở trong Stremio ↗</a>'+
  (trailer?'<a href="https://www.youtube.com/watch?v='+trailer+'" target="_blank" rel="noopener noreferrer">Trailer ↗</a>':'')+'</div>'+
  '<p>'+escapeText(String(full.description||'').slice(0,900))+'</p></div>'
 if(failed)panel.querySelector('button').onclick=()=>openStremio(id)
 if(document.activeElement===document.body||document.activeElement===modal)panel.querySelector('h2').focus({preventScroll:true})
}
