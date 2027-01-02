// On-screen player controls: focus, double-click, lock position, idle hiding and cursor.
// Needs the same local HLS test pattern as web-resume.test.js.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/layout.css"><dialog><button id="close">×</button><article></article></dialog><script src="/resume.js"></script>'
const browser=await chromium.launch({channel:'chrome'})
const failures=[]
async function open(touch){
 const size=touch?{width:390,height:844}:{width:1440,height:860}
 const p=await browser.newPage({viewport:size,screen:size,isMobile:touch,hasTouch:touch})
 p.setDefaultTimeout(9000)
 p.on('pageerror',err=>failures.push(err.message))
 await p.route('**/*',r=>{
  const file=new URL(r.request().url()).pathname
  if(file==='/')return r.fulfill({contentType:'text/html',body:html})
  if(['/resume.js','/style.css','/layout.css','/vendor/hls.light.min.js'].includes(file))return r.fulfill({path:'public'+file})
  if(/^\/test\d*\.(ts|m3u8)$/.test(file))return r.fulfill({path:'node_modules/.kphim-hls'+file,contentType:file.endsWith('.ts')?'video/mp2t':'application/vnd.apple.mpegurl'})
  return r.abort()
 })
 await p.goto('https://fixture.test/')
 await p.evaluate(()=>{
  document.querySelector('article').innerHTML='<iframe></iframe><div><p role="status"></p></div>'
  document.querySelector('dialog').showModal()
  const item={name:'Tập 1'}
  mountPlayback({id:-1,data:{items:[item]},item,selected:{provider:'Test',url:'about:blank',hls:'/test.m3u8'},
   frame:document.querySelector('iframe'),hint:{wait(){},clear(){}},signal:new AbortController().signal,onDirectError:null,onEmbed(){}})
  document.querySelector('video').muted=true
 })
 await p.waitForFunction(()=>{const v=document.querySelector('video');return v.readyState>=2&&v.currentTime>.3&&!v.paused})
 return p
}
const check=async(name,run)=>{try{await run()}catch(err){failures.push(name+': '+err.message.split('\n')[0])}}
const full=(p,on)=>p.waitForFunction(on=>on?document.fullscreenElement?.classList.contains('movie-stage'):!document.fullscreenElement,on,{timeout:3000})
const paused=p=>p.evaluate(()=>document.querySelector('video').paused)
const play=p=>p.evaluate(()=>document.querySelector('video').play())
const leave=async p=>{await p.evaluate(()=>{document.activeElement.blur();return document.fullscreenElement&&document.exitFullscreen()});await full(p,false)}

async function keys(){
 const p=await open(false)
 for(const button of ['.movie-screen','.playback-tools button'])await check('Space after clicking '+button,async()=>{
  await p.locator(button).click()
  await full(p,true)
  await p.keyboard.press('Space')
  await p.waitForTimeout(400)
  assert.equal(await p.evaluate(()=>!!document.fullscreenElement),true,'Space must not leave fullscreen')
  assert.equal(await paused(p),true,'Space must pause')
  await p.evaluate(()=>{document.querySelector('video').currentTime=20})
  await p.waitForFunction(()=>!document.querySelector('video').seeking)
  await p.keyboard.press('ArrowRight')
  await p.waitForFunction(()=>Math.abs(document.querySelector('video').currentTime-25)<1,null,{timeout:3000})
 }).finally(async()=>{await leave(p);await play(p)})
 await check('keyboard activation keeps focus',async()=>{
  await p.locator('.movie-screen').focus()
  await p.keyboard.press('Enter')
  await full(p,true)
  assert.equal(await p.evaluate(()=>document.activeElement.className),'movie-screen')
  await p.keyboard.press('Enter')
  await full(p,false)
 })
 await p.close()
}
async function doubleClick(){
 const p=await open(false)
 const twice=async bottom=>{
  const r=await p.locator('video').boundingBox()
  await p.mouse.dblclick(r.x+r.width/2,bottom?r.y+r.height-20:r.y+r.height/2)
  await p.waitForTimeout(600)
 }
 await check('double-click',async()=>{
  await twice()
  await full(p,true)
  assert.equal(await p.locator('.movie-lock').isVisible(),true,'lock stays available')
  await twice()
  await full(p,false)
  await twice(true)
  assert.equal(await p.evaluate(()=>!!document.fullscreenElement),false,'the timeline must not toggle fullscreen')
 })
 await p.close()
}
async function idle(touch){
 const p=await open(touch),tag=touch?'phone ':'desktop '
 const press=s=>touch?p.locator(s).tap():p.locator(s).click()
 await press('.movie-screen')
 await full(p,true)
 await check(tag+'paused controls stay',async()=>{
  await p.evaluate(()=>document.querySelector('video').pause())
  await p.waitForTimeout(5400)
  assert.equal(await p.locator('.movie-stage.idle').count(),0)
  assert.equal(await p.locator('.movie-screen').isVisible(),true)
 })
 await play(p)
 await p.waitForSelector('.movie-stage.idle',{timeout:7500})
 await check(tag+'playing hides controls and cursor',async()=>{
  assert.equal(await p.locator('.movie-screen').isVisible(),false)
  assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('.movie-stage,.movie-stage video,.movie-wake')].map(el=>getComputedStyle(el).cursor)),['none','none','none'])
 })
 if(touch)await p.touchscreen.tap(195,500);else await p.mouse.move(700,500)
 await p.waitForSelector('.movie-stage.idle',{state:'detached'})
 await check(tag+'lock stays in place',async()=>{
  const lock=p.locator('.movie-lock')
  const before=await lock.boundingBox()
  await press('.movie-lock')
  await p.waitForSelector('.movie-stage.touch-locked')
  await p.waitForTimeout(300)
  const after=await lock.boundingBox()
  assert.deepEqual([after.x,after.y],[before.x,before.y])
  const x=before.x+before.width/2,y=before.y+before.height/2
  if(touch)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y)
  await p.waitForSelector('.movie-stage.touch-locked',{state:'detached',timeout:2000})
 })
 await p.close()
}
try{
 await Promise.all([keys(),doubleClick(),idle(false),idle(true)])
 assert.deepEqual(failures,[])
 console.log('PASS player controls')
}finally{await browser.close()}
