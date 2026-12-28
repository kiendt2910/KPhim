import {neon} from '@neondatabase/serverless'
import {size} from '../lib/catalog.js'
import library from '../api/library.js'
import movies from '../api/movies.js'
const sql=neon(process.env.DATABASE_URL.trim())
const res={setHeader(){},status(n){this.code=n;return this},json(x){this.result=x},end(){}}
try{
 console.log('Database bytes',await size(sql))
 for(const query of [{kind:'Phim lẻ'},{q:'tan lieu trai'},{ids:'1000001,1000002'}]){
  await library({query},res)
  const result=res.result
  console.log('Library',res.code||200,result.rows?.length,result.rows?.[0]?.data?.name)
  if(result.rows?.length&&query.q){
   await movies({query:{id:result.rows[0].id}},res)
   console.log('Player',res.result.provider,res.result.items?.length)
  }
 }
}catch(e){console.log('Error',e.code,e.name)}
