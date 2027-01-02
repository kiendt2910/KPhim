const films=[]
const $=s=>document.querySelector(s), main=$('main'),modal=$('dialog'),box=$('article')
const stored=(key,fallback)=>{try{const v=JSON.parse(localStorage[window.accountPrefix+key]);return v&&Array.isArray(v)===Array.isArray(fallback)&&typeof v==='object'?v:fallback}catch{return fallback}}
let saved=stored('saved',[]),times=stored('times',{}),page=0,hero=0,query='',current=0,yt,timer
const historyTTL=30*86400000
function persistHistory(){
 try{localStorage[window.accountPrefix+'times']=JSON.stringify(times)}catch{}
}
function expireHistory(){
 for(const [id,row] of Object.entries(times)){
  if(row?.date>Date.now()-historyTTL)continue
  delete times[id]
  if(Number(id)<0)try{
   const prefix=positionKey(Number(id),'')
   for(const key of Object.keys(localStorage))if(key.startsWith(prefix)){
    localStorage.removeItem(key)
    playbackPositions.delete(key)
   }
  }catch{}
 }
 persistHistory()
}
expireHistory()
let historyError=false
const sentHistory=new Map()
function pushHistory(id,row){
 const last=sentHistory.get(id)
 if(id>0&&last&&Date.now()-last.date<60000)return
 sentHistory.set(id,row)
 const {episode,name,t,d}=row
 fetch('/api/history',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
  body:JSON.stringify({id,episode,name,t:Math.floor(t||0),d:Math.floor(d||0)})})
 .then(r=>{if(!r.ok)throw Error()}).catch(()=>{
  if(sentHistory.get(id)===row)sentHistory.delete(id)
  historyError=true
 })
}
async function readHistory(){
 try{
  const response=await fetch('/api/history',{cache:'no-store',signal:AbortSignal.timeout(6000)})
  if(!response.ok)throw Error()
  for(const {id,episode,name,date,t,d} of (await response.json()).rows){
   if(!Number.isSafeInteger(id)||!id||date<=Date.now()-historyTTL||times[id]?.date>=date||sentHistory.has(id))continue
   times[id]=id<0?{episode,name,date,last:times[id]?.name===name?times[id].last:undefined}:{t,d,date}
  }
  persistHistory()
 }catch{historyError=true}
}
const historyReady=readHistory()
async function removeHistory(id,button){
 if(!times[id]||!confirm('Xóa phim này khỏi lịch sử và bỏ mốc xem trên thiết bị này?'))return
 button.disabled=true
 const row=times[id]
 try{
  await historyReady
  const response=await fetch('/api/history',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,remove:true})})
  if(!response.ok)throw Error()
  if(times[id]!==row)return
  sentHistory.delete(id)
  row.date=0
  expireHistory()
  if(page===3)render()
 }catch{
  button.disabled=false
  button.textContent='Thử lại'
  button.setAttribute('aria-label','Không xóa được. Thử lại')
 }
}
const historyIds=()=>[...movies,...remote].filter(i=>times[i]?.date>Date.now()-historyTTL&&(i<0||times[i]?.t>2)).sort((a,b)=>times[b].date-times[a].date)

