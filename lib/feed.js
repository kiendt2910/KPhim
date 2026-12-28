import {XMLParser} from 'fast-xml-parser'
import sources from './sources.json' with {type:'json'}
export const foreign=new Set(['Muse Asia','WeTV English','iQIYI Official'])
// These channels block some titles in Vietnam. Only playlists checked from Vietnam are listed in sources.json,
// and their channel feed may only add episodes to those titles.
const checkedOnly=foreign
export const feeds=Object.entries(sources).flatMap(([channel,ids])=>ids.map(id=>({channel,id,owner:ids[0]})))
const skip=/trailer|clip|cut\b|highlight|preview|teaser|shorts|review|behind the scene|bts\b|english dub|\bdub\b|marathon|kiwi only|member/i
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
  if(foreign.has(channel)){
   const found=english(raw,feed.title,channel)
   if(found&&Date.parse(entry.published))rows.push({code,title:found.name+' · Tập '+found.number,channel,genre:channel.startsWith('Muse')?'Anime':'Phim bộ',lang:found.lang,published:entry.published})
   continue
  }
  if(!/vi[eệ]t\s*sub/i.test(raw+' '+feed.title)||/trailer|clip|cut\b|highlight|hậu trường|thuyết minh|nhá hàng|preview|teaser|nổi bật|shorts|tóm tắt|review|lồng tiếng/i.test(raw))continue
  const match=raw.match(/^(.+?)tập\s*(\d{1,3})(?![\d.])/i)
  if(!match||!Date.parse(entry.published))continue
  const name=match[1].replace(/^(?:\[|【)?vi[eệ]t\s*sub(?:\]|】)?\s*\|?\s*/i,'').replace(/[|:\s–-]+$/,'').trim()
  if(!name||name.length>160)continue
  rows.push({code,title:name+' · Tập '+Number(match[2]),channel,genre:channel.startsWith('Muse')?'Anime':'Phim bộ',lang:'Vietsub',published:entry.published})
 }
 return rows
}
const series=row=>row.channel+'|'+row.title.split(' · Tập ')[0]
export async function collect(load){
 const todo=feeds.slice(),videos=new Map(),uploads=[],checked=new Set()
 let success=0
 await Promise.all(Array.from({length:12},async()=>{
  while(todo.length){
   const f=todo.shift()
   try{
    const limited=checkedOnly.has(f.channel)
    for(const row of parse(await load(f),f)){
     if(limited&&f.id===f.owner){uploads.push(row);continue}
     if(limited)checked.add(series(row))
     videos.set(row.code,row)
    }
    success++
   }catch{console.warn('Feed unavailable',f.id)}
  }
 }))
 for(const row of uploads)if(checked.has(series(row)))videos.set(row.code,row)
 return {success,rows:[...videos.values()]}
}
