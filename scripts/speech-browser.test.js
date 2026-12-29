import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
// Local audio graph and bundled model only; no media or network requests.
const allowed=new Set(['/speech-sync.js','/speech-frames.js','/speech-worker.js','/vendor/speech/ort.wasm.min.js','/vendor/speech/ort-wasm-simd-threaded.mjs','/vendor/speech/ort-wasm-simd-threaded.wasm','/vendor/speech/silero_vad_v5.onnx'])
const server=createServer((req,res)=>{
 const p=new URL(req.url,'http://127.0.0.1').pathname
 if(p==='/observe.wav'&&process.env.KPHIM_OBSERVE_FIXTURE){res.setHeader('content-type','audio/wav');return res.end(readFileSync(process.env.KPHIM_OBSERVE_FIXTURE))}
 if(p==='/fixture.wav'&&process.env.KPHIM_SPEECH_FIXTURE){res.setHeader('content-type','audio/wav');return res.end(readFileSync(process.env.KPHIM_SPEECH_FIXTURE))}
 if(p==='/'){res.setHeader('content-type','text/html');return res.end('<html><body>Local speech test</body></html>')}
 if(!allowed.has(p)){res.statusCode=404;return res.end()}
 res.setHeader('content-type',p.endsWith('.wasm')?'application/wasm':p.endsWith('.onnx')?'application/octet-stream':'application/javascript')
 res.end(readFileSync('public'+p))
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const browser=await chromium.launch({channel:'chrome',args:['--autoplay-policy=no-user-gesture-required','--mute-audio']})
try{
 const page=await browser.newPage()
 const origin='http://127.0.0.1:'+server.address().port
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
 await page.goto(origin)
 const result=await page.evaluate(async()=>{
  const context=new AudioContext({sampleRate:16000})
  let source,node,worker
  const timeout=(resolve,reject)=>{const timer=setTimeout(()=>reject(Error('fixture timed out')),15000);return (...args)=>{clearTimeout(timer);resolve(...args)}}
  try{
   await context.audioWorklet.addModule('/speech-frames.js')
   node=new AudioWorkletNode(context,'speech-frames',{channelCount:1,channelCountMode:'explicit'})
   source=context.createBufferSource()
   source.buffer=context.createBuffer(1,16000,16000)
   const frames=await new Promise((resolve,reject)=>{
    const done=timeout(resolve,reject),items=[]
    node.port.onmessage=({data})=>{
     items.push({endTime:data.endTime,audio:data.audio})
     if(items.length===3){node.port.onmessage=null;done(items)}
    }
    source.connect(node).connect(context.destination)
    source.start()
    context.resume().catch(reject)
   })
   worker=new Worker('/speech-worker.js')
   const replies=await new Promise((resolve,reject)=>{
    const done=timeout(resolve,reject)
    worker.onerror=()=>reject(Error('speech worker load failed'))
    const values=[]
    worker.onmessage=({data})=>{
     if(data.failed)reject(Error('local speech model failed'))
     else if(data.ready)for(const f of frames)worker.postMessage({audio:f.audio,time:f.endTime,epoch:1},[f.audio.buffer])
     else if(values.push(data)===3){worker.onmessage=null;done(values)}
    }
   })
   return {times:frames.map(f=>f.endTime),replies}
  }finally{worker?.terminate();source?.disconnect();node?.disconnect();await context.close()}
 })
 assert.equal(result.times.length,3)
 for(let i=1;i<3;i++)assert.ok(Math.abs(result.times[i]-result.times[i-1]-.032)<.0001)
 assert.equal(result.replies.length,3)
 assert.ok(result.replies.every(r=>r.epoch===1&&Number.isFinite(r.prob)&&r.prob>=0&&r.prob<.5))
 console.log('PASS local worklet clock and bundled speech detector on generated silence')
 if(process.env.KPHIM_SPEECH_FIXTURE){
  await page.addScriptTag({url:origin+'/speech-sync.js'})
  const speech=await page.evaluate(async()=>{
   const ctx=new AudioContext({sampleRate:16000})
   const wav=await ctx.decodeAudioData(await (await fetch('/fixture.wav')).arrayBuffer())
   const sample=wav.getChannelData(0)
   const starts=[1,6.7,13.2,21.3,25.8,34,41.3,50.2,54.9,62.3,69.9,76.4]
   const pcm=new Float32Array(83*16000)
   for(const start of starts)pcm.set(sample,Math.round(start*16000))
   let first=0,last=sample.length-1
   while(first<last&&Math.abs(sample[first])<.015)first++
   while(last>first&&Math.abs(sample[last])<.015)last--
   const worker=new Worker('/speech-worker.js')
   const bins=Array(830).fill(null)
   let i=0
   try{
    await new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>reject(Error('speech fixture timed out')),90000)
     const next=()=>{
      if(i+512>pcm.length){clearTimeout(timer);resolve();return}
      const audio=pcm.slice(i,i+512),time=(i+256)/16000
      i+=512
      worker.postMessage({audio,time,epoch:1},[audio.buffer])
     }
     worker.onerror=()=>{clearTimeout(timer);reject(Error('worker failed'))}
     worker.onmessage=({data})=>{
      if(data.failed){clearTimeout(timer);reject(Error('model failed'))}
      else if(data.ready)next()
      else{
       const b=Math.round(data.time*10)
       if(b<bins.length)bins[b]=Math.max(bins[b]||0,data.prob)
       next()
      }
     }
    })
    const offsets=[-14,6].map(delay=>KPhimSync.estimate(starts.map(start=>({start:720+start+first/16000-delay,end:720+start+last/16000-delay,value:'Original speech'})),7200,bins))
    return {offsets,active:bins.filter(b=>b>.5).length}
   }finally{worker.terminate();await ctx.close()}
  })
  console.log('Generated dialogue activity',speech.active,'bins; measured delays',speech.offsets)
  assert.ok(speech.offsets.every((d,i)=>typeof d==='number'&&Math.abs(d-[-14,6][i])<=.5))
 }
 if(process.env.KPHIM_OBSERVE_FIXTURE){
  const observation=await page.evaluate(async()=>{
   const ctx=new AudioContext({sampleRate:16000}),wav=await ctx.decodeAudioData(await (await fetch('/fixture.wav')).arrayBuffer())
   const sample=wav.getChannelData(0)
   let first=0,last=sample.length-1
   while(first<last&&Math.abs(sample[first])<.015)first++
   while(last>first&&Math.abs(sample[last])<.015)last--
   await ctx.close()
   const starts=[1,6.7,13.2,21.3,25.8,34,41.3,50.2,54.9,62.3,69.9,76.4]
   const rows=starts.map(start=>({start:start+first/16000-6,end:start+last/16000-6,value:'Original speech'}))
   const video=document.createElement('video')
   const mediaURL=URL.createObjectURL(await (await fetch('/observe.wav')).blob())
   video.src=mediaURL;video.controls=true
   document.body.append(video)
   await new Promise((resolve,reject)=>{video.onloadedmetadata=resolve;video.onerror=reject})
   const samples=[]
   let stop
   try{
    const outcome=new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>resolve({samples,reason:'deadline'}),82000)
     stop=KPhimSync.observe(video,(start,bins,epoch)=>{
      const d=KPhimSync.estimate(rows,start,bins)
      samples.push({start,epoch,delay:d,frames:bins.length,valid:bins.filter(v=>v!=null).length})
      const a=samples.at(-1),b=samples.at(-2)
      if(b&&a.epoch===b.epoch&&typeof a.delay==='number'&&typeof b.delay==='number'&&Math.abs(a.delay-b.delay)<=.5){
       clearTimeout(timer);resolve({samples,reason:'matched'})
      }
     },()=>{clearTimeout(timer);resolve({samples,reason:'unavailable'})})
    })
    await video.play()
    await new Promise(r=>setTimeout(r,1800))
    video.pause()
    video.currentTime=10
    await new Promise(r=>video.addEventListener('seeked',r,{once:true}))
    if(Math.abs(video.currentTime-10)>.1)throw Error('fixture seek did not reach 10s')
    await video.play()
    return await outcome
   }finally{stop?.();video.pause();video.remove();URL.revokeObjectURL(mediaURL)}
  })
  console.log('Observed playback after seek',JSON.stringify(observation))
  assert.equal(observation.reason,'matched')
  assert.ok(observation.samples.every(s=>s.start>=95))
  assert.ok(observation.samples.slice(-2).every(s=>Math.abs(s.delay-6)<=.5))
 }
}finally{await browser.close();server.close()}