let filter='Tất cả',remote=[],shows=[],groups=new Map()
const labels=new Map(),families=new Map()
let detailVersion=0
let spotlightPending=true
let popularityEnabled=false
const hotIds=[]
const animeIds=[],koreaIds=[],japanIds=[],cartoonIds=[]
const highlights=[],features=new Map(),posters=new Map(),movies=[],sources=new Map(),homeIds=[],unconfirmed=new Set()
let searchTimer,searchRequest
const facets={genre:'',country:'',year:''}
const clearFacets=()=>{for(const key in facets)facets[key]=''}
let options
const defaultSort=()=>page===4?'relevance':page===3?'recent':page===1?'week':'new'
let sortMode=defaultSort()
const collator=new Intl.Collator('vi',{numeric:true,sensitivity:'base'})
function sortChoices(){
 const choices={new:'Mới nhất',old:'Cũ nhất'}
 if([1,4].includes(page))choices.relevance=page===4?'Phù hợp nhất':'Đề xuất'
 if([2,3].includes(page))choices.recent=page===3?'Vừa xem':'Mới lưu'
 if([1,4].includes(page))
  Object.assign(choices,{updated:'Vừa cập nhật',earliest:'Cập nhật cũ',week:'Hot nhất'})
 if(page===3)choices.first='Xem lâu nhất trước'
 if(page===2)choices.first='Lưu lâu nhất trước'
 return {...choices,az:'Tên A → Z',za:'Tên Z → A'}
}
function sortControl(){
 const choices=sortChoices()
 if(!Object.hasOwn(choices,sortMode))sortMode=defaultSort()
 return '<label class="sort-control"><span>Sắp xếp</span><select id="sort" aria-label="Sắp xếp">'+Object.entries(choices).map(([value,label])=>
  '<option value="'+value+'"'+(value===sortMode?' selected':'')+'>'+label+'</option>').join('')+'</select></label>'
}
function sorted(ids){
 if(sortMode==='first')return [...ids].reverse()
 if(!['new','old','az','za'].includes(sortMode))return ids
 return [...ids].sort((a,b)=>{
  if(['new','old'].includes(sortMode)){
   const x=Number(films[a][2]),y=Number(films[b][2])
   if(!x||!y)return Number(!x)-Number(!y)
   if(x!==y)return (x-y)*(sortMode==='new'?-1:1)
  }
  return collator.compare(title(a),title(b))*(sortMode==='za'?-1:1)
 })
}
// Addresses look like #/kham-pha?q=conan&phim=m1000101&tap=3. Catalog films use m, YouTube and short films use v.
const paths=['','kham-pha','danh-sach','lich-su','tim','engsub','ve-chung-toi','stremio']
let opened=null
function address(){
 const params=new URLSearchParams()
 if(page===1||page===4)for(const [key,value] of [['loai',filter==='Tất cả'?'':filter],['q',query],['the-loai',facets.genre],['quoc-gia',facets.country],['nam',facets.year]])if(value)params.set(key,value)
 if([5,7].includes(page)&&query)params.set('q',query)
 if(page===7&&filter!=='Tất cả')params.set('loai',filter)
 if(sortMode!==defaultSort())params.set('sap-xep',sortMode)
 if(opened){
  params.set('phim',(opened.i<0?'m':'v')+Math.abs(opened.i))
  if(opened.tap!=null)params.set('tap',opened.tap+1)
 }
 const text=params.toString()
 return '#/'+paths[page]+(text?'?'+text:'')
}
const plain=html=>{const t=document.createElement('textarea');t.innerHTML=html;return t.value}
function updateTitle(){
 const heading=['','Khám phá','Danh sách của tôi','Lịch sử xem','Tìm phim','Engsub','Về chúng tôi','Stremio'][page]
 let text=page===1&&filter!=='Tất cả'?filter:heading
 if(opened&&films[opened.i]){
  const items=sources.get(opened.i)?.items
  text=plain(title(opened.i))+(items?.length>1&&items[opened.tap]?' · '+items[opened.tap].name:'')
 }
 document.title=text?text+' • KPhim':'KPhim • Phim bộ, anime và phim ngắn Vietsub'
}
// Replacing the dialog content drops keyboard focus. Put it on the new heading.
function keepFocus(selector){
 if(document.activeElement!==document.body&&document.activeElement!==modal)return
 const el=box.querySelector(selector)
 if(!el)return
 el.tabIndex=-1
 el.focus({preventScroll:true})
}
function syncAddress(push=false,state=history.state){
 updateTitle()
 if((location.hash||'#/')===address())return
 history[push?'pushState':'replaceState'](push?state:history.state,'',address())
}
function readAddress(){
 const [path,search]=location.hash.replace(/^#\/?/,'').split('?'),params=new URLSearchParams(search)
 page=Math.max(0,paths.indexOf(path));query=params.get('q')||'';filter=params.get('loai')||'Tất cả'
 sortMode=params.get('sap-xep')||''
 if(!Object.hasOwn(sortChoices(),sortMode))sortMode=defaultSort()
 facets.genre=params.get('the-loai')||'';facets.country=params.get('quoc-gia')||'';facets.year=params.get('nam')||''
 const film=params.get('phim')?.match(/^([mv])(\d{1,9})$/),tap=/^\d+$/.test(params.get('tap'))?Number(params.get('tap')):0
 opened=film?{i:film[1]==='m'?-film[2]:Number(film[2]),tap:Number.isSafeInteger(tap)&&tap>0?tap-1:null}:null
}
// Opening a film adds one history entry, so Back closes it. Switching episode or season replaces that entry.
function markOpen(i,tap=null){
 opened={i,tap}
 syncAddress(!modal.open,{film:true})
}
function filterBar(){
 const kinds=['Tất cả','Phim lẻ','Phim bộ','Anime','Cartoon','Hoạt hình','TV Shows']
 const names={Cartoon:'Hoạt hình ngoài Nhật','Hoạt hình':'Mọi hoạt hình'}
 const pills=kinds.map(k=>'<button data-filter="'+k+'" aria-pressed="'+(filter===k)+'" class="'+(filter===k?'selected':'')+'"'+(k==='Anime'?' title="Hoạt hình Nhật Bản"':'')+'>'+(names[k]||k)+'</button>').join('')
 return '<div class="tools-row"><input type="search" aria-label="Tên phim hoặc thể loại" placeholder="Tìm tên phim, bộ sưu tập…">'+sortControl()+facetControls()+'</div><div class="kind-row"><div class="filters" role="group" aria-label="Định dạng phim">'+pills+'</div><button hidden id="clearFilters" aria-label="Xóa bộ lọc"></button><output id="total"></output></div>'
}
function resetBrowse(){
 query='';filter='Tất cả';clearFacets();sortMode=defaultSort();render()
}
function showResults(total){
 const pager=$('#pager'),extra=$('#extra')
 if(!pager||!extra||!$('#total'))return
 if(total!=null)pager.dataset.total=total
 if(!pager.dataset.total)return
 const n=Number(pager.dataset.total)+extra.querySelectorAll('.result-row,.card').length
 $('#total').textContent=n.toLocaleString('vi-VN')+' kết quả'
 if(!n&&!catalogPending){
  pager.innerHTML='<div class="no-results"><strong>Không có phim phù hợp</strong><p>Thử tên ngắn hơn hoặc bỏ bớt điều kiện.</p><button>Đặt lại bộ lọc</button></div>'
  pager.querySelector('button').onclick=resetBrowse
 }
}
function facetControls(){
 return '<div class="facetbar">'+[['genre','Thể loại'],['country','Quốc gia'],['year','Năm phát hành']].map(([id,label])=>'<select aria-label="'+label+'" id="'+id+'"><option value="">'+label+'</option></select>').join('')+'</div>'
}
async function mountFacets(fill){
 const container=$('.facetbar')
 $('#clearFilters').onclick=resetBrowse
 try{
  options??=await fetchLibrary({facets:1})
  if(!container.isConnected)return
  for(const [id,values] of Object.entries({genre:options.genres,country:options.countries,year:options.years})){
   const sel=$('#'+id)
   for(const v of values)sel.add(new Option(v,v))
   sel.value=facets[id]
   sel.classList.toggle('applied',!!sel.value)
   sel.onchange=()=>{facets[id]=sel.value;sel.classList.toggle('applied',!!sel.value);fill()}
  }
 }catch{if(container.isConnected)container.insertAdjacentHTML('afterend','<p>Chưa tải được bộ lọc. Hãy thử lại.</p>')}
}

const thumb=i=>i<0?films[i][0]:'https://i.ytimg.com/vi/'+films[i][5]+'/hqdefault.jpg'
const title=i=>films[i][7]||films[i][1]
const episodes=i=>groups.get(films[i][10])||[]
const subtitle=i=>i<=0?'Vietsub':films[i][11]
// Titles with English subtitles live on their own page. Multi-language ones also have Vietnamese, so they stay in both.
const englishOnly=i=>subtitle(i)==='Engsub'
const ep=i=>films[i][8]
function stopYT(){clearInterval(timer);yt?.destroy?.();yt=null}
function choose(i){
 stopYT()
 play(i)
}
function picker(i){
 return '<h3>Chọn tập</h3><div class="episodes">'+episodes(i).map(n=>'<button '+(i===n?'class="selected" ':'')+'onclick="choose('+n+')">'+ep(n)+'</button>').join('')+'</div>'
}
function detailActions(i,pending=false){
 const label=pending?'Đang tải...':times[i]?.t?'Xem tiếp':'Xem ngay'
 return '<div class="detail-actions"><button id="detailPlay" type="button" '+(pending?'disabled':'onclick="play('+i+')"')+'><span aria-hidden="true">▶</span><span>'+label+'</span></button>'+favorite(i)+'</div>'
}
function info(i){
 const [id,name,y,m,g,,desc]=films[i]
 return `<div class="meta">${y} · ${m?m+" phút":episodes(i).length+" tập có sẵn"} · ${g} <b>${subtitle(i)}</b></div>${detailActions(i)}<p>${desc}</p>`
}
function saveFilm(i){
 saved=saved.includes(i)?saved.filter(n=>n!==i):[i,...saved]
 localStorage[window.accountPrefix+'saved']=JSON.stringify(saved)
 if(modal.open&&i<0){$('#favorite').outerHTML=favorite(i);$('#favorite').focus({preventScroll:true})}
 else if(modal.open)details(i)
 if(![1,4,7].includes(page))render()
}
function partLabel(i){
 const m=labels.get(i)
 if(m?.unresolved)return m.family?'Chưa rõ mùa':'Chưa rõ mã phim'
 return m?.family&&m.part?(m.family.startsWith('tv:')?'Mùa ':'Phần ')+m.part:''
}
function displayGenres(i){
 if(i<0)return labels.get(i)?.genres||[]
 return []
}
function format(i){return films[i][4]}
function favorite(i){
 const on=saved.includes(i),label=on?'Bỏ khỏi danh sách':'Thêm vào danh sách'
 return '<button id="favorite" type="button" aria-pressed="'+on+'" aria-label="'+label+'" title="'+label+'" onclick="saveFilm('+i+')">'+(on?'✓':'+')+'</button>'
}
const metadataById=new Map(),waiting=new Set(),inFlight=new Set()
let filling=false
function applyMeta(i,m){
 if(!m||!films[i]||!Object.keys(m).length)return
 metadataById.set(i,m)
 const film=films[i],label=labels.get(i)
 if(m.name)film[1]=escapeText(m.name)
 if(m.description)film[6]=escapeText(m.description)
 if(m.genres?.length)label.genres=m.genres.map(escapeText)
 if(m.image)film[0]=m.image
 if(m.poster)posters.set(i,m.poster)
 if(m.imdb&&m.tmdb)label.ratingKey=(m.tmdb.startsWith('tv/')?'series/':'movie/')+m.imdb
 for(const card of document.querySelectorAll('[data-movie="'+i+'"]')){
  const image=card.querySelector('img')
  if(image)image.src=card.closest('.wide-shelf,.resume-shelf')?thumb(i):posters.get(i)||thumb(i)
  const title=card.querySelector('strong')
  if(title)title.innerHTML=film[1]
  const tags=card.querySelector('.result-genres')
  if(tags)tags.innerHTML=displayGenres(i).join(' · ')
  const score=card.querySelector('.result-score')
  if(score&&scores(i)){score.textContent=scores(i);score.classList.add('rated')}
 }
 if(current===i&&$('#synopsis')){
  if(m.description){$('#synopsis').textContent=m.description;updateSummary()}
  if(m.image)box.querySelector('img').src=m.image
  if(m.name)box.querySelector('h2').textContent=m.name
  if(m.genres?.length)box.querySelector('.tags').innerHTML=displayGenres(i).map(g=>'<span>'+g+'</span>').join('')
  $('#scores').textContent=scores(i)
 }
 if(features.has(i)){
  const f=features.get(i)
  if(m.description)f.description=m.description
  if(m.genres?.length)f.genre=m.genres.join(' · ')
  if(!page&&highlights[hero]===i&&$('.hero')&&!$('.hero').contains(document.activeElement)){
   $('.hero').outerHTML=banner(i,highlights)
   requestMeta(i)
  }
 }
}
function scores(i){
 const m=metadataById.get(i)
 return [m?.rating?'★ '+m.rating+' IMDb':'',m?.rt?'Rotten Tomatoes '+m.rt:''].filter(Boolean).join(' · ')
}
async function hydrate(){
 if(filling)return
 filling=true
 try{
  while(waiting.size){
   const ids=[...waiting].slice(0,6)
   for(const i of ids){waiting.delete(i);inFlight.add(i)}
   try{
    const {rows}=await fetchLibrary({metadata:ids.map(i=>-i)})
    for(const r of rows)applyMeta(-r.id,r.meta)
   }catch{}finally{for(const i of ids)inFlight.delete(i)}
  }
 }finally{filling=false}
}
function requestMeta(i){
 const label=labels.get(i)
 if(!label?.pending||inFlight.has(i))return
 label.pending=false
 waiting.add(i)
 setTimeout(hydrate,60)
}
const visibleCards=window.IntersectionObserver&&new IntersectionObserver(entries=>{
 for(const e of entries)if(e.isIntersecting){
  visibleCards.unobserve(e.target)
  requestMeta(Number(e.target.dataset.movie))
 }
},{rootMargin:'80px'})
function observeCards(){
 visibleCards?.disconnect()
 for(const el of main.querySelectorAll('[data-movie]'))if(labels.get(Number(el.dataset.movie))?.pending)visibleCards?.observe(el)
}
const ratingCache=new Map()
// Request metadata only for the visible hero or an intentional preview.
function filmMeta(i,key=labels.get(i)?.ratingKey){
 if(!key)return Promise.resolve(null)
 if(!ratingCache.has(key)){
  const request=fetch('https://v3-cinemeta.strem.io/meta/'+key+'.json',{signal:AbortSignal.timeout(6500),referrerPolicy:'no-referrer'})
   .then(r=>r.ok?r.json():null).then(result=>{
    const m=result?.meta
    if(!m||m.type+'/'+m.id!==key)return null
    const rating=Number(m.imdbRating)
    return {rating:rating>0&&rating<=10?rating.toFixed(1):null,description:String(m.description||'').slice(0,220)}
   }).catch(()=>{ratingCache.delete(key);return null})
  if(ratingCache.size>=200)ratingCache.delete(ratingCache.keys().next().value)
  ratingCache.set(key,request)
 }
 return ratingCache.get(key)
}
let preview,previewTimer
function hidePreview(){
 clearTimeout(previewTimer)
 preview?.remove()
 preview=null
}
function previewCard(card){
 if(!card.isConnected||modal.open)return
 const i=Number(card.dataset.movie),rect=card.getBoundingClientRect()
 const panel=document.createElement('div')
 panel.className='film-preview'
 const width=Math.min(innerWidth-24,Math.max(260,rect.width*1.08))
 panel.style.width=width+'px'
 panel.style.left=Math.max(12,Math.min(innerWidth-width-12,rect.left+(rect.width-width)/2))+'px'
 panel.innerHTML='<img alt=""><div><button class="quick">▶ Xem ngay</button><button class="pin"></button><button class="more" aria-label="Thông tin phim">ⓘ</button></div><strong></strong><small></small><p></p>'
 const el=s=>panel.querySelector(s)
 el('img').src=thumb(i)
 el('strong').innerHTML=title(i)
 const facts=[films[i][2],format(i),partLabel(i)].filter(Boolean).join(' · ')
 el('small').innerHTML=facts
 el('p').innerHTML=films[i][6]||displayGenres(i).join(' · ')
 const pin=el('.pin')
 const on=saved.includes(i)
 pin.textContent=on?'✓':'+'
 pin.setAttribute('aria-label',on?'Bỏ khỏi danh sách':'Thêm vào danh sách')
 pin.onclick=()=>{hidePreview();saveFilm(i)}
 el('.quick').onclick=()=>{hidePreview();if(i<0){current=i;movieDetails(i,true)}else play(i)}
 el('.more').onclick=el('img').onclick=()=>{hidePreview();details(i)}
 panel.onpointerleave=hidePreview
 panel.onkeydown=e=>{if(e.key==='Escape'){hidePreview();card.focus()}}
 panel.onfocusout=e=>{if(!panel.contains(e.relatedTarget))hidePreview()}
 preview=panel
 document.body.append(panel)
 const h=panel.offsetHeight
 panel.style.top=Math.max(8,Math.min(innerHeight-h-8,rect.top+(rect.height-h)/2))+'px'
 Promise.resolve(scores(i)?metadataById.get(i):filmMeta(i)).then(m=>{
  if(!panel.isConnected||!m)return
  const score=scores(i)||(m.rating?'★ '+m.rating+' IMDb':'')
  if(score)el('small').textContent+=' · '+score
  if(m.description&&!films[i][6])el('p').textContent=m.description
 })
}
main.addEventListener('pointerover',e=>{
 const card=e.target.closest('.card[data-movie]')
 if(!card||card.contains(e.relatedTarget)||e.pointerType!=='mouse'||!matchMedia('(hover:hover)').matches)return
 hidePreview()
 previewTimer=setTimeout(()=>{if(!drag&&card.matches(':hover'))previewCard(card)},380)
})
main.addEventListener('pointerout',e=>{
 const card=e.target.closest('.card')
 if(card&&!card.contains(e.relatedTarget))clearTimeout(previewTimer)
})
main.addEventListener('keydown',e=>{
 const card=e.target.closest('.card[data-movie]')
 if(card&&e.key==='ArrowUp'&&e.altKey){
  e.preventDefault();hidePreview();previewCard(card);preview?.querySelector('button').focus()
 }
})
addEventListener('resize',hidePreview)
addEventListener('scroll',()=>{if(preview)hidePreview()},{capture:true,passive:true})
document.addEventListener('keydown',e=>{if(e.key==='Escape')hidePreview()})
let ratingObserver
function watchRatings(){
 ratingObserver?.disconnect()
 if(!window.IntersectionObserver||!document.querySelector('.search-list'))return
 ratingObserver=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting||!target.isConnected)continue
   ratingObserver.unobserve(target)
   const key=target.dataset.rating
   filmMeta(null,key).then(meta=>{
    const value=meta?.rating
    if(!target.isConnected||target.classList.contains('rated'))return
    if(value){target.classList.add('rated');target.textContent='★ '+value+' IMDb'}
    else target.textContent='Chưa có điểm'
   })
  }
 },{rootMargin:'120px'})
 document.querySelectorAll('[data-rating]:not(.rated)').forEach(el=>ratingObserver.observe(el))
}
function searchList(ids){
 return '<ul class="search-list">'+ids.map(i=>{
  const m=labels.get(i)||{},name=title(i),year=films[i][2]
  const original=m.original&&m.original!==name?'<span class="result-original">'+m.original+'</span>':''
  const progress=i<0?m.progress:films[i][3]?films[i][3]+' phút':episodes(i).length+' tập có sẵn'
  const facts=[format(i),year,m.country].filter(Boolean).join(' · ')
  const summary=[partLabel(i),progress,m.duration,unconfirmed.has(i)?'Xem tại Nguồn C ↗':subtitle(i)].filter(Boolean).join(' · ')
  const rating=m.ratingKey?' data-rating="'+m.ratingKey+'"':''
  const tags=displayGenres(i).join(' · ')
  return '<li><button class="result-row" data-movie="'+i+'" onclick="details('+i+')">'+
   '<img loading="lazy" decoding="async" alt="" src="'+(posters.get(i)||thumb(i))+'">'+
   '<span class="result-copy"><strong>'+name+'</strong>'+original+
   '<span class="result-facts">'+facts+'</span><span class="result-genres">'+tags+'</span>'+
   '<span class="result-progress">'+summary+'</span></span>'+
   '<span class="result-score'+(scores(i)?' rated':'')+'"'+rating+'>'+(scores(i)|| (rating?'IMDb …':'Chưa có điểm'))+'</span>'+
   '<span class="result-arrow" aria-hidden="true">›</span></button></li>'
 }).join('')+'</ul>'
}
function cards(ids,grid=false,variant=''){
 if(grid&&(page===4||([1,5].includes(page)&&query.trim())))return searchList(ids)
 return `<div class="${grid?'grid':'rail'}">${ids.map(i=>{
 const [id,name,,m]=films[i],t=times[i]
 const meta=labels.get(i)
 const progress=String(meta?.progress||'').match(/^(?:Tập\s*\d+(?:\/\d+)?|Full(?: HD)?|HD|4K)\s*$/i)?.[0]
 const season=meta?.part?partLabel(i):''
 const badge=page===3?'':grid?[season,progress].filter(Boolean).join(' · '):season
 const genres=displayGenres(i).slice(0,2).join(' · ')||(i>=9?films[i][9]:'')
 const resume=variant==='resume-shelf'||(grid&&page===3)
 const point=resume&&i<0&&t?.name?savedPosition(positionKey(i,t.name)):null
 const elapsed=point?.time??t?.t,duration=point?.duration??t?.d
 const percent=resume&&duration>0&&elapsed>0?Math.min(100,elapsed/duration*100):0
 const episodeLabel=t?.name&&/^\d+$/.test(t.name)?'Tập '+t.name:t?.name
 const position=i<0?[episodeLabel?(watched(i)?'Đã xem ':'')+escapeText(episodeLabel):'Mở lại tập',point?.time&&!percent?clockLabel(point.time):''].filter(Boolean).join(' · '):[i>=9?'Tập '+ep(i):'',Math.floor((t?.t||0)/60)+' phút'].filter(Boolean).join(' · ')
 const viewed=grid&&page===3&&t?.date?' · '+new Date(t.date).toLocaleDateString('vi-VN'):''
 const caption=resume?[partLabel(i),position].filter(Boolean).join(' · ')+(percent&&duration>elapsed?' · Còn '+Math.ceil((duration-elapsed)/60)+' phút':'')+viewed:[films[i][2],format(i)].filter(Boolean).join(' · ')
 return `<button class="card" data-movie="${i}" aria-keyshortcuts="Alt+ArrowUp" onclick="${resume?(i<0?`current=${i};movieDetails(${i},true)`:`play(${i})`):`details(${i})`}"><span class="art"><img loading="lazy" src="${resume||variant==='wide-shelf'?thumb(i):posters.get(i)||thumb(i)}" alt="">${'<em>'+subtitle(i)+'</em>'}${badge?'<span class="collection-tag">'+badge+'</span>':''}${percent?'<span class="watch-progress" role="progressbar" aria-label="Đã xem" aria-valuenow="'+Math.round(percent)+'"><i style="width:'+percent+'%"></i></span>':''}</span><strong>${title(i)}</strong><span class="caption">${caption}</span><span class="genreline">${genres}</span></button>`
 }).join('')}</div>`
}
const shelfFilters={
 'Phim Hàn Quốc':{country:'Hàn Quốc'},'Phim Nhật Bản':{country:'Nhật Bản'},
 'Anime Vietsub':{kind:'Anime'},'Cartoon · Hoạt hình quốc tế':{kind:'Cartoon'}
}
function row(title,ids,variant=''){
 const params=shelfFilters[title]
 const more=params?'<a class="browse-shelf" href="#/kham-pha?'+new URLSearchParams(params.kind?{loai:params.kind}:{'quoc-gia':params.country})+'" aria-label="Xem tất cả '+title+'">Xem tất cả ›</a>':''

 return ids.length?`<section class="${variant}"><div class="rowhead"><h2>${title}</h2>${more}</div>${cards(ids,false,variant)}</section>`:''
}
// Native scrolling handles touch on rows. Mouse dragging also works on desktop.
let drag=null
main.addEventListener('dragstart',e=>{if(e.target.closest('.hero,.rail'))e.preventDefault()})
main.addEventListener('pointerdown',e=>{
 if(page||e.pointerType==='touch'||e.button!==0)return
 const rail=e.target.closest('.rail')
 if(!rail&&(!e.target.closest('.hero')||e.target.closest('button,a')))return
 drag={x:e.clientX,y:e.clientY,left:rail?.scrollLeft,rail,id:e.pointerId}
 heroTouch=drag
})
main.addEventListener('pointermove',e=>{
 if(!drag||e.pointerId!==drag.id)return
 const dx=e.clientX-drag.x
 if(!drag.moved){
  if(Math.abs(dx)<8||Math.abs(dx)<Math.abs(e.clientY-drag.y))return
  drag.moved=true
  main.setPointerCapture(e.pointerId)
  hidePreview()
  drag.rail?.classList.add('dragging')
 }
 if(drag.rail)drag.rail.scrollLeft=drag.left-dx
})
function endDrag(e){
 if(!drag||drag.id!==e.pointerId)return
 const start=drag
 drag=null;heroTouch=null
 start.rail?.classList.remove('dragging')
 if(e.type==='pointerup'&&start.moved&&!start.rail)swipeBanner(start,e)
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(type,endDrag)
function swipeBanner(start,t){
 const dx=t.clientX-start.x,dy=t.clientY-start.y
 if(Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.5)return
 const n=Math.min(5,highlights.length)
 if(n>1)featureAt((hero+(dx<0?1:-1)+n)%n,true)
}
function warmHero(){
 if(highlights.length)requestMeta(highlights[hero%highlights.length])
 const ids=highlights.slice(0,5)
 if(ids.length<2)return
 if(navigator.connection?.saveData)return
 for(const direction of [-1,1]){
  const img=new Image()
  img.fetchPriority='low'
  const next=ids[(hero+direction+ids.length)%ids.length]
  img.src=thumb(next)
 }
}
let heroTimer,heroTouch=null
function startHeroTimer(){
 clearInterval(heroTimer)
 if(page||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 heroTimer=setInterval(()=>{
  const el=$('.hero')
  if(page||!el||modal.open||document.hidden||heroTouch||el.matches(':focus-within')||matchMedia('(hover:hover)').matches&&el.matches(':hover')||el.getBoundingClientRect().bottom<=0)return
  const picks=highlights.slice(0,5)
  if(picks.length>1)featureAt((hero+1)%picks.length,true)
 },5000)
}
main.addEventListener('touchstart',e=>{
 if(!e.target.closest('.hero')||e.target.closest('button')||e.touches.length!==1)return
 const t=e.touches[0];heroTouch={x:t.clientX,y:t.clientY}
},{passive:true})
main.addEventListener('touchend',e=>{
 const start=heroTouch;heroTouch=null
 if(!start||!e.changedTouches.length||page)return
 swipeBanner(start,e.changedTouches[0])
},{passive:true})
main.addEventListener('touchcancel',()=>{heroTouch=null},{passive:true})

let catalogPending=true,refreshCatalog
const wideNav=matchMedia('(min-width:851px)')
wideNav.addEventListener('change',updateNavigation)
function updateNavigation(){
 if(page===4)$('#search').setAttribute('aria-current','page')
 else $('#search').removeAttribute('aria-current')
 document.querySelectorAll('nav button').forEach(b=>{
  const kind=b.dataset.kind
  const target=Number(b.dataset.page)
  const mobile=!!b.closest('.mobile-nav')
  const separate=mobile?filter==='Anime':wideNav.matches&&['Phim bộ','Phim lẻ'].includes(filter)
  const active=page===4?mobile&&target===1&&!kind:target===page&&(page!==1||(kind?separate&&filter===kind:!separate))
  b.classList.toggle('active',active)
  if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')
  b.onclick=()=>go(target,kind)
 })
}
function render(){
 hidePreview()
 ratingObserver?.disconnect()
 refreshCatalog=null
 clearInterval(heroTimer)
 clearTimeout(searchTimer)
 searchRequest?.abort()
 stremioRequest?.abort()
 updateNavigation()
 if(page===7)return renderStremio()
 if(page===6){
  if(!main.querySelector('.about')){
   main.replaceChildren($('#aboutTemplate').content.cloneNode(true))
   $('#aboutTitle').focus({preventScroll:true})
   scrollTo(0,0)
  }
  return
 }

 if(page){
 const browsing=page===1||page===4
 const heading=['','Khám phá','Danh sách của tôi','Lịch sử xem','Tìm phim','Engsub'][page]
 main.innerHTML='<div class="page"><h2>'+heading+'</h2>'+(page===4?librarySwitch():'')+(browsing?filterBar():sortControl()+(page===5?'<input type="search" placeholder="Tên phim">':''))+'<div id="results"></div></div>'
 if(page===1&&['Anime','Cartoon'].includes(filter))$('.page h2').textContent=filter==='Anime'?'Anime':'Hoạt hình ngoài Nhật'
 if(page===4)wireLibrarySwitch()
 $('#sort').onchange=e=>{sortMode=e.target.value;fill()}
 const pills=$('.kind-row .filters')
 if(pills){
  const current=pills.querySelector('[aria-pressed=true]')
  if(current&&current.offsetLeft+current.offsetWidth>pills.clientWidth)
   pills.scrollLeft=current.offsetLeft-(pills.clientWidth-current.offsetWidth)/2
  for(const b of pills.querySelectorAll('button'))b.onclick=()=>{
   filter=b.dataset.filter
   render()
   $('.filters [aria-pressed=true]')?.focus({preventScroll:true})
  }
 }
 const fill=(late=false)=>{
 if(browsing){
  const count=Object.values(facets).filter(Boolean).length+Number(filter!=='Tất cả')+Number(!!query.trim())
  $('#clearFilters').hidden=!count
  $('#clearFilters').textContent='Đang lọc ('+count+') ×'
  if(!late)$('#total').textContent=''
 }
 syncAddress()
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d')
 const ids=sorted((page===2?saved:page===3?historyIds():[...shows].filter(i=>{
 const type=format(i)
 const matchesKind=filter==='Tất cả'||filter===type||filter==='Hoạt hình'&&type==='Anime'
 return (!facets.year||String(films[i][2])===facets.year)&&(!facets.genre||displayGenres(i).includes(facets.genre))&&!facets.country&&matchesKind&&(page===4||!englishOnly(i))&&norm(query).split(/\s+/).every(w=>norm([title(i),type,films[i][4],films[i][9],films[i][2],subtitle(i)].join(' ')).includes(w))
 })).filter(i=>films[i]))
 if(page===5){
  const sections=[['Anime Engsub',shows.filter(i=>films[i][4]==='Anime'&&subtitle(i)==='Engsub')],
   ['Phim bộ Engsub',shows.filter(i=>films[i][4]==='Phim bộ'&&subtitle(i)==='Engsub')],
   ['Phim bộ có cả Vietsub và Engsub',shows.filter(i=>subtitle(i)==='Đa phụ đề')]]
   .map(([name,list])=>[name,list.filter(i=>norm(query).split(/\s+/).every(w=>norm([title(i),films[i][9],films[i][2],...displayGenres(i)].join(' ')).includes(w)))])
   .filter(([,list])=>list.length)
  $('#results').innerHTML=sections.map(([name,list])=>'<div class="group"><h2>'+name+'</h2>'+cards(sorted(list),true)+'</div>').join('')||(catalogPending?'<p>Đang tải phim…</p>':'<p>Không tìm thấy phim phù hợp.</p>')
  return
 }
 if(page===4||page===1){
  if(late===true){
   const extra=$('#extra'),pager=$('#pager')
   extra.innerHTML=ids.length?cards(ids,true):''
   if((!extra.hidden&&!$('#matches').childElementCount&&!pager.querySelector('button')&&pager.getAttribute('aria-busy')!=='true'))
    pager.textContent=ids.length?'':'Không tìm thấy phim phù hợp.'
   showResults()
   return
  }
  ratingObserver?.disconnect()
  searchRequest?.abort()
  clearTimeout(searchTimer)
  $('#results').innerHTML='<div id="matches"></div><div id="extra" hidden>'+(ids.length?cards(ids,true):'')+'</div><div id="pager" aria-live="polite"></div>'
   $('#pager').textContent='Đang tìm phim…'
   searchTimer=setTimeout(()=>browse(0),query.trim()?240:0)
  return
 }
 if(page===3&&historyError&&!$('.history-error'))$('#results').insertAdjacentHTML('beforebegin','<p role="status" class="history-error">Chưa đồng bộ được lịch sử. Đang dùng dữ liệu trên thiết bị.</p>')
 const empty=page===2?'Bạn chưa lưu phim nào.':'Bạn chưa xem phim nào.'
 $('#results').innerHTML=ids.length?cards(ids,true):'<div class="no-results"><strong>'+empty+'</strong><button onclick="go(1)">Khám phá phim</button></div>'
 if(page===3)for(const card of document.querySelectorAll('#results .card')){
  const holder=document.createElement('div'),remove=document.createElement('button')
  holder.className='history-entry'
  remove.textContent='×'
  remove.className='remove-history'
  remove.setAttribute('aria-label','Xóa khỏi lịch sử · '+card.querySelector('strong').textContent)
  remove.onclick=()=>removeHistory(Number(card.dataset.movie),remove)
  card.before(holder)
  holder.append(card,remove)
 }
 }
 if([1,4,5].includes(page)){refreshCatalog=()=>fill(true);if(page!==5)mountFacets(fill);const input=$('input');input.value=query;input.oninput=()=>{if(!query.trim()&&input.value.trim()&&$('#sort'))$('#sort').value=sortMode='relevance';query=input.value;fill()};if(page===4&&!modal.open&&!matchMedia('(min-width:701px) and (pointer:coarse)').matches)input.focus()}
 fill();return
 }
 const picks=highlights.slice(0,5)
 const selected=picks[hero%picks.length]
 const watched=historyIds().filter(i=>!completed(i)).slice(0,20)
 const savedIds=saved.filter(i=>films[i]).slice(0,20)
 const related=watched.length?homeIds.filter(i=>!watched.includes(i)&&displayGenres(i).some(g=>displayGenres(watched[0]).includes(g))):[]
 const excluded=new Set([...watched,...savedIds,...highlights,...hotIds,...related])
 const list=g=>homeIds.filter(i=>films[i][4]===g&&!excluded.has(i))
 const positions=new Map([...main.querySelectorAll('section')].map(s=>[s.querySelector('h2')?.textContent,s.querySelector('.rail')?.scrollLeft]))
 main.innerHTML=(picks.length?banner(selected,picks):spotlightPlaceholder())+
 row('Tiếp tục xem',watched,'resume-shelf')+
 row('Thịnh hành tuần này',hotIds,'trending-shelf')+
 row('Tuyển chọn của KPhim',highlights.filter(i=>i!==selected&&!watched.includes(i)&&!hotIds.includes(i)))+
 row('Danh sách của tôi',savedIds)+
 row(watched.length?'Vì bạn đã xem '+title(watched[0]):'',related)+
 row('Phim Hàn Quốc',koreaIds,'wide-shelf')+
 row('Phim Nhật Bản',japanIds)+
 row('Anime Vietsub',[...animeIds,...(spotlightPending&&!homeIds.length?[]:shows).filter(i=>films[i][4]==='Anime'&&films[i][11]==='Vietsub')])+
 row('Cartoon · Hoạt hình quốc tế',cartoonIds)+
 row('Phim bộ mới cập nhật',list('Phim bộ'))+
 row('Phim lẻ Vietsub',list('Phim lẻ'))+
 row('TV Shows',list('TV Shows'))+
 row('Phim bộ trên YouTube',spotlightPending&&!homeIds.length?[]:shows.filter(i=>films[i][4]==='Phim bộ'&&films[i][11]!=='Engsub'))
 observeCards()
 for(const section of main.querySelectorAll('section')){
  const left=positions.get(section.querySelector('h2')?.textContent)
  if(left)section.querySelector('.rail').scrollTo({left,behavior:'instant'})
 }
 warmHero()
 startHeroTimer()
}
function go(n,kind='Tất cả'){filter=kind;clearFacets();page=n;sortMode=defaultSort();query='';syncAddress(true,null);render();scrollTo(0,0)}
$('#logo').onclick=()=>go(0);$('#search').onclick=()=>go(4)
function details(i,preferred,note){
 current=i; if(i<0)return movieDetails(i,false,undefined,preferred,note)
 markOpen(i)
 const [id,name]=films[i]
 box.innerHTML=`<img loading="lazy" src="${thumb(i)}" alt=""><div><h2>${name}</h2>${info(i)}${picker(i)}</div>`
 modal.showModal()
}
// The player stores time 0 with a duration only when an episode has ended.
function nearEnd(point){
 return point?.duration>0&&(point.time===0||point.duration-point.time<=Math.min(60,point.duration*.05))
}
function watched(i){
 const t=times[i]
 if(i>0)return finished(t)
 return !!t?.name&&nearEnd(savedPosition(positionKey(i,t.name)))
}
// Films may list another version after "Full", such as a dubbed one. Only numbered entries are next episodes.
const numbered=item=>!!item?.url&&/\d/.test(item.name)
const completed=i=>watched(i)&&(i>0||times[i].last===true||format(i)==='Phim lẻ')
function finished(row){return !!row?.d&&row.t>row.d-5}
function remember(i,t,d){
 if(!Number.isFinite(d)||!d||!t)return
 if(t<=2||yt?.getPlayerState?.()!==1)return
 times[i]={t,d,date:Date.now()}
 persistHistory()
 pushHistory(i,times[i])
}
function initYT(){
 if(!modal.open||!$('#player')||!window.YT?.Player||yt)return
 const i=current
 yt=new YT.Player('player',{events:{onError(){if($('#status'))$('#status').textContent='Không thể phát tại đây. Hãy thử mở trên YouTube.'},onStateChange(e){if(e.data===0&&i>=9){const next=episodes(i).find(n=>ep(n)===ep(i)+1);if(next)choose(next)}},onReady(e){if(e.target!==yt)return;timer=setInterval(()=>remember(i,yt.getCurrentTime(),yt.getDuration()),2000)}}})
}
window.onYouTubeIframeAPIReady=initYT
// label is already escaped HTML, like every stored title.
function askResume(label,point,proceed){
 const t=point?.time
 if(!Number.isFinite(t)||t<1||t>=86400||(point.duration&&t>=point.duration-1))return false
 box.innerHTML='<div class="resume-choice"><strong></strong><h2>Xem tiếp từ '+clockLabel(t)+'?</h2>'+
  '<div class="player-actions"><button>Xem tiếp</button><button>Xem từ đầu</button></div></div>'
 box.querySelector('strong').innerHTML=label
 const [resume,restart]=box.querySelectorAll('button')
 resume.onclick=()=>proceed(false)
 restart.onclick=()=>proceed(true)
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
 resume.focus()
 return true
}
function play(i,confirmed=false){
 sourceCheck?.abort()
 current=i
 if(!confirmed&&!finished(times[i])&&askResume(films[i][1],{time:times[i]?.t,duration:times[i]?.d},restart=>{
  if(restart){delete times[i];localStorage[window.accountPrefix+'times']=JSON.stringify(times)}
  play(i,true)
 }))return
 markOpen(i,0)
 const page='https://www.youtube.com/watch?v='+films[i][5]
 const [id,name,,,,code]=films[i],start=finished(times[i])?0:Math.floor(times[i]?.t||0)
 box.innerHTML=`<iframe title="${name}" id="player" allow="autoplay; fullscreen" allowfullscreen src="https://www.youtube.com/embed/${code}?enablejsapi=1&autoplay=1${subtitle(i)==='Engsub'?'':'&cc_lang_pref=vi&cc_load_policy=1'}&start=${start}&origin=${encodeURIComponent(location.origin)}"></iframe><div><strong>${name}</strong><p id="status">${films[i][9]+' · '+({Engsub:'Phụ đề tiếng Anh','Đa phụ đề':'Chọn tiếng Việt hoặc tiếng Anh trong mục phụ đề của trình phát'}[subtitle(i)]||'Vietsub theo nhà phát hành')}</p><p><a target="_blank" rel="noopener" href="${page}">Xem trên YouTube ↗</a></p>${picker(i)}</div>`
 modal.showModal()
 if(!$('#ytapi')){const s=document.createElement('script');s.id='ytapi';s.src='https://www.youtube.com/iframe_api';document.head.append(s)}
 initYT()
}
let dismissStart
modal.addEventListener('touchstart',event=>{
 dismissStart=event.touches.length===1&&modal.scrollTop<=0&&event.target.matches('article>img,.film-hero img')?event.touches[0]:null
},{passive:true})
modal.addEventListener('touchend',event=>{
 const start=dismissStart,end=event.changedTouches[0]
 dismissStart=null
 if(start&&end&&end.clientY-start.clientY>88&&Math.abs(end.clientX-start.clientX)<55&&modal.scrollTop<=0)modal.close()
},{passive:true})
$('#close').onclick=()=>modal.close()
// A click on the backdrop closes film details, but never a playing film.
const onBackdrop=e=>{
 const r=modal.getBoundingClientRect()
 return e.target===modal&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)
}
let backdropPress=false
modal.addEventListener('pointerdown',e=>{backdropPress=onBackdrop(e)})
modal.addEventListener('click',e=>{if(backdropPress&&onBackdrop(e)&&!box.querySelector('video,iframe'))modal.close()})
modal.onclose=()=>{
 sourceCheck?.abort()
 detailVersion++;current=null;stopYT();box.replaceChildren()
 // Still set only when the viewer closed the film, not when Back did.
 if(opened){opened=null;if(history.state?.film)history.back();else syncAddress()}
 if(![1,4,7].includes(page))render()
}
addEventListener('popstate',()=>{
 const before=address().replace(/[?&](phim|tap)=[^&]*/g,'')
 readAddress()
 if(address().replace(/[?&](phim|tap)=[^&]*/g,'')!==before){render();scrollTo(0,0)}
 if(opened)openAddress();else if(modal.open)modal.close()
 updateTitle()
})
const accountBox=$('#accountBox'),accountToggle=$('#accountToggle'),accountPanel=$('#accountPanel')
function accountOpen(open){
 accountPanel.hidden=!open
 accountToggle.setAttribute('aria-expanded',String(open))
}
accountToggle.disabled=false
accountToggle.onclick=()=>accountOpen(accountPanel.hidden)
document.addEventListener('click',e=>{
 if(!accountBox.contains(e.target)||accountPanel.contains(e.target)&&e.target.closest('button,a')?.id!=='logout')accountOpen(false)
})
accountBox.addEventListener('focusout',e=>{if(!accountBox.contains(e.relatedTarget))accountOpen(false)})
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!accountPanel.hidden){accountOpen(false);accountToggle.focus()}
})
$('#logout').onclick=async()=>{
 const r=await fetch('/api/login',{method:'DELETE'}).catch(()=>null)
 if(r?.ok)location.replace('/login.html')
 else $('#logout').textContent='Chưa đăng xuất được · Thử lại'
}
addEventListener('pageshow',e=>{if(e.persisted)location.reload()})

