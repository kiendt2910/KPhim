// Generate a local HLS test pattern with ffmpeg before running:
// ffmpeg -f lavfi -i testsrc=size=160x90:rate=10 -t 95 -an -pix_fmt yuv420p -c:v libx264 -g 20 -hls_time 2 -hls_list_size 0 -f hls node_modules/.kphim-hls/test.m3u8
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 for(const width of [390,1440]){
  const p=await browser.newPage({viewport:{width,height:860},isMobile:width===390,hasTouch:width===390})
  p.setDefaultTimeout(9000)
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),file=u.pathname
   if(u.hostname==='media.test'&&/^\/test\d*\.(ts|m3u8)$/.test(file))return r.fulfill({
    path:'node_modules/.kphim-hls'+file,headers:{'access-control-allow-origin':'*'},
    contentType:file.endsWith('.ts')?'video/mp2t':'application/vnd.apple.mpegurl'})
   if(['playembed.vip','v8.streamvsmov.com'].includes(u.hostname))return r.fulfill({contentType:'text/html',body:'<p>Fixture</p>'})
   if(u.hostname!=='fixture.test')return r.abort()
   if(file==='/api/movies'&&u.searchParams.has('check'))return r.fulfill({json:{state:'available'}})
   if(file==='/api/movies')return r.fulfill({json:{items:[1,2].map(n=>({name:'Tập '+n,url:'about:blank',options:[
    {provider:'One',url:'about:blank#1',hls:'https://media.test/test.m3u8?a'},
    {provider:'Two',url:'about:blank#2',hls:'https://media.test/test.m3u8?b'},
    {provider:'VodPhim',url:'https://playembed.vip/player/demo/sub'},
    {provider:'VSMOV',url:'https://v8.streamvsmov.com/video/demo'}
   ]}))}})
   if(file==='/api/library')return r.fulfill({json:{rows:[{id:1000011,data:{name:'Demo',kind:'Phim bộ'}}]}})
   if(file==='/api/catalog')return r.fulfill({json:[]})
   if(['/','/app.js','/resume.js','/vendor/hls.light.min.js','/style.css','/layout.css','/spotlight.js','/classics.js'].includes(file))
    return r.fulfill({path:'public'+(file==='/'?'/index.html':file)})
   return r.abort()
  })
  await p.goto('https://fixture.test/#/tim?phim=m1000011&tap=1')
  const check=async t=>p.waitForFunction(t=>{
   const v=document.querySelector('article video')
   if(!v||v.seeking||v.readyState<2)return false
   v.pause()
   return Math.abs(v.currentTime-t)<1
  },t)
  await check(0)
  await p.locator('article video').evaluate(v=>v.currentTime=71.25)
  await check(71.25)
  await p.click('button:text("Two")')
  await check(71.25)
  await p.click('button:text("Tập sau")')
  await check(0)
  await p.click('button:text("Tập trước")')
  await p.click('.resume-choice button:text("Xem tiếp")')
  await check(71.25)
  await p.click('button:text("VodPhim")')
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://playembed.vip/player/demo/sub?t=71')
  await p.click('button:text("VSMOV")')
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://v8.streamvsmov.com/video/demo')
  assert.match(await p.locator('.position-info').innerText(),/00:01:11/)
  await p.fill('.position-info input','00:42')
  await p.click('button:text("Lưu mốc")')
  await p.click('button:text("VodPhim")')
  assert.equal(await p.locator('article iframe').getAttribute('src'),'https://playembed.vip/player/demo/sub?t=42')
  await p.click('button:text("One")')
  await check(42)
  await p.reload()
  await p.waitForSelector('.resume-choice h2:text("00:00:42")')
  assert.equal(await p.locator('article video,article iframe').count(),0)
  await p.click('.resume-choice button:text("Xem tiếp")')
  await check(42)
  await p.reload()
  await p.click('.resume-choice button:text("Xem từ đầu")')
  await check(0)
  assert.deepEqual(errors,[])
  console.log(width,'PASS direct switch, separate episode, manual timestamp, reload')
  await p.close()
 }
}finally{await browser.close()}
