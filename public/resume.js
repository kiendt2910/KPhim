// Progress belongs to one catalog ID and episode, never to a provider URL.
const playbackPositions=new Map()
function positionKey(id,name){
 const key=String(name).trim().toLowerCase().replace(/^(?:tập\s*|ep\s*)?0*(\d+)$/,'ep-$1')
 return (window.accountPrefix||'')+'kphim:time:m'+(-id)+':'+key
}
function savedPosition(key){
 try{return playbackPositions.get(key)||JSON.parse(localStorage.getItem(key))}catch{return null}
}
function savePosition(key,point){
 playbackPositions.set(key,point)
 try{localStorage.setItem(key,JSON.stringify(point))}catch{}
}
function clockLabel(time){
 return new Date(Math.floor(time)*1000).toISOString().slice(11,19)
}
// VodPhim documents t in whole seconds. Never append it to other iframes.
function canStartAt(option){
 return option.provider==='VodPhim'&&/^https:\/\/playembed\.vip\/player\/[\w-]+(?:\/sub)?$/.test(option.url)
}
function startURL(option,point){
 if(!canStartAt(option)||!Number.isFinite(point?.time)||point.time<1||point.time>=86400)return option.url
 if(point.duration&&point.time>=point.duration-1)return option.url
 const url=new URL(option.url)
 url.searchParams.set('t',Math.floor(point.time))
 return url.href
}
let loadingHls
function loadHls(){
 if(!loadingHls)loadingHls=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='/vendor/hls.light.min.js'
  script.onload=()=>resolve(window.Hls)
  script.onerror=()=>{loadingHls=null;reject(Error('HLS unavailable'))}
  document.head.append(script)
 })
 return loadingHls
}
function movieScreenIcon(button,on){
 button.innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+(on?'M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5':'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')+'"/></svg>'
 button.title=on?'Thu nhỏ':'Toàn màn hình'
 button.setAttribute('aria-label',button.title)
 button.setAttribute('aria-pressed',String(on))
}
function movieLockIcon(button,on){
 button.innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 10h14v11H5zM12 15v2M8 10V7a4 4 0 0 1 8 0'+(on?'v3':'')+'"/></svg>'
 button.title=on?'Mở khóa điều khiển':'Khóa điều khiển'
 button.setAttribute('aria-label',button.title)
 button.setAttribute('aria-pressed',String(on))
}
// Use the browser's native floating video window, without replacing the video element.
function mountMoviePip(video,stage,icon,signal){
 const button=document.createElement('button')
 button.type='button';button.className='movie-pip';button.hidden=true
 button.innerHTML=icon('M3 4h18v15H3zM12 11h7v6h-7z')
 stage.append(button)
 const active=()=>document.pictureInPictureElement===video||video.webkitPresentationMode==='picture-in-picture'
 const standard=()=>document.pictureInPictureEnabled&&typeof video.requestPictureInPicture==='function'
 const safari=()=>typeof video.webkitSetPresentationMode==='function'&&video.webkitSupportsPresentationMode?.('picture-in-picture')
 const available=()=>!video.disablePictureInPicture&&video.readyState>=1&&video.videoWidth>0&&(standard()||safari())
 function update(){
  const on=active()
  button.hidden=!(on||available())
  button.title=on?'Thoát cửa sổ nổi':'Video nổi (Picture-in-Picture)'
  button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(on))
  if(on){
   closeExpandedMovie(stage)
   if(document.fullscreenElement===stage)document.exitFullscreen().catch(()=>{})
  }
 }
 button.onclick=async()=>{
  if(button.disabled||!active()&&!available()||stage.classList.contains('touch-locked'))return
  button.disabled=true
  try{
   if(document.pictureInPictureElement===video)await document.exitPictureInPicture()
   else if(video.webkitPresentationMode==='picture-in-picture')video.webkitSetPresentationMode('inline')
   else if(standard())await video.requestPictureInPicture()
   else video.webkitSetPresentationMode('picture-in-picture')
  }catch{window.alert('Trình duyệt chưa cho phép mở cửa sổ video nổi.')}
  finally{button.disabled=false;update()}
 }
 for(const name of ['loadedmetadata','emptied','enterpictureinpicture','leavepictureinpicture','webkitpresentationmodechanged'])video.addEventListener(name,update,{signal})
 update()
 return ()=>{
  if(document.pictureInPictureElement===video)document.exitPictureInPicture().catch(()=>{})
  else if(video.webkitPresentationMode==='picture-in-picture'){
   try{video.webkitSetPresentationMode('inline')}catch{}
  }
 }
}
function mouseMotion(reveal){
 let x,y
 return event=>{
  if(event.pointerType!=='mouse'||event.clientX===x&&event.clientY===y)return
  x=event.clientX;y=event.clientY
  reveal()
 }
}
function mountPlayback({id,data,item,selected,frame,hint,signal,onDirectError,onEmbed}){
 const key=positionKey(id,item.name)
 const info=document.createElement('div')
 info.className='position-info'
 frame.nextElementSibling.querySelector('[role=status]').after(info)
 function embedded(message=''){
  const saved=savedPosition(key)
  const src=startURL(selected,saved)
  info.textContent=message+(src!==selected.url?' Đã gửi mốc '+clockLabel(saved.time)+' cho VodPhim.':'')
  if(matchMedia('(pointer:coarse)').matches){
   const full=document.createElement('button')
   full.type='button';full.className='embedded-full';full.textContent='To\u00e0n m\u00e0n h\u00ecnh (KPhim)'
   full.onclick=()=>toggleMovieScreen(frame)
   info.before(full)
   signal.addEventListener('abort',()=>{closeExpandedMovie(frame);full.remove()},{once:true})
  }
  onEmbed(src)
 }
 const saved=savedPosition(key)
 if(!selected.hls)return embedded()
 const video=document.createElement('video')
 video.controls=true;video.playsInline=true;video.autoplay=true;video.preload='auto'
 video.setAttribute('aria-label','Trình phát KPhim')
 const stage=document.createElement('section')
 stage.className='movie-stage'
 stage.innerHTML='<details class="movie-settings"><summary aria-label="Cài đặt phụ đề và chất lượng" title="Phụ đề và chất lượng">⚙</summary><div class="movie-options"><div class="quality-slot">Chất lượng tự động</div></div></details>'
 const settings=stage.querySelector('details'),quality=stage.querySelector('.quality-slot')
 const dialogClose=frame.closest('dialog')?.querySelector('#close')
 const screen=document.createElement('button')
 screen.type='button'
 screen.className='movie-screen'
 screen.setAttribute('aria-label','Bật hoặc tắt toàn màn hình')
 screen.textContent='⛶'
 screen.onclick=()=>toggleMovieScreen(video)
 stage.append(screen)
 const lock=document.createElement('button')
 lock.type='button'
 lock.className='movie-lock'
 lock.hidden=true
 const icon=path=>'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>'
 movieScreenIcon(screen,false)
 settings.querySelector('summary').innerHTML=icon('M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4v4h4V4zM13 10v4h4v-4zM7 16v4h4v-4z')
 const wake=document.createElement('button')
 wake.type='button';wake.className='movie-wake';wake.tabIndex=-1;wake.setAttribute('aria-label','Hiện điều khiển')
 stage.append(wake,lock)
 const closePip=mountMoviePip(video,stage,icon,signal)
 let idle
 const isExpanded=()=>document.fullscreenElement===stage||stage.classList.contains('movie-expanded')||video.webkitDisplayingFullscreen===true
 function reveal(){
  const locked=stage.classList.contains('touch-locked')
  stage.classList.remove('idle')
  clearTimeout(idle)
  // The system fullscreen player owns its controls and does not relay web taps.
  if(video.webkitDisplayingFullscreen===true){video.controls=true;return}
  video.controls=!locked
  if(locked||(!video.paused||isExpanded())&&!settings.open)idle=setTimeout(()=>{
   if(settings.open||video.webkitDisplayingFullscreen===true)return
   stage.classList.add('idle')
   video.controls=false
  },5000)
 }
 function setLocked(on){
  settings.open=false
  stage.classList.toggle('touch-locked',on)
  movieLockIcon(lock,on)
  reveal()
 }
 setLocked(false)
 lock.onclick=()=>{if(isExpanded())setLocked(!stage.classList.contains('touch-locked'))}
 function screenChanged(){
  const on=isExpanded()
  lock.hidden=!on
  movieScreenIcon(screen,on)
  if(!on)setLocked(false)
  else reveal()
 }
 document.addEventListener('fullscreenchange',screenChanged,{signal})
 stage.addEventListener('movie-viewchange',screenChanged,{signal})
 video.addEventListener('webkitbeginfullscreen',screenChanged,{signal})
 video.addEventListener('webkitendfullscreen',screenChanged,{signal})
 if(matchMedia('(pointer:coarse)').matches&&video.webkitEnterFullscreen){
  const webMode=document.createElement('button')
  webMode.type='button';webMode.className='movie-web-mode';webMode.textContent='Xem ngang trong web (có khóa)'
  webMode.onclick=()=>{settings.open=false;expandMovie(stage)}
  quality.before(webMode)
 }

 stage.prepend(video)
 frame.replaceWith(stage)
 hint.wait()
 for(const event of ['playing','canplay','pause','ended'])video.addEventListener(event,hint.clear,{signal})
 video.addEventListener('waiting',()=>{if(!video.paused)hint.wait()},{signal})
 video.addEventListener('pointerdown',()=>{settings.open=false})
 stage.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&settings.open){
   event.preventDefault()
   settings.open=false
   settings.querySelector('summary').focus()
  }
 })
 wake.onclick=reveal
 wake.addEventListener('touchend',event=>{event.preventDefault();reveal()},{passive:false,signal})
 stage.addEventListener('pointerdown',event=>{if(event.target!==wake)reveal()},{signal})
 stage.addEventListener('pointermove',mouseMotion(reveal),{signal})
 stage.addEventListener('focusin',reveal,{signal})
 settings.addEventListener('toggle',()=>{
  if(dialogClose)dialogClose.disabled=settings.open
  reveal()
 },{signal})
 video.addEventListener('play',reveal,{signal})
 video.addEventListener('pause',reveal,{signal})

 const tools=document.createElement('div')
 tools.className='playback-tools'
 tools.innerHTML='<button type="button">Toàn màn hình (F)</button><span>K / Space · Phát hoặc dừng &nbsp; J / L · Tua 10 giây &nbsp; ← / → · Tua 5 giây &nbsp; M · Tắt tiếng</span>'
 tools.querySelector('button').onclick=()=>toggleMovieScreen(video)
 info.before(tools)
 const clearSubs=window.KPhimSubs?.mount(video,quality,data,item,key,selected.provider)
 let hls,disposed=false,ready=false,lastWrite=0
 function remember(force=false){
  if(!ready||video.seeking||!Number.isFinite(video.duration)||!video.currentTime)return
  if(!force&&Date.now()-lastWrite<1000)return
  lastWrite=Date.now()
  savePosition(key,{time:video.ended?0:video.currentTime,duration:video.duration})
 }
 function dispose(){
  if(disposed)return
  closeExpandedMovie(stage)
  closePip()
  if(dialogClose)dialogClose.disabled=false
  clearSubs?.()
  clearTimeout(idle)
  tools.remove()
  report?.remove()
  remember(true);disposed=true;ready=false
  hls?.destroy()
  video.removeAttribute('src');video.load()
 }
 function fallback(mediaError=false){
  if(disposed||signal.aborted||!video.isConnected)return
  dispose()
  stage.replaceWith(frame)
  if(mediaError&&onDirectError)return onDirectError()
  embedded('Đã chuyển sang trình phát nhúng.')
 }
 signal.addEventListener('abort',dispose,{once:true})
 window.addEventListener('pagehide',()=>remember(true),{signal})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)remember(true)},{signal})
 const mediaFailed=()=>fallback(true)
 let report
 if(onDirectError){
  report=document.createElement('button')
  report.textContent='Lỗi phát? Đổi nguồn'
  report.onclick=mediaFailed
  stage.nextElementSibling.querySelector('.providers')?.after(report)
  report.className='report-playback'
 }
 video.addEventListener('error',mediaFailed)
 video.addEventListener('timeupdate',()=>remember())
 video.addEventListener('pause',()=>remember(true))
 video.addEventListener('ended',()=>remember(true))
 video.addEventListener('seeked',()=>{
  if(disposed)return
  if(!ready&&saved?.time&&Math.abs(video.currentTime-saved.time)<1)
   info.textContent='Đã tiếp tục từ '+clockLabel(video.currentTime)+'.'
  ready=true
  if(video.currentTime===0)savePosition(key,{time:0})
  else remember(true)
 })
 function start(){
  if(ready||disposed||!Number.isFinite(video.duration)||video.duration<=0)return
  if(saved?.time>0&&saved.time<video.duration-1){
   if(saved.duration&&Math.abs(video.duration-saved.duration)>Math.max(15,video.duration*.05)){
    info.textContent='Thời lượng hai bản khác nhau. Mốc cũ '+clockLabel(saved.time)+'.'
   }else{
    try{video.currentTime=saved.time;return}catch{}
   }
  }
  ready=true
 }
 video.addEventListener('loadedmetadata',start)
 video.addEventListener('durationchange',start)
 if(video.canPlayType('application/vnd.apple.mpegurl')&&(!window.MediaSource||/Apple/.test(navigator.vendor)))video.src=selected.hls
 else loadHls().then(Hls=>{
  if(disposed||signal.aborted)return
  if(!Hls?.isSupported()){
   if(video.canPlayType('application/vnd.apple.mpegurl'))video.src=selected.hls
   else fallback()
   return
  }
  hls=new Hls({maxBufferLength:20,backBufferLength:15})
  hls.on(Hls.Events.ERROR,(_,event)=>{if(event.fatal)mediaFailed()})
  hls.on(Hls.Events.MANIFEST_PARSED,()=>qualityMenu(hls,quality))
  hls.loadSource(selected.hls)
  hls.attachMedia(video)
 }).catch(()=>fallback())
}

