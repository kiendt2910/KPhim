import {check,configured,cookie,issue,valid} from '../lib/auth.js'
import {db,digest,member,memberToken,sameOrigin} from '../lib/members.js'
import {matches,hashPassword} from '../lib/passwords.js'
import {randomBytes} from 'node:crypto'

async function limit(sql,req){
 const ip=req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'local'
 const key=await digest('login:'+ip)
 const [rate]=await sql`with expired as (delete from kp_limits where expires_at<now()-interval '1 day' and bucket<>${key}) insert into kp_limits(bucket,attempts,expires_at) values(${key},1,now()+interval '10 minutes')
  on conflict(bucket) do update set attempts=case when kp_limits.expires_at<=now() then 1 else kp_limits.attempts+1 end,
  expires_at=case when kp_limits.expires_at<=now() then now()+interval '10 minutes' else kp_limits.expires_at end returning attempts`
 return rate.attempts<=30
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const reject=(code,error)=>res.status(code).json({error})
 try{
  if(!configured())return reject(503,'Chưa đặt ADMIN_PASSWORD trên Vercel.')
  if(req.method==='GET'){
   if(await valid(req.headers.cookie))return res.json({admin:true})
   const account=await member(req.headers.cookie)
   return account?res.json(account):reject(401,'Cần đăng nhập.')
  }
  if(!['POST','DELETE'].includes(req.method))return res.status(405).end()
  if(!sameOrigin(req))return res.status(403).end()
  if(req.method==='DELETE'){
   const token=memberToken(req.headers.cookie)
   if(token)await db()`delete from kp_sessions where digest=${await digest(token)}`
   res.setHeader('Set-Cookie',cookie('',0))
   return res.status(204).end()
  }
  let body
  try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{}
  if(typeof body?.user!=='string'||typeof body.password!=='string'||body.password.length>256)return reject(401,'Sai thông tin đăng nhập.')
  const user=body.user.trim().toLowerCase(),password=body.password
  const registering=body.action==='register'
  const sql=process.env.DATABASE_URL?db():null
  if(sql&&!await limit(sql,req))return reject(429,'Quá nhiều lần thử. Vui lòng đợi 10 phút.')
  if(!registering&&await check(user,password)){
   res.setHeader('Set-Cookie',await issue())
   return res.status(204).end()
  }
  const invalid=()=>reject(401,'Sai thông tin đăng nhập hoặc tài khoản đã bị khóa.')
  if(!sql)return invalid()
  const reserved=['admin',(process.env.ADMIN_USER||'admin').trim().toLowerCase()].includes(user)
  if(registering){
   const code=String(body.code||'').trim().toUpperCase()
   if(reserved||!/^[a-z0-9_]{3,32}$/.test(user))return reject(400,'Tên không hợp lệ hoặc đã dành cho quản trị viên.')
   if(password.length<12)return reject(400,'Mật khẩu cần ít nhất 12 ký tự.')
   const bad=()=>reject(400,'Mã mời đã dùng, hết hạn hoặc không hợp lệ.')
   if(!/^[A-F0-9]{32}$/.test(code))return bad()
   const key=await digest(code)
   const [invite]=await sql`select id from kp_invites where digest=${key} and used_by is null and not revoked and expires_at>now()`
   if(!invite)return bad()
   const hash=await hashPassword(password)
   const [created]=await sql`with invited as (
    select id from kp_invites where digest=${key} and not revoked and used_by is null and expires_at>now() for update
   ), added as (insert into kp_members(username,password_hash) select ${user},${hash} from invited returning id)
   update kp_invites set used_by=added.id from invited,added where kp_invites.id=invited.id returning used_by`
   if(!created)return bad()
   return res.status(201).json({created:true})
  }
  if(reserved||!/^[a-z0-9_]{3,32}$/.test(user))return invalid()
  const [account]=await sql`select id,password_hash from kp_members where username=${user} and not blocked`
  if(!await matches(password,account?.password_hash))return invalid()
  const token=randomBytes(32).toString('hex')
  const [issued]=await sql`with expired as (delete from kp_sessions where expires_at<now()), active as (update kp_members set last_login=now() where id=${account.id} and not blocked returning id)
   insert into kp_sessions(digest,member_id,expires_at) select ${await digest(token)},id,now()+interval '30 days' from active returning member_id`
  if(!issued)return invalid()
  res.setHeader('Set-Cookie',cookie('m.'+token,2592000))
  return res.status(204).end()
 }catch(e){
  if(e.code==='23505')return reject(409,'Tên tài khoản đã được dùng.')
  return reject(503,'Dịch vụ đăng nhập đang bận. Vui lòng thử lại.')
 }
}
