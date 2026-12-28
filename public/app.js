const films=[
['sintel','Sintel',2010,15,'Phiêu lưu','eRsGyueVLvQ','Để tìm lại chú rồng nhỏ Scales, Sintel băng qua những miền đất hoang vu. Dấu vết cuối cùng đưa cô đến một hang động giữa núi tuyết.'],
['spring','Spring',2019,8,'Kỳ ảo','WhWc3b3KhnY','Một cô bé chăn cừu cùng chú chó của mình đánh thức những linh hồn cổ xưa để mùa xuân trở lại.'],
['charge','Charge',2022,4,'Viễn tưởng','UXqq0ZvbOnk','Trong thành phố cạn kiệt năng lượng, một người cha đột nhập vào nhà máy pin được canh giữ nghiêm ngặt.'],
['agent-327','Agent 327',2017,4,'Hành động','mN0zPOpADL4','Một nhiệm vụ bí mật dẫn đặc vụ 327 tới tiệm cắt tóc đầy bất ngờ ở Amsterdam.'],
['big-buck-bunny','Big Buck Bunny',2008,10,'Hài hước','aqz-KE-bpKQ','Chú thỏ hiền lành quyết dạy cho ba kẻ chuyên bắt nạt trong khu rừng một bài học.'],
['sprite-fright','Sprite Fright',2021,11,'Kinh dị','_cMxraX_5RE','Một chuyến cắm trại trở nên kinh hoàng khi nhóm bạn trẻ chạm trán những sinh vật bé nhỏ trong rừng.'],
['tears-of-steel','Tears of Steel',2012,12,'Viễn tưởng','R6MlUcmOul8','Tại Amsterdam trong tương lai, một nhóm người tái hiện quá khứ để ngăn đội quân robot.'],
['caminandes-3','Caminandes 3',2016,3,'Hài hước','SkVqJ1SGeL0','Giữa mùa đông Patagonia, Koro và một chú chim cánh cụt cùng tranh giành quả mọng cuối cùng.'],
['cosmos-laundromat','Cosmos Laundromat',2015,12,'Kỳ ảo','Y-rmzh0PI3c','Trên hòn đảo vắng, chú cừu Franck nhận được lời đề nghị kỳ lạ từ một người khách bí ẩn.']
]
const $=s=>document.querySelector(s), main=$('main'),modal=$('dialog'),box=$('article')
let saved=JSON.parse(localStorage.saved||'[]'),times=JSON.parse(localStorage.times||'{}'),page=0,hero=0,query='',current=0,yt,timer
const all=films.map((_,i)=>i),historyIds=()=>[...movies,...remote,...all].filter(i=>(i<0?times[i]:times[i]?.t>2)).sort((a,b)=>times[b].date-times[a].date)

