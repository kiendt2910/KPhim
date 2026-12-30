import test from 'node:test'
import assert from 'node:assert/strict'
import {identity,fetchMeta,metadata,chart} from '../lib/metadata.js'
import {genres} from '../lib/labels.js'
const row={id:1000001,identity_key:'t:movie:42:1',imdb:'tt1234567'}
process.env.TMDB_READ_TOKEN='fixture'
process.env.OMDB_API_KEY='fixture'
test('movie identity and normalized genres',()=>{
 assert.equal(identity('source:vs:42'),null)
 assert.equal(identity('t:tv:42:2'),'tv/42')
 assert.deepEqual(genres(['Animation','Hoạt hình','Chưa có thể loại','Unknown']),['Hoạt hình'])
})
test('correct title, logo, art, IMDb and Rotten Tomatoes from exact IDs',async t=>{
 t.mock.method(globalThis,'fetch',async url=>{
  const u=new URL(url)
  if(u.hostname==='api.themoviedb.org'){
   assert.equal(u.pathname,'/3/movie/42')
   return Response.json({id:42,title:'Phim',poster_path:'/poster.jpg',backdrop_path:'/scene.jpg',external_ids:{imdb_id:row.imdb},genres:[{name:'Phim Hành động'}],images:{logos:[{iso_639_1:'vi',file_path:'/logo.png'}]}})
  }
  assert.equal(u.searchParams.get('i'),row.imdb)
  return Response.json({Response:'True',imdbID:row.imdb,imdbRating:'8.6',Ratings:[{Source:'Rotten Tomatoes',Value:'92%'}]})
 })
 const m=await fetchMeta(row,true,true)
 assert.equal(m.name,'Phim')
 assert.equal(m.rating,'8.6')
 assert.equal(m.rt,'92%')
 assert.deepEqual(m.genres,['Hành động'])
 assert.ok(m.logo.endsWith('logo.png')&&m.image.endsWith('scene.jpg')&&m.poster.endsWith('poster.jpg'))
})
test('reject foreign identity and preserve fallback when services fail',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({id:42,external_ids:{imdb_id:'tt7777777'},Response:'True',imdbID:'tt7777777',imdbRating:'9'}))
 assert.deepEqual(await fetchMeta(row,true,true),{imdb:row.imdb})
 globalThis.fetch=async()=>{throw Error('offline')}
 assert.deepEqual(await fetchMeta(row,true,true),{imdb:row.imdb})
})
test('cache hits and exhausted budgets do not call providers',async t=>{
 const spy=t.mock.method(globalThis,'fetch',async()=>Response.json({}))
 const cache=async()=>[{...row,fresh:true,payload:{rating:'8.5'}}]
 assert.equal((await metadata(cache,[row.id],true))[0].meta.rating,'8.5')
 const exhausted=async s=>s[0].startsWith('select')?[row]:[]
 await metadata(exhausted,[row.id],true)
 assert.deepEqual(await chart(exhausted),[])
 assert.equal(spy.mock.callCount(),0)
})
