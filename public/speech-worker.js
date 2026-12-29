// Local speech activity only. Audio frames are never sent to a server.
importScripts('/vendor/speech/ort.wasm.min.js')
ort.env.wasm.numThreads=1
ort.env.wasm.wasmPaths='/vendor/speech/'
const sr=new ort.Tensor('int64',[16000n])
let session,state,epoch,tail
async function start(){
 session=await ort.InferenceSession.create('/vendor/speech/silero_vad_v5.onnx',{executionProviders:['wasm']})
 postMessage({ready:true})
}
start().catch(()=>postMessage({failed:true}))
let queue=Promise.resolve()
onmessage=({data})=>{
 queue=queue.then(async()=>{
  if(data.epoch!==epoch){
   epoch=data.epoch
   state=new ort.Tensor('float32',new Float32Array(256),[2,1,128])
   tail=new Float32Array(64)
  }
  const block=new Float32Array(576)
  block.set(tail)
  block.set(data.audio,64)
  tail=block.slice(-64)
  const out=await session.run({sr,state,input:new ort.Tensor('float32',block,[1,576])})
  state=out.stateN
  postMessage({epoch,time:data.time,prob:out.output.data[0]})
 }).catch(()=>postMessage({failed:true}))
}
