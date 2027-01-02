import {XMLParser} from 'fast-xml-parser'
import sources from './sources.json' with {type:'json'}
export const foreign=new Set(['Muse Asia','WeTV English','iQIYI Official'])
// These channels block some titles in Vietnam. Only playlists checked from Vietnam are listed in sources.json,
// and their channel feed may only add episodes to those titles.
const checkedOnly=foreign
export const feeds=Object.entries(sources).flatMap(([channel,ids])=>ids.map(id=>({channel,id,owner:ids[0]})))
const anime=new Set(['Muse Việt Nam','Muse Asia','Ani-One Vietnam','Tropics Anime Asia'])
// These two wrap titles in 《 》. Other channels keep their stored names, so saved episodes stay in one group.
const bracketed=new Set(['Ani-One Vietnam','Tropics Anime Asia'])
const common='trailer|\\bclips?\\b|\\bcut\\b|highlight|preview|teaser|\\bshorts\\b|\\breview|\\bmembers?(?:hip)?\\b'
const skip=new RegExp(common+'|behind the scene|bts\\b|english dub|\\bdub\\b|marathon|kiwi only','i')
const skipViet=new RegExp(common+'|hậu trường|thuyết minh|nhá hàng|nổi bật|tóm tắt|lồng tiếng|tập\\s*\\d+\\s*[-–~]\\s*(?:tập\\s*)?\\d{1,3}(?!\\d)','i')
// Official English channels: "Title - Episode 03 [English Sub]", "[ENG SUB] Title EP04｜Cast", "【Multi | FULL】Title 中文 | EP60".
export function english(raw,playlist='',channel=''){
 const label=raw+' '+playlist
 const lang=channel==='iQIYI Official'||/\bmulti\b/i.test(label)?'Đa phụ đề':/\beng(?:lish)?\s*sub/i.test(label)?'Engsub':''
 if(!lang||skip.test(raw)||/\bep\s*\d+\s*[-–~]\s*(?:ep)?\s*\d/i.test(raw))return null
 const match=raw.match(/^(.+?)[\s|｜–-]*\b(?:episode|ep|full)\s*\.?(\d{1,4})(?![\d.])/i)
 if(!match)return null
 const name=match[1]
  .replace(/^\s*(?:(?:\[[^\]]*\b(?:sub|full|multi)\b[^\]]*\]|【[^】]*\b(?:sub|full|multi)\b[^】]*】|(?:full|multi|eng(?:lish)?)(?:\s*sub)?\b)[\s|｜]*)+/i,'')
  .replace(/[【】《》]/g,' ').replace(/\p{Script=Han}[\p{Script=Han}\d\s：·，！？]*/gu,' ')
  .replace(/\s+/g,' ').replace(/^[\s|｜:–-]+|[\s|｜:–-]+$/g,'')
 return name&&name.length<=160?{name,number:Number(match[2]),lang}:null
}
export function parse(xml,{channel,owner,id}){
 if(xml.includes('<!DOCTYPE'))throw Error('Invalid feed')
 const {feed}=new XMLParser({ignoreAttributes:false,parseTagValue:false}).parse(xml)
 if(!feed || (id!==owner && feed['yt:channelId']!==owner))throw Error('Invalid channel')
 const rows=[]
 for(const entry of [feed.entry||[]].flat()){
  const code=entry['yt:videoId'],raw=String(entry.title).replace(/\s+/g,' ')
  if(entry['yt:channelId']!==owner||!/^[\w-]{11}$/.test(code)||entry.link?.['@_href']?.includes('/shorts/'))continue
  // A scheduled premiere has no views and cannot play yet. A later sync adds it.
  if(entry['media:group']?.['media:community']?.['media:statistics']?.['@_views']==='0')continue
  if(foreign.has(channel)){
   const found=english(raw,feed.title,channel)
   if(found&&Date.parse(entry.published))rows.push({code,title:found.name+' · Tập '+found.number,channel,genre:anime.has(channel)?'Anime':'Phim bộ',lang:found.lang,published:entry.published})
   continue
  }
  if(!/vi[eệ]t\s*sub/i.test(raw+' '+feed.title)||skipViet.test(raw))continue
  const match=raw.match(/^(.+?)tập\s*(\d{1,3})(?![\d.])/i)
  if(!match||!Date.parse(entry.published))continue
  const label=bracketed.has(channel)?match[1].replace(/[《》⟪⟫｜]/g,' ').replace(/\s+/g,' ').trim():match[1]
  const name=label.replace(/^(?:\[|【)?vi[eệ]t\s*sub(?:\]|】)?\s*\|?\s*/i,'').replace(/[|:\s–-]+$/,'').trim()
  if(!name||name.length>160)continue
  rows.push({code,title:name+' · Tập '+Number(match[2]),channel,genre:anime.has(channel)?'Anime':'Phim bộ',lang:'Vietsub',published:entry.published})
 }
 return rows
}
const series=row=>row.channel+'|'+row.title.split(' · Tập ')[0]
// YouTube answers many feeds with a temporary 503, so failed feeds get one more try before the deadline.
export async function collect(load,{end=Date.now()+30000,pause=3000}={}){
 const todo=feeds.slice(),failed=[],videos=new Map(),uploads=[],checked=new Set()
 let success=0
 const run=(todo,again)=>Promise.all(Array.from({length:12},async()=>{
  while(todo.length&&Date.now()<end){
   const f=todo.shift()
   try{
    const limited=checkedOnly.has(f.channel)
    for(const row of parse(await load(f),f)){
     if(limited&&f.id===f.owner){uploads.push(row);continue}
     if(limited)checked.add(series(row))
     videos.set(row.code,row)
    }
    success++
   }catch{again?again.push(f):console.warn('Feed unavailable',f.id)}
  }
 }))
 await run(todo,failed)
 if(failed.length&&Date.now()+pause<end){
  await new Promise(done=>setTimeout(done,pause))
  await run(failed)
 }
 for(const row of uploads)if(checked.has(series(row)))videos.set(row.code,row)
 return {success,rows:[...videos.values()]}
}