// Use the physical screen ratio, not the browser viewport or movie's ratio.
let rotatedMovie=null,orientationQueue=Promise.resolve()
function syncMovieOrientation(){
 const target=document.fullscreenElement
 const display=window.screen,orientation=display.orientation
 const shortSide=Math.min(display.width,display.height)
 const wide=shortSide>0&&Math.max(display.width,display.height)/shortSide>=1.55
 const desired=target?.closest('dialog[open] article')&&wide&&
  matchMedia('(pointer:coarse)').matches&&orientation?.lock&&orientation?.unlock?target:null
 orientationQueue=orientationQueue.then(async()=>{
  if(rotatedMovie&&rotatedMovie!==desired){
   try{orientation.unlock()}catch{}
   rotatedMovie=null
  }
  if(!desired||rotatedMovie===desired||document.fullscreenElement!==desired)return
  try{
   await orientation.lock('landscape')
   rotatedMovie=desired
   if(document.fullscreenElement!==desired){
    try{orientation.unlock()}catch{}
    rotatedMovie=null
   }
  }catch{
   // If the browser refuses rotation in native fullscreen, keep the same player in the in-page view.
   if(document.fullscreenElement===desired&&document.exitFullscreen&&matchMedia('(orientation:portrait)').matches){
    try{
     await document.exitFullscreen()
     if(!document.fullscreenElement&&desired.isConnected)expandMovie(desired)
    }catch{}
   }
  }
 })
 return orientationQueue
}
document.addEventListener('fullscreenchange',syncMovieOrientation)

