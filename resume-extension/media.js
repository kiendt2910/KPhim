// Only the immediate KPhim parent can request a resume. No player controls
// are replaced and no video URLs, cookies or credentials are read.
const app='https://kphim-vietsub.vercel.app'
if(parent!==window&&parent===top&&location.ancestorOrigins[0]===app){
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
