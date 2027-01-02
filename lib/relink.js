// The daily sync shows hidden Nguồn C titles that have a matching PhimAPI release.
// lib/relinks.json holds the pairs found by scripts/relink.js. Running it again changes nothing.
import pairs from './relinks.json' with {type:'json'}

export const relinkSQL=`WITH incoming AS (
 SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(nc text,kk text,data jsonb,search text)
), target AS (
 SELECT DISTINCT ON (x.kk) m.id,x.* FROM incoming x
 JOIN movie_sources s ON s.provider='nc' AND s.slug=x.nc
 JOIN movies m ON m.id=s.movie_id
 WHERE NOT m.playable AND m.data->>'adult' IS NULL
 AND NOT EXISTS (SELECT 1 FROM movie_sources o WHERE o.provider='kk' AND o.slug=x.kk)
 ORDER BY x.kk,m.id
), linked AS (
 INSERT INTO movie_sources(provider,slug,movie_id) SELECT 'kk',kk,id FROM target
 ON CONFLICT(provider,slug) DO NOTHING RETURNING movie_id
)
UPDATE movies SET playable=true,data=movies.data||jsonb_strip_nulls(target.data),search_text=target.search
 FROM target WHERE movies.id=target.id AND movies.id IN (SELECT movie_id FROM linked) RETURNING movies.id`
export function relinkRows(movies){
 return movies.flatMap(({sources,data,search})=>{
  const kk=sources.find(s=>s.provider==='kk')
  const {genre,country,kind,image}=data
  return kk?sources.filter(s=>s.provider==='nc').map(s=>({nc:s.slug,kk:kk.slug,data:{genre,country,kind,image},search})):[]
 })
}
export async function relink(sql,rows=pairs){
 return (await sql.query(relinkSQL,[JSON.stringify(rows)])).length
}
