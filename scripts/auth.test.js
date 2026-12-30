import test from 'node:test'
import assert from 'node:assert/strict'
import middleware from '../middleware.js'
import login from '../api/login.js'
const visit=(path,cookie)=>middleware(new Request('https://k.test'+path,{headers:cookie?{cookie}:{}}))
const passed=r=>r.headers.get('x-middleware-next')==='1'
async function send(method,body,origin='https://k.test'){
 const res={headers:{},code:200,setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(x){this.body=x},end(){}}
 await login({method,body,headers:{origin,host:'k.test'}},res)
 return res
}
test('login gate',async()=>{
 delete process.env.ADMIN_PASSWORD
 assert.equal((await visit('/')).status,303)
 assert.equal((await send('POST',{user:'admin',password:''})).code,503)
 process.env.ADMIN_PASSWORD='test-only-value'
 for(const path of ['/','/app.js','/index.html','/login/x'])assert.equal((await visit(path)).status,303,path)
 for(const path of ['/api/library','/api/movies?id=1','/api/popularity','/api/history'])assert.equal((await visit(path)).status,401,path)
 for(const path of ['/login.html','/api/login','/api/sync'])assert.ok(passed(await visit(path)),path)
 assert.equal((await send('POST',{user:'admin',password:'wrong'})).code,401)
 assert.equal((await send('POST',null)).code,401)
 assert.equal((await send('POST',{user:'admin',password:'test-only-value'},'https://evil.test')).code,403)
 const ok=await send('POST',{user:' Admin',password:'test-only-value'})
 assert.equal(ok.code,204)
 const cookie=ok.headers['Set-Cookie'].split(';')[0]
 assert.ok(passed(await visit('/',cookie)))
 assert.equal((await visit('/',cookie.replace(/=\d/,'=9'))).status,303)
 process.env.ADMIN_PASSWORD='changed'
 assert.equal((await visit('/',cookie)).status,303)
})
