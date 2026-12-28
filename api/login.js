import {check,configured,cookie,issue} from '../lib/auth.js'
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store')
 if(req.method!=='POST'&&req.method!=='DELETE')return res.status(405).end()
 try{if(new URL(req.headers.origin||'').host!==req.headers.host)return res.status(403).end()}catch{return res.status(403).end()}
 if(req.method==='DELETE'){res.setHeader('Set-Cookie',cookie('',0));return res.status(204).end()}
 if(!configured())return res.status(503).json({error:'Chưa đặt ADMIN_PASSWORD trên Vercel.'})
 let body
 try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{}
 if(!await check(body?.user??'',body?.password??'')){
  await new Promise(done=>setTimeout(done,1000))
  return res.status(401).json({error:'Sai tài khoản hoặc mật khẩu.'})
 }
 res.setHeader('Set-Cookie',await issue())
 res.status(204).end()
}
