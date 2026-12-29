// Install the optional test DB with npm install --prefix node_modules/.member-tests --ignore-scripts @electric-sql/pglite
// node --experimental-test-module-mocks scripts/members.integration.mjs
import {PGlite} from '../node_modules/.member-tests/node_modules/@electric-sql/pglite/dist/index.js'
import {mock} from 'node:test'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const pg=new PGlite()
await pg.exec(fs.readFileSync('scripts/members.sql','utf8'))
const sql=(parts,...args)=>{
 const text=parts.reduce((s,p,i)=>s+(i?'$'+i:'')+p,'')
 return {run:async conn=>(await conn.query(text,args)).rows,then(resolve,reject){this.run(pg).then(resolve,reject)}}
}
sql.transaction=queries=>pg.transaction(async tx=>{for(const q of queries)await q.run(tx)})
mock.module('@neondatabase/serverless',{exports:{neon:()=>sql}})
process.env.DATABASE_URL='fixture'
process.env.ADMIN_USER='admin'
process.env.ADMIN_PASSWORD='admin-fixture-only'
const login=(await import('../api/login.js')).default
const admin=(await import('../api/admin.js')).default
const gate=(await import('../middleware.js')).default
async function call(fn,method,body,cookie){
 const res={code:200,headers:{},status(n){this.code=n;return this},end(){},setHeader(k,v){this.headers[k]=v},json(v){this.body=v}}
 await fn({method,body,headers:{host:'fixture.test',origin:'https://fixture.test',cookie}},res)
 return {code:res.code,cookie:res.headers['Set-Cookie']?.split(';')[0],data:res.body}
}
const a=await call(login,'POST',{user:'admin',password:process.env.ADMIN_PASSWORD})
assert.equal(a.code,204)
const manage=(action,id)=>call(admin,'POST',{action,id,hours:24},a.cookie)
const invite=await manage('invite')
assert.equal(invite.code,200)
const credentials={user:'member_1',password:'sample password!'}
const signup={...credentials,action:'register',code:invite.data.code}
const both=await Promise.all([call(login,'POST',signup),call(login,'POST',{...signup,user:'member_2'})])
assert.deepEqual(both.map(r=>r.code).sort(),[201,400])
if(both[1].code===201)credentials.user='member_2'
const first=await call(login,'POST',credentials)
assert.equal(first.code,204)
const get=()=>call(login,'GET',null,first.cookie)
const info=await get()
assert.equal(info.data.username,credentials.user)
const id=info.data.id
const access=async path=>(await gate(new Request('https://fixture.test'+path,{headers:{cookie:first.cookie}}))).status
assert.equal(await access('/api/library'),200)
assert.equal(await access('/admin.html'),403)
assert.equal((await call(admin,'GET',null,first.cookie)).code,403)
assert.equal((await manage('lock',id)).code,204)
assert.equal((await get()).code,401)
assert.equal((await call(login,'POST',credentials)).code,401)
assert.equal((await manage('unlock',id)).code,204)
assert.equal((await get()).code,401)
const fresh=await call(login,'POST',credentials)
assert.equal(fresh.code,204)
assert.equal((await manage('logout',id)).code,204)
assert.equal((await call(login,'GET',null,fresh.cookie)).code,401)
const invite2=await manage('invite')
assert.equal((await manage('revoke',invite2.data.id)).code,204)
assert.equal((await call(login,'POST',{...signup,code:invite2.data.code})).code,400)
const list=await call(admin,'GET',null,a.cookie)
assert.equal(list.data.members.length,1)
assert.equal(list.data.invites.length,0)
assert.equal(list.data.members[0].password_hash,undefined)
console.log('PASS member flow, one-time concurrent redemption, roles, revocation, logout, lock and unlock')
await pg.close()
