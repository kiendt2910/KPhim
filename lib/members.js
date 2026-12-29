import {neon} from '@neondatabase/serverless'
export const db=()=>neon(process.env.DATABASE_URL.trim())
export async function digest(raw){
 const buf=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))
 return Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
}
export function memberToken(header){
 return String(header||'').match(/(?:^|;\s*)kphim_session=m\.([a-f0-9]{64})(?:;|$)/)?.[1]
}
export async function member(header){
 const token=memberToken(header)
 if(!token)return null
 const sql=db()
 const [row]=await sql`select m.id,m.username from kp_members m join kp_sessions s on m.id=s.member_id
  where s.digest=${await digest(token)} and s.expires_at>now() and not m.blocked`
 return row
}
export function sameOrigin(req){
 try{const url=new URL(req.headers.origin)
  return url.host===req.headers.host&&url.protocol==='https:'
 }catch{return false}
}
