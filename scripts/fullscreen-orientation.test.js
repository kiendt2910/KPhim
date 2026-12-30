import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const code=readFileSync(new URL('../public/resume.js',import.meta.url),'utf8')
test('fullscreen button uses native fullscreen without orientation locking',async()=>{
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  for(const [width,height] of [[360,640],[800,1280],[768,1024],[844,390]]){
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
    assert.deepEqual(await page.evaluate(()=>window.orientationCalls),[],JSON.stringify(await page.evaluate(()=>({width:screen.width,height:screen.height,touch:matchMedia('(pointer:coarse)').matches,within:!!document.fullscreenElement?.closest('dialog[open] article'),count:window.orientationEvents}))))
    await page.click('#full')
    await page.waitForFunction(()=>window.orientationEvents===2&&!document.fullscreenElement)
    assert.deepEqual(await page.evaluate(()=>window.orientationCalls),[])
   }finally{await page.close()}
  }
 }finally{await browser.close()}
})

test('fallback fills current viewport without rotation or replacing media',async()=>{
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  for(const [width,height,embedded,reject] of [[390,844,false,false],[390,844,true,false],[768,1024,false,false],[844,390,false,false],[390,844,false,true]]){
   const p=await browser.newPage({viewport:{width,height},screen:{width,height},isMobile:true,hasTouch:true})
   try{
    await p.addInitScript(reject=>{
     window.orientationCalls=[]
     Object.defineProperty(screen,'orientation',{configurable:true,value:{lock:async mode=>window.orientationCalls.push(mode),unlock:()=>window.orientationCalls.push('unlock')}})
     Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:reject})
     if(reject)Element.prototype.requestFullscreen=async()=>{throw Error('denied')}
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
    assert.equal(await p.locator('dialog.movie-wide').count(),0)
    assert.deepEqual(await p.evaluate(()=>window.orientationCalls),[])
    const measured=await p.evaluate(()=>{
     const article=document.querySelector('article'),r=article.getBoundingClientRect()
     return {w:Math.round(r.width),h:Math.round(r.height),
      localWidth:article.clientWidth,localHeight:article.clientHeight,
      same:document.querySelector('video,iframe')===window.originalMedia,
      infoHidden:getComputedStyle(document.querySelector('#info')).display==='none'}
    })
    assert.deepEqual(measured,{w:width,h:height,localWidth:width,localHeight:height,same:true,infoHidden:true})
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

test('iPhone prefers real native video fullscreen, with web fallback if unavailable',async()=>{
 const {chromium}=await import('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const p=await browser.newPage({viewport:{width:390,height:844},screen:{width:390,height:844},isMobile:true,hasTouch:true})
  try{
   await p.route('**/*',r=>r.request().url()==='https://native-fixture.test/'?r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><dialog open><article><section class="movie-stage"><video></video><button id="full">Fullscreen</button></section></article></dialog>'}):r.abort())
   await p.goto('https://native-fixture.test/')
   await p.addScriptTag({content:code})
   await p.evaluate(()=>{
    window.orientationCalls=[]
    Object.defineProperty(screen,'orientation',{configurable:true,value:{type:'portrait-primary',lock:async mode=>window.orientationCalls.push(mode),unlock:()=>window.orientationCalls.push('unlock')}})
    Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false})
    const video=document.querySelector('video')
    let on=false
    window.nativeSupport=true;window.nativeReject=false
    Object.defineProperties(video,{webkitSupportsFullscreen:{get:()=>window.nativeSupport},webkitDisplayingFullscreen:{get:()=>on},webkitEnterFullscreen:{value:()=>{if(window.nativeReject)throw Error('denied');on=true;video.dispatchEvent(new Event('webkitbeginfullscreen'))}},webkitExitFullscreen:{value:()=>{on=false;video.dispatchEvent(new Event('webkitendfullscreen'))}}})
    document.querySelector('#full').onclick=()=>toggleMovieScreen(video)
   })
   await p.click('#full')
   assert.equal(await p.locator('dialog.movie-viewport').count(),0)
   assert.equal(await p.locator('video').evaluate(v=>v.webkitDisplayingFullscreen&&v.controls),true)
   await p.click('#full')
   assert.equal(await p.locator('video').evaluate(v=>v.webkitDisplayingFullscreen),false)
   await p.evaluate(()=>window.nativeSupport=false)
   await p.click('#full')
   assert.equal(await p.locator('dialog.movie-viewport .movie-expanded').count(),1)
   await p.click('#full')
   await p.evaluate(()=>{window.nativeSupport=true;window.nativeReject=true})
   await p.click('#full')
   assert.equal(await p.locator('dialog.movie-viewport .movie-expanded').count(),1)
   await p.click('#full')
   assert.equal(await p.locator('dialog.movie-viewport').count(),0)
   assert.deepEqual(await p.evaluate(()=>window.orientationCalls),[])
  }finally{await p.close()}
 }finally{await browser.close()}
})
