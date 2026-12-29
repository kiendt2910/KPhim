class SpeechFrames extends AudioWorkletProcessor {
 constructor(){
  super()
  this.frame=new Float32Array(512)
  this.n=0
 }
 process([input]){
  if(input.length){
   for(let i=0;i<input[0].length;i++){
    this.frame[this.n++]=input[0][i]
    if(this.n===512){
     this.port.postMessage({audio:this.frame,endTime:(currentFrame+i+1)/sampleRate},[this.frame.buffer])
     this.frame=new Float32Array(512)
     this.n=0
    }
   }
  }
  return true
 }
}
registerProcessor('speech-frames',SpeechFrames)
