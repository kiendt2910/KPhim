import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePartner,savePartners,collectPartners} from '../lib/partners.js'
import {combine,resolve,checkEmbed,directHls} from '../lib/playback.js'
test('use only supplied HLS on known hosts and preserve it when merging embeds',()=>{
 const hls='https://a.kvp1226.com/demo/index.m3u8'
 assert.equal(directHls(hls),hls)
 const newHost='https://v7.kkphimplayer261206.com/demo/index.m3u8'
 assert.equal(directHls(newHost),newHost)
 for(const host of ['v7.kkphimplayer261206.com.invalid','v7.kkphimplayer261207.com','v7.kkphimplayer261206.com:8888'])
  assert.equal(directHls(newHost.replace('v7.kkphimplayer261206.com',host)),undefined)
 for(const url of ['https://example.org/index.m3u8','http://a.kvp1226.com/demo/index.m3u8',hls+'.html',undefined])
  assert.equal(directHls(url),undefined)
 const kk=combine([{provider:'KK',items:[{name:'Tập 01',url:'first',hls}]}])
 const both=combine([kk,{provider:'Other',items:[{name:'1',url:'second'}]}])
 assert.equal(both.items[0].options[0].hls,hls)
 assert.equal(both.items[0].options.length,2)
})

const sample=()=>({movie:{slug:'demo',name:'Demo',tmdb:{type:'tv',id:123,season:2}},
 episodes:[{server_name:'Vietsub #1',server_data:[{name:'01',link_embed:'https://playembed.vip/player/test/sub'}]}]})
const parse=d=>parsePartner('vod','demo',d)
test('check only the selected episode and distinguish blocked, unavailable and unknown',async t=>{
 const result=combine([parse(sample())])
 let response
 const mock=t.mock.method(globalThis,'fetch',async()=>response)
 const check=()=>checkEmbed(result,'Tập 1','VodPhim')
 assert.equal(await checkEmbed(result,'2','VodPhim'),'unknown')
 assert.equal(mock.mock.callCount(),0)
 response=new Response(null,{status:403})
 assert.equal(await check(),'unknown')
 const other=combine([{provider:'VSMOV',items:[{name:'01',url:'https://v8.streamvsmov.com/video/demo'}]}])
 assert.equal(await checkEmbed(other,'01','VSMOV'),'failed')
 for(const status of [401,404,410,451,503]){
  response=new Response(null,{status})
  assert.equal(await check(),'failed')
 }
 response=new Response(null,{headers:{'X-Frame-Options':'SAMEORIGIN'}})
 assert.equal(await check(),'failed')
 response=new Response(null,{headers:{'Content-Security-Policy':'frame-ancestors *'}})
 assert.equal(await check(),'available')
 response=new Response(null,{status:302})
 assert.equal(await check(),'unknown')
})
test('Vietsub only, separate seasons, no trailer, or fake host',()=>{
 const d=sample()
 assert.equal(parse(d).record.key,'t:tv:123:2')
 for(const mutate of [
  x=>x.movie.status='trailer',x=>x.movie.category=[{name:'18+'}],
  x=>x.episodes[0].server_name='Thuyết minh',x=>x.episodes[0].server_data[0].name='Teaser',
  x=>x.episodes[0].server_data[0].link_embed='https://playembed.vip.invalid/player/test/sub'
 ]){
  const modified=sample();mutate(modified);assert.equal(parse(modified),undefined)
 }
})
test('merge exact episode numbers, retain specials and legacy episode order',()=>{
 const merged=combine([{provider:'A',items:[{name:'Tập 1',url:'a'},{name:'1-3',url:'b'}]},parse(sample())])
 assert.equal(merged.items.length,2)
 assert.equal(merged.items[0].options.length,2)
 assert.equal(merged.items[1].options.length,1)
})
test('provider failure isolated and mismatched season rejected at playback',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('vsmov'))throw Error()
  return Response.json(url.includes('/phim/demo')?sample():{items:[{slug:'demo'}]})
 })
 const batch=await collectPartners()
 assert.equal(batch.records.length,1)
 assert.equal(batch.report.vs.errors,1)
 const row={sources:[{provider:'vs',slug:'demo'},{provider:'vod',slug:'demo'}],identity_key:'t:tv:123:2'}
 assert.equal((await resolve(row)).items.length,1)
 row.identity_key='t:tv:123:1'
 assert.equal((await resolve(row)).items.length,0)
})
test('storage guard blocks write',async()=>{
 await assert.rejects(savePartners(async()=>[{bytes:390000000}],{records:[{}]}),/Storage safety/)
})

test('unknown or conflicting season never maps to an arbitrary season',()=>{
 const d=sample()
 d.movie.tmdb.season=null
 assert.equal(parse(d).record.key,'source:vod:demo')
 d.movie.name='[Mùa 2] Demo'
 assert.equal(parse(d).record.key,'t:tv:123:2')
 d.movie.tmdb.season=1
 assert.equal(parse(d).record.key,'source:vod:demo')
 delete d.movie.tmdb
 assert.equal(parse(d).record.key,'source:vod:demo')
 d.episodes[0].server_data[0].link_embed='https://s4.streamvsmov.com/video/abc'
 assert.equal(parsePartner('vs','demo',d).record.key,'source:vs:demo')
})

test('combine PhimAPI and permitted Nguồn C even when PhimAPI is available',async t=>{
 let allowed=true
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.startsWith('https://phimapi.com/phim/'))return Response.json({episodes:[{server_name:'Vietsub',server_data:[{name:'01',link_embed:'https://player.phimapi.com/player/?url=https://example.org/1'}]}]})
  if(url.startsWith('https://phim.nguonc.com/'))return Response.json({movie:{episodes:[{server_name:'Vietsub',items:[{name:'Tập 1',embed:'https://embed.streamc.xyz/embed.php?hash=one'}]}]}})
  return new Response(null,{headers:allowed?{}:{'x-frame-options':'DENY'}})
 })
 const row={sources:[{provider:'kk',slug:'a'},{provider:'nc',slug:'b'}]}
 const providers=async()=> (await resolve(row)).items[0].options.map(o=>o.provider)
 assert.deepEqual(await providers(),['PhimAPI','Nguồn C'])
 allowed=false
 assert.deepEqual(await providers(),['PhimAPI'])
})
