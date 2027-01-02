import test from 'node:test'
import assert from 'node:assert/strict'
import {english,parse,collect,feeds} from '../lib/feed.js'
const is=(raw,playlist,channel,expected)=>{const r=english(raw,playlist,channel);assert.deepEqual(r&&[r.name,r.number,r.lang],expected,raw)}
test('official English titles',()=>{
 is('Crayon Shinchan (TV Series) - Episode 878 [English Sub]','','Muse Asia',['Crayon Shinchan (TV Series)',878,'Engsub'])
 is('Sasaki and Peeps - Episode 13 (S2E01) [English Sub]','','Muse Asia',['Sasaki and Peeps',13,'Engsub'])
 is('Ace of the Diamond actⅡ -Second Season- | Episode 25 [English Sub]','','Muse Asia',['Ace of the Diamond actⅡ -Second Season',25,'Engsub'])
 is('[ENG SUB] Generation to Generation EP01｜Zhou Yi Ran','FULL | MULTI SUB【Generation to Generation】','WeTV English',['Generation to Generation',1,'Đa phụ đề'])
 is('[MULTI SUB] Love Story in the 1970s EP02｜Chen Fei Yu','','WeTV English',['Love Story in the 1970s',2,'Đa phụ đề'])
 is("【ENG SUB】Let's Go EP05 | County Magistrate",'','WeTV English',["Let's Go",5,'Engsub'])
 is('【See you later...Maybe 囧徒之预演告别】EP01 | Hooked!','ENG SUB【See you later】','WeTV English',['See you later...Maybe',1,'Engsub'])
 is('【Multi | FULL】The Great Long March 伟大的长征 | EP60 | iQIYI','','iQIYI Official',['The Great Long March',60,'Đa phụ đề'])
 is("【Multi | FULL】The Lion's Secret 赖猫的狮子倒影| FULL02💗Hidden",'','iQIYI Official',["The Lion's Secret",2,'Đa phụ đề'])
 is('KING OF COMEDY 喜剧之王 |FULL 03⚠️Chen','','iQIYI Official',['KING OF COMEDY',3,'Đa phụ đề'])
})
test('skips clips, previews, bundles and unlabelled videos',()=>{
 for(const raw of ['《A Certain Dark Item》Anime Highlight [English Sub]','Us in Wonderland｜Preview EP09 [ENG SUB]','[ENG SUB/FULL] BLACK REALM EP01-EP20｜Framed','ENG SUB【Thirteen Types of Love 十三种爱情】EP01- EP18 | Zhang','Fairy Tail - Episode 01 [English Dub]','Some Show EP01'])is(raw,'','WeTV English',null)
})

const xml=(owner,titles,label='')=>'<feed xmlns:yt="y"><yt:channelId>'+owner+'</yt:channelId><title>'+label+'</title>'+titles.map((t,i)=>'<entry><yt:videoId>'+String(i).padStart(11,'a')+'</yt:videoId><yt:channelId>'+owner+'</yt:channelId><title>'+t+'</title><published>2026-12-01T00:00:00Z</published></entry>').join('')+'</feed>'
const titles=(channel,list,label)=>parse(xml('UCx',list,label),{channel,owner:'UCx',id:'PLx'}).map(r=>[r.title,r.genre,r.lang])
test('skip words match whole words only',()=>{
 is('[ENG SUB] Eclipse of the Heart EP03','','WeTV English',['Eclipse of the Heart',3,'Engsub'])
 is('[ENG SUB] Remember Me EP04','','WeTV English',['Remember Me',4,'Engsub'])
 is('[ENG SUB] Love Clip EP04','','WeTV English',null)
 is('[ENG SUB] Love EP04 Members Only','','WeTV English',null)
 assert.deepEqual(titles('WeTV Vietnam',['VIETSUB | Eclipse | Tập 2']),[['Eclipse · Tập 2','Phim bộ','Vietsub']])
})
test('Ani-One and Tropics titles',()=>{
 assert.deepEqual(titles('Ani-One Vietnam',['《Haikyu!!⟫ Tập 19 - Vietsub【Ani-One Vietnam】','《Otaku Elf⟫ Tập 12 Vietsub【Ani-One Vietnam】']),
  [['Haikyu!! · Tập 19','Anime','Vietsub'],['Otaku Elf · Tập 12','Anime','Vietsub']])
 assert.deepEqual(titles('Tropics Anime Asia',['【Vietsub】《Death Note》｜Tập 01｜TROPICS ENTERTAINMENT','【English Sub】《Shiny and Moony》｜Episode 07｜TROPICS ENTERTAINMENT']),
  [['Death Note · Tập 1','Anime','Vietsub']])
})
test('Vietnamese bundles are not stored as their first episode',()=>{
 assert.deepEqual(titles('YOUKU Vietnam',['[VIETSUB] Phim A - Tập 1-10','[VIETSUB] Phim A - Tập 01 - 2026 | Tập mới']),[['Phim A · Tập 1','Phim bộ','Vietsub']])
})
test('a failed feed is retried once and the deadline is kept',async()=>{
 const calls=new Map(),warn=console.warn
 console.warn=()=>{}
 try{
  const load=async f=>{calls.set(f.id,(calls.get(f.id)||0)+1);if(calls.get(f.id)===1)throw Error('503');return xml(f.owner,[])}
  assert.equal((await collect(load,{pause:1})).success,feeds.length)
  assert.ok([...calls.values()].every(n=>n===2))
  let late=0
  await collect(async()=>{late++;throw Error()},{end:Date.now()-1})
  assert.equal(late,0)
 }finally{console.warn=warn}
})
test('scheduled premieres wait until they have aired',()=>{
 const stats=n=>xml('UCx',['[VIETSUB] Phim A - Tập 2']).replace('</entry>','<media:group><media:community><media:statistics views="'+n+'"/></media:community></media:group></entry>')
 assert.equal(parse(stats(0),{channel:'YOUKU Vietnam',owner:'UCx',id:'PLx'}).length,0)
 assert.equal(parse(stats(5),{channel:'YOUKU Vietnam',owner:'UCx',id:'PLx'}).length,1)
})
