import fs from 'node:fs'
const kk=process.argv.includes('--kk')
const dir=kk?'node_modules/.kk-cache/':'node_modules/.kphim-cache/'
fs.mkdirSync(dir,{recursive:true})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
let pause=0,done=0
async function get(p){
 const file=dir+p+'.json'
 if(fs.existsSync(file))return JSON.parse(fs.readFileSync(file))
 for(let n=0;n<6;n++){
  await sleep(Math.max(150,pause-Date.now()))
  try{
   const url=kk?'https://phimapi.com/danh-sach/phim-moi-cap-nhat-v3':'https://phim.nguonc.com/api/films/ngon-ngu/vietsub'
   const r=await fetch(url+(n%2?'/':'')+'?page='+('0'.repeat(Math.floor(n/2)))+p,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)})
   if(r.status===429){pause=Date.now()+Math.max(30000,Number(r.headers.get('retry-after')||0)*1000);continue}
   if(!r.ok)throw Error(String(r.status))
   const d=await r.json()
   if(Number(kk?d.pagination.currentPage:d.paginate.current_page)!==p||!d.items?.length)throw Error('invalid')
   fs.writeFileSync(file,JSON.stringify(d))
   if(++done%200===0)console.log(done)
   return d
  }catch(e){if(n===5)console.log('failed',p,e.message);else await sleep(650*2**n)}
 }
}
const first=await get(1)
const last=Number(process.argv[2])||(kk?first.pagination.totalPages:first.paginate.total_page)
let page=2
await Promise.all(Array.from({length:4},async()=>{while(page<=last)await get(page++)}))
console.log('cached',fs.readdirSync(dir).length)


