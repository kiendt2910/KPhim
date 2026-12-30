// KPhim external captions. No account credentials or video URLs leave the player.
;(function(){
const MAX=2*1024*1024
const languages={eng:'Anh',vie:'Việt'}
function identify(data,name){
 if(!/^tt\d{5,12}$/.test(data?.imdb))return
 const label=String(name).trim()
 if(data.media==='movie'&&data.items?.length===1&&/^(?:full|hoàn tất|tập\s*0*1|0*1)$/i.test(label))
  return {path:'movie/'+data.imdb,season:0,episode:0}
 const ep=label.match(/^(?:(?:tập|ep|episode)\s*)?0*([1-9]\d{0,3})$/i)
 const season=Number(data.season)
 if(data.media!=='tv'||!ep||!Number.isInteger(season)||season<1||season>999)return
 return {path:'series/'+data.imdb+':'+season+':'+Number(ep[1]),season,episode:Number(ep[1])}
}
function candidates(subtitles,target,lang){
 const seen=new Set()
 return subtitles.filter(s=>{
  if(s?.lang!==lang||Number(s.season)!==target.season||Number(s.episode)!==target.episode)return false
  if(!/^https:\/\/subs\d*\.strem\.io\/en\/download\//.test(s.url)||seen.has(s.url))return false
  const marker=String(s.subtitleFileName||'').match(/S(\d+)E(\d+)/i)
  if(marker&&(+marker[1]!==target.season||+marker[2]!==target.episode))return false
  seen.add(s.url)
  return true
 }).slice(0,50)
}
function pair(english,vietnamese){
 let high=-1,best=[0,0]
 for(const [i,e] of english.entries())for(const [j,v] of vietnamese.entries()){
  const equal=k=>e[k]&&v[k]&&String(e[k]).toLowerCase()===String(v[k]).toLowerCase()
  const score=(equal('movieReleaseName')?20:0)+(equal('releaseGroup')?5:0)+(equal('releaseFormat')?4:0)+(equal('fpsMilli')?2:0)
  if(score>high){high=score;best=[i,j]}
 }
 return best
}
function parse(text){
 const result=[]
 const seconds=t=>t.replace(',','.').split(':').reduce((n,v)=>n*60+Number(v),0)
 for(const block of text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split(/\n[ \t]*\n+/)){
  const lines=block.trim().split('\n')
  const n=lines[0].includes('-->')?0:1
  const match=lines[n]?.match(/^\s*((?:\d{1,3}:)?\d{1,2}:\d\d[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d\d[.,]\d{1,3})(?:\s|$)/)
  if(!match)continue
  const start=seconds(match[1]),end=seconds(match[2])
  const value=lines.slice(n+1).join(' ').replace(/<[^>\n]{0,200}>|\{\\[^}]{0,200}\}/g,'').replace(/\s+/g,' ').trim().slice(0,1000)
  if(value&&end>start&&end<86400)result.push({start,end,value})
  if(result.length>12000)throw Error('Quá nhiều dòng phụ đề')
 }
 if(!result.length)throw Error('Không đọc được SRT/VTT')
 return result
}
// One native track also works in the video element's fullscreen mode.
function merge(groups){
 const events=[]
 for(const {rows,offset,lang} of groups)for(const cue of rows){
  if(cue.end+offset<=0)continue
  events.push({at:Math.max(0,cue.start+offset),cue,lang,show:true},{at:cue.end+offset,cue,lang,show:false})
 }
 events.sort((a,b)=>a.at-b.at)
 const active={eng:new Map(),vie:new Map()},out=[]
 let last=0
 for(const {at,cue,lang,show} of events){
  if(at>last){
   const text=['eng','vie'].map(l=>[...active[l].values()].join(' ')).filter(Boolean).join('\n')
   if(text)out.push({start:last,end:at,text})
  }
  if(show&&active[lang].size<5)active[lang].set(cue,cue.value)
  else active[lang].delete(cue)
  last=at
 }
 return out
}
async function read(url,signal,limit){
 const controller=new AbortController()
 const abort=()=>controller.abort()
 if(signal.aborted)abort()
 signal.addEventListener('abort',abort,{once:true})
 const timeout=setTimeout(abort,11000)
 try{
  const r=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'})
  if(!r.ok||Number(r.headers.get('content-length'))>limit)throw Error('Không tải được phụ đề')
  const reader=r.body.getReader(),decoder=new TextDecoder()
  let size=0,text=''
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>limit){abort();throw Error('Tệp quá lớn')}
   text+=decoder.decode(value,{stream:true})
  }
  return text+decoder.decode()
 }finally{clearTimeout(timeout);signal.removeEventListener('abort',abort)}
}
function mount(video,tools,data,item,key,provider,overlay){
 const target=identify(data,item.name)
 const scope=key+':subs',preference=(window.accountPrefix||'')+'kphim:subtitle-mode'
 const get=(k,d)=>{try{return localStorage.getItem(k)??d}catch{return d}}
 const set=(k,v)=>{try{localStorage.setItem(k,v)}catch{}}
 const panel=document.createElement('details')
 panel.className='caption-panel'
 panel.innerHTML='<summary>Phụ đề rời</summary><label>Hiển thị <select aria-label="Chế độ phụ đề"><option value="off">Tắt</option><option value="eng">English</option><option value="vie">Tiếng Việt</option></select></label><div class="caption-langs"></div><p role="status"></p><button type="button">Thử tải lại</button><small>Số âm hiện sớm, số dương hiện muộn. Phụ đề đã in trên phim luôn hiển thị. Nếu phim đã có Vietsub, có thể chỉ bật English. Nguồn phụ đề rời: OpenSubtitles qua Stremio.</small>'
 tools.after(panel)
 if(overlay)panel.open=true
 const mode=panel.querySelector('select'),status=panel.querySelector('p'),retry=panel.querySelector('button'),summary=panel.querySelector('summary')
 let saved=get(preference,null)
 const legacy=get(preference+':cine',null)
 // A previous explicit Off wins when the old per-player choices disagree.
 if(legacy!==null){
  saved=saved==='off'||legacy==='off'?'off':saved??legacy
  try{localStorage.setItem(preference,saved);localStorage.removeItem(preference+':cine')}catch{}
 }
 mode.value=saved??'off'
 if(!mode.value&&saved==='dual'){mode.value='vie';set(preference,'vie')}
 if(!mode.value)mode.value='off'
 const parts=[],controller=new AbortController(),signal=controller.signal
 let track,listing,revision=0,disposed=false
 const auto=document.createElement('label')
 auto.className='auto-sync'
 auto.innerHTML='<input type="checkbox"> Tự khớp lời thoại <small>Phân tích trên thiết bị khi phát ở tốc độ 1×. Tải khoảng 14 MB lần đầu. Chỉnh tay sẽ ưu tiên mốc của bạn.</small><output aria-live="polite"></output>'
 panel.querySelector('.caption-langs').before(auto)
 const toggle=auto.querySelector('input'),message=auto.querySelector('output')
 const autoKey=preference+':auto'
 toggle.checked=get(autoKey,'on')==='on'
 // Reuse only an exact episode, provider, duration and subtitle file match.
 function cacheKey(p){
  const file=p.options[p.select.selectedIndex]?.id
  if(!file||p.select.value==='local'||!provider||!Number.isFinite(video.duration))return
  return [scope,'speech-v1',provider,Math.round(video.duration),p.lang,file].join(':')
 }
 function restore(){
  let changed=false
  for(const p of parts){
   const id=cacheKey(p)
   if(!id||!p.enabled||p.manual||!toggle.checked||p.correction!=null)continue
   const value=Number(get(id,'NaN'))
   if(Number.isFinite(value)&&Math.abs(value)<=60){p.correction=value;changed=true}
  }
  if(changed)show()
 }
 video.addEventListener('loadedmetadata',restore,{signal})
 let stopSync
 function stop(){
  stopSync?.()
  stopSync=null
  message.textContent=''
 }
 function align(){
  stop()
  auto.hidden=!!overlay||mode.value==='off'
  for(const p of parts)p.correction=p.previous=null
  if(auto.hidden||!toggle.checked)return
  const active=parts.filter(p=>p.enabled&&p.rows.length&&!p.manual)
  if(!active.length){message.textContent='Đặt lại độ lệch để dùng tự động.';return}
  if(!window.KPhimSync||!video.captureStream||!window.AudioWorkletNode){
   message.textContent='Trình duyệt này chưa hỗ trợ tự khớp. Bạn có thể chỉnh tay.'
   return
  }
  function describe(){
   message.textContent=active.map(p=>p.label+': '+(p.correction==null?'đang dò thoại…':p.correction.toFixed(1)+' giây')).join(' · ')
  }
  restore()
  describe()
  let previousEpoch
  stopSync=KPhimSync.observe(video,(start,bins,epoch)=>{
   if(previousEpoch!==epoch)for(const p of active)p.previous=null
   previousEpoch=epoch
   let changed=false
   for(const p of active){
    const d=KPhimSync.estimate(p.rows,start,bins)
    if(d==null){p.previous=null;continue}
    if(p.previous!=null&&Math.abs(d-p.previous)<=.5&&(p.correction==null||Math.abs(d-p.correction)>.6)){
     p.correction=Math.round((d+p.previous)*5)/10
     const id=cacheKey(p)
     if(id)set(id,p.correction)
     changed=true
    }
    p.previous=d
   }
   describe()
   if(changed)show()
  },()=>{message.textContent='Không đọc được tiếng phim. Có thể chỉnh tay.'})
 }
 toggle.onchange=()=>{set(autoKey,toggle.checked?'on':'off');align();show()}
 function disableUnrequestedTracks(){
  if(disposed||overlay||mode.value!=='off')return
  for(const textTrack of Array.from(video.textTracks||[])){
   if(['subtitles','captions'].includes(textTrack.kind)&&textTrack.mode!=='disabled')textTrack.mode='disabled'
  }
 }
 if(!overlay){
  for(const name of ['addtrack','change'])video.textTracks.addEventListener(name,disableUnrequestedTracks,{signal})
  for(const name of ['loadedmetadata','webkitbeginfullscreen','webkitendfullscreen'])video.addEventListener(name,disableUnrequestedTracks,{signal})
 }
 function show(){
  if(disposed)return
  if(track){
   track.mode='hidden'
   for(const cue of Array.from(track.cues||[]))track.removeCue(cue)
   track.mode='disabled'
  }
  const groups=parts.filter(p=>p.enabled&&p.rows.length)
  if(overlay)return overlay(merge(groups))
  if(!groups.length){disableUnrequestedTracks();return}
  if(!track)track=video.addTextTrack('subtitles','KPhim','und')
  track.mode='hidden'
  for(const cue of merge(groups.map(p=>({...p,offset:p.correction??p.offset})))){
   const subtitle=new VTTCue(cue.start,cue.end,cue.text.replace(/</g,'&lt;'))
   subtitle.line=-3
   track.addCue(subtitle)
  }
  track.mode='showing'
 }
 for(const [lang,label] of Object.entries(languages)){
  const row=document.createElement('div')
  row.innerHTML='<strong>'+label+'</strong><select aria-label="Bản phụ đề '+label+'"></select><label class="sub-file">Nạp SRT/VTT<input type="file" aria-label="Tệp phụ đề '+label+'" accept=".srt,.vtt"></label><label class="sub-offset">Lệch (giây) <input type="number" aria-label="Độ lệch '+label+'" min="-600" max="600" step="0.1"></label><button type="button">Đặt lại</button>'
  panel.querySelector('.caption-langs').append(row)
  const select=row.querySelector('select'),input=row.querySelector('[type=number]'),file=row.querySelector('[type=file]')
  const offsetKey=scope+':'+lang
  const p={lang,label,row,select,rows:[],options:[],offset:Number(get(offsetKey,0))||0,local:null,fileLabel:''}
  const manualKey=offsetKey+':manual'
  p.manual=get(manualKey,p.offset!==0?'1':'0')==='1'
  parts.push(p)
  input.value=String(p.offset)
  const setOffset=manual=>{
   p.offset=Math.max(-600,Math.min(600,Number(input.value)||0))
   input.value=String(p.offset)
   p.manual=manual
   set(manualKey,manual?'1':'0')
   set(offsetKey,p.offset)
   align()
   show()
  }
  input.onchange=()=>setOffset(true)
  row.querySelector('button').onclick=()=>{input.value='0';setOffset(false)}
  select.onchange=()=>{
   const fileId=p.options[Number(select.value)]?.id
   set(offsetKey+':file',fileId||'')
   p.rows=[];update()
  }
  file.onchange=async()=>{
   const f=file.files[0]
   file.value=''
   if(!f)return
   try{
    if(f.size>MAX)throw Error()
    const rows=parse(await f.text())
    if(disposed)return
    p.local=rows;p.fileLabel=f.name
    select.querySelector('option[value=local]')?.remove()
    select.add(new Option(f.name,'local'))
    select.value='local';p.rows=rows
    update()
   }catch{status.textContent='Hãy chọn tệp SRT/VTT UTF-8 hợp lệ, tối đa 2 MB.'}
  }
 }
 async function list(){
  const {subtitles}=JSON.parse(await read('https://opensubtitles-v3.strem.io/subtitles/'+target.path+'.json',signal,5*MAX))
  if(!Array.isArray(subtitles))throw Error()
  for(const p of parts)p.options=candidates(subtitles,target,p.lang)
  const matches=pair(parts[0].options,parts[1].options)
  parts.forEach((p,i)=>{
   const local=p.select.value==='local'
   p.select.replaceChildren()
   for(const [n,s] of p.options.entries())p.select.add(new Option((n+1)+'. '+(s.subtitleFileName||s.movieReleaseName||p.label),String(n)))
   if(p.local)p.select.add(new Option(p.fileLabel,'local'))
   if(local)p.select.value='local'
   else if(p.options.length){
    const saved=get(scope+':'+p.lang+':file','')
    const preferred=saved?p.options.findIndex(o=>String(o.id)===saved):-1
    p.select.selectedIndex=preferred>=0?preferred:matches[i]
   }
  })
 }
 async function update(){
  stop()
  auto.hidden=!!overlay||mode.value==='off'
  const turn=++revision
  const stale=()=>disposed||turn!==revision
  const on=mode.value!=='off'
  summary.textContent='Phụ đề rời · '+mode.selectedOptions[0].textContent
  retry.hidden=true
  for(const p of parts){
   p.correction=null
   p.enabled=mode.value===p.lang
   p.row.hidden=!p.enabled
   p.select.hidden=!p.select.length
  }
  show()
  if(!on){status.textContent='';return}
  status.textContent='Đang tìm phụ đề…'
  const active=parts.filter(p=>p.enabled)
  let failure=false
  if(target&&active.some(p=>p.select.value!=='local')){
   listing??=list().catch(e=>{listing=null;throw e})
   try{await listing}catch{failure=true}
  }
  if(stale())return
  await Promise.all(active.map(async p=>{
   p.select.hidden=!p.select.length
   if(p.rows.length)return
   if(p.select.value==='local'){p.rows=p.local;return}
   const preferred=Number(p.select.value)
   const indexes=[preferred,...p.options.map((_,i)=>i).filter(i=>i!==preferred)].slice(0,3)
   for(const index of indexes){
    if(stale()||!p.options[index])return
    try{
     const rows=parse(await read(p.options[index].url,signal,MAX))
     if(stale())return
     p.rows=rows;p.select.value=String(index)
     return
    }catch{if(stale())return}
   }
   failure=true
  }))
  if(stale())return
  align()
  show()
  const missing=active.filter(p=>!p.rows.length).map(p=>p.label)
  retry.hidden=!target||!missing.length
  if(missing.length){
   summary.textContent+=' · Thiếu '+missing.join(', ')
   if(!failure&&!active.some(p=>p.rows.length))listing=null
  }
  status.textContent=missing.length?
   (!target?'Thiếu mã phim hoặc số mùa/tập chính xác. ':failure?'Không tải được một số bản. ':'')+'Thiếu phụ đề '+missing.join(', ')+'. Có thể nạp tệp riêng.':
   'Đang hiển thị '+active.map(p=>p.label).join(' + ')+(target?.season?' · Mùa '+target.season+' · Tập '+target.episode:'')+'.'
 }
 mode.onchange=()=>{set(preference,mode.value);update()}
 retry.onclick=()=>{
  if(parts.some(p=>p.enabled&&!p.options.length)){
   listing=null
   for(const p of parts)if(p.select.value!=='local')p.rows=[]
  }
  update()
 }
 update()
 return ()=>{disposed=true;stop();controller.abort();panel.remove();if(track)track.mode='disabled'}
}
globalThis.KPhimSubs={identify,candidates,pair,parse,merge,mount}
})()
