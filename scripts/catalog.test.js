import test from 'node:test'
import assert from 'node:assert/strict'
import {buildCatalog} from '../lib/catalog.js'
import {resolve} from '../lib/playback.js'
import {relinkRows} from '../lib/relink.js'
const film=(name,original,extra={})=>({name,original_name:original,slug:'nc-film',year:2018,current_episode:'FULL',total_episodes:1,time:'110 phút',language:'Vietsub + Lồng Tiếng',tmdb:{id:493006,type:'movie'},...extra})
const other=(name,origin,extra={})=>({name,origin_name:origin,slug:'kk-film',year:2018,type:'hoathinh',episode_current:'Full',time:'110 phút',lang:'Vietsub',tmdb:{id:null,type:null},category:[],country:[],...extra})
const linked=(a,b)=>buildCatalog([a],[b]).movies[0].playable
const nc=film('Detective Conan Movie 22: Zero The Enforcer','Meitantei Conan Movie 22: Zero no Shikkounin')
const kk=other('Thám Tử Lừng Danh Conan 22: Kẻ Hành Pháp Zero','Case Closed: Zero the Enforcer')
test('links a film whose franchise is named differently',()=>{
 assert.equal(linked(nc,kk),true)
 assert.deepEqual(relinkRows(buildCatalog([nc],[kk]).movies).map(r=>[r.nc,r.kk]),[['nc-film','kk-film']])
})
test('never links a different film',()=>{
 for(const extra of [{year:2019},{time:'60 phút'},{tmdb:{id:'7',type:'movie'}},{episode_current:'Tập 5'},{lang:'Thuyết Minh'}])
  assert.equal(linked(nc,{...kk,...extra}),false,JSON.stringify(extra))
 // Same subtitle, different franchise.
 const a={tmdb:null,time:null}
 assert.equal(linked(film('Cõi Gián Đoạn: Sự Tái Sinh','Home Sweet Home: The New Rebirth',a),other('Khủng Long: Sự Tái Sinh','Jurassic World: The New Rebirth',a)),false)
 assert.equal(linked(film('Người Dơi: Đêm Trường Halloween, Phần 1','Batman: The Long Halloween, Part One',a),other('Người Dơi: Đêm Trường Halloween, Phần 2','Batman: The Long Halloween, Part Two',a)),false)
})
test('an ambiguous name is left alone',()=>{
 const copy={...nc,slug:'nc-copy',tmdb:{id:9,type:'movie'}}
 assert.equal(buildCatalog([nc,copy],[kk]).movies.some(m=>m.playable),false)
})
test('a film Nguồn C refuses to embed plays from PhimAPI',async t=>{
 const asked=[]
 t.mock.method(globalThis,'fetch',async url=>{
  asked.push(url)
  if(url.startsWith('https://phim.nguonc.com/'))return Response.json({movie:{...nc,episodes:[{server_name:'Vietsub #1',items:[{name:'Full',embed:'https://embed4.streamc.xyz/embed.php?hash=a1'}]}]}})
  if(url.includes('streamc.xyz'))return new Response('',{status:403})
  if(url.startsWith('https://phimapi.com/phim/kk-film'))return Response.json({movie:{},episodes:[{server_name:'Vietsub',server_data:[{name:'Full',link_embed:'https://player.phimapi.com/player/?url=https://x.test/a'}]}]})
  // Only the film's own title finds it, like the real search.
  if(decodeURIComponent(url).includes('keyword=Zero The Enforcer'))return Response.json({data:{items:[kk]}})
  return Response.json({data:{items:[]}})
 })
 const r=await resolve({data:{},sources:[{provider:'nc',slug:'nc-film'}]})
 assert.equal(r.provider,'PhimAPI')
 assert.ok(!asked.some(u=>u.includes('streamc')&&u.includes('nguonc')))
})
