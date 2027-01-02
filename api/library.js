import {metadata,decorate,chart,identity} from '../lib/metadata.js'
import {typoPatterns} from '../lib/suggestions.js'
import {neon} from '@neondatabase/serverless'
import {norm} from '../lib/catalog.js'
import {genres} from '../lib/labels.js'
import {parseRefs,matchRefs,matchTitle} from '../lib/stremio.js'
import {trendingIds,interleaveCharts} from '../lib/trending.js'
const kinds=['Phim lẻ','Phim bộ','Hoạt hình','TV Shows']
export default async function handler(req,res){
 const sql=neon(process.env.DATABASE_URL.trim())
 const {kind,q,page,ids,familyOf}=req.query
 const text=norm(String(q||'').slice(0,100))
 const words=text.split(' ').filter(Boolean).slice(0,12)
 const compact=text.length>=5?text.replaceAll(' ',''):''
 const index=Math.max(0,Math.min(2000,parseInt(page)||0))
 const genre=String(req.query.genre||'').slice(0,64)
 const country=String(req.query.country||'').slice(0,64)
 const year=String(req.query.year||'').slice(0,4)
 const type=kind!=='Hoạt hình'&&kinds.includes(kind)?kind:''
 const selected=String(ids||'').split(',').filter(s=>/^\d{7,9}$/.test(s)).slice(0,100).map(Number)
 const parts=Number(familyOf)
 if(familyOf!==undefined&&(!Number.isSafeInteger(parts)||parts<1000000||parts>2147483647))return res.status(400).end()
 try{
  if(req.query.metadata){
   const ids=String(req.query.metadata).split(',').filter(v=>/^\d{7,9}$/.test(v)).slice(0,6).map(Number)
   res.setHeader('Cache-Control','private, max-age=300')
   return res.json({rows:await metadata(sql,ids,true)})
  }
  if(req.query.facets==='1'){
   const [values]=await sql`select
    array(select unnest(genres) from catalog_meta union select jsonb_array_elements_text(payload->'genres') from kphim_metadata order by 1) genres,
    array(select name from countries order by name) countries,
    array(select distinct data->>'year' from movies where data->>'year' ~ '^(19|20)[0-9]{2}$' order by 1 desc) years`
   res.setHeader('Cache-Control','public, s-maxage=3600')
   values.genres=genres(values.genres);return res.json(values)
  }
  // Group by the show ID only. An unresolved source retains its own movie ID and episodes.
  const family=sql`case when m.identity_key like 't:tv:%' then 'tv:'||split_part(m.identity_key,':',3)
   when m.identity_key like 'source:%' and m.data->>'kind'='Phim bộ' and m.data->>'tmdb' ~ '^[1-9][0-9]*$'
    then 'tv:'||(m.data->>'tmdb') else c.family end`
  const seriesFields=sql`${family} as family,c.label,
   coalesce(c.part,case when m.identity_key like 't:tv:%' and split_part(m.identity_key,':',4) ~ '^[1-9][0-9]{0,2}$'
    and exists(select 1 from movie_sources s where s.movie_id=m.id and s.provider in ('vod','vs'))
    then split_part(m.identity_key,':',4)::int end) as part,
   case when m.identity_key like 'source:%' then split_part(m.identity_key,':',2) end as unresolved`
  if(req.query.home==='1'){
   // Scan and sort lightweight candidate IDs once, then load metadata only for the shelf picks.
   const rows=await sql`with eligible as materialized (
    select m.id,m.data->>'kind' kind,string_to_array(m.data->>'country',', ') countries,
     (m.data->>'kind'='Hoạt hình' or c.genres @> array['Hoạt hình']::text[]) animated,
     substring(m.data->>'year' from '^[0-9]{4}$') yr,m.modified
    from movies m left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
    where m.playable and m.data->>'adult' is null
   ), picks as (
    select shelf,p.id,p.yr,p.modified from unnest(array['Phim lẻ','Phim bộ','TV Shows','Anime','Cartoon','Hàn Quốc','Nhật Bản']) as shelves(shelf)
    cross join lateral (
     select id,yr,modified from eligible where case
      when shelf='Anime' then animated and 'Nhật Bản'=any(countries)
      when shelf='Cartoon' then animated and cardinality(countries)>0 and not ('Nhật Bản'=any(countries))
      when shelf in ('Hàn Quốc','Nhật Bản') then shelf=any(countries)
      else kind=shelf end
     order by yr desc nulls last,modified desc,id limit 20
    ) p
   )
   select p.shelf,m.id,m.playable,c.genres,${seriesFields},
    jsonb_build_object('name',data->>'name','kind',data->>'kind','year',data->>'year','image',data->>'image',
     'poster',data->>'poster','progress',data->>'progress','country',data->>'country','genre',data->>'genre',
     'original',data->>'original','imdb',data->>'imdb','duration',data->>'duration') as data
   from picks p join movies m on m.id=p.id
   left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
   order by p.yr desc nulls last,p.modified desc,p.id`
   res.setHeader('Cache-Control','public, s-maxage=900, stale-while-revalidate=1800')
   return res.json({rows:await decorate(sql,rows)})
  }
  if(req.query.stremio){
   const refs=parseRefs(req.query.stremio)
   if(!refs.length)return res.status(400).end()
   const fields=sql`m.id,m.identity_key,m.playable,c.genres,${seriesFields},
    jsonb_build_object('name',m.data->>'name','kind',m.data->>'kind','year',m.data->>'year','image',m.data->>'image',
     'poster',m.data->>'poster','progress',m.data->>'progress','country',m.data->>'country','genre',m.data->>'genre',
     'original',m.data->>'original','imdb',m.data->>'imdb','media',split_part(m.identity_key,':',2),'duration',m.data->>'duration') as data`
   const lookup=where=>sql`select ${fields} from movies m left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
    where m.playable and m.data->>'adult' is null and ${where} order by m.id limit 1000`
   let rows=matchRefs(refs,await lookup(sql`(m.data->>'imdb'=any(${refs.map(r=>r.imdb)}::text[])
    or split_part(m.identity_key,':',1)||':'||split_part(m.identity_key,':',2)||':'||split_part(m.identity_key,':',3)=any(${refs.map(r=>r.key).filter(Boolean)}::text[]))`))
   const name=norm(String(req.query.name||'').slice(0,100))
   if(!rows.length&&refs.length===1&&name&&year)
    rows=matchTitle(refs[0],name,year,await lookup(sql`m.data->>'year'=${year} and strpos(m.search_text,${name})>0`))
   res.setHeader('Cache-Control','private, max-age=300')
   return res.json({rows:(await decorate(sql,rows)).map(({identity_key,...r})=>r)})
  }
  if(req.query.spotlight==='1'){
   const fields=sql`m.id,m.playable,m.modified,c.genres,${seriesFields},
    jsonb_build_object('name',m.data->>'name','kind',m.data->>'kind','year',m.data->>'year',
     'image',m.data->>'image','poster',m.data->>'poster','progress',m.data->>'progress','country',m.data->>'country',
     'imdb',m.data->>'imdb','media',split_part(m.identity_key,':',2),'genre',m.data->>'genre','original',m.data->>'original','description',m.data->>'description','duration',m.data->>'duration') as data`
   const top=chart(sql).catch(()=>[])
   const [ranking,recent,weekly]=await Promise.all([top,sql`select ${fields} from movies m
    left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
    where m.playable and m.data->>'adult' is null
    order by substring(m.data->>'year' from '^[0-9]{4}$') desc nulls last,m.modified desc,m.id limit 32`,sql`select ${fields},w.starts from (select movie_id,sum(starts) as starts from movie_view_daily where day between (now() at time zone 'Asia/Ho_Chi_Minh')::date-6 and (now() at time zone 'Asia/Ho_Chi_Minh')::date group by movie_id having sum(starts)>0) w join movies m on m.id=w.movie_id left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key where m.playable and m.data->>'adult' is null order by w.starts desc,m.modified desc,m.id limit 12`.catch(()=>[])])
   let trending=[]
   if(ranking.length){
    const matches=await sql`select ${fields},m.identity_key from movies m
     left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
     where m.playable and m.data->>'adult' is null and m.identity_key like 't:%'
      and (split_part(m.identity_key,':',2)||'/'||split_part(m.identity_key,':',3))=any(${ranking}::text[])
     order by part desc nulls last,m.modified desc,m.id`
    trending=ranking.map(k=>matches.find(r=>identity(r.identity_key)===k)).filter(Boolean).map(({identity_key,...r},i)=>({...r,trend:i+1}))
   }
   if(!trending.length)try{
    const [movies,series]=await Promise.all([trendingIds('movie'),trendingIds('series')])
    const matches=await sql`select ${fields},m.data->>'imdb' as imdb,split_part(m.identity_key,':',2) as chart_type from movies m
     left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
     where m.playable and m.data->>'adult' is null
     and ((m.identity_key like 't:movie:%' and m.data->>'imdb'=any(${movies}::text[]))
       or (m.identity_key like 't:tv:%' and m.data->>'imdb'=any(${series}::text[])))
     order by (m.data->>'year') desc nulls last,part desc nulls last,m.modified desc,m.id`
    trending=interleaveCharts(matches,movies,series)
   }catch(e){console.warn('Chart unavailable',e.code)}
   const selected=new Map(recent.map(r=>[r.id,{...r,recent:true}]))
   for(const r of trending)selected.set(r.id,{...selected.get(r.id),...r,recent:selected.has(r.id)})
   for(const r of weekly)selected.set(r.id,{...r,...selected.get(r.id),starts:r.starts,recent:selected.get(r.id)?.recent===true})
   res.setHeader('Cache-Control',trending.length?'public, s-maxage=300, stale-while-revalidate=60':'public, s-maxage=60')
   return res.json({rows:await decorate(sql,[...selected.values()]),trackingEnabled:true})
  }
  const single=parts||selected.length
  const animation=sql`(m.data->>'kind'='Hoạt hình' or c.genres && array['Hoạt hình','Anime','Animation','Cartoon']::text[] or jsonb_exists(cm.payload->'genres','Hoạt hình'))`
  const filters=sql`(${type}='' or m.data->>'kind'=${type})
   ${kind==='Hoạt hình'?sql`and ${animation}`:sql``}
   ${kind==='Cartoon'?sql`and m.playable and coalesce(m.data->>'country','')<>'' and not ('Nhật Bản'=any(string_to_array(m.data->>'country',', '))) and ${animation}`:sql``}
   ${kind==='Anime'?sql`and m.playable and 'Nhật Bản'=any(string_to_array(m.data->>'country',', '))
    and ${animation}`:sql``}
   ${genre==='Hoạt hình'?sql`and ${animation}`:sql`and (${genre}='' or c.genres @> array[${genre}]::text[] ${genre?sql`or jsonb_exists(cm.payload->'genres',${genre}::text)`:sql``})`}
   and (${country}='' or string_to_array(m.data->>'country',', ') @> array[${country}]::text[])
   and (${year}='' or m.data->>'year'=${year})`
  // Titles that only Nguồn C can play appear when searched by name, after everything playable here.
  // Every word may match a different field; the compact form lets "spiderman" find "spider man".
  const find=(match,score,expand=false)=>{
   const includeFamily=expand&&!single&&text.length>=2
   const where=parts?sql`${family}=(select ${family} from movies m left join catalog_meta c on c.movie_id=m.id where m.id=${parts})`:
   selected.length?sql`m.id=any(${selected}::int[])`:sql`(m.playable or ${!!text}) and ${filters} and ${includeFamily?sql`true`:match}`
  const sort=single?'':String(req.query.sort||'new')
  const orders=new Map([
   ['updated',sql`p.modified desc,p.id`],['earliest',sql`p.modified,p.id`],
   ['new',sql`p.release_year desc nulls last,p.modified desc,p.id`],
   ['old',sql`p.release_year nulls last,p.modified desc,p.id`],
   ['az',sql`p.title collate "vi-x-icu",p.id`],['za',sql`p.title collate "vi-x-icu" desc,p.id`],
   ['week',sql`p.starts desc nulls last,p.modified desc,p.id`]
  ])
  const baseOrder=parts?sql`p.part,p.id`:orders.get(sort)||sql`p.playable desc,p.score desc,p.modified desc,p.id`
  const ranked=single||!text?baseOrder:sql`p.playable desc,${baseOrder}`
  const order=includeFamily?sql`${text?sql`p.playable desc,`:sql``}p.direct_match desc,${baseOrder}`:ranked
  const extra=['az','za'].includes(sort)?sql`,btrim(m.data->>'name') as title`:
   ['new','old'].includes(sort)?sql`,substring(m.data->>'year' from '^[0-9]{4}$') as release_year`:
   sort==='week'?sql`,weekly.starts`:sql``
  const popularity=sort==='week'?sql`left join (
   select movie_id,sum(starts) starts from movie_view_daily
   where day between (now() at time zone 'Asia/Ho_Chi_Minh')::date-6 and (now() at time zone 'Asia/Ho_Chi_Minh')::date
   group by movie_id) weekly on weekly.movie_id=m.id`:sql``
  return sql`with candidates as (
    select ${includeFamily?sql`coalesce((${match}),false) as direct_match,${family} as series_key,`:sql``}
     ${single?sql`0`:score} as score,m.id,m.modified,m.playable,c.part ${extra}
    from movies m left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key
    ${genre||['Anime','Cartoon','Hoạt hình'].includes(kind)?sql`left join kphim_metadata cm on cm.slot=m.id%8192 and cm.movie_id=m.id and cm.identity_key=m.identity_key`:sql``}
    ${popularity}
    where m.data->>'adult' is null and ${where}
   ), ranked as (
    select * from candidates
    ${includeFamily?sql`where direct_match or series_key in (select series_key from candidates where direct_match and nullif(series_key,'') is not null)`:sql``}
   ), picks as (
    select *,count(*) over() as total from ranked p order by ${order}
    limit ${parts?500:selected.length||41} offset ${single?0:index*40}
   )
   select p.total,m.id,m.playable,c.genres,${parts?sql`array(select distinct s.provider from movie_sources s where s.movie_id=m.id order by s.provider) as providers,`:sql``}${seriesFields},jsonb_build_object('name',data->>'name','kind',data->>'kind',
    'year',data->>'year','image',data->>'image','poster',data->>'poster','progress',data->>'progress',
    'country',data->>'country','genre',data->>'genre','original',data->>'original',
    'imdb',data->>'imdb','media',split_part(m.identity_key,':',2),'duration',data->>'duration') as data
   from picks p join movies m on m.id=p.id
   left join catalog_meta c on c.movie_id=m.id and c.identity_key=m.identity_key order by ${order}`
  }
  let rows=await find(sql`(${text}='' or strpos(m.search_text,${text})>0 or strpos(c.aliases,${text})>0
    or not exists(select 1 from unnest(${words}::text[]) w where strpos(' '||m.search_text||' '||coalesce(c.aliases,''),' '||w)=0)
    or (${compact}<>'' and strpos(replace(m.search_text,' ',''),${compact})>0))`,
   sql`case when ${text}='' then 0 when m.search_text=${text} then 6 when strpos(m.search_text,${text}||' ')=1 then 5 when strpos(' '||m.search_text||' ',' '||${text}||' ')>0 then 4 when strpos(m.search_text,${text})>0 then 3 when strpos(c.aliases,${text})>0 then 2 else 1 end`,true)
  let fuzzy=false
  if(!rows.length&&!single&&!index&&text.length>=4){
   // One missing, swapped, extra or mistyped character in a normalized title.
   const patterns=typoPatterns(text)
   if(patterns.length){
    rows=(await find(sql`(' '||m.search_text||' '||coalesce(c.aliases,'')) like any(${patterns}::text[])`,sql`1`)).slice(0,24)
    fuzzy=rows.length>0
   }
  }
  for(const row of rows)row.genres=genres([...(row.genres||[]),row.data.genre])
  res.setHeader('Cache-Control',selected.length?'private, max-age=60':'public, s-maxage=900, stale-while-revalidate=1800')
  res.json({fuzzy,total:fuzzy?rows.length:Number(rows[0]?.total||0),rows:await decorate(sql,single?rows:rows.slice(0,40)),more:!single&&rows.length>40})
 }catch(e){console.warn('Library unavailable',e.code);res.status(503).json({error:'Library unavailable'})}
}
