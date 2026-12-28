import fs from 'node:fs'
import {neon} from '@neondatabase/serverless'
import {buildCatalog,saveBatch,size} from '../lib/catalog.js'

function readPages(path,isNC){
 const dir='node_modules/'+path+'/'
 const read=p=>JSON.parse(fs.readFileSync(dir+p+'.json','utf8'))
 const first=read(1)
 const total=isNC?first.paginate.total_page:first.pagination.totalPages
 const missing=[],items=[]
 for(let p=1;p<=total;p++){
  if(!fs.existsSync(dir+p+'.json')){missing.push(p);continue}
  const d=read(p)
  if(Number(isNC?d.paginate.current_page:d.pagination.currentPage)!==p)throw Error('Wrong page '+p)
  items.push(...d.items)
 }
 console.log(path,{total,missing:missing.length,examples:missing.slice(0,12),items:items.length})
 if(isNC&&!process.argv.includes('--check')&&(missing.length||items.length!==Number(first.paginate.total_items)))throw Error('Incomplete Nguon C snapshot')
 return items
}
const nc=readPages('.kphim-cache',true),kk=readPages('.kk-cache',false)
const {movies,report}=buildCatalog(nc,kk)
console.log(report,'unique keys',new Set(movies.map(m=>m.key)).size,'unique slugs',new Set(nc.map(m=>m.slug)).size)
if(report.invalid)console.log('Review unexpected slug or language before importing')
if(process.argv.includes('--check'))process.exit()
if(report.invalid||new Set(movies.map(m=>m.key)).size!==movies.length)throw Error('Unexpected metadata')
const sql=neon(process.env.DATABASE_URL.trim())
let bytes=await size(sql)
for(let i=0;i<movies.length;i+=400){
 if(i%2000===0){bytes=await size(sql); console.log('Imported',i,'database bytes',bytes)}
 const batch=movies.slice(i,i+400)
 if(bytes+Buffer.byteLength(JSON.stringify(batch))*5>=390000000)throw Error('Not enough free space')
 for(let retry=0;;retry++){
  try{await saveBatch(sql,batch);break}
  catch(e){if(retry>=2){console.error('Batch failed',i,e.code||e.name);process.exit(1)}
  await new Promise(r=>setTimeout(r,1500*(retry+1)))}
 }
}
const final={...report,mode:'full',bytes:await size(sql)}
await sql`insert into sync_logs(report) values(${JSON.stringify(final)}::jsonb)`
console.log(final)

