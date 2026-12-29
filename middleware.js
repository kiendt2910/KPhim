import {member} from './lib/members.js'
import {valid} from './lib/auth.js'
// /api/sync has its own CRON_SECRET check, so the daily job keeps working.
const open=new Set(['/login','/login.html','/api/login','/api/sync','/favicon.svg'])
export default async function middleware(request){
 const url=new URL(request.url)
 if(open.has(url.pathname)||await valid(request.headers.get('cookie')))return new Response(null,{headers:{'x-middleware-next':'1'}})
 if(!['/admin','/admin.html','/api/admin'].includes(url.pathname)){
  try{
   if(await member(request.headers.get('cookie')))return new Response(null,{headers:{'x-middleware-next':'1'}})
  }catch{return new Response('Service temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
 }else if(url.pathname==='/api/admin'||request.headers.get('cookie')?.includes('kphim_session=m.'))return new Response('Chỉ dành cho quản trị viên.',{status:403,headers:{'Cache-Control':'no-store'}})
 if(url.pathname.startsWith('/api/'))return Response.json({error:'Login required'},{status:401,headers:{'Cache-Control':'no-store'}})
 return new Response(null,{status:303,headers:{Location:'/login.html','Cache-Control':'no-store'}})
}
