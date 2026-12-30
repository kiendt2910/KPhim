import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'

const code=readFileSync(new URL('../public/resume.js',import.meta.url),'utf8')
function setup(width,height,{touch=true,available=true,reject=false,delayed=false}={}){
 const calls=[],events={},document={fullscreenElement:null,addEventListener:(name,handler)=>{events[name]=handler}}
 let resolveLock
 const orientation=available?{lock:mode=>{
  calls.push(mode)
  if(reject)return Promise.reject(Error('unsupported'))
  return delayed?new Promise(resolve=>{resolveLock=resolve}):Promise.resolve()
 },unlock:()=>calls.push('unlock')}:undefined
 vm.runInNewContext(code,{document,window:{screen:{width,height,orientation}},matchMedia:()=>({matches:touch})})
 const movie={closest:()=>true},other={closest:()=>null}
 return {calls,movie,other,change:target=>{document.fullscreenElement=target;return events.fullscreenchange()},finish:()=>resolveLock()}
}
for(const [width,height,expected] of [[360,640,true],[800,1280,true],[390,844,true],[768,1024,false],[1024,768,false],[640,360,true],[600,800,false]]){
 test('fullscreen '+width+'x'+height,async()=>{
  const s=setup(width,height)
  await s.change(s.movie);await s.change(s.movie);await s.change(null)
  assert.deepEqual(s.calls,expected?['landscape','unlock']:[])
 })
}
test('desktop, non-movie fullscreen and unavailable API keep native orientation',async()=>{
 for(const s of [setup(1920,1080,{touch:false}),setup(360,640,{available:false})]){
  await s.change(s.movie);await s.change(null);assert.deepEqual(s.calls,[])
 }
 const s=setup(360,640)
 await s.change(s.other);await s.change(null);assert.deepEqual(s.calls,[])
})
test('rejected lock leaves fullscreen usable',async()=>{
 const s=setup(360,640,{reject:true})
 await s.change(s.movie);await s.change(null)
 assert.deepEqual(s.calls,['landscape'])
})
test('exit while lock is pending releases it',async()=>{
 const s=setup(360,640,{delayed:true})
 const enter=s.change(s.movie)
 await Promise.resolve()
 const exit=s.change(null)
 s.finish()
 await enter;await exit
 assert.deepEqual(s.calls,['landscape','unlock'])
})

test('fullscreen button on browser: wide phone rotates, compact tablet does not',async()=>{
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  for(const [width,height,expected] of [[360,640,true],[800,1280,true],[768,1024,false]]){
   const page=await browser.newPage({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true})
   try{
    await page.addInitScript(()=>{
     window.orientationCalls=[]
     window.orientationEvents=0
     document.addEventListener('fullscreenchange',()=>window.orientationEvents++)
     Object.defineProperty(screen,'orientation',{configurable:true,value:{
      lock:async mode=>window.orientationCalls.push(mode),
      unlock:()=>window.orientationCalls.push('unlock')
     }})
    })
    await page.route('**/*',route=>route.request().url()==='https://orientation-fixture.test/'?
     route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><dialog open><article><section class="movie-stage"><button id="full" class="embedded-full">Fullscreen</button><video></video></section></article></dialog>'}):route.abort())
    await page.goto('https://orientation-fixture.test/')
    await page.addScriptTag({content:code})
    await page.evaluate(()=>document.querySelector('#full').onclick=()=>toggleMovieScreen(document.querySelector('video')))
    await page.click('#full')
    await page.waitForFunction(()=>window.orientationEvents===1&&document.fullscreenElement?.className==='movie-stage')
    await page.evaluate(()=>orientationQueue)
    assert.deepEqual(await page.evaluate(()=>window.orientationCalls),expected?['landscape']:[],JSON.stringify(await page.evaluate(()=>({width:screen.width,height:screen.height,touch:matchMedia('(pointer:coarse)').matches,within:!!document.fullscreenElement?.closest('dialog[open] article'),count:window.orientationEvents}))))
    await page.click('#full')
    await page.waitForFunction(()=>window.orientationEvents===2&&!document.fullscreenElement)
    await page.evaluate(()=>orientationQueue)
    assert.deepEqual(await page.evaluate(()=>window.orientationCalls),expected?['landscape','unlock']:[])
   }finally{await page.close()}
  }
 }finally{await browser.close()}
})