// In-page fullscreen for browsers (notably iPhone) without orientation locking.
let expandedMovie=null
function closeExpandedMovie(target){
 if(!expandedMovie||target&&expandedMovie.target!==target)return false
 const {target:stage,dialog,previous,cleanup}=expandedMovie
 expandedMovie=null
 cleanup?.()
 stage.classList.remove('movie-expanded')
 const screen=stage.querySelector('.movie-screen')
 if(screen)movieScreenIcon(screen,false)
 dialog.classList.remove('movie-viewport','movie-wide','movie-overlay-idle','movie-overlay-locked')
 stage.dispatchEvent(new Event('movie-viewchange'))
 if(previous?.isConnected&&dialog.open)previous.focus({preventScroll:true})
 return true
}
// Shared parent-owned chrome for both in-page fullscreen and fullscreen wrappers.
function attachMovieOverlay(container,host,exit){
 const lock=document.createElement('button'),wake=document.createElement('button')
 lock.type='button';lock.className='movie-overlay-lock';movieLockIcon(lock,false)
 wake.type='button';wake.className='movie-overlay-wake';wake.tabIndex=-1;wake.setAttribute('aria-label','Hiện điều khiển')
 host.append(wake,lock)
 let locked=false,timer
 function reveal(){
  container.classList.remove('movie-overlay-idle')
  clearTimeout(timer)
  timer=setTimeout(()=>container.classList.add('movie-overlay-idle'),5000)
 }
 lock.onclick=()=>{
  locked=!locked
  container.classList.toggle('movie-overlay-locked',locked)
  movieLockIcon(lock,locked)
  reveal()
 }
 wake.onclick=reveal
 wake.addEventListener('touchend',event=>{event.preventDefault();reveal()},{passive:false})
 const activity=e=>{if(e.target!==wake)reveal()}
 const motion=mouseMotion(reveal)
 host.addEventListener('pointerdown',activity)
 host.addEventListener('focusin',activity)
 host.addEventListener('pointermove',motion)
 reveal()
 return ()=>{
  clearTimeout(timer)
  container.classList.remove('movie-overlay-locked','movie-overlay-idle')
  host.removeEventListener('pointerdown',activity)
  host.removeEventListener('focusin',activity)
  host.removeEventListener('pointermove',motion)
  wake.remove();lock.remove()
 }
}
function expandMovie(target){
 const dialog=target.closest('dialog[open]'),article=target.closest('article')
 if(!dialog||!article||target.parentElement!==article||expandedMovie)return
 const display=window.screen,short=Math.min(display.width,display.height)
 const wide=short>0&&Math.max(display.width,display.height)/short>=1.55
 const previous=document.activeElement
 const own=target.querySelector('.movie-screen')
 let cleanup,exit=own
 if(own)movieScreenIcon(own,true)
 target.classList.add('movie-expanded')
 dialog.classList.add('movie-viewport')
 dialog.classList.toggle('movie-wide',wide)
 if(!own){
  exit=article.querySelector('.embedded-full,.cine-full')||document.createElement('button')
  const parent=exit.parentNode,next=exit.nextSibling,html=exit.innerHTML,label=exit.getAttribute('aria-label'),title=exit.title,oldClick=exit.onclick
  exit.type='button';exit.classList.add('movie-expanded-exit')
  movieScreenIcon(exit,true);exit.onclick=()=>closeExpandedMovie()
  article.append(exit)
  const disposeOverlay=attachMovieOverlay(dialog,article,exit)
  cleanup=()=>{
   disposeOverlay()
   exit.classList.remove('movie-expanded-exit')
   exit.innerHTML=html;exit.title=title;exit.onclick=oldClick
   if(label===null)exit.removeAttribute('aria-label');else exit.setAttribute('aria-label',label)
   exit.removeAttribute('aria-pressed')
   if(parent)parent.insertBefore(exit,next?.parentNode===parent?next:null);else exit.remove()
  }
 }
 expandedMovie={target,dialog,previous,cleanup}
 target.dispatchEvent(new Event('movie-viewchange'))
 exit?.focus({preventScroll:true})
}
document.addEventListener('cancel',e=>{
 if(expandedMovie&&e.target===expandedMovie.dialog){e.preventDefault();closeExpandedMovie()}
},true)
document.addEventListener('close',e=>{
 if(expandedMovie&&e.target===expandedMovie.dialog)closeExpandedMovie()
},true)

