import {XMLParser} from 'fast-xml-parser'
import sources from './sources.json' with {type:'json'}
export const feeds=Object.entries(sources).flatMap(([channel,ids])=>ids.map(id=>({channel,id,owner:ids[0]})))
export function parse(xml,{channel,owner,id}){
 if(xml.includes('<!DOCTYPE'))throw Error('Invalid feed')
 const {feed}=new XMLParser({ignoreAttributes:false,parseTagValue:false}).parse(xml)
 if(!feed || (id!==owner && feed['yt:channelId']!==owner))throw Error('Invalid channel')
 const rows=[]
 for(const entry of [feed.entry||[]].flat()){
  const code=entry['yt:videoId'],raw=String(entry.title).replace(/\s+/g,' ')
  if(entry['yt:channelId']!==owner||!/^[\w-]{11}$/.test(code)||entry.link?.['@_href']?.includes('/shorts/'))continue
  if(!/vi[eệ]t\s*sub/i.test(raw+' '+feed.title)||/trailer|clip|cut\b|highlight|hậu trường|thuyết minh|nhá hàng|preview|teaser|nổi bật|shorts|tóm tắt|review|lồng tiếng/i.test(raw))continue
  const match=raw.match(/^(.+?)tập\s*(\d{1,3})(?![\d.])/i)
  if(!match||!Date.parse(entry.published))continue
  const name=match[1].replace(/^(?:\[|【)?vi[eệ]t\s*sub(?:\]|】)?\s*\|?\s*/i,'').replace(/[|:\s–-]+$/,'').trim()
  if(!name||name.length>160)continue
  rows.push({code,title:name+' · Tập '+Number(match[2]),channel,genre:channel.startsWith('Muse')?'Anime':'Phim bộ',lang:'Vietsub',published:entry.published})
 }
 return rows
}
export async function collect(load){
 const todo=feeds.slice(),videos=new Map()
 let success=0
 await Promise.all(Array.from({length:8},async()=>{
  while(todo.length){
   const f=todo.shift()
   try{
    for(const row of parse(await load(f),f))videos.set(row.code,row)
    success++
   }catch{console.warn('Feed unavailable',f.id)}
  }
 }))
 return {success,rows:[...videos.values()]}
}
