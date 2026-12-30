import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import fs from 'node:fs'

test('Ad filter blocks exact domains and subdomains, preserves playback and unrelated names',()=>{
 const events={}
 const origin='https://fixture.test'
 const self={location:{origin},addEventListener:(name,fn)=>events[name]=fn}
 vm.runInNewContext(fs.readFileSync('public/ad-filter.js','utf8'),{URL,Response,self})
 function blocked(url){
  let response
  events.fetch({request:{url},respondWith:r=>response=r})
  return response?.type==='error'
 }
 for(const host of ['popads.net','ads.doubleclick.net','cdn.admicro.vn.'])assert.ok(blocked('https://'+host+'/a'))
 for(const host of ['fixture.test','player.phimapi.com','playembed.vip','v8.streamvsmov.com','notpopads.net','popads.net.example.org'])assert.ok(!blocked('https://'+host+'/popads.net'))
})