async function toggleMovieScreen(player){
 if(closeExpandedMovie())return
 const target=player.closest('.movie-stage,.cine-stage')||player
 try{
  if(document.fullscreenElement){await document.exitFullscreen();return}
  if(player.webkitDisplayingFullscreen&&player.webkitExitFullscreen){player.webkitExitFullscreen();return}
  if(matchMedia('(pointer:coarse)').matches&&(!document.fullscreenEnabled||!target.requestFullscreen||!window.screen.orientation?.lock)&&player.webkitEnterFullscreen&&player.webkitSupportsFullscreen!==false){player.webkitEnterFullscreen();return}
  if(matchMedia('(pointer:coarse)').matches&&
   (!document.fullscreenEnabled||!target.requestFullscreen||!window.screen.orientation?.lock)){
   expandMovie(target);return
  }
  if(target.requestFullscreen)await target.requestFullscreen()
  else if(player.webkitEnterFullscreen)player.webkitEnterFullscreen()
  else expandMovie(target)
 }catch{expandMovie(target)}
}
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.target.closest?.('input,textarea,select,[contenteditable]'))return
 const player=document.querySelector('dialog[open] article :is(video,iframe[src]):not([hidden])')
 if(!player||player.closest('.touch-locked'))return
 const key=e.key.toLowerCase()
 if(key==='f'){
  e.preventDefault()
  if(!e.repeat)toggleMovieScreen(player)
  return
 }
 if(player.tagName!=='VIDEO'||e.target.closest?.('button,a')&&[' ','arrowleft','arrowright'].includes(key))return
 if(![' ','k','m','j','l','arrowleft','arrowright'].includes(key))return
 e.preventDefault()
 if([' ','k','m'].includes(key)&&e.repeat)return
 if(key==='m')player.muted=!player.muted
 else if(key===' '||key==='k'){
  if(player.paused)player.play().catch(()=>{})
  else player.pause()
 }else if(Number.isFinite(player.duration)){
  const delta={j:-10,l:10,arrowleft:-5,arrowright:5}[key]
  player.currentTime=Math.max(0,Math.min(player.duration,player.currentTime+delta))
 }
})
function qualityMenu(hls,tools){
 const label=document.createElement('label')
 label.textContent='Chất lượng '
 const select=document.createElement('select')
 select.add(new Option('Tự động','-1'))
 hls.levels.map((l,i)=>({height:l.height,rate:Math.round(l.bitrate/1000),i}))
  .sort((a,b)=>b.height-a.height||b.rate-a.rate)
  .forEach(({height,rate,i})=>select.add(new Option([height?height+'p':'',rate?rate+' kb/s':''].filter(Boolean).join(' · ')||'Mức '+(i+1),String(i))))
 select.disabled=hls.levels.length<2
 if(select.disabled&&hls.levels.length===1)select.selectedIndex=1
 select.onchange=()=>{hls.currentLevel=Number(select.value)}
 label.append(select)
 tools.replaceChildren(label)
}

