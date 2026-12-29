;(function(){
// 100 ms bins. Positive delay means that captions need to appear later.
function estimate(rows,start,bins){
 const n=bins.length,limit=600
 if(n<450||!rows.length)return null
 const mask=new Uint8Array(n+2*limit)
 for(const {start:a,end:b,value} of rows){
  if(b*10<start-limit||a*10>start+n+limit||/^[♪♫]|^\[.*\]$/.test(value))continue
  const l=Math.max(0,Math.round(a*10)-start+limit)
  const r=Math.min(mask.length,Math.round(b*10)-start+limit)
  if(r>l)mask.fill(1,l,r)
 }
 const speech=[],valid=[]
 let bursts=0
 for(let i=0;i<n;i++){
  if(bins[i]==null)continue
  valid.push(i)
  if(bins[i]>.5){
   speech.push(i)
   if(!i||!(bins[i-1]>.5))bursts++
  }
 }
 if(valid.length<.9*n||speech.length<90||speech.length>valid.length*.88||bursts<6)return null
 // Correlation penalizes dense subtitles which would overlap by chance.
 const scores=[]
 for(let d=-limit;d<=limit;d++){
  let hit=0,total=0
  for(const i of valid)total+=mask[i+limit-d]
  if(total<70||total>valid.length*.94)continue
  for(const i of speech)hit+=mask[i+limit-d]
  const m=valid.length,k=speech.length
  const score=(m*hit-total*k)/Math.sqrt(k*(m-k)*total*(m-total))
  scores.push({d,score})
 }
 scores.sort((a,b)=>b.score-a.score)
 const best=scores[0]
 if(!best||best.score<.48||scores.some(x=>Math.abs(best.d-x.d)>12&&x.score>best.score-.11))return null
 // Require support in both halves, not just a single matching scene.
 for(const half of [0,1]){
  let hits=0,count=0,silent=0,gaps=0
  for(const i of valid){
   if((i<n/2?0:1)!==half)continue
   const on=mask[i+limit-best.d]
   if(bins[i]>.5){count++;hits+=on}
   else{silent++;gaps+=1-on}
  }
  if(count<25||silent<25||hits/count+gaps/silent<1.32)return null
 }
 return best.d/10
}
// The worklet clock identifies the actual samples, not the time the UI receives them.
function frameTime(mediaTime,contextTime,endTime,validAfter){
 const age=contextTime-endTime
 if(![mediaTime,contextTime,endTime,validAfter].every(Number.isFinite)||age<-.01||age>.25||endTime-.032<validAfter)return null
 return mediaTime-age-.016
}
function observe(video,measure,fail){
 let ctx,stream,worker,node,source,epoch=0,pending=0,closed=false
 let origin,last,bins,validAfter=0
 const events=new AbortController(),options={signal:events.signal}
 function reset(){
  epoch++
  validAfter=ctx?.currentTime||0
  origin=last=null
  bins=[]
 }
 function stop(){
  if(closed)return
  closed=true
  events.abort()
  worker?.terminate()
  node?.disconnect()
  source?.disconnect()
  stream?.getTracks().forEach(t=>t.stop())
  ctx?.close().catch(()=>{})
 }
 function error(){if(!closed){stop();fail()}}
 reset()
 async function init(){
  ctx=new AudioContext({sampleRate:16000})
  await ctx.audioWorklet.addModule('/speech-frames.js')
  if(closed)return
  worker=new Worker('/speech-worker.js')
  worker.onerror=error
  worker.onmessage=({data})=>{
   if(data.failed)return error()
   if(data.ready){connect().catch(error);return}
   pending--
   if(data.epoch!==epoch||closed)return
   const time=Math.round(data.time*10)
   if(origin==null)origin=last=time
   if(time<origin||time>origin+1500){reset();return}
   const i=time-origin
   bins[i]=Math.max(bins[i]||0,data.prob)
   if(i>=449&&time-last>=100){
    measure(origin,bins,epoch)
    last=time
    if(bins.length>=1000){bins.splice(0,200);origin+=200}
   }
  }
 }
 async function connect(){
  await ctx.resume()
  if(closed)return
  stream=video.captureStream()
  if(!stream.getAudioTracks().length)throw Error()
  source=ctx.createMediaStreamSource(stream)
  node=new AudioWorkletNode(ctx,'speech-frames',{channelCount:1,channelCountMode:'explicit'})
  node.port.onmessage=({data})=>{
   if(closed||video.paused||video.seeking||video.readyState<3||video.playbackRate!==1||pending>30)return
   const time=frameTime(video.currentTime,ctx.currentTime,data.endTime,validAfter)
   if(time==null||time<0)return
   worker.postMessage({audio:data.audio,time,epoch},[data.audio.buffer])
   pending++
  }
  // Only the capture copy enters the graph. The worklet outputs silence.
  source.connect(node).connect(ctx.destination)
 }
 for(const event of ['seeking','seeked','ratechange','emptied','pause','waiting','playing'])video.addEventListener(event,reset,options)
 if(video.paused||video.readyState<3)video.addEventListener('playing',()=>init().catch(error),{...options,once:true})
 else init().catch(error)
 return stop
}
globalThis.KPhimSync={estimate,observe,frameTime}
})()
