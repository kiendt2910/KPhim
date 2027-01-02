import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import path from 'node:path'
const dir=path.resolve('resume-extension')
const ctx=await chromium.launchPersistentContext('',{channel:'msedge',headless:true,
 args:['--disable-extensions-except='+dir,'--load-extension='+dir]})
try{
 const p=await ctx.newPage()
 p.setDefaultTimeout(6500)
 const app='https://kphim-vietsub.vercel.app'
 let vodCase=''
 const urls=['https://player.phimapi.com/player/?url=fixture','https://v1.streamvsmov.com/video/fixture','https://playembed.vip/player/fixture/sub']
 await p.route('**/*',async r=>{
  const u=new URL(r.request().url())
  if(u.origin===app){
   if(u.pathname==='/api/login')return r.fulfill({json:{admin:true}})
   if(u.pathname==='/api/movies'&&u.searchParams.has('check'))return r.fulfill({json:{state:'available'}})
   if(vodCase&&u.pathname==='/api/movies')return r.fulfill({json:{items:[1,2].map(n=>({name:'Tập '+n,url:urls[2],options:[{provider:'VodPhim',url:urls[2]},{provider:'VSMOV',url:urls[1]}]}))}})
   if(u.pathname==='/api/movies')return r.fulfill({json:{items:[1,2].map(n=>({name:'Tập '+n,url:urls[0],options:urls.map((url,i)=>({provider:'P'+i,url}))}))}})
   if(u.pathname==='/api/library')return r.fulfill({json:{rows:[{id:1000011,data:{name:'Demo',kind:'Phim bộ'}}]}})
   if(u.pathname==='/api/catalog')return r.fulfill({json:[]})
   if(['/','/app.js','/resume.js','/style.css','/layout.css','/spotlight.js','/stremio.js'].includes(u.pathname))
    return r.fulfill({path:'public'+(u.pathname==='/'?'/index.html':u.pathname)})
  }
  if(vodCase)u.searchParams.delete('t')
  if(!urls.includes(u.href))return r.abort()
  if(vodCase==='waiting'&&u.href===urls[2])return r.fulfill({contentType:'text/html; charset=utf-8',body:'<p>Đang kết nối luồng phát...</p>'})
  // Silent, seekable local media. No requests go to any provider.
  await r.fulfill({contentType:'text/html',body:`<video controls></video><script>
   const len=8000*180,b=new ArrayBuffer(44+len),d=new DataView(b)
   new Uint8Array(b).fill(128,44)
   function str(i,s){for(const c of s)d.setUint8(i++,c.charCodeAt(0))}
   str(0,'RIFF');str(8,'WAVEfmt ');str(36,'data')
   for(const [offset,val] of [[4,len+36],[16,16],[24,8000],[28,8000],[40,len]])d.setUint32(offset,val,true)
   for(const [offset,val] of [[20,1],[22,1],[32,1],[34,8]])d.setUint16(offset,val,true)
   document.querySelector('video').src=URL.createObjectURL(new Blob([b],{type:'audio/wav'}))
  </script>`})
 })
 await p.goto(app+'/#/tim?phim=m1000011&tap=1')
 const video=()=>p.frameLocator('article iframe').locator('video')
 const seek=async t=>{
  await video().evaluate(async(v,t)=>{
   if(!v.readyState)await new Promise(r=>v.addEventListener('loadedmetadata',r,{once:true}))
   v.currentTime=t
  },t)
  await p.waitForFunction(t=>Object.keys(localStorage).some(k=>k.includes('kphim:time:')&&JSON.parse(localStorage[k]).time===t),t)
 }
 const check=async t=>{
  await p.waitForSelector('article [role=status]:text("Tiếp tục từ")')
  assert.ok(Math.abs(await video().evaluate(v=>v.currentTime)-t)<.5)
 }
 await seek(71.25)
 await p.selectOption('.providers select',{label:'P1'})
 await check(71.25)
 await p.selectOption('.providers select',{label:'P2'})
 await check(71.25)
 await p.click('button:text("Tập sau")')
 await seek(29)
 await p.click('button:text("Tập trước")')
 await check(71.25)
 assert.equal(await p.locator('.resume-choice,.position-info input').count(),0)
 await p.route('**/api/movies?*check=1*',r=>r.fulfill({json:{state:r.request().url().includes('provider=P1')?'failed':'available'}}))
 await p.selectOption('.providers select',{label:'P1'})
 await p.waitForFunction(n=>document.querySelector('.providers select')?.selectedOptions[0]?.textContent===n,'P0')
 await check(71.25)
 console.log('PASS manual switch, isolated episodes, automatic fallback',await video().evaluate(v=>v.currentTime))
 vodCase='waiting'
 await p.goto(app+'/?vod#/tim?phim=m1000011&tap=2')
 await p.waitForFunction(n=>document.querySelector('.providers select')?.selectedOptions[0]?.textContent===n,'VSMOV')
 await p.selectOption('.providers select',{label:'VodPhim'})
 await p.waitForFunction(n=>document.querySelector('.providers select')?.selectedOptions[0]?.textContent===n,'VodPhim')
 await p.frameLocator('article iframe').getByText('Đang kết nối luồng phát...').waitFor()
 await p.waitForFunction(n=>document.querySelector('.providers select')?.selectedOptions[0]?.textContent===n,'VSMOV',{timeout:30000})
 assert.match(await p.locator('article strong').first().innerText(),/Tập 2/)
 vodCase='ready'
 await p.selectOption('.providers select',{label:'VodPhim'})
 await video().evaluate(async v=>{
  const line=document.createElement('p')
  line.textContent='Đang kết nối luồng phát...'
  document.body.append(line)
  v.muted=true
  await v.play()
 })
 await video().evaluate(v=>new Promise((resolve,reject)=>{
  const start=v.currentTime
  const timeout=setTimeout(()=>reject(Error('VodPhim did not advance')),32000)
  v.ontimeupdate=()=>{if(v.currentTime-start>=22){clearTimeout(timeout);resolve()}}
 }))
 assert.match(await p.locator('.providers select').evaluate(el=>el.selectedOptions[0].textContent),/VodPhim/)
 console.log('PASS stuck VodPhim changes to VSMOV on episode 2, active video stays on VodPhim')
}finally{await ctx.close()}
