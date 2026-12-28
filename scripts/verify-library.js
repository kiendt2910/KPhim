import library from '../api/library.js'
import assert from 'node:assert/strict'
async function read(query){
 const res={status(n){this.code=n;return this},json(x){this.result=x},setHeader(){},end(){}}
 const start=Date.now()
 await library({query:Object.fromEntries(new URLSearchParams(query))},res)
 console.log(query,res.code||200,Date.now()-start,res.result?.rows?.length)
 assert.equal(res.code,undefined)
 return res.result
}
const options=await read({facets:1})
console.log(options.genres.length)
assert.ok(options.genres.includes('Hành động'))
const home=await read({})
assert.equal(home.rows.length,40)
assert.equal(new Set(home.rows.map(r=>r.family||r.id)).size,40)
const filtered=await read({country:'Mỹ',genre:'Hành động',year:2024})
assert.ok(filtered.rows.length&&filtered.rows.every(r=>r.genres.includes('Hành động')&&r.data.year==='2024'))
for(const q of ['toy story','nhung nguoi con sot lai','harry potter']){
 const found=await read({q})
 const hit=found.rows.find(r=>r.family)
 assert.ok(hit)
 const {rows}=await read({familyOf:hit.id})
 console.log(hit.label,rows.map(r=>r.part))
 assert.ok(rows.length>1&&rows.every((r,i)=>r.family===hit.family&&(!i||r.part>rows[i-1].part)))
 const saved=await read({ids:rows.slice(0,2).map(r=>r.id).join(',')})
 assert.equal(saved.rows.length,2)
}
assert.equal((await read({q:'zzzzzz000000zzzzzz'})).rows.length,0)
await read({spotlight:'1'})


