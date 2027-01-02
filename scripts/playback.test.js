import test from 'node:test'
import assert from 'node:assert/strict'
import {resolve} from '../lib/playback.js'
const row={identity_key:'t:tv:5:1',sources:[{provider:'kk',slug:'a'},{provider:'vod',slug:'a'},{provider:'vs',slug:'a'}]}
const vod={movie:{name:'A',slug:'a',type:'series',tmdb:{id:'5',type:'tv',season:1}},episodes:[{server_name:'Vietsub',server_data:[{name:'Tập 1',link_embed:'https://playembed.vip/player/a'}]}]}
const kk={movie:{},episodes:[{server_name:'Vietsub',server_data:[{name:'Tập 1',link_embed:'https://player.phimapi.com/player/?url=https://x.test/a'}]}]}
async function run(answers,patience){
 const real=globalThis.fetch,started=Date.now()
 globalThis.fetch=async(url,{signal})=>{
  const [body,delay]=answers[new URL(url).hostname]
  await new Promise((done,fail)=>{const t=setTimeout(done,delay);signal?.addEventListener('abort',()=>{clearTimeout(t);fail(Error('timeout'))})})
  if(!body)throw Error('down')
  return Response.json(body)
 }
 try{const result=await resolve(row,patience);return {names:result.items[0]?.options.map(o=>o.provider),ms:Date.now()-started}}
 finally{globalThis.fetch=real}
}
test('a hanging provider does not hold up the others',async()=>{
 const r=await run({'phimapi.com':[kk,10],'api.xink.pro':[vod,10],'vsmov.com':[null,1500]},150)
 assert.deepEqual(r.names,['PhimAPI','VodPhim'])
 assert.ok(r.ms<1000,String(r.ms))
})
test('keeps waiting while nothing is playable',async()=>{
 const r=await run({'phimapi.com':[null,10],'api.xink.pro':[vod,400],'vsmov.com':[null,1500]},50)
 assert.deepEqual(r.names,['VodPhim'])
 assert.ok(r.ms<1200,String(r.ms))
})