readAddress()
render()
updateTitle()
function escapeText(s){
 return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}
async function library(){
 try{
  const response=await fetch('/api/catalog')
  if(response.status===401)return signIn()
  if(!response.ok)throw Error()
  for(const row of await response.json()){
   if(!Number.isSafeInteger(row.id)||row.id<10||!/^[\w-]{11}$/.test(row.code))continue
   const [name,num]=row.title.split(' · Tập ')
   if(!Number(num))continue
   const label=escapeText(name),channel=escapeText(row.channel),lang=['Engsub','Đa phụ đề'].includes(row.lang)?row.lang:'Vietsub'
  // The same title can exist with Vietnamese and English subtitles; keep their episodes apart.
  const key=JSON.stringify([lang,label,channel])
   films[row.id]=['yt',escapeText(row.title),new Date(row.published).getFullYear(),0,escapeText(row.genre),row.code,channel+' · Các tập được phát bằng YouTube. Một số tập có thể bị giới hạn theo khu vực.',label,Number(num),channel,key,lang]
   if(!groups.has(key))groups.set(key,[])
   const list=groups.get(key)
   if(!list.some(i=>ep(i)===Number(num)))list.push(row.id)
   remote.push(row.id)
  }
  shows=[...groups.values()].map(list=>list.sort((a,b)=>ep(a)-ep(b))[0])

 }catch{
  const note=document.createElement('p')
  note.textContent='Chưa tải được kho phim bộ. Tải lại trang để thử lại.'
  $('footer').prepend(note)
 }finally{
  catalogPending=false
  if(refreshCatalog)refreshCatalog()
  else if(!modal.open)render()
 }
}
const libraryReady=library()
function signIn(){location.replace('/login.html'+location.hash)}
function registerMovies(rows){
 const ids=[]
 for(const {id,data:d,pending,meta,providers,playable,genres,family,label,part,unresolved} of rows){
  if(!Number.isSafeInteger(id)||id<=0)continue
  const img=/^https:\/\/(?:(?:team\.)?vsmov\.com|node-img-akm-cache\.onflixcdn\.com|phimimg\.com|(?:img|phim)\.nguonc\.com)\/[\w./%-]+$/i.test(d.image)?d.image:'/fallback.svg'
  const clean=v=>escapeText(String(v||''))
  const poster=typeof d.poster==='string'&&/^https:\/\/(?:(?:team\.)?vsmov\.com|node-img-akm-cache\.onflixcdn\.com|phimimg\.com|(?:img|phim)\.nguonc\.com)\/[\w./%-]+$/i.test(d.poster)?d.poster:img
 posters.set(-id,poster)
 const tags=(genres||String(d.genre||'').split(' · ')).filter(Boolean).map(clean)
  const prev=labels.get(-id)
 const media=d.media==='tv'?'series':d.media==='movie'?'movie':d.kind==='Phim bộ'?'series':d.kind==='Phim lẻ'?'movie':''
 const ratingKey=media&&/^tt[0-9]{5,12}$/.test(d.imdb)?media+'/'+d.imdb:prev?.ratingKey
 labels.set(-id,{pending:!!pending,providers:providers?.map(k=>({kk:"PhimAPI",nc:"Nguồn C",vod:"VodPhim",vs:"VSMOV"}[k])).filter(Boolean).join(" / ")||prev?.providers,genres:tags,family,unresolved,label:clean(label),part:Number(part),ratingKey,
  country:clean(d.country),original:clean(d.original),progress:clean(d.progress),duration:clean(d.duration)||prev?.duration})
  if(!films[-id])movies.push(-id)
  if(playable===false)unconfirmed.add(-id);else if(playable)unconfirmed.delete(-id)
  films[-id]=[img,clean(d.name),clean(d.year),clean(d.progress||'HD'),clean(d.kind),'',clean(d.description),'',0,clean([d.country,d.original].filter(Boolean).join(' · '))]
  applyMeta(-id,metadataById.get(-id)||meta)
  ids.push(-id)
 }
 return ids
}
async function fetchLibrary(params,signal){
 const r=await fetch('/api/library?'+new URLSearchParams(params),{signal})
 if(r.status===401)signIn()
 if(!r.ok)throw Error()
 return r.json()
}
async function browse(offset){
 const request=new AbortController()
 searchRequest=request
 const pager=$('#pager')
 if(!pager)return
 const shown=$('#matches').querySelectorAll('[data-movie]').length,follow=offset>0&&pager.contains(document.activeElement)
 pager.innerHTML='<span>Đang tải phim…</span><div class="loading-cards" aria-hidden="true">'+ '<i></i>'.repeat(6)+'</div>';pager.setAttribute('aria-busy','true')
 try{
  const result=await fetchLibrary({page:offset,kind:filter,q:query,sort:sortMode,...facets},request.signal)
  if(!pager.isConnected||request.signal.aborted)return
  pager.setAttribute('aria-busy','false')
  const ids=registerMovies(result.rows.filter(r=>r.playable!==false||query.trim()))
  if(result.fuzzy)$('#matches').insertAdjacentHTML('beforeend','<p>Gợi ý gần đúng</p>')
  // YouTube titles go after the last page, so results never jump while loading.
  $('#extra').hidden=!!result.more
  if(ids.length)$('#matches').insertAdjacentHTML('beforeend',cards(ids,true))
  if(follow&&document.activeElement===document.body)$('#matches').querySelectorAll('[data-movie]')[shown]?.focus({preventScroll:true})
  observeCards()
  watchRatings()
  pager.textContent=(!ids.length&&!offset&&!$("#extra").childElementCount)?catalogPending?"Đang tải phim…":'Không có phim phù hợp. Thử đổi từ khóa hoặc xóa bộ lọc.':''
  showResults(result.total??ids.length)
  if(result.more){
   pager.innerHTML='<button>Tải thêm phim</button>'
   pager.firstChild.onclick=()=>browse(offset+1)
  }
 }catch{
  if(!request.signal.aborted){
   $('#extra').hidden=false
   pager.setAttribute('aria-busy','false');pager.innerHTML='<button>Chưa tải được phim · Thử lại</button>'
   pager.firstChild.onclick=()=>browse(offset)
  }
 }
}
async function loadSpotlight(){
 if(!spotlightPending){spotlightPending=true;if(!page&&!modal.open)render()}
 try{
  const {rows,trackingEnabled}=await fetchLibrary({spotlight:1})
  popularityEnabled=trackingEnabled===true
  const trending=registerMovies(rows.filter(r=>r.trend>0).sort((a,b)=>a.trend-b.trend))
  const picks=chooseSpotlight(rows)
  features.clear()
  for(const r of picks)features.set(-r.id,{...r.data,reason:r.reason})
  const ids=registerMovies(picks)
  hotIds.splice(0,hotIds.length,...trending)
  highlights.splice(0,highlights.length,...ids);hero=0
 }catch{console.warn('Spotlight unavailable')}
 finally{spotlightPending=false;if(!page&&!modal.open)render()}
}
function spotlightPlaceholder(){
 return '<div class="hero hero-placeholder" aria-busy="'+spotlightPending+'"><div class="copy"><small>KPHIM</small><h1>'+ (spotlightPending?'Đang tải phim nổi bật':'Chưa tải được phim nổi bật')+'</h1>'+ (spotlightPending?'':'<div class="actions"><button onclick="loadSpotlight()">Thử lại</button></div>')+'</div></div>'
}
async function loadMovies(){
 const shelves={'Anime':animeIds,'Cartoon':cartoonIds,'Hàn Quốc':koreaIds,'Nhật Bản':japanIds}
 const tasks=[loadSpotlight(),fetchLibrary({home:1}).then(({rows})=>{
  for(const row of rows){
   if(row.playable===false)continue
   const ids=shelves[row.shelf]||homeIds
   ids.push(...registerMovies([row]))
  }
  if(!page&&!modal.open)render()
 })]
 await historyReady
 const persisted=[...new Set([...saved,...Object.keys(times).map(Number)])].filter(i=>i<0).map(i=>-i)
 if(persisted.some(id=>id<1000000))tasks.push(fetch('/api/movies').then(r=>r.json()).then(registerMovies))
 const more=persisted.filter(id=>id>=1000000)
 for(let i=0;i<more.length;i+=100)tasks.push(fetchLibrary({ids:more.slice(i,i+100)}).then(r=>registerMovies(r.rows)))
 await Promise.allSettled(tasks)
 if((persisted.length||page===3||Object.keys(times).length)&&!modal.open&&![1,4,5,7].includes(page))render()
 if(modal.open&&current<0&&$('#related'))$('#related').innerHTML=relatedTitles(current)
}
document.addEventListener('error',e=>{
 if(e.target instanceof HTMLImageElement&&!e.target.src.endsWith('/fallback.svg'))e.target.src='/fallback.svg'
},true)
const GROUP=50
function episodeButtons(i,active=-1,group){
 const all=sources.get(i).items
 const indices=episodeIndices(i)
 const items=indices.map(n=>all[n]),name=n=>escapeText(String(items[n].name))
 const original=active
 active=indices.indexOf(active)
 const long=items.length>60
 const button=n=>{
  const point=savedPosition(positionKey(i,items[n].name))
  const percent=point?.duration>0?Math.min(100,100*point.time/point.duration):0
  return '<button class="'+(n===active?'selected':'')+'"'+(n===active?' aria-current="true"':'')+' onclick="showEpisode('+i+','+indices[n]+')">'+name(n)+(percent>0?'<i style="width:'+percent+'%"></i>':'')+'</button>'
 }
 if(!long)return '<div class="episodes">'+items.map((_,n)=>button(n)).join('')+'</div>'
 group??=Math.floor(Math.max(0,active>=0?active:Math.min(times[i]?.episode||0,items.length-1))/GROUP)
 const start=group*GROUP,short=n=>name(n).replace(/^Tập\s*/i,'')
 const ranges=Array.from({length:Math.ceil(items.length/GROUP)},(_,g)=>'<option value="'+g+'"'+(g===group?' selected':'')+'>Tập '+short(g*GROUP)+' – '+short(Math.min(items.length,(g+1)*GROUP)-1)+'</option>').join('')
 return '<div class="episode-list"><form class="episode-tools" onsubmit="jumpEpisode(event,'+i+')"><select aria-label="Nhóm tập" onchange="showEpisodes(this,'+i+','+original+')">'+ranges+'</select><input name="number" type="number" min="1" inputmode="numeric" aria-label="Số tập" placeholder="Số tập" required><button>Đến tập</button><span role="alert"></span></form><div class="episodes">'+items.slice(start,start+GROUP).map((_,n)=>button(start+n)).join('')+'</div></div>'
}
function showEpisodes(select,i,active){
 const host=select.closest('.episode-list')
 host.outerHTML=episodeButtons(i,active,Number(select.value))
 $('.episode-tools select').focus({preventScroll:true})
}
function jumpEpisode(event,i){
 event.preventDefault()
 const wanted=Number(event.target.number.value)
 // Names can cover several episodes, such as "Tập 01-06".
 const n=episodeIndices(i).find(index=>{
  const e=sources.get(i).items[index]
  const [,from,to]=String(e.name).match(/(\d+)(?:\s*-\s*(\d+))?/)||[]
  return from&&wanted>=Number(from)&&wanted<=Number(to||from)
 })
 if(n===undefined)event.target.querySelector('span').textContent='Chưa có tập '+wanted+'.'
 else showEpisode(i,n)
}
function serverName(name){return name?.replace(/^PhimAPI \d+$/,'PhimAPI')}
function optionsFor(data,item){
 return orderedSources(item.options?.length?item.options:[{provider:data.provider,url:item.url}])
}
function hasSource(data,item,name){
 return item.url&&(!name||optionsFor(data,item).some(o=>serverName(o.provider)===name))
}
function episodeIndices(i){
 const data=sources.get(i),name=$('#sourceTabs')?.dataset.source
 return data.items.flatMap((item,n)=>hasSource(data,item,name)?[n]:[])
}
async function loadParts(i){
 const key=labels.get(i)?.family
 if(!key)return [i]
 if(!families.has(key)){
  const {rows}=await fetchLibrary({familyOf:-i})
  if(!rows.length)throw Error()
  families.set(key,registerMovies(rows))
 }
 return [...new Set([...families.get(key),i])].sort((a,b)=>(labels.get(a).part||Infinity)-(labels.get(b).part||Infinity))
}
function showParts(i,ids,preferred,note){
 const host=$('#parts'),tabs=$('#sourceTabs'),data=sources.get(i)
 const coverage=new Map()
 for(const id of ids){
  const loaded=sources.get(id)
  const names=loaded?loaded.items.flatMap(item=>optionsFor(loaded,item).map(o=>serverName(o.provider))):labels.get(id).providers?.split(' / ')||[]
  for(const name of new Set(names.filter(Boolean))){
   if(!coverage.has(name))coverage.set(name,[])
   coverage.get(name).push(id)
  }
 }
 const known=parts=>parts.filter(id=>labels.get(id).part>0).length
 const count=name=>data.items.filter(item=>hasSource(data,item,name)).length
 const priority=['PhimAPI','VSMOV','VodPhim','Nguồn C']
 const rank=name=>priority.includes(name)?priority.indexOf(name):99
 const names=[...coverage.keys()].sort((a,b)=>known(coverage.get(b))-known(coverage.get(a))||count(b)-count(a)||rank(a)-rank(b))
 const available=names.filter(name=>coverage.get(name).includes(i))
 const active=available.includes(preferred)?preferred:available[0]
 if(preferred&&preferred!==active)note=preferred+' chưa có tập phát được ở phần này. Đã chọn '+active+'.'
 tabs.dataset.source=active||''
 const parts=coverage.get(active)||ids
 const tv=labels.get(i)?.family?.startsWith('tv:')
 host.replaceChildren()
 tabs.replaceChildren()
 for(const name of names){
  const list=coverage.get(name),total=known(list)
  const b=document.createElement('button')
  b.textContent=name+(ids.length>1?' ('+(total?total+' phần':'chưa rõ mùa')+')':'')
  b.setAttribute('aria-pressed',String(name===active))
  b.onclick=()=>{
   if(name===active)return
   if(list.includes(i)){
    showParts(i,ids,name,'')
    return
   }
   const part=labels.get(i).part
   const distance=id=>labels.get(id).part&&part?Math.abs(labels.get(id).part-part):Infinity
   const nearest=list.reduce((a,b)=>distance(b)<distance(a)?b:a)
   details(nearest,name,name+' không có '+(partLabel(i)||'phần này')+'. Đang hiển thị '+(partLabel(nearest)||'bản hiện có')+'. Chọn '+active+' để xem '+(partLabel(i)||'phần trước')+'.')
  }
  tabs.append(b)
  if(name===active)tabs.scrollLeft=Math.max(0,b.offsetLeft-tabs.offsetLeft-12)
 }
 if(ids.length>1||labels.get(i)?.unresolved){
  const select=document.createElement('select')
  select.className='switcher'
  select.setAttribute('aria-label',tv?'Chọn mùa':'Chọn phần')
  for(const n of parts){
   const m=labels.get(n)
   const label=m.part?partLabel(n):['Chưa rõ mùa',films[n][3]].filter(Boolean).join(' · ')
   select.add(new Option(label,String(n),false,n===i))
  }
  select.onchange=()=>details(Number(select.value),active)
  host.append(select)
 }
 const last=times[i],index=last?.name?data.items.findIndex(item=>String(item.name)===last.name):last?.episode
 const indices=episodeIndices(i)
 const resume=indices.includes(index),done=resume&&watched(i)
 const following=done?indices.slice(indices.indexOf(index)+1).find(k=>numbered(data.items[k])):undefined
 const n=following??(resume?index:indices[0])
 if(last&&!resume&&index>=0)note=note||'Nguồn này thiếu '+data.items[index]?.name+'. Chọn nguồn khác để xem tiếp.'
 $('#sourceNote').textContent=note||''
 $('#choices').innerHTML=data.items.length>1||last?episodeButtons(i,index):''
 if(indices.length&&indices.length<=30&&data.items.length>1)episodeArt(i,{...data,items:indices.map(k=>data.items[k])},detailVersion)
 if(n===undefined)return setDetailPlay('Chưa có nguồn')
 const label=(done&&following===undefined?'Xem lại':resume?'Xem tiếp':'Xem ngay')+(data.items.length>1?' · '+data.items[n].name:'')
 setDetailPlay(label,()=>showEpisode(i,n))
}
// TVmaze is matched by exact IMDb ID only, never by title.
const showCache=new Map()
async function showInfo(i,imdb){
 if(!/^tt\d+$/.test(imdb||'')||format(i)==='Phim lẻ')return
 try{
  if(!showCache.has(imdb)){
   const r=await fetch('https://api.tvmaze.com/lookup/shows?imdb='+imdb,{signal:AbortSignal.timeout(6000)})
   showCache.set(imdb,r.ok?await r.json():null)
  }
  const show=showCache.get(imdb),host=$('#show-info')
  if(!show||current!==i||!host)return
  const status={Running:'Đang phát hành',Ended:'Đã kết thúc','To Be Determined':'Chưa rõ mùa tiếp','In Development':'Đang sản xuất'}[show.status]
  const parts=[Number(show.rating?.average)?'★ '+show.rating.average+'/10':'',status,(show.network||show.webChannel)?.name].filter(Boolean)
  if(!parts.length)return
  host.textContent=parts.join(' · ')+' · '
  const link=document.createElement('a')
  link.textContent='TVmaze ↗';link.target='_blank';link.rel='noopener'
  link.href='https://www.tvmaze.com/shows/'+Number(show.id)
  host.append(link);host.hidden=false
 }catch{}
}
function relatedTitles(i){
 const genres=displayGenres(i),family=labels.get(i)?.family
 const seen=new Set(family?[family]:[])
 const list=movies.filter(j=>j!==i&&!unconfirmed.has(j))
  .map(j=>[j,displayGenres(j).filter(g=>genres.includes(g)).length])
  .filter(([,score])=>score)
  .sort(([a,x],[b,y])=>y-x||Number(format(b)===format(i))-Number(format(a)===format(i)))
  .map(([j])=>j).filter(j=>{
   const key=labels.get(j)?.family||j
   if(seen.has(key))return false
   seen.add(key);return true
  })
 return row('Có thể bạn thích',list.slice(0,8),'related')
}
function setDetailPlay(label,action){
 const button=$('#detailPlay')
 if(!button)return
 button.lastElementChild.textContent=label
 button.disabled=!action
 button.onclick=action||null
}
const episodeCache=new Map()
async function episodeArt(i,data,version){
 const grid=$('#choices .episodes')
 const season=Number(data.season)
 if(!/^tt\d+$/.test(data.imdb)||!Number.isInteger(season)||season<1||data.media!=='tv'||labels.get(i)?.unresolved)return
 try{
  const show=showCache.get(data.imdb)||await fetch('https://api.tvmaze.com/lookup/shows?imdb='+data.imdb,{signal:AbortSignal.timeout(5000)}).then(r=>r.json())
  if(show?.externals?.imdb!==data.imdb||!Number.isInteger(show.id)||version!==detailVersion)return
  if(!episodeCache.has(show.id)){
   const r=await fetch('https://api.tvmaze.com/shows/'+show.id+'/episodes',{signal:AbortSignal.timeout(6000)})
   if(!r.ok)return
   const episodes=await r.json()
   if(!Array.isArray(episodes))return
   if(episodeCache.size>=8)episodeCache.delete(episodeCache.keys().next().value)
   episodeCache.set(show.id,episodes)
  }
  if(!grid?.isConnected||version!==detailVersion||current!==i)return
  const episodes=episodeCache.get(show.id).filter(e=>e.season===season)
  const matches=data.items.map(item=>{
   const num=String(item.name).trim().match(/^(?:tập\s*|ep\s*)?0*([1-9]\d*)$/i)
   return num&&episodes.find(e=>e.number===Number(num[1]))
  })
  if(!matches.every(e=>e&&/^https:\/\/static\.tvmaze\.com\//.test(e.image?.medium)))return
  grid.classList.add('episode-art')
  matches.forEach((e,k)=>{
   const img=document.createElement('img')
   img.loading='lazy';img.alt='';img.src=e.image.medium
   grid.children[k].prepend(img)
   if(Number.isInteger(e.runtime)&&e.runtime>0)grid.children[k].append(' · '+e.runtime+' phút')
  })
  const credit=document.createElement('a')
  credit.href='https://www.tvmaze.com/shows/'+show.id
  credit.textContent='Ảnh tập từ TVmaze';credit.className='episode-credit'
  grid.after(credit)
 }catch{ /* Numbered episodes remain usable without artwork. */ }
}
function updateSummary(){
 const text=$('#synopsis'),more=$('#moreStory')
 if(!text||!more)return
 more.hidden=!text.classList.contains('expanded')&&text.scrollHeight<=text.clientHeight+1
}
function toggleStory(){
 const open=$('#synopsis').classList.toggle('expanded')
 $('#moreStory').textContent=open?'Thu gọn':'Xem thêm'
 $('#moreStory').setAttribute('aria-expanded',String(open))
}
window.addEventListener('resize',updateSummary)
function showEpisode(i,n){
 const source=$('#sourceTabs')?.dataset.source||$('.providers select')?.selectedOptions[0]?.textContent
 const item=sources.get(i).items[n]
 const k=source?optionsFor(sources.get(i),item).findIndex(o=>o.provider===source||serverName(o.provider)===source):-1
 if($('#sourceNote')&&source&&k<0){$('#sourceNote').textContent='Nguồn này chưa có tập đã chọn. Hãy chọn nguồn khác.';return}
 stream(i,n,k<0?undefined:k,new Set(),false,true)
}
async function movieDetails(i,startNow=false,tap,preferred,note){
 sourceCheck?.abort()
 markOpen(i,startNow?tap??times[i]?.episode??0:null)
 const version=++detailVersion
 const [img,name,year,progress,type,,desc,,,tags]=films[i]
 box.innerHTML=`<div class="film-info">
 <div class="film-hero"><img src="${img}" alt=""><div class="film-copy"><h2>${name}</h2>
 <div class="meta">${[year,type,progress].filter(Boolean).join(' • ')}<b>Vietsub</b></div>${detailActions(i,true)}</div></div>
 <div class="film-body"><div class="tags">${displayGenres(i).map(g=>'<span>'+g+'</span>').join('')}</div>
 <div class="film-meta"><span>${tags}</span><span id="filmSpecs"></span><span id="scores">${scores(i)}</span><span id="show-info" hidden></span></div>
 <p id="synopsis">${desc}</p><button hidden id="moreStory" aria-expanded="false" onclick="toggleStory()">Xem thêm</button>
 <div id="sourceTabs" role="group" aria-label="Nguồn phát"></div>
 <div class="season-line"><h3>${type==='Phim lẻ'?'Thông tin phát':'Danh sách tập'}</h3><div id="parts"></div></div>
 <div id="sourceNote" role="status"></div><div id="choices">Đang tải danh sách tập…</div><div id="related">${relatedTitles(i)}</div></div></div>`
 const like=document.createElement('button')
 like.className='like-film'
 const key=window.accountPrefix+'like:'+i
 const paint=on=>{like.textContent=on?'♥':'♡';like.setAttribute('aria-pressed',String(on));like.title=on?'Bỏ thích':'Thích';like.setAttribute('aria-label',like.title)}
 paint(localStorage.getItem(key)==='1')
 like.onclick=()=>{const on=like.getAttribute('aria-pressed')!=='true';if(on)localStorage.setItem(key,'1');else localStorage.removeItem(key);paint(on)}
 $('#detailPlay').parentNode.append(like)
 requestAnimationFrame(updateSummary)
 modal.showModal()
 modal.scrollTop=0
 keepFocus('h2')
 requestMeta(i)
 const parts=startNow?null:loadParts(i).catch(()=>null)
 try{
  if(!sources.has(i)){
   const r=await fetch('/api/movies?id='+(-i))
   if(!r.ok)throw Error()
   const data=await r.json()
   if(!data.items?.length){
   if(version===detailVersion&&current===i&&$('#choices')){
    setDetailPlay('Chưa có nguồn')
    if(!films[i][6])$('#synopsis').textContent=data.description||''
    const outside=/^https:\/\/phim\.nguonc\.com\/phim\/[^\s"'<>]+$/.test(data.link)?data.link:''
    if(outside)setDetailPlay('Xem tại Nguồn C ↗',()=>window.open(outside,'_blank','noopener'))
    const reason=({offline:'Chưa kết nối được Nguồn C.',missing:'Chưa có tập Vietsub đầy đủ với liên kết hợp lệ.',embed:'Nguồn C không cho phát phim này trên KPhim, và chưa có bản trùng khớp ở nguồn khác. Bạn có thể xem trên trang của họ, nơi có thể có quảng cáo.'})[data.reason]||'Chưa tìm thấy tập Vietsub phát được.'
    $('#choices').innerHTML='<p>'+reason+'</p><button onclick="details('+i+')">Kiểm tra lại</button>'
   }
   return
  }
  unconfirmed.delete(i)
   sources.set(i,data)
  }
  if(version!==detailVersion||current!==i||!modal.open||!$('#choices'))return
  if(!startNow&&!metadataById.get(i)?.tmdb)showInfo(i,sources.get(i).imdb)
  if(startNow){stream(i,tap);return}
  const data=sources.get(i)
  if(!$('#synopsis').textContent)$('#synopsis').textContent=data.description||''
  $('#filmSpecs').textContent=[data.quality,data.duration||labels.get(i)?.duration].filter(Boolean).join(' • ')
  updateSummary()
  const ids=await parts
  if(version!==detailVersion||current!==i||!modal.open||!$('#choices'))return
  showParts(i,ids||[i],preferred,note)
  if(!ids)$('#parts').innerHTML='<button onclick="details('+i+')">Thử tải lại các phần</button>'
 }catch{if(version===detailVersion&&current===i&&$('#choices')){setDetailPlay('Thử lại',()=>details(i));$('#choices').innerHTML='Nguồn Vietsub tạm thời chưa có tập phát được. <button onclick="details('+i+')">Thử lại</button>'}}
}
// Count only the first player opening (iframe playback cannot be verified) of a catalog title in a browser/day.
function recordPlayerOpen(i){
 if(!popularityEnabled||i>=0||!Number.isSafeInteger(-i))return
 try{
  const day=new Date(Date.now()+7*3600000).toISOString().slice(0,10)
  const key='kphim:view-starts'
  const state=JSON.parse(localStorage.getItem(key)||'{}')
  const ids=state.day===day&&Array.isArray(state.ids)?state.ids:[]
  if(ids.includes(-i)||ids.length>=500)return
  localStorage.setItem(key,JSON.stringify({day,ids:[...ids,-i]}))
  fetch('/api/popularity',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:-i}),keepalive:true}).catch(()=>{})
 }catch{}
}

