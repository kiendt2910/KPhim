// Run interactively. Only this isolated browser context receives simulated errors.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const app='https://kphim-vietsub.vercel.app'
const browser=await chromium.launch({channel:'chrome',headless:false})
try{
 const context=await browser.newContext()
 const p=await context.newPage()
 p.setDefaultTimeout(25000)
 await p.route(app+'/api/popularity*',r=>r.request().method()==='POST'?r.fulfill({status:204}):r.continue())
 await p.goto(app+'/login.html')
 console.log('Waiting for sign-in')
 await p.waitForURL(u=>u.origin===app&&u.pathname==='/',{timeout:300000})
 let release
 const gate=new Promise(done=>release=done)
 const probes=[]
 await p.route(app+'/api/movies?*',async r=>{
  const q=new URL(r.request().url()).searchParams
  if(q.get('check')!=='1')return r.continue()
  probes.push([q.get('provider'),q.get('episode')])
  if(q.get('provider')!=='VodPhim')return r.continue()
  await gate
  await r.fulfill({json:{state:'failed'}})
 })
 await p.goto(app+'/#/kham-pha?phim=m1009115&tap=3')
 const active=async provider=>{
  await p.locator('.providers [aria-pressed=true]').filter({hasText:provider}).waitFor()
  const title=await p.locator('article strong').first().innerText()
  console.log(provider,title)
  assert.match(title,/Lãng Khách · Tập 03/)
 }
 await active('PhimAPI')
 const video=p.locator('article video')
 await p.waitForFunction(()=>document.querySelector('article video')?.readyState>=2)
 await video.evaluate(v=>{v.pause();v.currentTime=267.5})
 await p.waitForFunction(()=>{
  const v=document.querySelector('article video')
  return v&&!v.seeking&&v.readyState>=2&&Math.abs(v.currentTime-267.5)<1
 })
 console.log('Before simulated media error',await video.evaluate(v=>v.currentTime))
 await video.dispatchEvent('error')
 await active('VodPhim')
 const frame=p.locator('article iframe')
 const info=p.locator('.position-info')
 console.log('VodPhim',await info.innerText())
 const clock=p.frameLocator('article iframe').getByText(/04:2[7-9] \/|04:3\d \//).first()
 try{await clock.waitFor({state:'attached',timeout:18000});console.log('Vod clock',await clock.textContent())}
 catch{console.log('Vod clock unconfirmed')}
 console.log('Vod time parameter',new URL(await frame.getAttribute('src')).searchParams.get('t'))
 release()
 await active('VSMOV')
 console.log('VSMOV',await info.innerText(),probes)
 const vs=p.frameLocator('article iframe').locator('video').first()
 await vs.waitFor({state:'attached'})
 await vs.evaluate(v=>v.readyState?true:new Promise(done=>{
  v.addEventListener('loadedmetadata',()=>done(true),{once:true})
  setTimeout(()=>done(false),12000)
 }))
 console.log('VSMOV title',await p.frameLocator('article iframe').locator('title').first().textContent({timeout:3000}).catch(()=>null))
 console.log('VSMOV video',await vs.evaluate(v=>({time:v.currentTime,duration:v.duration,ready:v.readyState})))
 console.log('Active source',await p.locator('.providers [aria-pressed=true]').innerText())
}finally{await browser.close()}