let filter='Tất cả',remote=[],shows=[],groups=new Map()
const labels=new Map(),families=new Map()
let detailVersion=0
let popularityEnabled=false
const highlights=[],features=new Map(),posters=new Map(),movies=[],sources=new Map(),homeIds=[],unconfirmed=new Set()
let searchTimer,searchRequest
const facets={genre:'',country:'',year:''}
let options
function facetControls(){
 return '<div class="facetbar">'+[['genre','Thể loại'],['country','Quốc gia'],['year','Năm phát hành']].map(([id,label])=>'<select aria-label="'+label+'" id="'+id+'"><option value="">'+label+'</option></select>').join('')+'<button id="clearFilters">Xóa bộ lọc</button></div>'
}
async function mountFacets(fill){
 const container=$('.facetbar')
 $('#clearFilters').onclick=()=>{query='';filter='Tất cả';facets.genre=facets.country=facets.year='';render()}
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

const thumb=i=>i<0?films[i][0]:i<9?'/'+films[i][0]+'.webp':'https://i.ytimg.com/vi/'+films[i][5]+'/hqdefault.jpg'
const title=i=>films[i][7]||films[i][1]
const episodes=i=>groups.get(title(i))||[]
const ep=i=>films[i][8]
function choose(i){
 if(yt){clearInterval(timer);yt.destroy();yt=null}
 play(i)
}
function picker(i){
 if(i<9)return ''
 return '<h3>Chọn tập</h3><div class="episodes">'+episodes(i).map(n=>'<button '+(i===n?'class="selected" ':'')+'onclick="choose('+n+')">'+ep(n)+'</button>').join('')+'</div>'
}
function info(i){
 const [id,name,y,m,g,,desc]=films[i]
 return `<div class="meta">${y} · ${m?m+" phút":episodes(i).length+" tập có sẵn"} · ${g} <b>${i>0&&i<9?'YouTube':'Vietsub'}</b></div><p>${desc}</p><div class="actions"><button onclick="play(${i})"><svg width="18" height="20" viewBox="0 0 18 20"><path fill="currentColor" d="M1 1L17 10 1 19Z"/></svg>${times[i]?.t?'Xem tiếp':'Xem ngay'}</button><button onclick="saveFilm(${i})"><span style="font-size:24px">${saved.includes(i)?'✓':'＋'}</span>Danh sách của tôi</button></div>`
}
function saveFilm(i){
 saved=saved.includes(i)?saved.filter(n=>n!==i):[i,...saved]
 localStorage.saved=JSON.stringify(saved)
 if(modal.open&&i<0){$('#favorite').outerHTML=favorite(i);$('#favorite').focus({preventScroll:true})}
 else if(modal.open)details(i)
 if(![1,4].includes(page))render()
}
function partLabel(i){
 const m=labels.get(i)
 return m?.family?(m.family.startsWith('tv:')?'Mùa ':'Phần ')+m.part:''
}
function displayGenres(i){
 if(i<0)return labels.get(i)?.genres||[]
 return i<9?[films[i][4]]:[]
}
function format(i){return i>=0&&i<9?'Phim ngắn':films[i][4]}
function favorite(i){
 const on=saved.includes(i)
 return '<button id="favorite" aria-pressed="'+on+'" onclick="saveFilm('+i+')">'+(on?'✓ Đã lưu':'+ Danh sách của tôi')+'</button>'
}
function cards(ids,grid=false,variant=''){
 return `<div class="${grid?'grid':'rail'}">${ids.map(i=>{
 const [id,name,,m]=films[i],t=times[i]
 const meta=labels.get(i)
 const individual=page===2||page===3||!!t
 const badge=meta?.family?(individual?partLabel(i):meta.family.startsWith('tv:')?'Nhiều mùa':'Nhiều phần'):''
 const genres=displayGenres(i).slice(0,2).join(' · ')||'Chưa có thể loại'
 const caption=[format(i),films[i][2],individual&&t?.episode!=null&&format(i)!=='Phim lẻ'?'Đã mở':''].filter(Boolean).join(' · ')
 return `<button class="card" onclick="details(${i})"><span class="art"><img loading="lazy" src="${variant==='resume-shelf'?thumb(i):posters.get(i)||thumb(i)}" alt="">${i>0&&i<9?'':'<em>Vietsub</em>'}${badge?'<span class="collection-tag">'+badge+'</span>':''}<b>${i<0?(unconfirmed.has(i)?'Kiểm tra nguồn':films[i][3]):m?m+" phút":page===2||page===3||t?"Tập "+ep(i):episodes(i).length+" tập"}</b>${t?.d?'<i style="width:'+t.t/t.d*100+'%"></i>':''}</span><strong>${title(i)}</strong><span class="caption">${caption}</span><span class="genreline">${genres}</span></button>`
 }).join('')}</div>`
}
function row(title,ids,variant=''){
 return ids.length?`<section class="${variant}"><div class="rowhead"><h2>${title}</h2><div class="arrows"><button aria-label="Trước" onclick="slide(this,-1)">‹</button><button aria-label="Sau" onclick="slide(this,1)">›</button></div></div>${cards(ids,false,variant)}</section>`:''
}
function slide(b,n){
 const r=b.closest('section').lastElementChild
 r.scrollBy({left:n*r.clientWidth*.85,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
}
let heroTimer,heroTouch=null
function startHeroTimer(){
 clearInterval(heroTimer)
 if(page||matchMedia('(prefers-reduced-motion: reduce)').matches)return
 heroTimer=setInterval(()=>{
  const el=$('.hero')
  if(page||!el||modal.open||document.hidden||heroTouch||el.contains(document.activeElement)||(matchMedia('(hover: hover)').matches&&el.matches(':hover')))return
  const picks=(highlights.length?highlights:[0,1,2,3]).slice(0,5)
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
 const t=e.changedTouches[0],dx=t.clientX-start.x,dy=t.clientY-start.y
 if(Math.abs(dx)<45||Math.abs(dx)<Math.abs(dy)*1.5)return
 const n=(highlights.length?highlights:[0,1,2,3]).slice(0,5).length
 if(n>1)featureAt((hero+(dx<0?1:-1)+n)%n,true)
},{passive:true})
main.addEventListener('touchcancel',()=>{heroTouch=null},{passive:true})

function render(){
 clearInterval(heroTimer)
 clearTimeout(searchTimer)
 searchRequest?.abort()
 document.querySelectorAll('nav button').forEach(b=>{
  const kind=b.dataset.kind
  const target=Number(b.dataset.page??[...b.parentNode.children].indexOf(b))
  const mobile=!!b.closest('.mobile-nav')
  const active=(target===page||(mobile&&target===1&&page===4))&&(mobile||page!==1||(kind?filter===kind:!['Phim bộ','Phim lẻ'].includes(filter)))
  b.classList.toggle('active',active)
  if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')
  b.onclick=()=>go(Number(b.dataset.page??[...b.parentNode.children].indexOf(b)),kind)
 })
 if(page){
 main.innerHTML=`<div class="page"><h2>${['','Khám phá','Danh sách của tôi','Lịch sử xem','Tìm phim'][page]}</h2>${(page===4||page===1)?'<input type="search" aria-label="Tên phim hoặc thể loại" placeholder="Tên phim, bộ sưu tập, diễn viên…">':''}${(page===1||page===4)?'<div class="filters">'+["Tất cả","Vietsub","Phim lẻ","Phim bộ","Anime","Hoạt hình","TV Shows","Phim ngắn"].map(f=>'<button class="'+(filter===f?"selected":"")+'">'+f+'</button>').join("")+"</div>"+facetControls():""}<div id="results"></div></div>`
 document.querySelectorAll('.filters button').forEach(b=>b.onclick=()=>{filter=b.textContent;render()})
 const fill=()=>{
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d')
 const ids=(page===2?saved:page===3?historyIds():[...shows,...all].filter(i=>{
 const type=format(i)
 const vi=i<=0||i>=9
 return (!facets.year||String(films[i][2])===facets.year)&&(!facets.genre||displayGenres(i).includes(facets.genre))&&!facets.country&&(filter==='Tất cả'||filter===type||filter==='Vietsub'&&vi)&&norm([title(i),type,films[i][4],films[i][9],films[i][2],vi?'vietsub':''].join(' ')).includes(norm(query))
 })).filter(i=>films[i])
 if(page===4||page===1){
  searchRequest?.abort()
  clearTimeout(searchTimer)
  const localOnly=['Phim ngắn','Anime'].includes(filter)
  $('#results').innerHTML='<div id="matches"></div><div id="extra">'+(ids.length?cards(ids,true):'')+'</div><div id="pager" aria-live="polite"></div>'
  if(localOnly&&!ids.length)$('#pager').textContent='Không tìm thấy phim phù hợp.'; if(!localOnly){
   $('#pager').textContent='Đang tìm phim…'
   searchTimer=setTimeout(()=>browse(0,ids.length),page===4?300:0)
  }
  return
 }
 $('#results').innerHTML=ids.length?cards(ids,true):'<p>'+({2:'Bạn chưa lưu phim nào.',3:'Bạn chưa xem phim nào.'}[page]||'Không tìm thấy phim phù hợp.')+'</p>'
 }
 if(page===4||page===1){mountFacets(fill);const input=$('input');input.value=query;input.oninput=()=>{query=input.value;fill()};if(page===4&&!modal.open)input.focus()}
 fill();return
 }
 const picks=highlights.length?highlights:[0,1,2,3]
 const selected=picks[hero%picks.length]
 const watched=historyIds().slice(0,20)
 const savedIds=saved.filter(i=>films[i]).slice(0,20)
 const related=homeIds.filter(i=>!watched.includes(i)&&displayGenres(i).some(g=>displayGenres(watched[0]).includes(g)))
 const excluded=new Set([...watched,...savedIds,...highlights,...related])
 const list=g=>homeIds.filter(i=>films[i][4]===g&&!excluded.has(i))
 main.innerHTML=banner(selected,picks)+
 row('Tiếp tục xem',watched,'resume-shelf')+
 row('Tuyển chọn của KPhim',highlights.filter(i=>i!==selected&&!watched.includes(i)))+
 row('Danh sách của tôi',savedIds)+
 row('Cùng thể loại bạn đã xem',related)+
 row('Phim bộ mới cập nhật',list('Phim bộ'))+
 row('Phim lẻ Vietsub',list('Phim lẻ'))+
 row('Hoạt hình',list('Hoạt hình'))+
 row('TV Shows',list('TV Shows'))+
 row('Anime Vietsub',shows.filter(i=>films[i][4]==='Anime'))+
 row('Phim bộ trên YouTube',shows.filter(i=>films[i][4]==='Phim bộ'))+
 row('Phim ngắn',all.filter(i=>i!==selected))
 startHeroTimer()
}
function go(n,kind='Tất cả'){filter=kind;facets.genre=facets.country=facets.year='';page=n;query='';render();scrollTo(0,0)}
$('#logo').onclick=()=>go(0);$('#search').onclick=()=>go(4);$('#profile').onclick=()=>go(3)
function details(i){
 current=i; if(i<0)return movieDetails(i)
 const [id,name]=films[i]
 box.innerHTML=`<img loading="lazy" src="${thumb(i)}" alt=""><div><h2>${name}</h2>${info(i)}${picker(i)}${i<9?'<p><a href="https://studio.blender.org/projects/'+id+'/" target="_blank" rel="noopener">Blender Studio ↗</a></p>':""}</div>`
 modal.showModal()
}
function remember(i,t,d){
 if(!Number.isFinite(d)||!d||!t)return
 if(t>d-5)delete times[i]
 else if(t>2)times[i]={t,d,date:Date.now()}
 localStorage.times=JSON.stringify(times)
}
function initYT(){
 if(!modal.open||!$('#player')||!window.YT?.Player||yt)return
 const i=current
 yt=new YT.Player('player',{events:{onError(){if($('#status'))$('#status').textContent='Không thể phát tại đây. Hãy thử mở trên YouTube.'},onStateChange(e){if(e.data===0&&i>=9){const next=episodes(i).find(n=>ep(n)===ep(i)+1);if(next)choose(next)}},onReady(e){if(e.target!==yt)return;timer=setInterval(()=>remember(i,yt.getCurrentTime(),yt.getDuration()),2000)}}})
}
window.onYouTubeIframeAPIReady=initYT
function play(i){
 current=i
 const [id,name,,,,code]=films[i],start=Math.floor(times[i]?.t||0)
 box.innerHTML=(i?`<iframe title="${name}" id="player" allow="autoplay; fullscreen" allowfullscreen src="https://www.youtube.com/embed/${code}?enablejsapi=1&autoplay=1&cc_lang_pref=vi&cc_load_policy=1&start=${start}&origin=${encodeURIComponent(location.origin)}"></iframe>`:`<video controls playsinline autoplay src="https://archive.org/download/Sintel/sintel-2048-stereo.mp4#t=${start}"></video>`)+`<div><strong>${name}</strong><p id="status">${i>=9?films[i][9]+' · Vietsub theo nhà phát hành':i?'Phụ đề tùy theo video trên YouTube.':'Đang tải phụ đề…'}</p>${i?'':'<label class="upload">Chọn phụ đề SRT / VTT<input type="file" accept=".srt,.vtt"></label>'}<p><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${code}">Xem trên YouTube ↗</a></p>${picker(i)}</div>`
 modal.showModal()
 if(i){
 if(!$('#ytapi')){const s=document.createElement('script');s.id='ytapi';s.src='https://www.youtube.com/iframe_api';document.head.append(s)}
 initYT();return
 }
 const v=$('video'),status=$('#status')
 v.ontimeupdate=()=>remember(i,v.currentTime,v.duration)
 v.onerror=()=>status.textContent='Không tải được phim. Hãy thử liên kết YouTube bên dưới.'
 const track=v.addTextTrack('subtitles','Tiếng Việt','vi')
 function subs(raw){
 const seconds=s=>s.replace(',','.').split(':').reduce((a,b)=>60*a+Number(b),0)
 const cues=[]
 for(const part of raw.trim().split(/\r?\n\s*\r?\n/)){
 const m=part.match(/([\d:]+[.,]\d+)\s*-->\s*([\d:]+[.,]\d+).*\r?\n([\s\S]+)/)
 if(m&&seconds(m[2])>seconds(m[1]))cues.push(new VTTCue(seconds(m[1]),seconds(m[2]),m[3]))
 }
 if(!cues.length)throw Error()
 track.mode='showing'
 for(const c of Array.from(track.cues))track.removeCue(c)
 cues.forEach(c=>track.addCue(c))
 if(!v.error)status.textContent='Đã nạp '+cues.length+' đoạn phụ đề. Bật hoặc tắt trong trình phát.'
 }
 let manual=false
 fetch('/vi.srt').then(r=>r.text()).then(s=>{if(!manual)subs(s)}).catch(()=>status.textContent='Không tải được phụ đề.')
 $('.upload input').onchange=async e=>{try{subs(await e.target.files[0].text());manual=true}catch{status.textContent='Không đọc được tệp. Hãy chọn SRT hoặc VTT mã hóa UTF-8.'}}
}
$('#close').onclick=()=>modal.close()
modal.onclose=()=>{detailVersion++;current=null;clearInterval(timer);yt?.destroy?.();yt=null;box.replaceChildren();if(![1,4].includes(page))render()}
render()
function escapeText(s){
 return s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
}
async function library(){
 try{
  const response=await fetch('/api/catalog')
  if(!response.ok)throw Error()
  for(const row of await response.json()){
   if(!Number.isSafeInteger(row.id)||row.id<10||!/^[\w-]{11}$/.test(row.code))continue
   const [name,num]=row.title.split(' · Tập ')
   if(!Number(num))continue
   const key=escapeText(name),channel=escapeText(row.channel)
   films[row.id]=['yt',escapeText(row.title),new Date(row.published).getFullYear(),0,escapeText(row.genre),row.code,channel+' · Các tập được phát bằng YouTube. Một số tập có thể bị giới hạn theo khu vực.',key,Number(num),channel]
   if(!groups.has(key))groups.set(key,[])
   const list=groups.get(key)
   if(!list.some(i=>ep(i)===Number(num)))list.push(row.id)
   remote.push(row.id)
  }
  shows=[...groups.values()].map(list=>list.sort((a,b)=>ep(a)-ep(b))[0])
  if(!modal.open&&(![1,4].includes(page)||!query))render()
 }catch{
  const note=document.createElement('p')
  note.textContent='Chưa tải được kho phim bộ. Tải lại trang để thử lại.'
  $('footer').prepend(note)
 }
}
library()
function registerMovies(rows){
 const ids=[]
 for(const {id,data:d,playable,genres,family,label,part} of rows){
  if(!Number.isSafeInteger(id)||id<=0)continue
  const img=/^https:\/\/(?:phimimg\.com|(?:img|phim)\.nguonc\.com)\/[\w./%-]+$/i.test(d.image)?d.image:'/fallback.svg'
  const clean=v=>escapeText(String(v||''))
  const poster=typeof d.poster==='string'&&/^https:\/\/(?:phimimg\.com|(?:img|phim)\.nguonc\.com)\/[\w./%-]+$/i.test(d.poster)?d.poster:img
 posters.set(-id,poster)
 const tags=(genres||String(d.genre||'').split(' · ')).filter(Boolean).map(clean)
  labels.set(-id,{genres:tags,family,label:clean(label),part:Number(part)})
  if(!films[-id])movies.push(-id)
  if(playable===false)unconfirmed.add(-id)
  films[-id]=[img,clean(d.name),clean(d.year),clean(d.progress||'HD'),clean(d.kind),'',clean(d.description),'',0,clean([d.country,d.original].filter(Boolean).join(' · '))]
  ids.push(-id)
 }
 return ids
}
async function fetchLibrary(params,signal){
 const r=await fetch('/api/library?'+new URLSearchParams(params),{signal})
 if(!r.ok)throw Error()
 return r.json()
}
async function browse(offset,localCount){
 const request=new AbortController()
 searchRequest=request
 const pager=$('#pager')
 if(!pager)return
 pager.textContent='Đang tải phim…';pager.setAttribute('aria-busy','true')
 try{
  const result=await fetchLibrary({page:offset,kind:filter,q:query,...facets},request.signal)
  if(!pager.isConnected||request.signal.aborted)return
  pager.setAttribute('aria-busy','false')
  const ids=registerMovies(result.rows)
  if(ids.length)$('#matches').insertAdjacentHTML('beforeend',cards(ids,true))
  pager.textContent=(!ids.length&&!offset&&!localCount)?'Không có phim phù hợp. Thử đổi từ khóa hoặc xóa bộ lọc.':''
  if(result.more){
   pager.innerHTML='<button>Xem thêm phim</button>'
   pager.firstChild.onclick=()=>browse(offset+1,localCount)
  }
 }catch{
  if(!request.signal.aborted){
   pager.setAttribute('aria-busy','false');pager.innerHTML='<button>Chưa tải được phim · Thử lại</button>'
   pager.firstChild.onclick=()=>browse(offset,localCount)
  }
 }
}
async function loadMovies(){
 const persisted=[...new Set([...saved,...Object.keys(times).map(Number)])].filter(i=>i<0).map(i=>-i)
 const tasks=['Phim lẻ','Phim bộ','Hoạt hình','TV Shows'].map(async kind=>{
  const result=await fetchLibrary({kind})
  homeIds.push(...registerMovies(result.rows).slice(0,20))
 })
 tasks.push(fetchLibrary({spotlight:1}).then(({rows,trackingEnabled})=>{
  popularityEnabled=trackingEnabled===true
  const picks=chooseSpotlight(rows)
  for(const r of picks)features.set(-r.id,{...r.data,reason:r.reason})
  highlights.splice(0,highlights.length,...registerMovies(picks));hero=0
 }))
 if(persisted.some(id=>id<1000000))tasks.push(fetch('/api/movies').then(r=>r.json()).then(registerMovies))
 const more=persisted.filter(id=>id>=1000000)
 for(let i=0;i<more.length;i+=100)tasks.push(fetchLibrary({ids:more.slice(i,i+100)}).then(r=>registerMovies(r.rows)))
 await Promise.allSettled(tasks)
 if(!homeIds.length){
  try{homeIds.push(...registerMovies(await (await fetch('/api/movies')).json()))}catch{}
 }
 if(!modal.open&&![1,4].includes(page))render()
}
document.addEventListener('error',e=>{
 if(e.target instanceof HTMLImageElement&&!e.target.src.endsWith('/fallback.svg'))e.target.src='/fallback.svg'
},true)
function episodeButtons(i,active){
 return '<div class="episodes">'+sources.get(i).items.map((e,n)=>'<button class="'+(n===active?'selected':'')+'" onclick="stream('+i+','+n+')">'+escapeText(String(e.name))+'</button>').join('')+'</div>'
}
async function showParts(i,version){
 const meta=labels.get(i)
 if(!meta?.family)return
 const host=$('#parts')
 host.textContent='Đang tải các phần…'
 try{
  if(!families.has(meta.family)){
   const {rows}=await fetchLibrary({familyOf:-i})
   if(!rows.length)throw Error()
   families.set(meta.family,registerMovies(rows))
  }
  if(version!==detailVersion||current!==i||!host.isConnected)return
  const ids=families.get(meta.family)
  host.innerHTML='<div class="group-title">'+meta.label+'</div><div class="switcher" role="group" aria-label="Chuyển phần">'+ids.map(n=>'<button type="button" aria-pressed="'+(n===i)+'" title="'+films[n][1]+'" onclick="details('+n+')">'+partLabel(n)+'</button>').join('')+'</div>'
  const active=host.querySelector('[aria-pressed=true]')
  if(active)active.parentElement.scrollLeft=Math.max(0,active.offsetLeft-active.parentElement.offsetWidth/2)
 }catch{
  if(version===detailVersion&&host.isConnected)host.innerHTML='<button onclick="details('+i+')">Thử tải lại các phần</button>'
 }
}
async function movieDetails(i,startNow=false){
 const version=++detailVersion
 const [img,name,year,progress,type,,desc,,,tags]=films[i]
 box.innerHTML=`<img src="${img}" alt=""><div><h2>${name}</h2><div class="meta">${year} · ${type} · ${progress}<b>Vietsub</b></div><div class="tags">${displayGenres(i).map(g=>'<span>'+g+'</span>').join('')||'Chưa có thể loại'}</div><div id="parts"></div><div class="save-row">${favorite(i)}</div><p>${tags}</p><p id="synopsis">${desc}</p><div id="choices">Đang tải danh sách tập…</div></div>`
 modal.showModal()
 modal.scrollTop=0
 showParts(i,version)
 try{
  if(!sources.has(i)){
   const r=await fetch('/api/movies?id='+(-i))
   if(!r.ok)throw Error()
   const data=await r.json()
   if(!data.items?.length){
   if(version===detailVersion&&current===i&&$('#choices')){
    $('#synopsis').textContent=data.description||''
    $('#choices').innerHTML='<p>Chưa có nguồn Vietsub cho phép phát tại đây.</p><button onclick="details('+i+')">Kiểm tra lại</button>'
   }
   return
  }
  unconfirmed.delete(i)
   sources.set(i,data)
  }
  if(version!==detailVersion||current!==i||!modal.open||!$('#choices'))return
  if(startNow){stream(i);return}
  if(!desc)$('#synopsis').textContent=[sources.get(i).quality,sources.get(i).duration,sources.get(i).description].filter(Boolean).join(' · ')
  $('#choices').innerHTML=`<div class="actions"><button onclick="stream(${i})">${times[i]?'Mở lại tập đã xem':'Xem ngay'}</button></div>`+(sources.get(i).items.length>1?'<h3>Chọn tập</h3>'+episodeButtons(i):'')
 }catch{if(version===detailVersion&&current===i&&$('#choices'))$('#choices').innerHTML='Nguồn Vietsub tạm thời chưa có tập phát được. <button onclick="details('+i+')">Thử lại</button>'}
}
// Aggregate only the first playback start of a catalog title in a browser/day.
function recordViewStart(i){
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

function stream(i,n=times[i]?.episode||0){
 const items=sources.get(i).items
 if(!items[n])n=0
 const item=items[n]
 box.innerHTML=`<iframe sandbox="allow-scripts allow-same-origin allow-presentation" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen title="Trình phát Vietsub"></iframe><div><strong>${films[i][1]} · ${escapeText(String(item.name))}</strong><p>${escapeText(sources.get(i).provider)} · Vietsub</p>${items.length>1?episodeButtons(i,n):''}<button onclick="details(${i})">Thông tin phim</button></div>`
 $('article iframe').src=item.url
 recordViewStart(i)
 modal.scrollTop=0
 times[i]={episode:n,date:Date.now()}
 localStorage.times=JSON.stringify(times)
}
loadMovies().catch(()=>console.warn('Movie catalog unavailable'))
function featureAt(n,automatic=false){
 hero=n
 const picks=highlights.length?highlights:[0,1,2,3]
 $('.hero').outerHTML=banner(picks[n],picks)
 if(!automatic)$('.dots .on')?.focus({preventScroll:true})
 startHeroTimer()
}
function banner(i,picks){
 const [,name,y,m,g,,blurb]=films[i]
 const d=features.get(i)
 const dune=d?.original==='Dune: Part Two'
 const heading=dune?'<span>Hành Tinh Cát</span><span class="part">Phần Hai</span>':name
 const synopsis=dune?'Giữa sa mạc Arrakis, Paul Atreides sát cánh cùng Chani và người Fremen. Cuộc chiến báo thù buộc anh chọn giữa tình yêu và số phận của cả vũ trụ.':escapeText(d?.description||'')||blurb
 const playAction=i<0?'current='+i+';movieDetails('+i+',true)':'play('+i+')'
 const genres=d?.genre?escapeText(d.genre.split(' · ').slice(0,2).join(' · ')):g
 const length=d?escapeText(String(d.duration||m)):m+' phút'
 const featured=picks.slice(0,5)
 const bannerLabel=d?.reason==='weekly'?'ĐƯỢC XEM NHIỀU · 7 NGÀY':d?.reason==='recent'?'CẬP NHẬT GẦN ĐÂY':'PHIM NỔI BẬT'
 return `<div class="hero" style="--art:url('${thumb(i)}')">
 <div class="copy"><small><span>K</span> ${bannerLabel}</small>
 <h1 class="${dune?'dune':name.length>13?'long':''}">${heading}</h1>
 <div class="meta"><b>${i>0?'YouTube':'Vietsub'}</b>${y}<i></i>${length}<i></i>${genres}</div>
 <p>${synopsis}</p>
 <div class="actions">
 <button onclick="${playAction}"><svg width="20" height="21" viewBox="0 0 18 20"><path fill="currentColor" d="M2 1L17 10 2 19Z"/></svg>${times[i]?'Xem tiếp':'Xem ngay'}</button>
 <button onclick="details(${i})"><svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="9"/><path d="M11 10v6m0-10v2"/></svg>Thông tin</button>
 <button class="save" aria-pressed="${saved.includes(i)}" aria-label="${saved.includes(i)?'Bỏ khỏi danh sách':'Thêm vào danh sách'}" onclick="saveFilm(${i})"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${saved.includes(i)?'M4 12l6 6L21 6':'M4 12h16M12 4v16'}"/></svg></button></div></div>
 <div class="dots">${featured.map((f,n)=>`<button class="${i===f?'on':''}" aria-pressed="${i===f}" aria-label="${films[f][1]}" onclick="featureAt(${n})"></button>`).join('')}</div></div>`
}
addEventListener('scroll',()=>document.querySelector('header').classList.toggle('solid',scrollY>45),{passive:true})
