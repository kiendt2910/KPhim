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
     route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><dialog open><article><section class="movie-stage"><button id="full">Fullscreen</button><video></video></section></article></dialog>'}):route.abort())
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