function cineSource(data,item){
 const target=window.KPhimSubs?.identify(data,item.name)
 if(!target||!/^[1-9]\d{0,9}$/.test(data.tmdb))return
 const url=new URL('https://cinesrc.st/embed/'+data.media+'/'+data.tmdb)
 if(target.season){
  url.searchParams.set('s',target.season)
  url.searchParams.set('e',target.episode)
 }
 url.searchParams.set('autonext','false')
 return {provider:'CineSrc',url:url.href,target}
}
function mountCine({id,data,item,selected,frame,hint,signal,notice,next}){
 const key=positionKey(id,item.name),url=new URL(selected.url)
 const saved=savedPosition(key)
 if(saved?.time>0&&saved.time<86400&&(!saved.duration||saved.time<saved.duration-1)){
  url.searchParams.set('t',Math.floor(saved.time))
  url.searchParams.set('continueprompt','false')
 }
 const stage=document.createElement('div'),caption=document.createElement('span')
 stage.className='cine-stage'
 frame.before(stage)
 stage.append(frame,caption)
 frame.title='CineSrc'
 const full=document.createElement('button')
 full.textContent='Toàn màn hình có phụ đề'
 full.className='cine-full'
 notice.after(full)
 full.onclick=()=>toggleMovieScreen(frame)
 full.hidden=!document.fullscreenEnabled&&!matchMedia('(pointer:coarse)').matches
 const exit=document.createElement('button')
 movieScreenIcon(exit,true)
 exit.onclick=()=>toggleMovieScreen(frame)
 exit.classList.add('movie-wrapper-exit')
 stage.append(exit)
 let disposeFullscreenChrome
 document.addEventListener('fullscreenchange',()=>{
  disposeFullscreenChrome?.();disposeFullscreenChrome=null
  if(document.fullscreenElement===stage)disposeFullscreenChrome=attachMovieOverlay(stage,stage,exit)
 },{signal})
 signal.addEventListener('abort',()=>disposeFullscreenChrome?.(),{once:true})
 let cues=[],time=-1,lastWrite=0,stopped=false
 function paint(){
  let lo=0,hi=cues.length
  while(lo<hi){
   const mid=(lo+hi)>>1
   if(cues[mid].end<=time)lo=mid+1
   else hi=mid
  }
  const text=cues[lo]?.start<=time?cues[lo].text:''
  if(caption.textContent!==text)caption.textContent=text
 }
 const dispose=KPhimSubs.mount(frame,full,data,item,key,'CineSrc',rows=>{cues=rows;paint()})
 signal.addEventListener('abort',()=>{closeExpandedMovie(stage);dispose()},{once:true})
 window.addEventListener('message',event=>{
  if(stopped||event.origin!==url.origin||event.source!==frame.contentWindow||!frame.isConnected)return
  const {type,currentTime,duration,season,episode}=event.data||{}
  if(type==='cinesrc:nextepisode'){
   stopped=true
   caption.textContent=''
   if(!next(Number(season),Number(episode))){
    dispose()
    frame.remove()
    notice.textContent='Không xác định được tập mới. Hãy chọn tập trong KPhim.'
   }
   return
  }
  if(type==='cinesrc:ended'){time=-1;paint();savePosition(key,{time:0});return}
  if(!['cinesrc:timeupdate','cinesrc:seeking','cinesrc:seeked'].includes(type)||!Number.isFinite(currentTime)||currentTime<0||currentTime>=86400)return
  time=currentTime
  paint()
  if(time>0)hint.clear()
  if(time>0&&(Date.now()-lastWrite>4000||type==='cinesrc:seeked')){
   savePosition(key,{time,duration:Number.isFinite(duration)?duration:0})
   lastWrite=Date.now()
  }
 },{signal})
 frame.src=url.href
 hint.wait()
}
