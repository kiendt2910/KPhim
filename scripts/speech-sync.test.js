import test from 'node:test'
import assert from 'node:assert/strict'
import '../public/speech-sync.js'
const {estimate}=globalThis.KPhimSync
const starts=[0,35,90,157,201,260,318,352,395,443,501,548,610,650]
const bins=Array.from({length:700},(_,i)=>Number(starts.some((x,j)=>i>=x&&i<x+15+j%4*4)))
function rows(delay){
 return starts.map((x,j)=>({start:720+x/10-delay,end:720+(x+15+j%4*4)/10-delay,value:'Test'}))
}
test('independent delays on a movie timeline after a seek',()=>{
 for(const delay of [-14,6,0,1.2,-.3,45,-50]){
  assert.equal(estimate(rows(delay),7200,bins),delay)
 }
})
test('abstain on silence, gaps, short samples, continuous noise and repeated patterns',()=>{
 const cues=rows(2)
 for(const sample of [bins.map(()=>0),bins.map(()=>1),bins.slice(0,420),bins.map((v,i)=>i%3?v:null)]){
  assert.equal(estimate(cues,7200,sample),null)
 }
 assert.equal(estimate([...cues,...rows(92)],7200,bins),2)
 assert.equal(estimate([...cues,...rows(82)],7200,bins),2)
 assert.equal(estimate([...rows(-45),...rows(45)],7200,bins),null)
 assert.equal(estimate(rows(100),7200,bins),null)
 assert.equal(estimate(cues.map(c=>({...c,value:'[Music]'})),7200,bins),null)
})

test('audio frame timestamp compensates queue delay and rejects previous seek samples',()=>{
 const {frameTime}=globalThis.KPhimSync
 assert.ok(Math.abs(frameTime(267,20,19.9,18)-266.884)<1e-8)
 assert.equal(frameTime(267,20,19.9,19.9),null)
 assert.equal(frameTime(267,20,19.5,18),null)
 assert.equal(frameTime(267,20,20.2,18),null)
 assert.equal(frameTime(267,20,NaN,18),null)
})
