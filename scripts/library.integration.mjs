// Uses the optional test DB described in members.integration.mjs.
// node --experimental-test-module-mocks scripts/library.integration.mjs
import {PGlite} from '../node_modules/.member-tests/node_modules/@electric-sql/pglite/dist/index.js'
import {mock} from 'node:test'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const pg=new PGlite()
for(const f of ['schema','labels','metadata','popularity'])await pg.exec(fs.readFileSync('scripts/'+f+'.sql','utf8'))
// Nested fragments, like the real driver.
const frag=(parts,args)=>({parts,args,then(ok,no){
 const values=[]
 const text=function build(q){return q.parts.reduce((s,p,i)=>{
  if(!i)return p
  const v=q.args[i-1]
  return s+(v?.parts?build(v):'$'+values.push(v))+p},'')}(this)
 return pg.query(text,values).then(r=>r.rows).then(ok,no)
}})
const sql=Object.assign((parts,...args)=>frag(parts,args),{query:async(text,args)=>(await pg.query(text,args)).rows})
mock.module('@neondatabase/serverless',{exports:{neon:()=>sql}})
process.env.DATABASE_URL='fixture'
globalThis.fetch=async()=>{throw Error('offline')}
const library=(await import('../api/library.js')).default
const {relink,revive}=await import('../lib/relink.js')
const ask=async query=>{
 const res={status(n){this.code=n;return this},json(x){this.body=x},setHeader(){},end(){}}
 await library({query},res)
 assert.equal(res.code,undefined)
 return res.body.rows.map(r=>r.data.name+(r.playable?'':' *'))
}
const add=(key,playable,data)=>pg.query(`WITH m AS (INSERT INTO movies(identity_key,modified,data,search_text,playable) VALUES($1,now(),$2,$3,$4) RETURNING id)
 INSERT INTO movie_sources SELECT 'nc',$5,id FROM m`,[key,JSON.stringify({language:'Vietsub',progress:'FULL',...data}),data.search,playable,key])
await add('hidden',false,{name:'Xiềng Xích',original:'Chained',year:'2011',duration:'94 Phút',kind:'Phim lẻ',search:'xieng xich chained 2011'})
await add('visible',true,{name:'Xiềng Xích Khác',original:'Other',year:'2001',kind:'Phim lẻ',search:'xieng xich khac other 2001'})
await add('only',false,{name:'Magic Kaito',original:'',year:'2014',kind:'Phim bộ',progress:'Hoàn tất (12/12)',search:'magic kaito 2014'})
assert.deepEqual(await ask({}),['Xiềng Xích Khác'])
assert.deepEqual(await ask({kind:'Phim lẻ'}),['Xiềng Xích Khác'])
for(const sort of ['relevance','new','week','updated'])assert.deepEqual(await ask({q:'xieng xich',sort}),['Xiềng Xích Khác','Xiềng Xích *'],sort)
assert.deepEqual(await ask({q:'magic kaito'}),['Magic Kaito *'])
// PhimAPI publishes the film later: the next sync links it.
const fresh={name:'Xiềng Xích',origin_name:'Chained',slug:'xieng-xich',year:2012,type:'single',episode_current:'Full',time:'94 phút',lang:'Vietsub',tmdb:{id:null,type:null},category:[{name:'Hình Sự'}],country:[{name:'Âu Mỹ'}]}
assert.equal(await revive(sql,[{...fresh,slug:'other',name:'Khác',origin_name:'Nope'}]),0)
assert.equal(await revive(sql,[fresh]),1)
assert.equal(await revive(sql,[fresh]),0)
assert.deepEqual(await ask({q:'hinh su'}),['Xiềng Xích'])
assert.deepEqual((await pg.query("SELECT slug FROM movie_sources WHERE provider='kk'")).rows,[{slug:'xieng-xich'}])
// Stremio references: IMDb ID, TMDB ID, then title and year. Hidden titles never match.
const stremio=async query=>{
 const res={status(n){this.code=n;return this},json(x){this.body=x},setHeader(){},end(){}}
 await library({query},res);return res.code||res.body.rows.map(r=>[r.ref,r.data.name])
}
await add('t:movie:278',true,{name:'Nhà Tù',original:'Shawshank',year:'1994',kind:'Phim lẻ',search:'nha tu shawshank 1994'})
await add('source:nc:im',true,{name:'Có Mã',original:'With Id',imdb:'tt7654321',year:'1999',kind:'Phim lẻ',search:'co ma with id 1999'})
assert.deepEqual(await stremio({stremio:'movie/tt0111161/278,movie/tt7654321,movie/tt9999999'}),[['tt0111161','Nhà Tù'],['tt7654321','Có Mã']])
assert.deepEqual(await stremio({stremio:'movie/tt2000000',name:'Other',year:'2001'}),[['tt2000000','Xiềng Xích Khác']])
assert.deepEqual(await stremio({stremio:'series/tt2000001',name:'Magic Kaito',year:'2014'}),[])
assert.equal(await stremio({stremio:'x'}),400)
// The whole shipped list on a database of realistic size.
const pairs=JSON.parse(fs.readFileSync('lib/relinks.json'))
await pg.query(`INSERT INTO movies(identity_key,modified,data,search_text) SELECT 'bulk'||i,now(),'{"kind":"Phim lẻ","year":"2012"}',repeat('ten phim ',20)||i FROM generate_series(1,15000) i`)
await pg.query(`INSERT INTO movie_sources SELECT 'nc',x.slug,m.id FROM unnest($1::text[]) WITH ORDINALITY x(slug,n) JOIN movies m ON m.identity_key='bulk'||x.n`,[pairs.map(p=>p[0])])
let t=Date.now()
const shown=await relink(sql)
console.log('relink',shown,'of',pairs.length,Date.now()-t+'ms')
assert.ok(shown>pairs.length*.99)
t=Date.now();await revive(sql,Array.from({length:300},(_,i)=>({...fresh,slug:'n'+i,name:'Phim số '+i,origin_name:'Film number '+i})))
console.log('revive 300 names',Date.now()-t+'ms')
console.log('PASS')
