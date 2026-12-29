import {valid} from '../lib/auth.js'
import {sameOrigin,db,digest} from '../lib/members.js'
import {randomBytes} from 'node:crypto'
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 if(!await valid(req.headers.cookie))return res.status(403).end()
 try{
  const sql=db()
  if(req.method==='GET'){
   const [members,invites]=await Promise.all([
    sql`select id,username,blocked,created_at,last_login from kp_members order by id desc`,
    sql`select id,created_at,expires_at from kp_invites where not revoked and used_by is null and expires_at>now() order by id desc`
   ])
   return res.json({members,invites})
  }
  if(req.method!=='POST'||!sameOrigin(req))return res.status(403).end()
  const {action,id,hours}=req.body||{}
  if(action==='invite'&&[1,24,168].includes(hours)){
   const code=randomBytes(16).toString('hex').toUpperCase()
   const [row]=await sql`insert into kp_invites(digest,expires_at) values(${await digest(code)},now()+${hours}::int*interval '1 hour') returning id,expires_at`
   return res.json({...row,code})
  }
  if(!Number.isSafeInteger(id)||id<1)return res.status(400).end()
  if(action==='revoke')await sql`update kp_invites set revoked=true where id=${id} and used_by is null`
  else if(['lock','unlock','logout'].includes(action)){
   await sql.transaction([
    sql`update kp_members set blocked=case when ${action}='logout' then blocked else ${action==='lock'} end where id=${id}`,
    sql`delete from kp_sessions where member_id=${id}`
   ])
  }else return res.status(400).end()
  return res.status(204).end()
 }catch{return res.status(503).json({error:'Không thể quản lý tài khoản lúc này.'})}
}
