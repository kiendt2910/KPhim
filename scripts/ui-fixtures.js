// Local Playwright test. No request is forwarded to a streaming service.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const fixture=part=>({id:1000100+part,part,family:'tv:demo',label:'Bộ kiểm thử',genres:['Hành động','Tâm lý'],playable:true,
 data:{name:'Cùng tên (Phần '+part+')',kind:'Phim bộ',year:2020+part,progress:'12 tập'}})
const browser=await chromium.launch({channel:'chrome'})
try{
 for(const width of [1440,390]){
  const p=await browser.newPage({viewport:{width,height:860}})
  p.setDefaultTimeout(5000)
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  await p.route('**/*',async route=>{
   const url=new URL(route.request().url())
   if(url.origin!=='https://fixture.test')return route.abort()
   const path=url.pathname
   if(path==='/api/catalog')return route.fulfill({json:[]})
   if(path==='/api/library'){
    const params=url.searchParams
    if(params.has('facets'))return route.fulfill({json:{genres:['Hành động'],countries:['Mỹ'],years:['2021']}})
    if(params.has('familyOf')||params.has('ids'))return route.fulfill({json:{rows:[fixture(1),fixture(2)]}})
    if(params.get('q')==='empty')return route.fulfill({json:{rows:[]}})
    return route.fulfill({json:{rows:params.has('spotlight')?[]:[fixture(1)]}})
   }
   if(path==='/api/movies')return route.fulfill({json:{items:[1,2,3].map(n=>({name:'Tập '+n,url:'about:blank'})),provider:'Fixture'}})
   if(path.endsWith('.webp'))return route.fulfill({path:'public/fallback.svg'})
   if(['/','/app.js','/style.css','/fallback.svg'].includes(path))return route.fulfill({path:'public'+(path==='/'?'/index.html':path)})
   return route.abort()
  })
  await p.goto('https://fixture.test/')
  await p.click('#search')
  await p.fill('input','empty')
  await p.waitForSelector('#pager:text("Không có phim")')
  await p.fill('input','cung ten')
  await p.waitForSelector('#matches .card')
  assert.equal(await p.locator('#matches .genreline').first().innerText(),'Hành động · Tâm lý')
  await p.locator('#matches button').first().click()
  await p.waitForSelector('.switcher button')
  assert.deepEqual(await p.locator('.switcher button').allTextContents(),['Mùa 1','Mùa 2'])
  await p.click('#favorite')
  await p.locator('.episodes button').nth(1).click()
  await p.click('article button:text("Thông tin phim")')
  await p.click('.switcher button:text("Mùa 2")')
  assert.equal(await p.locator('#favorite').getAttribute('aria-pressed'),'false')
  await p.click('#favorite')
  await p.locator('.episodes button').nth(2).click()
  await p.keyboard.press('Escape')
  await p.reload()
  await p.click('#avatar')
  await p.waitForSelector('.grid button:nth-child(2)')
  const saved=await p.evaluate(()=>JSON.parse(localStorage.saved))
  const times=await p.evaluate(()=>JSON.parse(localStorage.times))
  assert.deepEqual(saved,[-1000102,-1000101])
  assert.equal(times[-1000101].episode,1)
  assert.equal(times[-1000102].episode,2)
  assert.equal(await p.evaluate(()=>document.body.scrollWidth),width)
  await p.click('#logo')
  await p.waitForSelector('section h2:text("Tiếp tục xem")')
  await p.locator('section button.card').first().click()
  await p.waitForSelector('.switcher')
  assert.equal(await p.locator('.switcher [aria-pressed=true]').innerText(),'Mùa 2')
  assert.equal(await p.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth),true)
  assert.deepEqual(errors,[])
  console.log(width,'PASS')
  await p.close()
 }
}finally{await browser.close()}
