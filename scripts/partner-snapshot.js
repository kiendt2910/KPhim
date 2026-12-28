import fs from 'node:fs'
import {setTimeout as sleep} from 'node:timers/promises'
import {parsePartner} from '../lib/partners.js'

// Reuse this snapshot for retries. Set a fresh run ID for a new catalog snapshot.
const runID=process.env.KPHIM_SNAPSHOT||''
if(!/^[a-z0-9-]{0,40}$/i.test(runID))throw Error('Invalid run ID')
const root='node_modules/.partner-snapshot'+(runID?'-'+runID:'')
const bases={vs:'https://vsmov.com/api',vod:'https://api.xink.pro/api/content'}
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
function save(file,data){
 fs.writeFileSync(file+'.tmp',JSON.stringify(data))
 fs.renameSync(file+'.tmp',file)
}
async function run(provider){
 const dir=root+'/'+provider
 fs.mkdirSync(dir,{recursive:true})
 const base=bases[provider]
 let pause=0,errors=0,stop=false
 async function get(path){
  for(let i=0;i<4;i++){
   if(stop)return
   await sleep(Math.max(250,pause-Date.now()))
   try{
    const r=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(15000)})
    if(r.status===429){
     const retry=r.headers.get('retry-after')
     pause=Date.now()+Math.max(60000,Number(retry)*1000||Date.parse(retry)-Date.now()||0)
     await r.body?.cancel()
     continue
    }
    if(r.status===403||r.status===401){stop=true;console.log(provider,'denied',r.status);return}
    if(!r.ok)throw Error(String(r.status))
    return await r.json()
   }catch{await sleep(1000*2**i)}
  }
  if(++errors>30)stop=true
 }
 async function page(n){
  const file=dir+'/page-'+n+'.json'
  if(fs.existsSync(file))return read(file)
  const d=await get(provider==='vs'?'/danh-sach/phim-moi-cap-nhat?page='+n:'/phim-moi-cap-nhat/page/'+n+'?limit=100')
  if(+d?.pagination?.currentPage!==n||!d.items?.length)return
  const value={...d.pagination,items:d.items.map(({slug,modified})=>({slug,modified}))}
  save(file,value)
  return value
 }
 const first=await page(1)
 if(!first)throw Error('Missing first page '+provider)
 console.log(provider,first.totalItems,first.totalPages)
 let n=2
 async function list(){while(n<=first.totalPages&&!stop){const p=n++;await page(p);if(p%100===0)console.log(provider,'page',p)}}
 await Promise.all([list(),list(),list()])
 const unique=new Map()
 for(let p=1;p<=first.totalPages;p++){
  const d=await page(p)
  if(!d)throw Error('Missing page '+provider+' '+p)
  for(const m of d.items)unique.set(m.slug,m)
 }
 const file=dir+'/details.ndjson'
 const previous=fs.existsSync(file)?fs.readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)):[]
 const done=new Set([...new Map(previous.map(x=>[x.slug,x])).values()].filter(x=>!['no-season','no-id','other'].includes(x.reason)).map(x=>x.slug))
 const queue=[...unique.values()].filter(m=>!done.has(m.slug))
 console.log(provider,'distinct',unique.size,'pending',queue.length)
 async function details(){
  while(queue.length&&!stop){
   const {slug,modified}=queue.shift()
   if(!slug)continue
   const d=await get('/phim/'+encodeURIComponent(slug))
   if(!d?.movie)continue
   const hit=parsePartner(provider,slug,d)
   if(hit&&hit.record.modified.startsWith('1970')&&Date.parse(modified?.time))hit.record.modified=modified.time
   const m=d.movie
   const reason=/trailer|teaser|coming soon|sắp chiếu|preview/i.test([m.status,m.episode_current,m.quality,m.name,slug].join(' '))?'preview':
    !d.episodes?.some(s=>/vi[eệ]t\s*sub/i.test(s.server_name))?'no-vi':
    !m.tmdb?.id?'no-id':m.tmdb.type==='tv'&&!m.tmdb.season?'no-season':'other'
   fs.appendFileSync(file,JSON.stringify(hit?.record||{slug,reason})+'\n')
   done.add(slug)
   if(done.size%500===0)console.log(provider,'checked',done.size)
  }
 }
 await Promise.all(Array.from({length:6},details))
 console.log(provider,'finished',done.size,'missing',unique.size-done.size,'errors',errors)
 if(done.size!==unique.size||unique.size!==Number(first.totalItems))process.exitCode=1
}
const result=await Promise.allSettled(Object.keys(bases).map(run))
for(const x of result)if(x.status==='rejected'){console.error(x.reason);process.exitCode=1}
