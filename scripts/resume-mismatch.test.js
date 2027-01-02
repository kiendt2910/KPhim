// A source with a different running time must not erase the saved position at once.
// Needs the same local HLS test pattern as web-resume.test.js (95 seconds long).
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 const p=await browser.newPage()
 p.setDefaultTimeout(9000)
 const errors=[]
 p.on('pageerror',err=>errors.push(err.message))
 await p.route('**/*',r=>{
  const file=new URL(r.request().url()).pathname
  if(file==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><dialog><article></article></dialog><script src="/resume.js"></script>'})
  if(['/resume.js','/vendor/hls.light.min.js'].includes(file))return r.fulfill({path:'public'+file})
  if(/^\/test\d*\.(ts|m3u8)$/.test(file))return r.fulfill({path:'node_modules/.kphim-hls'+file,contentType:file.endsWith('.ts')?'video/mp2t':'application/vnd.apple.mpegurl'})
  return r.abort()
 })
 await p.goto('https://fixture.test/')
 const mount=(name,point)=>p.evaluate(({name,point})=>{
  window.controller?.abort()
  window.controller=new AbortController()
  window.key=positionKey(-1,name)
  if(point)savePosition(key,point)
  document.querySelector('article').innerHTML='<iframe></iframe><div><p role="status"></p></div>'
  const dialog=document.querySelector('dialog')
  if(!dialog.open)dialog.showModal()
  const item={name}
  mountPlayback({id:-1,data:{items:[item]},item,selected:{provider:'Test',url:'about:blank',hls:'/test.m3u8'},
   frame:document.querySelector('iframe'),hint:{wait(){},clear(){}},signal:controller.signal,onDirectError:null,onEmbed(){}})
  document.querySelector('video').muted=true
 },{name,point})
 const at=t=>p.waitForFunction(t=>{
  const v=document.querySelector('video')
  return v&&!v.seeking&&v.readyState>=2&&v.currentTime>=t&&v.currentTime<t+8
 },t)
 const seek=async t=>{await p.evaluate(t=>{document.querySelector('video').currentTime=t},t);await at(t)}
 const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem(key)))
 const old={time:50,duration:200}

 await mount('Tập 1',old)
 await at(1.5)
 assert.match(await p.locator('.position-info').innerText(),/Thời lượng hai bản khác nhau/)
 assert.deepEqual(await stored(),old,'playing from the start keeps the old position')
 await seek(30)
 await p.evaluate(()=>document.querySelector('video').pause())
 await p.waitForTimeout(300)
 assert.deepEqual(await stored(),old,'pausing early keeps the old position')
 await p.evaluate(()=>controller.abort())
 assert.deepEqual(await stored(),old,'switching source early keeps the old position')

 await mount('Tập 1')
 await at(0)
 await seek(70)
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem(key)).time>=70)
 assert.ok((await stored()).duration<100,'the new running time replaces the old one')
 // Once the new position is in use, rewinding is saved as usual.
 await seek(20)
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem(key)).time<30)

 await mount('Tập 2',old)
 await at(0)
 await p.evaluate(()=>{const v=document.querySelector('video');v.currentTime=v.duration})
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem(key)).time===0)

 await mount('Tập 3',{time:40,duration:95})
 await at(40)
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem(key)).time>40)
 assert.deepEqual(errors,[])
 console.log('PASS mismatched running time keeps the saved position')
}finally{await browser.close()}
