import {test} from 'node:test'
import assert from 'node:assert/strict'
import {genres,group,finalize} from '../lib/labels.js'
const show=(id,season,name='Phim mẫu')=>({name,tmdb:{type:'tv',id,season}})
test('no guessed genres and no format masquerading as genre',()=>{
 assert.deepEqual(genres(['Phim bộ · TV Shows',null,'Chương Trình Truyền Hình']),[])
 assert.deepEqual(genres(['Hành Động · hành động','Hài Hước | Tâm Lý']),['Hành động','Hài hước','Tâm lý'])
})
test('no name-only match, no automatic first season, no specials',()=>{
 assert.equal(group({name:'Phim mẫu (Phần 1)'}),null)
 assert.equal(group(show(90,null)),null)
 assert.equal(group(show(90,0)),null)
 assert.equal(group(show(90,1,'Phim mẫu (Phần 2)')),null)
 assert.equal(group(show(90,null,'Phim mẫu (Phần 2)')).part,2)
 const rows=finalize([group(show(90,1)),group(show(91,2))])
 assert.ok(rows.every(r=>!r.family))
})
test('separate remakes and preserve numeric ordering',()=>{
 const parts=[10,2,1].map(n=>group(show(10,n)))
 const rows=finalize([...parts,group(show(11,1)),group(show(11,2))])
 assert.notEqual(rows[0].family,rows.at(-1).family)
 assert.deepEqual(parts.sort((a,b)=>a.part-b.part).map(p=>p.part),[1,2,10])
})
test('ambiguous duplicate seasons stay separate',()=>{
 assert.ok(finalize([group(show(1,1)),group(show(1,1))]).every(x=>!x.family))
})
test('film membership is ID-specific and ordered',()=>{
 const film=id=>group({name:'Same name',tmdb:{type:'movie',id}})
 assert.equal(film(987654),null)
 assert.equal(film(863).part,2)
 assert.equal(film(862).family,film(863).family)
 assert.notEqual(group(show(862,1)).family,film(862).family)
})
