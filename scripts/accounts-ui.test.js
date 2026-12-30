import {chromium} from 'playwright'
import assert from 'node:assert/strict'
const browser=await chromium.launch({channel:'chrome'})
try{
 for(const width of [320,1440]){
  const p=await browser.newPage({viewport:{width,height:800}})
  p.setDefaultTimeout(5000)
  const errors=[],actions=[]
  let invite=null,blocked=false
  let release
  const pending=new Promise(done=>{release=done})
  const code='ABCD'.repeat(8)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('dialog',d=>d.accept())
  await p.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url())
   if(url.origin!=='https://fixture.test')return route.abort()
   if(['/admin.html','/login.html'].includes(url.pathname))return route.fulfill({path:'public'+url.pathname})
   if(url.pathname==='/api/admin'){
    if(req.method()==='GET')await pending
    if(req.method()==='GET')return route.fulfill({json:{members:[{id:4,username:'tester',blocked}],invites:invite?[invite]:[]}})
    const {action}=req.postDataJSON()
    actions.push(action)
    if(action==='invite'){
     invite={id:1,expires_at:'2027-01-01'}
     return route.fulfill({json:{...invite,code}})
    }
    if(action==='lock')blocked=true
    if(action==='unlock')blocked=false
    if(action==='revoke')invite=null
    return route.fulfill({status:204})
   }
   if(url.pathname==='/api/login'){
    const data=req.postDataJSON()
    actions.push(data.action,data.code)
    return route.fulfill({status:201,json:{created:true}})
   }
   return route.abort()
  })
  await p.goto('https://fixture.test/admin.html')
  const early=await p.locator('#generate:enabled').count()
  console.log('Before list response',width,{generateEnabled:early,members:await p.locator('#members .line').count()})
  release()
  assert.equal(early,0,'Invite controls became ready before members loaded')
  await p.getByText('Khóa',{exact:true}).click()
  await p.getByText('Mở khóa',{exact:true}).waitFor()
  await p.getByText('Mở khóa',{exact:true}).click()
  await p.getByText('Khóa',{exact:true}).waitFor()
  await p.getByText('Đăng xuất mọi thiết bị',{exact:true}).click()
  await p.waitForSelector('#members[aria-busy=false]')
  await p.reload()
  await p.waitForSelector('#members[aria-busy=false]')
  await p.getByText('Khóa',{exact:true}).click()
  await p.getByText('Mở khóa',{exact:true}).waitFor()
  await p.reload()
  await p.getByText('Mở khóa',{exact:true}).waitFor()
  await p.click('#generate')
  await p.waitForSelector('#link')
  const link=await p.inputValue('#link')
  assert.equal(link,'https://fixture.test/login.html#invite='+code)
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
  await p.getByText('Thu hồi',{exact:true}).click()
  await p.waitForSelector('#result',{state:'hidden'})
  await p.goto('https://fixture.test/login.html')
  assert.ok(await p.locator('input:visible').evaluateAll(els=>els.every(el=>parseFloat(getComputedStyle(el).fontSize)>=16)))
  await p.click('#switch')
  assert.ok(await p.locator('#invite').isVisible())
  await p.goto(link)
  await p.waitForFunction(()=>document.querySelector('[name=code]').value.length>0)
  assert.equal(await p.inputValue('[name=code]'),code)
  assert.ok(!p.url().includes(code))
  await p.fill('[name=user]','tester2')
  await p.fill('[name=password]','sample password')
  await p.getByRole('button',{name:'Tạo tài khoản'}).click()
  await p.getByText(/Đã tạo tài khoản/).waitFor()
  assert.deepEqual(actions,['lock','unlock','logout','lock','invite','revoke','register',code])
  assert.deepEqual(errors,[])
  console.log(width,'PASS admin UI and registration form')
  await p.close()
 }
}finally{await browser.close()}
