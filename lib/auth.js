// Shared by middleware.js (Edge) and api/login.js (Node). Changing ADMIN_PASSWORD signs everyone out.
const DAYS=30
const enc=new TextEncoder()
const hex=buffer=>[...new Uint8Array(buffer)].map(b=>b.toString(16).padStart(2,'0')).join('')
const env=name=>(process.env[name]||'').trim()
export const configured=()=>!!env('ADMIN_PASSWORD')
async function sign(text){
 const key=await crypto.subtle.importKey('raw',enc.encode(env('ADMIN_PASSWORD')),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return hex(await crypto.subtle.sign('HMAC',key,enc.encode(text)))
}
// Compare signatures, not raw values, so length and content do not leak through timing.
async function same(a,b){
 const [x,y]=await Promise.all([sign('compare:'+a),sign('compare:'+b)])
 let diff=0
 for(let i=0;i<x.length;i++)diff|=x.charCodeAt(i)^y.charCodeAt(i)
 return diff===0
}
export async function check(user,password){
 if(!configured())return false
 const [u,p]=await Promise.all([same(String(user).trim().toLowerCase(),(env('ADMIN_USER')||'admin').toLowerCase()),same(String(password),env('ADMIN_PASSWORD'))])
 return u&&p
}
export async function issue(now=Date.now()){
 const expires=String(now+DAYS*864e5)
 return cookie(expires+'.'+await sign('session:'+expires),DAYS*86400)
}
export const cookie=(value,age)=>'kphim_session='+value+'; Path=/; Max-Age='+age+'; HttpOnly; Secure; SameSite=Lax'
export async function valid(header,now=Date.now()){
 if(!configured())return false
 const [,expires,signature]=String(header||'').match(/(?:^|;\s*)kphim_session=(\d{13})\.([0-9a-f]{64})(?:;|$)/)||[]
 return !!expires&&Number(expires)>now&&same(signature,await sign('session:'+expires))
}
