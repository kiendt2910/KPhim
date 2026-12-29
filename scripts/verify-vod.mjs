import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
const app='https://kphim-vietsub.vercel.app'
const browser=await chromium.launch({channel:'chrome',headless:false})
const cases=[
 [1009115,3,267,'Lãng Khách'],
 [1001515,1,712,'Ngôi'],
 [1001725,2,296,'Chó Hoang'],
 [1015370,4,505,'Trò Chơi']
]
const delay=ms=>new Promise(r=>setTimeout(r,ms))
try{
 const context=await browser.newContext()
 const login=await context.newPage()
 await login.goto(app+'/login.html')
 console.log('Waiting for sign-in')
 await login.waitForURL(u=>u.origin===app&&u.pathname==='/',{timeout:0,waitUntil:'domcontentloaded'})
 async function run([id,n,time,name],mode){
  const p=await context.newPage()
  p.setDefaultTimeout(20000)
  const issues=new Set()
  const log=(req,code)=>{
   const host=new URL(req.url()).hostname
   if(host&&host!==new URL(app).hostname)issues.add(host+' '+req.resourceType()+' '+code)
  }
  p.on('response',r=>{if(r.status()>=400)log(r.request(),r.status())})
  p.on('requestfailed',r=>log(r,r.failure()?.errorText))
  p.on('pageerror',e=>issues.add(e.name))
  p.on('console',msg=>{
   const match=msg.text().match(/Content Security Policy|sandboxed|CORS policy|Failed to load resource|ERR_[A-Z_]+|third-party cookies/i)
   if(match)issues.add(match[0])
  })
  try{
   console.log('TEST',name,n,time,mode)
   await p.goto(app+'/#/kham-pha?phim=m'+id+'&tap='+n,{waitUntil:'domcontentloaded'})
   const resume=p.locator('.resume-choice button').first()
   const video=p.locator('article video')
   await video.or(resume).first().waitFor()
   if(await resume.isVisible())await resume.click()
   const active=async provider=>{
    await p.locator('.providers [aria-pressed=true]').filter({hasText:provider}).waitFor()
    const title=await p.locator('article strong').first().innerText()
    assert.ok(title.normalize('NFC').includes(name))
    assert.ok(title.endsWith(n===1?'Full':'Tập 0'+n))
    return title
   }
   const before=await active('PhimAPI')
   await p.waitForFunction(()=>document.querySelector('article video')?.readyState>=2)
   await video.evaluate((v,t)=>{v.pause();v.currentTime=t+.5},time)
   await p.waitForFunction(t=>{
    const v=document.querySelector('article video')
    return v&&!v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-t-.5)<.4
   },time)
   console.log('PhimAPI',before,await video.evaluate(v=>v.currentTime))
   if(mode==='manual')await p.locator('.providers button').filter({hasText:'VodPhim'}).click()
   else await video.dispatchEvent('error')
   assert.equal(await active('VodPhim'),before)
   const frame=p.locator('article iframe')
   assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('t'),String(time))
   const start=Date.now()
   let last
   while(Date.now()-start<24000){
    for(const f of p.frames().filter(f=>f!==p.mainFrame())){
     const player=f.locator('video').first()
     if(!await player.count().catch(()=>0))continue
     const clock=await player.evaluate(v=>({time:v.currentTime,duration:v.duration,ready:v.readyState,seeking:v.seeking}),null,{timeout:1000}).catch(()=>null)
     if(!clock)continue
     last=clock
     if(clock.ready>=2&&!clock.seeking&&Math.abs(clock.time-time)<1.5){
      console.log('PASS VodPhim',before,clock,'load ms',Date.now()-start)
      return true
     }
    }
    await delay(180)
   }
   console.log('FAIL clock',last,'active',await p.locator('.providers [aria-pressed=true]').innerText())
   for(const f of p.frames().filter(f=>f!==p.mainFrame())){
    const txt=await f.locator('body').innerText({timeout:1000}).catch(()=>'')
    if(txt)console.log('Player message',txt.slice(0,110))
   }
  }catch(e){console.log('FAIL',e.message.slice(0,180))}
  finally{console.log('Diagnostics',[...issues].slice(0,14));await p.close()}
  return false
 }
 let passed=0
 for(const example of cases)if(await run(example,'error'))passed++
 console.log('Automatic results',passed,'/',cases.length)
 if(passed<cases.length)await run(cases[0],'manual')
 if(process.argv.includes('--hold')){
  console.log('Ready for retest')
  const end=Date.now()+600000
  while(Date.now()<end&&browser.isConnected()&&!existsSync('node_modules/.vod-retest'))await delay(1000)
  if(browser.isConnected()&&existsSync('node_modules/.vod-retest')){
   passed=0
   for(const example of cases)if(await run(example,'error'))passed++
   console.log('Retest',passed,'/',cases.length)
  }
 }
 if(passed!==cases.length)process.exitCode=1
}finally{await browser.close()}
