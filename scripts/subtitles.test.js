import test from 'node:test'
import assert from 'node:assert/strict'
import '../public/subtitles.js'
const {identify,candidates,parse,merge,pair}=globalThis.KPhimSubs
const tv={media:'tv',imdb:'tt1234567',season:3}
test('IMDb, season and episode numbers must be unambiguous',()=>{
 assert.equal(identify(tv,'Tập 007').path,'series/tt1234567:3:7')
 for(const name of ['Tập 01-06','OVA','Full','Tập 00','1.5','Tập 2B'])assert.equal(identify(tv,name),undefined)
 for(const data of [{season:null},{season:0},{imdb:''},{media:null}])assert.equal(identify({...tv,...data},'01'),undefined)
 assert.equal(identify({...tv,media:'movie',items:[{}]},'Full').path,'movie/tt1234567')
 assert.equal(identify({...tv,media:'movie',items:[{},{}]},'Full'),undefined)
})
test('filter conflicting files, deduplicate and prefer a matching release',()=>{
 const eng={lang:'eng',url:'https://subs5.strem.io/en/download/test',season:3,episode:7,subtitleFileName:'Demo.S03E07.srt'}
 const list=[eng,eng,...[{lang:'vie'},{season:1},{episode:6},{subtitleFileName:'Demo.S02E07.srt'},{url:'https://example.com/file'}].map((d,i)=>({...eng,url:eng.url+i,...d}))]
 assert.deepEqual(candidates(list,identify(tv,'7'),'eng'),[eng])
 assert.deepEqual(pair([{releaseGroup:'a'},{releaseGroup:'b'}],[{releaseGroup:'b'}]),[1,0])
})
test('parse SRT/VTT, overlap, negative delay, no invalid cues',()=>{
 const a=parse('1\r\n00:00:01,000 --> 00:00:03,000\r\n<i>Hello</i>\r\n')
 const b=parse('WEBVTT\n\n00:01.000 --> 00:04.000 align:center\nXin chào')
 assert.deepEqual(merge([{lang:'eng',offset:-2,rows:a},{lang:'vie',offset:-.5,rows:b}]),[
 {start:0,end:.5,text:'Hello'},{start:.5,end:1,text:'Hello\nXin chào'},{start:1,end:3.5,text:'Xin chào'}])
 assert.throws(()=>parse('bad file'))
})
