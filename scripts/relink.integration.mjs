// Uses the optional test DB described in members.integration.mjs.
import {PGlite} from '../node_modules/.member-tests/node_modules/@electric-sql/pglite/dist/index.js'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import {relink} from '../lib/relink.js'
const pg=new PGlite()
await pg.exec(fs.readFileSync('scripts/schema.sql','utf8'))
await pg.exec(`INSERT INTO movies(identity_key,modified,data,search_text,playable) VALUES
 ('a',now(),'{"name":"Hidden","year":"2018"}','hidden',false),
 ('b',now(),'{"name":"Visible"}','visible',true),
 ('c',now(),'{"name":"Adult","adult":true}','adult',false);
 INSERT INTO movie_sources(provider,slug,movie_id) SELECT 'nc','nc-'||identity_key,id FROM movies;`)
const rows=['a','b','c','missing'].map(k=>({nc:'nc-'+k,kk:'kk-'+k,data:{genre:'Hoạt hình',country:null},search:'new '+k}))
const sql={query:async(text,args)=>(await pg.query(text,args)).rows}
const run=()=>relink(sql,rows)
assert.equal(await run(),1)
const all=(await pg.query('SELECT identity_key k,data,playable,search_text FROM movies ORDER BY k')).rows
assert.deepEqual(all[0],{k:'a',data:{name:'Hidden',year:'2018',genre:'Hoạt hình'},playable:true,search_text:'new a'})
assert.equal(all[1].search_text,'visible')
assert.equal(all[2].playable,false)
assert.deepEqual((await pg.query("SELECT slug FROM movie_sources WHERE provider='kk'")).rows,[{slug:'kk-a'}])
assert.equal(await run(),0)
// The shipped list loads and is safe on titles the database does not have.
assert.equal(await relink(sql),0)
console.log('PASS')
