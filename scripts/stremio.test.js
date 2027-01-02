import test from 'node:test'
import assert from 'node:assert/strict'
import {parseRefs,matchRefs,matchTitle} from '../lib/stremio.js'
const row=(id,identity_key,data,part=null)=>({id,identity_key,part,family:null,data})
test('reads only well-formed references',()=>{
 assert.deepEqual(parseRefs("movie/tt0111161/278,series/tt0903747,movie/tt1';drop,other/tt1234567"),[
  {type:'movie',imdb:'tt0111161',key:'t:movie:278'},{type:'series',imdb:'tt0903747',key:null}])
})
test('prefers the TMDB ID and opens the first season',()=>{
 const rows=[row(3,'t:movie:9',{imdb:'tt0903747'}),row(2,'t:tv:1396:2',{},2),row(1,'t:tv:1396:1',{},1)]
 assert.deepEqual(matchRefs(parseRefs('series/tt0903747/1396'),rows).map(r=>[r.id,r.ref]),[[1,'tt0903747']])
 assert.equal(matchRefs(parseRefs('movie/tt0903747'),rows)[0].id,3)
 assert.deepEqual(matchRefs(parseRefs('movie/tt7777777/5'),rows),[])
})
test('a title match needs the same year and format, and one candidate',()=>{
 const [movie]=parseRefs('movie/tt1000001'),[series]=parseRefs('series/tt1000002')
 const film=row(1,'source:nc:a',{original:'Chained',year:'2012',kind:'Phim lẻ'})
 const show=row(2,'source:nc:b',{original:'Chained (Season 1)',year:'2012',kind:'Phim bộ'})
 assert.equal(matchTitle(movie,'Chained','2012',[film,show])[0].id,1)
 assert.equal(matchTitle(series,'Chained','2012',[film,show])[0].id,2)
 assert.deepEqual(matchTitle(movie,'Chained','2011',[film]),[])
 assert.deepEqual(matchTitle(movie,'Chained','2012',[film,{...film,id:9}]),[])
 assert.deepEqual(matchTitle(movie,'Chained','2012',[row(1,'source:nc:a',{...film.data,imdb:'tt5555555'})]),[])
 assert.deepEqual(matchTitle(parseRefs('movie/tt1000001/77')[0],'Chained','2012',[row(1,'t:movie:78',film.data)]),[])
})
