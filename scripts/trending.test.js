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
