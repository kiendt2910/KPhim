// Generate a local HLS test pattern with ffmpeg before running:
// ffmpeg -f lavfi -i testsrc=size=160x90:rate=10 -t 95 -an -pix_fmt yuv420p -c:v libx264 -g 20 -hls_time 2 -hls_list_size 0 -f hls node_modules/.kphim-hls/test.m3u8
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 for(const width of [390,1440]){
  const p=await browser.newPage({viewport:{width,height:860},isMobile:width===390,hasTouch:width===390,reducedMotion:"reduce"})
  p.setDefaultTimeout(9000)
  const errors=[]
  let logoRequests=0
  let movie=false,broken=false,missing=false
  const probes=[]
  const requests=[]
  p.on('pageerror',err=>errors.push(err.message))
  await p.route('**/*',async r=>{
   const u=new URL(r.request().url()),file=u.pathname
   if(u.hostname==='playembed.vip'||file.endsWith('.m3u8'))requests.push(u.href)
   if(!broken&&u.hostname==='media.test'&&u.search==='?a')return r.fulfill({
    contentType:'application/vnd.apple.mpegurl',headers:{'access-control-allow-origin':'*'},
    body:['#EXTM3U','#EXT-X-STREAM-INF:BANDWIDTH=120000,RESOLUTION=160x90','test.m3u8?low','#EXT-X-STREAM-INF:BANDWIDTH=240000,RESOLUTION=320x180','test.m3u8?high'].join('\n')})
   if(broken&&u.hostname==='media.test'&&file.endsWith('.m3u8'))return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'}})
   if(u.hostname==='media.test'&&/^\/test\d*\.(ts|m3u8)$/.test(file))return r.fulfill({
    path:'node_modules/.kphim-hls'+file,headers:{'access-control-allow-origin':'*'},
    contentType:file.endsWith('.ts')?'video/mp2t':'application/vnd.apple.mpegurl'})
   if(missing&&u.hostname==='playembed.vip')return r.fulfill({contentType:'text/html',body:`
    <video muted autoplay playsinline></video><script>
     const c=document.createElement('canvas'),ctx=c.getContext('2d')
     document.querySelector('video').srcObject=c.captureStream(5)
     setInterval(()=>{ctx.fillStyle=Date.now()%1000<500?'black':'blue';ctx.fillRect(0,0,300,150)},200)
    </script>`})
   if(['playembed.vip','v8.streamvsmov.com'].includes(u.hostname))return r.fulfill({contentType:'text/html',body:'<p>Fixture</p>'})
   if(u.hostname==='cinesrc.st')return r.fulfill({contentType:'text/html',body:'<script>parent.postMessage({type:"cinesrc:timeupdate",currentTime:5},"https://fixture.test")</script>'})
   if(u.hostname==='opensubtitles-v3.strem.io'){
    const episode=Number(file.match(/:(\d+)\.json$/)?.[1])
    const subtitles=['eng','vie'].filter(l=>episode!==2||l==='eng').map(lang=>({lang,id:lang+episode,season:2,episode,url:'https://subs5.strem.io/en/download/'+lang+episode}))
    return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{subtitles}})
   }
   if(u.hostname==='subs5.strem.io')return r.fulfill({headers:{'access-control-allow-origin':'*'},body:'1\n00:00:02,000 --> 00:00:12,000\n'+file.split('/').pop()})
   if(u.hostname==='images.metahub.space')logoRequests++
   if(u.hostname==='images.metahub.space')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="72"><text y="40">Popular</text></svg>'})
   if(file==='/meta/movie/tt0241527.json')return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{meta:{id:'tt0241527',type:'movie',logo:'https://images.metahub.space/logo/medium/tt0241527/img'}}})
   if(u.hostname==='v3-cinemeta.strem.io')return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{meta:{id:'tt0168366',type:'series',imdbRating:'7.6'}}})
   if(u.hostname!=='fixture.test')return r.abort()
   if(file==='/api/login')return r.fulfill({json:width===390?{id:35,username:'member_example'}:{admin:true}})
   if(file==='/api/movies'&&u.searchParams.has('check')){
    const provider=u.searchParams.get('provider')
    if(broken)probes.push([provider,u.searchParams.get('episode')])
    const state=broken&&(movie||provider==='VodPhim')?'failed':provider==='VodPhim'?'unknown':'available'
    return r.fulfill({json:{state}})
   }
   if(file==='/api/movies')return r.fulfill({json:{tmdb:'123',imdb:'tt1234567',media:movie?'movie':'tv',season:2,items:(movie?[1]:[1,2]).map(n=>({name:movie?'Full':'Tập '+n,url:'about:blank',options:[
    {provider:'VSMOV',url:'https://v8.streamvsmov.com/video/demo'},
    ...movie?[]:[{provider:'Two',url:'about:blank#2',hls:'https://media.test/test.m3u8?b'}],
    {provider:'VodPhim',url:'https://playembed.vip/player/demo/sub'},
    ...missing?[]:[{provider:'PhimAPI',url:'about:blank#1',hls:'https://media.test/test.m3u8?a'}]
   ]}))}})
   if(file==='/api/library'&&u.searchParams.get('q')==='pokemon')return r.fulfill({json:{rows:[
    {id:1000021,genres:['Phiêu lưu','Hoạt hình'],data:{name:'Pokémon',original:'Pocket Monsters',kind:'Phim bộ',country:'Nhật Bản',year:1997,progress:'Tập 25',media:'tv',imdb:'tt0168366'}},
    {id:1000022,data:{name:'Pokémon Movie',kind:'Phim lẻ'}}
   ]}})
   if(file==='/api/library'&&u.searchParams.has('spotlight'))return r.fulfill({json:{rows:[
    {id:1000051,trend:2,recent:true,data:{name:'Newer',year:2026,kind:'Phim bộ'}},
    {id:1000052,trend:1,recent:false,data:{name:'Popular',imdb:'tt0241527',year:2020,kind:'Phim lẻ'}}
   ]}})
   if(file==='/api/library'&&u.searchParams.has('home'))return r.fulfill({json:{rows:['Anime','Cartoon','Hàn Quốc','Nhật Bản'].map((shelf,i)=>({id:1000090+i,shelf,data:{name:shelf,kind:'Phim bộ'}}))}})
   if(file==='/api/library')return r.fulfill({json:{rows:[{id:1000011,data:{name:'Demo',kind:movie?'Phim lẻ':'Phim bộ'}}]}})
   if(file==='/api/catalog')return r.fulfill({json:[]})
   if(['/','/app.js','/resume.js','/speech-sync.js','/subtitles.js','/vendor/hls.light.min.js','/style.css','/layout.css','/spotlight.js'].includes(file))
    return r.fulfill({path:'public'+(file==='/'?'/index.html':file)})
   return r.abort()
  })
  await p.goto('https://fixture.test/')
  await p.waitForSelector('.trending-shelf')
  assert.equal(await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/api/library?home=1')).length),1)
  const notice=p.locator('.site-notice')
  assert.match(await notice.innerText(),/cá nhân.*không nhằm mục đích thương mại.*nhiều nguồn.*không cổ súy hoạt động cá độ/)
  assert.ok(await notice.evaluate(el=>{
   const text=el.querySelector('span').getBoundingClientRect()
   return !el.closest('footer')&&text.bottom<=document.querySelector('.hero').getBoundingClientRect().top&&el.scrollWidth<=el.clientWidth
  }))
  assert.equal(await p.locator('main #sort').count(),0)
  assert.equal(await p.locator('.primary-nav button').count(),6)
  assert.ok(await p.locator('.hero').evaluate(h=>h.getBoundingClientRect().top>0))
  await p.click('#accountToggle')
  assert.equal(await p.locator('#adminLink').isVisible(),width===1440)
  assert.ok(await p.locator('#logout').isVisible())
  assert.ok(await p.locator('#accountPanel').evaluate(el=>el.getBoundingClientRect().right<=innerWidth&&el.getBoundingClientRect().left>=0))
  await p.keyboard.press('Escape')
  assert.equal(await p.locator('#accountPanel').isVisible(),false)
  for(const title of ['Phim Hàn Quốc','Phim Nhật Bản','Anime Vietsub','Cartoon · Hoạt hình quốc tế'])
   await p.getByRole('heading',{name:title,exact:true}).waitFor()
  assert.equal(await p.locator('.hero h1').innerText(),'Popular')
  assert.equal(await p.locator('.hero h1 img').count(),0)
  await p.click('.hero .dots button:nth-child(2)')
  assert.equal(await p.locator('.hero h1').innerText(),'Newer')
  await p.click('.hero .dots button:first-child')
  assert.deepEqual(await p.locator('main section:first-of-type .card strong').allTextContents(),['Popular','Newer'])
  if(width===1440){
   await p.locator('.trending-shelf').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
   await p.locator('.trending-shelf .card').first().hover()
   await p.locator('.film-preview .quick').waitFor()
   await p.keyboard.press('Escape')
   assert.equal(await p.locator('.film-preview').count(),0)
  }
  await p.getByRole('link',{name:'Xem tất cả Phim Hàn Quốc'}).click()
  await p.waitForSelector('#matches .card')
  assert.equal(new URLSearchParams(new URL(p.url()).hash.split('?')[1]).get('quoc-gia'),'Hàn Quốc')
  if(width===390)await p.locator('nav button[data-kind="Anime"]:visible').click()
  else await p.locator('.filters button:text-is("Anime")').click()
  assert.deepEqual(errors,[])
  await p.waitForSelector('#matches .card')
  assert.equal(await p.locator('.page h2').innerText(),'Anime')
  assert.equal(await p.locator('nav:visible button.active').innerText(),width===390?'Anime':'Thể loại')
  await p.goto('https://fixture.test/#/tim?q=pokemon')
  await p.waitForSelector('.result-score.rated')
  const results=p.locator('#matches .result-row')
  assert.equal(await results.count(),2)
  for(const value of ['Pokémon','Nhật Bản','1997','Tập 25','Hoạt hình','7.6 IMDb','Phim bộ'])
   assert.ok((await results.first().innerText()).includes(value),value)
  assert.match(await results.last().innerText(),/Chưa có điểm/)
  assert.ok(await results.first().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await p.evaluate(()=>localStorage.setItem((window.accountPrefix||'')+'kphim:subtitle-mode','dual'))
  await p.goto('https://fixture.test/#/tim?phim=m1000011&tap=1')
  const check=async t=>p.waitForFunction(t=>{
   const v=document.querySelector('article video')
   if(!v||v.seeking||v.readyState<2)return false
   v.pause()
   return Math.abs(v.currentTime-t)<1
  },t)
  await check(0)
  assert.equal(await p.locator('nav [data-page="5"]').count(),0)
  const lock=p.locator('.movie-lock')
  assert.equal(await lock.isVisible(),false)
  await lock.evaluate(el=>el.click())
  assert.equal(await p.locator('.movie-stage.touch-locked').count(),0)
  assert.ok(await p.locator('article video').evaluate(v=>v.controls))
  // Exercise both native PiP API branches with the same local test video. No OS window is mocked as a real result.
  const pip=p.locator('.movie-pip')
  await p.evaluate(width=>{
   const v=document.querySelector('article video')
   window.fixturePipCalls=[]
   if(width===390){
    let presentation='inline'
    Object.defineProperty(document,'pictureInPictureEnabled',{configurable:true,value:false})
    Object.defineProperties(v,{
     webkitPresentationMode:{configurable:true,get:()=>presentation},
     webkitSupportsPresentationMode:{configurable:true,value:name=>name==='picture-in-picture'},
     webkitSetPresentationMode:{configurable:true,value:name=>{
      presentation=name;window.fixturePipCalls.push(name);v.dispatchEvent(new Event('webkitpresentationmodechanged'))
     }}
    })
   }else{
    let current=null
    Object.defineProperties(document,{
     pictureInPictureEnabled:{configurable:true,value:true},
     pictureInPictureElement:{configurable:true,get:()=>current},
     exitPictureInPicture:{configurable:true,value:async()=>{
      current=null;window.fixturePipCalls.push('exit');v.dispatchEvent(new Event('leavepictureinpicture'))
     }}
    })
    Object.defineProperty(v,'requestPictureInPicture',{configurable:true,value:async()=>{
     current=v;window.fixturePipCalls.push('enter');v.dispatchEvent(new Event('enterpictureinpicture'))
    }})
   }
   v.dispatchEvent(new Event('loadedmetadata'))
  },width)
  assert.equal(await pip.isVisible(),true)
  const originalVideo=await p.locator('article video').elementHandle()
  if(width===1440){
   await p.locator('.movie-screen').click()
   await p.waitForFunction(()=>document.fullscreenElement?.classList.contains('movie-stage'))
   assert.equal(await lock.isVisible(),true)
  }
  await pip.click()
  assert.equal(await pip.getAttribute('aria-pressed'),'true')
  if(width===1440){
   await p.waitForFunction(()=>!document.fullscreenElement&&document.querySelector('.movie-lock').hidden)
   assert.equal(await lock.isVisible(),false)
  }
  assert.equal(await originalVideo.evaluate(v=>v.isConnected),true)
  await pip.click()
  assert.equal(await pip.getAttribute('aria-pressed'),'false')
  assert.deepEqual(await p.evaluate(()=>window.fixturePipCalls),width===390?['picture-in-picture','inline']:['enter','exit'])
  // Unsupported browsers should not display a dead button.
  await p.evaluate(()=>{
   const v=document.querySelector('article video')
   for(const key of ['webkitPresentationMode','webkitSupportsPresentationMode','webkitSetPresentationMode','requestPictureInPicture'])delete v[key]
   for(const key of ['pictureInPictureEnabled','pictureInPictureElement','exitPictureInPicture'])delete document[key]
   Object.defineProperty(document,'pictureInPictureEnabled',{configurable:true,value:false})
   v.dispatchEvent(new Event('loadedmetadata'))
  })
  assert.equal(await pip.isVisible(),false)
  await p.evaluate(()=>{
   delete document.pictureInPictureEnabled
   document.querySelector('article video').dispatchEvent(new Event('loadedmetadata'))
  })
  const gear=p.locator('.movie-settings>summary')
  const panel=p.locator('.caption-panel')
  const cues=()=>p.locator('article video').evaluate(v=>Array.from(v.textTracks[0]?.cues||[],c=>[c.startTime,c.text]))
  const closeVideo=p.locator('#close'),popup=p.locator('.movie-options')
  await gear.click()
  await p.waitForFunction(()=>document.querySelector('#close').disabled)
  assert.equal(await gear.locator('svg').isVisible(),true)
  assert.equal(await popup.isVisible(),true)
  assert.equal(await closeVideo.evaluate(el=>getComputedStyle(el).pointerEvents),'none')
  await closeVideo.evaluate(el=>el.click())
  assert.equal(await p.locator('dialog').evaluate(el=>el.open),true)
  const ratio=await popup.evaluate(el=>el.getBoundingClientRect().width/el.closest('.movie-stage').getBoundingClientRect().width)
  assert.ok(ratio>=.40&&ratio<=.62,'popup width ratio '+ratio)
  await gear.click()
  await p.waitForFunction(()=>!document.querySelector('#close').disabled)
  assert.equal(await popup.isVisible(),false)
  await gear.click()
  await panel.locator('summary').click()
  const mode=panel.getByLabel('Chế độ phụ đề')
  assert.deepEqual(await mode.locator('option').evaluateAll(x=>x.map(o=>o.value)),['off','eng','vie'])
  assert.equal(await mode.inputValue(),'vie')
  await mode.selectOption('vie')
  await p.waitForFunction(()=>document.querySelector('article video').textTracks[0]?.cues?.[0]?.text==='vie1')
  assert.deepEqual(await cues(),[[2,'vie1']])
  // Inject detector observations only. Exercise actual native track replacement and storage.
  await p.evaluate(()=>{
   KPhimSync.observe=(_,measure)=>{window.measure=measure;return ()=>{window.measure=null}}
   KPhimSync.estimate=rows=>rows[0].value==='eng1'?-1:2
  })
  const auto=panel.locator('.auto-sync input')
  await auto.uncheck()
  await auto.check()
  await p.evaluate(()=>{window.measure(0,[],1);window.measure(0,[],2)})
  assert.deepEqual(await cues(),[[2,'vie1']])
  await p.evaluate(()=>window.measure(0,[],2))
  assert.deepEqual(await cues(),[[4,'vie1']])
  await auto.uncheck()
  assert.deepEqual(await cues(),[[2,'vie1']])
  await auto.check()
  assert.equal((await cues())[0][0],4)
  await auto.uncheck()
  const delay=panel.getByLabel('Độ lệch Việt')
  await delay.fill('1.5')
  await delay.press('Tab')
  assert.deepEqual(await cues(),[[3.5,'vie1']])
  await delay.fill('0')
  await delay.press('Tab')
  await auto.check()
  assert.deepEqual(await cues(),[[2,'vie1']])
  await delay.locator('../..').locator('button[type=button]').click()
  assert.deepEqual(await cues(),[[4,'vie1']])
  await auto.uncheck()
  await delay.fill('1.5')
  await delay.press('Tab')
  await mode.selectOption('eng')
  await p.waitForFunction(()=>document.querySelector('article video').textTracks[0]?.cues?.[0]?.text==='eng1')
  await panel.getByLabel('Tệp phụ đề Anh').setInputFiles({name:'test.vtt',mimeType:'text/vtt',buffer:Buffer.from('WEBVTT\n\n00:02.000 --> 00:12.000\nLocal')})
  await p.waitForFunction(()=>document.querySelector('article video').textTracks[0].cues[0]?.text==='Local')
  await mode.selectOption('vie')
  assert.deepEqual(await cues(),[[3.5,'vie1']])
  await mode.selectOption('off')
  assert.deepEqual(await cues(),[])
  // The browser may add or auto-select an in-band caption track after Off was selected.
  await p.locator('article video').evaluate(v=>{
   v.addTextTrack('captions','System captions','en').mode='showing'
   v.addTextTrack('metadata','Fixture metadata').mode='hidden'
  })
  await p.waitForFunction(()=>Array.from(document.querySelector('article video').textTracks).find(t=>t.label==='System captions')?.mode==='disabled')
  await p.locator('article video').evaluate(v=>{
   Object.defineProperty(v,'webkitDisplayingFullscreen',{configurable:true,value:true})
   Array.from(v.textTracks).find(t=>t.label==='System captions').mode='showing'
   v.dispatchEvent(new Event('webkitbeginfullscreen'))
  })
  await p.waitForFunction(()=>Array.from(document.querySelector('article video').textTracks).find(t=>t.label==='System captions')?.mode==='disabled')
  assert.equal(await p.locator('article video').evaluate(v=>Array.from(v.textTracks).find(t=>t.label==='Fixture metadata').mode),'hidden')
  await p.locator('article video').evaluate(v=>{
   delete v.webkitDisplayingFullscreen
   v.dispatchEvent(new Event('webkitendfullscreen'))
  })
  await gear.click()
  assert.equal(await mode.inputValue(),'off')
  await mode.selectOption('vie')
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await panel.locator('summary').click()
  const menu=p.locator('.quality-slot select')
  assert.equal(await menu.locator('option').count(),3)
  await menu.selectOption('1')
  assert.equal(await menu.inputValue(),'1')
  await menu.selectOption('-1')
  await gear.click()
  if(width===390){
   assert.equal(await lock.isVisible(),false)
   const screen=p.locator('.movie-screen'),wake=p.locator('.movie-wake')
   await p.evaluate(()=>Object.defineProperty(document,'fullscreenEnabled',{configurable:true,value:false}))
   await screen.tap()
   await p.waitForSelector('dialog.movie-viewport .movie-stage.movie-expanded')
   assert.equal(await lock.isVisible(),true)
   await p.waitForSelector('.movie-stage.idle',{timeout:7500})
   assert.equal(await screen.isVisible(),false)
   assert.equal(await lock.isVisible(),false)
   await wake.tap()
   assert.equal(await screen.isVisible(),true)
   assert.equal(await lock.isVisible(),true)
   assert.equal(await gear.isVisible(),true)
   await lock.tap()
   await p.waitForSelector('.movie-stage.touch-locked.idle',{timeout:7500})
   await wake.tap()
   assert.equal(await lock.isVisible(),true)
   assert.equal(await screen.isVisible(),false)
   await lock.tap()
   await screen.tap()
   await p.waitForSelector('dialog.movie-viewport',{state:'detached'})
   assert.equal(await lock.isVisible(),false)
   assert.equal(await p.locator('.movie-stage.touch-locked').count(),0)
   await p.evaluate(()=>delete document.fullscreenEnabled)
   // Emulate the native iPhone player taking over; web idle must not disable system controls.
   await p.locator('article video').evaluate(v=>{
    Object.defineProperty(v,'webkitDisplayingFullscreen',{configurable:true,value:true})
    v.dispatchEvent(new Event('webkitbeginfullscreen'))
   })
   await p.waitForTimeout(5200)
   assert.equal(await p.locator('article video').evaluate(v=>v.controls),true)
   assert.equal(await p.locator('.movie-stage.idle').count(),0)
   await p.locator('article video').evaluate(v=>{
    delete v.webkitDisplayingFullscreen
    v.dispatchEvent(new Event('webkitendfullscreen'))
   })
  }
  await p.locator('article video').focus()
  await p.keyboard.press('l')
  await check(10)
  await p.keyboard.press('ArrowLeft')
  await check(5)
  await p.keyboard.press('m')
  assert.ok(await p.locator('article video').evaluate(v=>v.muted))
  if(width===1440){
   await p.keyboard.press('f')
   await p.waitForFunction(()=>document.fullscreenElement?.classList.contains('movie-stage'))
   await gear.click()
   assert.ok(await menu.isVisible())
   await gear.click()
   assert.equal(await p.locator('article video').evaluate(v=>v.textTracks[0].mode),'showing')
   assert.deepEqual(await cues(),[[3.5,'vie1']])
   const screen=p.locator('.movie-screen')
   assert.equal(await screen.getAttribute('aria-pressed'),'true')
   const control=await screen.boundingBox()
   await p.mouse.move(control.x+control.width/2,control.y+control.height/2)
   await p.waitForSelector('.movie-stage.idle',{timeout:7500})
   assert.equal(await screen.isVisible(),false)
   assert.equal(await lock.isVisible(),false)
   assert.equal(await gear.isVisible(),false)
   assert.equal(await p.locator('article video').evaluate(v=>v.controls),false)
   const videoBounds=await p.locator('article video').boundingBox()
   await p.mouse.move(videoBounds.x+videoBounds.width/2,videoBounds.y+videoBounds.height/2)
   await p.waitForSelector('.movie-stage.idle',{state:'detached'})
   assert.equal(await screen.isVisible(),true)
   assert.equal(await lock.isVisible(),true)
   assert.equal(await gear.isVisible(),true)
   await lock.click()
   await p.waitForSelector('.movie-stage.touch-locked')
   await p.waitForSelector('.movie-stage.touch-locked.idle',{timeout:7500})
   assert.equal(await lock.isVisible(),false)
   assert.equal(await gear.isVisible(),false)
   assert.equal(await p.locator('article video').evaluate(v=>v.controls),false)
   await p.mouse.move(videoBounds.x+videoBounds.width/2+30,videoBounds.y+videoBounds.height/2)
   assert.equal(await screen.isVisible(),false)
   assert.equal(await lock.isVisible(),true)
   assert.equal(await p.locator('article video').evaluate(v=>v.controls),false)
   await lock.click()
   assert.equal(await screen.isVisible(),true)
   await p.locator('.movie-screen').click()
   await p.waitForFunction(()=>!document.fullscreenElement)
   await p.waitForFunction(()=>document.querySelector('.movie-lock').hidden)
   assert.equal(await lock.isVisible(),false)
   assert.equal(await p.locator('.movie-stage.touch-locked').count(),0)
   // Leaving native fullscreen by the browser must clear an active lock as well.
   await screen.click()
   await p.waitForFunction(()=>document.fullscreenElement?.classList.contains('movie-stage'))
   await lock.click()
   await p.waitForSelector('.movie-stage.touch-locked')
   await p.evaluate(()=>document.exitFullscreen())
   await p.waitForFunction(()=>!document.fullscreenElement&&document.querySelector('.movie-lock').hidden)
   assert.equal(await lock.isVisible(),false)
   assert.equal(await p.locator('.movie-stage.touch-locked').count(),0)
  }
  await p.locator('article video').evaluate(v=>v.currentTime=71.25)
  await check(71.25)
  await p.click('button:text("Two")')
  await check(71.25)
  await p.click('button:text("Tập sau")')
  await check(0)
  await gear.click()
  await panel.locator('summary').click()
  await panel.getByText(/Thiếu phụ đề Việt/).waitFor()
  assert.deepEqual(await cues(),[])
  assert.equal(await delay.inputValue(),'0')
  await mode.selectOption('eng')
  await p.waitForFunction(()=>document.querySelector('article video').textTracks[0]?.cues?.[0]?.text==='eng2')
  await mode.selectOption('vie')
  await p.click('button:text("Tập trước")')
  await p.click('.resume-choice button:text("Xem tiếp")')
  await check(71.25)
  await gear.click()
  await panel.locator('summary').click()
  await mode.selectOption('off')
  await gear.click()
  await p.evaluate(()=>localStorage.setItem((window.accountPrefix||'')+'kphim:subtitle-mode:cine','vie'))
  const checked=p.waitForResponse(r=>r.url().includes('check=1')&&r.url().includes('provider=VodPhim'))
  await p.click('button:text("VodPhim")')
  assert.equal((await (await checked).json()).state,'unknown')
  await p.waitForSelector('.providers [aria-pressed=true]:text("VodPhim")')
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://playembed.vip/player/demo/sub?t=71')
  assert.equal(await p.getByRole('button',{name:'Giữ VodPhim'}).count(),0)
  const oldFrame=await p.locator('article iframe').elementHandle()
  await p.click('button:text("Tải lại VodPhim")')
  assert.equal(await oldFrame.evaluate(el=>el.isConnected),false)
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://playembed.vip/player/demo/sub?t=71')
  assert.match(await p.locator('article strong').first().innerText(),/Tập 1/)
  await p.click('button:text("CineSrc")')
  await p.waitForSelector('.cine-stage span:empty',{state:'attached'})
  assert.equal(await mode.inputValue(),'off')
  assert.equal(await p.evaluate(()=>localStorage.getItem((window.accountPrefix||'')+'kphim:subtitle-mode:cine')),null)
  await mode.selectOption('vie')
  await p.waitForSelector('.cine-stage span:text("vie1")')
  if(width===1440){
   await p.locator('.cine-full').click()
   await p.waitForFunction(()=>document.fullscreenElement?.classList.contains('cine-stage'))
   const close=p.locator('.movie-wrapper-exit'),lock=p.locator('.cine-stage .movie-overlay-lock')
   assert.equal(await close.isVisible(),true)
   const cb=await close.boundingBox()
   await p.mouse.move(cb.x+cb.width/2,cb.y+cb.height/2)
   await p.waitForSelector('.cine-stage.movie-overlay-idle',{timeout:7500})
   assert.equal(await close.isVisible(),false)
   assert.equal(await lock.isVisible(),false)
   await p.mouse.move(500,400)
   await p.waitForSelector('.cine-stage.movie-overlay-idle',{state:'detached'})
   assert.equal(await close.isVisible(),true)
   await lock.click()
   await p.waitForSelector('.cine-stage.movie-overlay-locked')
   await p.waitForSelector('.cine-stage.movie-overlay-locked.movie-overlay-idle',{timeout:7500})
   assert.equal(await lock.isVisible(),false)
   assert.equal(await close.isVisible(),false)
   await p.mouse.move(520,420)
   assert.equal(await close.isVisible(),false)
   assert.equal(await lock.isVisible(),true)
   await lock.click()
   await close.click()
   await p.waitForFunction(()=>!document.fullscreenElement)
  }

  assert.match(await p.locator('.cine-stage iframe').getAttribute('src'),/tv\/123[?]s=2&e=1&autonext=false&t=71/)
  const sendTime=time=>p.frames().find(f=>f.url().startsWith('https://cinesrc.st/')).evaluate(currentTime=>parent.postMessage({type:'cinesrc:seeked',currentTime},'https://fixture.test'),time)
  await sendTime(71.25)
  await p.waitForSelector('.cine-stage span:empty',{state:'attached'})
  await p.click('button:text("Tập sau")')
  await p.waitForSelector('.caption-panel summary:text("Thiếu Việt")')
  assert.match(await p.locator('.cine-stage iframe').getAttribute('src'),/s=2&e=2/)
  assert.equal(await p.locator('.cine-stage span').textContent(),'')
  await p.click('button:text("Tập trước")')
  await p.waitForSelector('.cine-stage span:text("vie1")')
  await sendTime(71.25)
  await p.waitForSelector('.cine-stage span:empty',{state:'attached'})
  await mode.selectOption('off')
  await p.click('button:text("VSMOV")')
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://v8.streamvsmov.com/video/demo')
  assert.equal(await p.locator('.position-info').innerText(),'')
  assert.equal(await p.locator('.resume-choice,.position-info input').count(),0)
  await p.click('button:text("VodPhim")')
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://playembed.vip/player/demo/sub?t=71')
  await p.click('button:text("PhimAPI")')
  await check(71.25)
  assert.equal(await mode.inputValue(),'off')
  await p.reload()
  await p.waitForSelector('.resume-choice h2:text("00:01:11")')
  assert.equal(await p.locator('article video,article iframe').count(),0)
  await p.click('.resume-choice button:text("Xem tiếp")')
  await check(71.25)
  assert.equal(await mode.inputValue(),'off')
  await p.evaluate(()=>localStorage.removeItem((window.accountPrefix||'')+'kphim:subtitle-mode'))
  await p.reload()
  await p.click('.resume-choice button:text("Xem từ đầu")')
  await check(0)
  assert.equal(await mode.inputValue(),'off')
  const active=name=>p.waitForSelector('.providers [aria-pressed=true]:text("'+name+'")')
  await p.click('button:text("Tập sau")')
  await p.waitForSelector('.resume-choice h2:text("00:00:05")')
  await p.click('.resume-choice button:text("Xem tiếp")')
  await check(5)
  await p.locator('article video').evaluate(v=>v.currentTime=32)
  await check(32)
  broken=true
  requests.length=0
  if(width===390)await p.locator('article video').dispatchEvent('error')
  else await p.click('button:text("Lỗi phát? Đổi nguồn")')
  await active('VSMOV')
  assert.equal(await p.locator('.resume-choice,.position-info input').count(),0)
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://v8.streamvsmov.com/video/demo')
  assert.equal(probes[0][0],'VSMOV')
  assert.equal(probes[0][1],'Tập 2')
  assert.equal(requests.some(x=>x.includes('playembed.vip')),false)
  broken=false
  await p.click('button:text("PhimAPI")')
  await check(32)
  await p.reload()
  await p.click('.resume-choice button:text("Xem tiếp")')
  await active('PhimAPI')
  await check(32)
  movie=broken=true
  probes.length=0
  requests.length=0
  await p.goto('https://fixture.test/?movie=1#/tim?phim=m1000011&tap=1')
  await p.waitForSelector('article [role=status]:text("Không còn nguồn")')
  assert.equal(requests[0],'https://media.test/test.m3u8?a')
  assert.deepEqual(probes,[['VSMOV','Full'],['VodPhim','Full']])
  missing=true
  broken=false
  await p.reload()
  await active('VSMOV')
  await p.click('button:text("VodPhim ·")')
  await active('VodPhim')
  // Let the embedded player run past the former cutoff without a click or focus.
  const vod=p.frameLocator('article iframe').locator('video')
  await vod.evaluate(v=>new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('Playback did not reach 22 seconds')),32000)
   v.ontimeupdate=()=>{if(v.currentTime>=22){clearTimeout(timeout);resolve()}}
  }))
  assert.equal(await vod.evaluate(v=>v.paused),false)
  await active('VodPhim')
  assert.equal(await p.getByRole('button',{name:'Giữ VodPhim'}).count(),0)
  assert.doesNotMatch(await p.locator('.vod-recovery').innerText(),/Tự chuyển/)
  await p.click('.stream-hint button:text("Đổi nguồn")')
  assert.equal(await p.locator('.stream-hint').count(),0)
  await active('VSMOV')
  assert.match(await p.locator('article strong').first().innerText(),/Full/)
  await p.click('button:text("VodPhim ·")')
  await active('VodPhim')
  assert.equal(await p.getByRole('button',{name:'Giữ VodPhim'}).count(),0)
  await p.goto('https://fixture.test/')
  await p.waitForSelector('.hero h1:text("Popular")')
  assert.equal(logoRequests,0)
  assert.equal(await p.locator('.hero h1').innerText(),'Popular')
  await p.click('.hero .dots button:nth-child(2)')
  await p.click('.hero .dots button:first-child')
  assert.equal(await p.locator('.hero h1').innerText(),'Popular')
  assert.deepEqual(errors,[])
  console.log(width,'PASS resume, manual switch, episode isolation, priority, fatal HLS, movie fallback, exhaustion, missing source')
  await p.close()
 }
}finally{await browser.close()}
