import test from 'node:test'
import assert from 'node:assert/strict'
import {interleaveCharts,trendingIds} from '../lib/trending.js'
import '../public/spotlight.js'

test('chart preserves upstream order, drops absent titles, wrong types and duplicate seasons',()=>{
 const row=(id,chart_type,imdb,family)=>({id,chart_type,imdb,family,data:{name:'Film '+id}})
 const rows=[row(5,'movie','b'),row(4,'tv','x','tv:1'),row(3,'tv','x','tv:1'),
  row(2,'movie','a'),row(1,'tv','c'),row(6,'tv','y','tv:1')]
 const hot=interleaveCharts(rows,['absent','a','c','b'],['x','y'])
 assert.deepEqual(hot.map(r=>r.id),[2,4,5])
 const recent=row(7,'movie','d')
 const picks=globalThis.chooseSpotlight([recent,...hot.reverse()])
 assert.deepEqual(picks.map(r=>r.id),[2,4,5,7])
 assert.equal(picks[0].reason,'trending')
 assert.equal(globalThis.chooseSpotlight([recent])[0].reason,'recent')
})
test('one unavailable chart does not block the other',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.includes('/series/'))throw Error('offline')
  return Response.json({metas:['tt1234567','tt1234567','bad'].map(id=>({id,type:'movie'}))})
 })
 assert.deepEqual(await trendingIds('series'),[])
 assert.deepEqual(await trendingIds('movie'),['tt1234567'])
})

test('weekly views lead, new titles fill only remaining slots, unavailable and duplicates are excluded',()=>{
 const row=(id,recent,starts,family)=>({id,recent,starts,family,data:{name:'Fixture '+id},modified:'2026-12-29',playable:true})
 const picks=globalThis.chooseSpotlight([row(1,true,0),row(2,true,0),row(3,true,0),row(4,false,12),row(5,false,8),row(6,false,3),{...row(7,true,999),playable:false}],()=>.99)
 assert.deepEqual(picks.map(r=>r.id),[4,5,6,1,2])
 assert.deepEqual(picks.map(r=>r.reason),['weekly','weekly','weekly','recent','recent'])
 assert.deepEqual(globalThis.chooseSpotlight([]),[])
})

test('real weekly starts and chart trends fill the banner before recent titles',()=>{
 const row=(id,extra)=>({id,playable:true,data:{name:'Fixture '+id},...extra})
 const rows=[row(1,{starts:10,recent:false}),row(2,{starts:8,recent:false}),row(3,{trend:1,recent:false}),row(4,{trend:2,recent:false}),row(5,{trend:3,recent:false}),row(6,{recent:true})]
 assert.deepEqual(globalThis.chooseSpotlight(rows,()=>.99).map(r=>r.id),[1,2,3,4,5])
})