test('iPhone-style fallback fills rotated viewport without replacing media',async()=>{
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  for(const [width,height,wide,embedded,reject] of [[390,844,true,false,false],[390,844,true,true,false],[768,1024,false,false,false],[844,390,true,false,false],[390,844,true,false,true]]){
   const p=await browser.newPage({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true})
   try{
    await p.addInitScript(reject=>{
     Object.defineProperty(screen,'orientation',{configurable:true,value:reject?{type:'portrait-primary',lock:async()=>{throw Error('denied')},unlock:()=>{}}:{type:'portrait-primary'}})
     if(!reject)Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false})
    },reject)
    const media=embedded?'<iframe title="Fixture"></iframe>':'<section class="movie-stage"><video></video><button class="movie-screen">Fullscreen</button></section>'
    await p.route('**/*',r=>r.request().url()==='https://iphone-fixture.test/'?
     r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><dialog><button id="close">Close</button><article>'+media+'<div id="info"><button id="full" class="embedded-full">Fullscreen</button></div></article></dialog>'}):r.abort())
    await p.goto('https://iphone-fixture.test/')
    await p.addStyleTag({content:readFileSync(new URL('../public/style.css',import.meta.url),'utf8')})
    await p.addStyleTag({content:readFileSync(new URL('../public/layout.css',import.meta.url),'utf8')})
    await p.addScriptTag({content:code})
    await p.evaluate(()=>{
     document.querySelector('dialog').showModal()
     window.originalMedia=document.querySelector('video,iframe')
     for(const button of document.querySelectorAll('#full,.movie-screen'))
      button.onclick=()=>toggleMovieScreen(window.originalMedia)
    })
    await p.locator(embedded?'#full':'.movie-screen').click()
    await p.waitForSelector('dialog.movie-viewport')
    assert.equal(await p.locator('dialog.movie-viewport').count(),1)
    assert.equal(await p.locator('dialog.movie-wide').count(),wide?1:0)
    const measured=await p.evaluate(()=>{
     const article=document.querySelector('article'),r=article.getBoundingClientRect()
     return {w:Math.round(r.width),h:Math.round(r.height),
      localWidth:article.clientWidth,localHeight:article.clientHeight,
      same:document.querySelector('video,iframe')===window.originalMedia,
      infoHidden:getComputedStyle(document.querySelector('#info')).display==='none'}
    })
    assert.deepEqual(measured,{w:width,h:height,localWidth:wide&&height>width?height:width,localHeight:wide&&height>width?width:height,same:true,infoHidden:true})
    const screen=p.locator(embedded?'#full':'.movie-screen')
    assert.equal(await screen.getAttribute('aria-pressed'),'true')
    if(embedded){
     await p.waitForSelector('dialog.movie-overlay-idle',{timeout:7500})
     assert.equal(await screen.isVisible(),false)
     await p.mouse.move(width/2,height/2)
     await p.waitForSelector('dialog.movie-overlay-idle',{state:'detached'})
     assert.equal(await screen.isVisible(),true)
     await p.locator('.movie-overlay-lock').click()
     await p.waitForSelector('dialog.movie-overlay-locked',{timeout:3000})
     assert.equal(await screen.isVisible(),false,JSON.stringify(await screen.evaluate(el=>({class:el.className,dialog:el.closest('dialog').className,visibility:getComputedStyle(el).visibility,display:getComputedStyle(el).display,pointer:getComputedStyle(el).pointerEvents}))))
     assert.equal(await p.locator('.movie-overlay-lock').getAttribute('aria-pressed'),'true')
     await p.waitForSelector('dialog.movie-overlay-locked.movie-overlay-idle',{timeout:7500})
     assert.equal(await p.locator('.movie-overlay-lock').isVisible(),false)
     await p.mouse.move(width/2+20,height/2+20)
     await p.waitForSelector('dialog.movie-overlay-idle',{state:'detached'})
     assert.equal(await p.locator('.movie-overlay-lock').isVisible(),true)
     assert.equal(await screen.isVisible(),false)
     await p.waitForSelector('dialog.movie-overlay-locked.movie-overlay-idle',{timeout:7500})
     assert.equal(await p.locator('.movie-overlay-lock').isVisible(),false)
     await p.locator('.movie-overlay-wake').tap()
     assert.equal(await p.locator('.movie-overlay-lock').isVisible(),true)
     assert.equal(await screen.isVisible(),false)
     await p.locator('.movie-overlay-lock').click()
     await p.waitForSelector('dialog.movie-overlay-locked',{state:'detached'})
     assert.equal(await screen.isVisible(),true)
    }
    await screen.click()
    assert.equal(await p.locator('dialog.movie-viewport,.movie-expanded').count(),0)
    assert.equal(await p.locator('#info').isVisible(),true)
    assert.equal(await p.evaluate(()=>document.querySelector('video,iframe')===window.originalMedia),true)
    await p.locator(embedded?'#full':'.movie-screen').click()
    await p.waitForSelector('dialog.movie-viewport')
    await p.evaluate(()=>document.querySelector('dialog').close())
    await p.waitForFunction(()=>!document.querySelector('.movie-viewport'))
   }finally{await p.close()}
  }
 }finally{await browser.close()}
})

test('direct iPhone video chooses system fullscreen when native API is available',async()=>{
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},isMobile:true,hasTouch:true})
  try{
   await p.route('**/*',r=>r.request().url()==='https://native-fixture.test/'?r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><dialog open><article><section class="movie-stage"><video></video><button id="full">Fullscreen</button></section></article></dialog>'}):r.abort())
   await p.goto('https://native-fixture.test/')
   await p.addScriptTag({content:code})
   await p.evaluate(()=>{
    Object.defineProperty(screen,'orientation',{configurable:true,value:{type:'portrait-primary'}})
    const video=document.querySelector('video')
    let on=false
    Object.defineProperties(video,{webkitSupportsFullscreen:{value:true},webkitDisplayingFullscreen:{get:()=>on},webkitEnterFullscreen:{value:()=>{on=true}},webkitExitFullscreen:{value:()=>{on=false}}})
    document.querySelector('#full').onclick=()=>toggleMovieScreen(video)
   })
   await p.click('#full')
   assert.equal(await p.locator('video').evaluate(v=>v.webkitDisplayingFullscreen),true)
   assert.equal(await p.locator('dialog.movie-viewport').count(),0)
   await p.click('#full')
   assert.equal(await p.locator('video').evaluate(v=>v.webkitDisplayingFullscreen),false)
  }finally{await p.close()}
 }finally{await browser.close()}
})
