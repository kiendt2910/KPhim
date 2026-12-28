import test from 'node:test'
import assert from 'node:assert/strict'
import {english} from '../lib/feed.js'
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
