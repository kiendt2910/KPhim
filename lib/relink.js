// Nguồn C only lets approved sites embed its player, so a title that exists only there stays out of the shelves.
// The daily sync links such titles as soon as the same release is available on PhimAPI.
// lib/relinks.json holds the pairs found by scripts/relink.js. Running it again changes nothing.
import pairs from './relinks.json' with {type:'json'}
import {buildCatalog,norm,subtitles} from './catalog.js'

export const relinkSQL=`WITH incoming AS (
 SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(nc text,kk text,data jsonb,search text)
), target AS (
 SELECT DISTINCT ON (m.id) m.id,x.* FROM incoming x
 JOIN movie_sources s ON s.provider='nc' AND s.slug=x.nc
 JOIN movies m ON m.id=s.movie_id
 WHERE NOT m.playable AND m.data->>'adult' IS NULL
 AND NOT EXISTS (SELECT 1 FROM movie_sources o WHERE o.provider='kk' AND o.slug=x.kk)
 ORDER BY m.id,x.kk
), linked AS (
 INSERT INTO movie_sources(provider,slug,movie_id) SELECT 'kk',kk,id FROM target
 ON CONFLICT(provider,slug) DO NOTHING RETURNING movie_id
)
UPDATE movies SET playable=true,data=movies.data||jsonb_strip_nulls(target.data),search_text=btrim(movies.search_text||' '||target.search)
 FROM target WHERE movies.id=target.id AND movies.id IN (SELECT movie_id FROM linked) RETURNING movies.id`
// Compact rows: [nc slug, kk slug, genre, country, kind].
export function relinkRows(movies){
 return movies.flatMap(({sources,data})=>{
  const kk=sources.find(s=>s.provider==='kk')
  return kk?sources.filter(s=>s.provider==='nc').map(s=>[s.slug,kk.slug,data.genre||'',data.country||'',data.kind]):[]
 })
}
export async function relink(sql,rows=pairs){
 const batch=rows.map(([nc,kk,genre,country,kind])=>({nc,kk,data:{genre:genre||null,country:country||null,kind},search:norm(genre+' '+country)}))
 return batch.length?(await sql.query(relinkSQL,[JSON.stringify(batch)])).length:0
}
// Compare titles PhimAPI has just published or updated with the hidden ones already stored here.
export async function revive(sql,items){
 const names=[...new Set(items.flatMap(m=>[m.name,m.origin_name]).map(s=>norm(String(s||'').replace(/\(?\s*(?:phần|mùa|season)\s*\d+\s*\)?/gi,' ')).replace(/^the /,'')).concat(items.flatMap(m=>subtitles(m).map(s=>s.key))).filter(n=>n.length>2))]
 if(!names.length)return 0
 const rows=await sql.query(`SELECT m.identity_key,m.data,(SELECT min(slug) FROM movie_sources s WHERE s.movie_id=m.id AND s.provider='nc') slug
  FROM movies m WHERE NOT m.playable AND m.data->>'adult' IS NULL
  AND EXISTS (SELECT 1 FROM unnest($1::text[]) n WHERE strpos(m.search_text,n)>0) LIMIT 4000`,[names])
 const hidden=rows.filter(r=>r.slug).map(({identity_key,data:d,slug})=>({...d,slug,original_name:d.original,current_episode:d.progress,total_episodes:d.total,
  time:d.duration,language:d.language||'Vietsub',imdb:{id:d.imdb},
  tmdb:d.tmdb?{id:d.tmdb,type:identity_key.match(/^t:(movie|tv):/)?.[1]??(d.kind==='Phim lẻ'?'movie':'tv'),season:d.season}:null}))
 return relink(sql,relinkRows(buildCatalog(hidden,items).movies))
}