// The iframe may already be playing. The hint never switches sources by itself.
function playbackHint(signal,notice,change,retry){
 let pending,tip
 function clear(){
  clearTimeout(pending)
  tip?.remove()
 }
 function wait(){
  clear()
  if(signal.aborted)return
  pending=setTimeout(()=>{
   if(!modal.open||!notice.isConnected||signal.aborted)return
   tip=document.createElement('div')
   tip.className='stream-hint'
   tip.setAttribute('role','status')
   tip.innerHTML='<span>Phim chưa chạy sau 20 giây?</span><button></button><button aria-label="Đóng gợi ý">×</button>'
   const [action,close]=tip.querySelectorAll('button')
   action.textContent=change?'Đổi nguồn':'Tải lại'
   action.onclick=change||retry
   close.onclick=clear
   notice.closest('.source-line').before(tip)
   if(!change)tip.querySelector('span').textContent='Chưa phát được? Tập này chỉ có một nguồn.'
  },20000)
 }
 signal.addEventListener('abort',clear,{once:true})
 return {wait,clear}
}
let sourceCheck
function orderedSources(options){
 const primary=options.find(o=>o.provider==='PhimAPI'&&o.hls)
  ||options.find(o=>/^PhimAPI(?: \d+)?$/.test(o.provider)&&o.hls)
  ||options.find(o=>/^PhimAPI(?: \d+)?$/.test(o.provider))
 const rank=o=>o===primary?0:o.provider==='VSMOV'?1:o.provider==='VodPhim'?2:3
 return [...options].sort((a,b)=>rank(a)-rank(b))
}
function stream(i,requested,choice,failed=new Set(),confirmed=false,ask=false){
 sourceCheck?.abort()
 let n=requested??times[i]?.episode??0
 const items=sources.get(i).items
 const last=times[i]
 if(requested===undefined&&last?.name&&String(items[n]?.name)!==last.name)
  n=items.findIndex(item=>String(item.name)===last.name)
 if(requested===undefined&&watched(i)&&numbered(items[n+1]))n++
 if(!items[n]?.url){
  markOpen(i)
  $('#choices').innerHTML='<p role="alert">Tập này không còn khả dụng. Hãy chọn tập khác.</p>'+episodeButtons(i)
  return
 }
 const item=items[n]
 const options=orderedSources(item.options||[{provider:sources.get(i).provider,url:item.url}])
 const selected=options[choice]||options[0]
 if((ask||choice===undefined)&&!confirmed&&(selected.hls||canStartAt(selected))){
  const key=positionKey(i,item.name)
  if(askResume(films[i][1]+' · '+escapeText(String(item.name)),savedPosition(key),restart=>{
   if(restart)savePosition(key,{time:0})
   stream(i,n,choice,failed,true)
  }))return
 }
 const switcher=options.length>1?'<label class="providers">Nguồn<select aria-label="Nguồn phát">'+
  options.map((o,k)=>'<option value="'+k+'"'+(o===selected?' selected':'')+'>'+escapeText(o.provider)+'</option>').join('')+'</select></label>':''
 markOpen(i,n)
 const step=(to,label)=>items[to]?`<button onclick="showEpisode(${i},${to})">${label}</button>`:''
 box.innerHTML=`<iframe sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="Trình phát Vietsub"></iframe><div><strong>${films[i][1]} · ${escapeText(String(item.name))}</strong><div class="source-line"><p>Đang phát · ${escapeText(selected.provider)} · ${escapeText(String(item.name))}</p>${switcher}</div><div class="player-actions">${step(n-1,'‹ Tập trước')}${step(n+1,'Tập sau ›')}<button onclick="details(${i})">Thông tin phim</button></div>${items.length>1?episodeButtons(i,n):''}</div>`
 const frame=$('article iframe')
 const selector=box.querySelector('.providers select')
 if(selector)selector.onchange=()=>stream(i,n,Number(selector.value))
 const notice=document.createElement('p')
 notice.setAttribute('role','status')
 frame.nextElementSibling.querySelector('p').after(notice)
 if(failed.size)notice.textContent='Đã chuyển sang '+selected.provider+' cho cùng tập.'
 const controller=sourceCheck=new AbortController()
 function fail(){
  if(controller.signal.aborted||!frame.isConnected||!modal.open||current!==i||failed.has(selected.url))return
  failed.add(selected.url)
  const next=options.findIndex(o=>!failed.has(o.url))
  if(next!==-1)return stream(i,n,next,failed)
  hint.clear()
  notice.textContent='Không còn nguồn khác cho tập này. Hãy thử lại sau.'
 }
 // A silent cross-origin player may be playing normally. Never time out an embed.
 frame.onerror=fail
 const alternative=options.findIndex(o=>o.url!==selected.url&&!failed.has(o.url))
 const hint=playbackHint(controller.signal,notice,alternative<0?null:()=>stream(i,n,alternative,failed),()=>stream(i,n,options.indexOf(selected)))
 if(canStartAt(selected)){
  const recovery=document.createElement('div')
  recovery.className='player-actions vod-recovery'
  recovery.innerHTML='<span>Kẹt ở bước kết nối?</span><button>Tải lại VodPhim</button>'
  recovery.querySelector('button').onclick=()=>stream(i,n,options.indexOf(selected),new Set([...failed].filter(url=>url!==selected.url)))
  if(options.some(o=>o.url!==selected.url&&!failed.has(o.url))){
   const skip=document.createElement('button')
   skip.textContent='Thử nguồn kế tiếp'
   const vs=options.findIndex(o=>o.provider==='VSMOV'&&!failed.has(o.url))
   if(vs>=0){
    const origin=new URL(selected.url).origin
    window.addEventListener('message',event=>{
     if(event.origin!==origin||event.source!==frame.contentWindow||event.data?.channel!=='kphim-vod-stalled-1')return
     if(!modal.open||!frame.isConnected||current!==i||document.hidden)return
     failed.add(selected.url)
     stream(i,n,vs,failed)
    },{signal:controller.signal})
   }
   skip.onclick=fail
   recovery.append(skip)
  }
  notice.after(recovery)
 }
 mountPlayback({id:i,data:sources.get(i),item,selected,frame,hint,signal:controller.signal,
  onDirectError:options.some(o=>o.url!==selected.url&&!failed.has(o.url))?fail:null,onEmbed(src){
  frame.src=src
  hint.wait()
  if(options.length<2)return
  const params=new URLSearchParams({id:-i,check:1,episode:item.name,provider:selected.provider})
  fetch('/api/movies?'+params,{signal:controller.signal})
   .then(r=>r.ok?r.json():null)
   .then(data=>{if(data?.state==='failed')fail()})
   .catch(()=>{})
 }})
 recordPlayerOpen(i)
 modal.scrollTop=0
 keepFocus('strong')
 times[i]={episode:n,provider:selected.provider,name:String(item.name),date:Date.now(),last:!items.slice(n+1).some(numbered)}
 persistHistory()
 pushHistory(i,times[i])
}
loadMovies().catch(()=>console.warn('Movie catalog unavailable'))
async function openAddress(){
 const target=opened,{i,tap}=target
 if(i>=9)await libraryReady
 else if(i<0&&!films[i])try{registerMovies(i<=-1000000?(await fetchLibrary({ids:-i})).rows:await (await fetch('/api/movies')).json())}catch{}
 if(opened!==target)return
 if(!films[i]){opened=null;syncAddress();return}
 current=i;stopYT()
 if(i<0)movieDetails(i,tap!=null,tap??undefined)
 else if(tap!=null)play(i)
 else details(i)
}
if(opened)openAddress()
function featureAt(n,automatic=false){
 const picks=highlights.slice(0,5)
 if(!picks[n]||!$('.hero'))return
 hero=n
 $('.hero').outerHTML=banner(picks[n],picks)
 warmHero()
 if(!automatic)$('.dots .on')?.focus({preventScroll:true})
 startHeroTimer()
}
function banner(i,picks){
 const [,name,y,m,g,,blurb]=films[i]
 const d=features.get(i)
 const synopsis=films[i][6]||escapeText(d?.description||'')||blurb
 const playAction=i<0?'current='+i+';movieDetails('+i+',true)':'play('+i+')'
 const genres=metadataById.get(i)?.genres?.length?displayGenres(i).slice(0,2).join(' · '):d?.genre?escapeText(d.genre.split(' · ').slice(0,2).join(' · ')):g
 const length=d?escapeText(String(d.duration||m)):m+' phút'
 const featured=picks.slice(0,5)
 const bannerLabel=d?.reason==='weekly'?'XEM NHIỀU TRONG TUẦN':d?.reason==='trending'?'THỊNH HÀNH TUẦN NÀY':d?.reason==='recent'?'CẬP NHẬT GẦN ĐÂY':'PHIM NỔI BẬT'
 return `<div class="hero" style="--art:url('${thumb(i)}')">
 <div class="copy"><small><span>K</span> ${bannerLabel}</small>
 <h1>${name}</h1>
 <div class="meta"><b>${i>0?'YouTube':'Vietsub'}</b>${y}<i></i>${length}<i></i>${genres}</div>
 <p>${synopsis}</p>
 <div class="actions">
 <button onclick="${playAction}"><svg width="20" height="21" viewBox="0 0 18 20"><path fill="currentColor" d="M2 1L17 10 2 19Z"/></svg>${times[i]?'Xem tiếp':'Xem ngay'}</button>
 <button onclick="details(${i})"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="9"/><path d="M11 10v6m0-10v2"/></svg>Thông tin</button>
 <button class="save" aria-pressed="${saved.includes(i)}" aria-label="${saved.includes(i)?'Bỏ khỏi danh sách':'Thêm vào danh sách'}" onclick="saveFilm(${i})"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${saved.includes(i)?'M4 12l6 6L21 6':'M4 12h16M12 4v16'}"/></svg></button></div></div>
 <div class="dots">${featured.map((f,n)=>`<button class="${i===f?'on':''}" aria-pressed="${i===f}" aria-label="${films[f][1]}" onclick="featureAt(${n})"></button>`).join('')}</div></div>`
}
addEventListener('scroll',()=>document.querySelector('header').classList.toggle('solid',scrollY>45),{passive:true})
