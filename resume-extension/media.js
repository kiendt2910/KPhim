// Only the immediate KPhim parent can request a resume. No player controls
// are replaced and no video URLs, cookies or credentials are read.
const app='https://kphim-vietsub.vercel.app'
if(parent!==window&&parent===top&&location.ancestorOrigins[0]===app){
 // Only an explicit, continuously visible connection message can trigger fallback.
 if(location.origin==='https://playembed.vip'){
  let since=0
  const stop=()=>clearInterval(timer)
  const timer=setInterval(()=>{
   if(document.hidden){since=0;return}
   if([...document.querySelectorAll('video')].some(v=>v.readyState>=2||v.currentTime>0))return stop()
   const waiting=document.body?.innerText.split('\n').some(line=>/^Đang kết nối luồng phát[.…]*$/i.test(line.trim()))
   if(!waiting){since=0;return}
   since||=performance.now()
   if(performance.now()-since>=20000){
    stop()
    parent.postMessage({channel:'kphim-vod-stalled-1'},app)
   }
  },1000)
  for(const event of ['playing','loadeddata','canplay'])document.addEventListener(event,e=>{
   if(e.target instanceof HTMLVideoElement)stop()
  },true)
  document.addEventListener('visibilitychange',()=>{since=0})
  window.addEventListener('pagehide',stop,{once:true})
 }
 let video,ready=false,target=0,restored=false,last=0,deadline=0
 function send(type){
  parent.postMessage({channel:'kphim-time-1',type,time:video.currentTime,duration:video.duration},app)
 }
 function resume(){
  if(!target||!video||!video.seekable.length)return
  for(let j=0;j<video.seekable.length;j++){
   if(video.seekable.start(j)<=target&&video.seekable.end(j)>=target){
    if(Math.abs(video.currentTime-target)<.5){
     target=0;restored=true;send('restored');return
    }
    try{video.currentTime=target}catch{}
    return
   }
  }
 }
 window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==app||e.data?.channel!=='kphim-resume-1'||!video||ready)return
  ready=true
  if(Number.isFinite(e.data.target)&&e.data.target>0&&e.data.target<video.duration){
   target=e.data.target
   deadline=performance.now()+12000
   resume()
  }
 })
 function observe(e){
  const v=e.target
  if(!(v instanceof HTMLVideoElement)||!v.isConnected||!Number.isFinite(v.duration)||v.duration<60)return
  if(v!==video){
   if(video?.isConnected&&!video.paused)return
   video=v;ready=false;restored=false;target=0
   send('ready')
   return
  }
  if(!ready)return
  if(target){
   if(e.type==='seeked'&&Math.abs(v.currentTime-target)<1){
    target=0;restored=true;send('restored')
   }else if(performance.now()>deadline||e.type==='seeked'&&v.currentTime>1){
    target=0
   }else{
    if(!v.seeking&&['canplay','playing','progress','timeupdate'].includes(e.type))resume()
    return
   }
  }
  if(v.seeking||(!restored&&v.currentTime===0&&e.type!=='seeked'))return
  if(['pause','seeked','ended'].includes(e.type))send(e.type)
  else if(e.type==='timeupdate'&&performance.now()-last>=150){last=performance.now();send('tick')}
 }
 for(const event of ['loadedmetadata','durationchange','canplay','progress','playing','timeupdate','seeked','pause','ended'])
  document.addEventListener(event,observe,true)
}
