// Pure metadata selection. No source fetching or playback changes.
(function(){
 function shuffle(list,random){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
 function chooseSpotlight(rows,random=Math.random){
  const clean=rows.filter(r=>Number.isSafeInteger(r.id)&&r.id>0&&r.playable!==false&&r.data?.name);
  const latest=clean.filter(r=>r.recent!==false).sort((a,b)=>Date.parse(b.modified||0)-Date.parse(a.modified||0)).slice(0,32);
  const weekly=clean.filter(r=>Number(r.starts)>0).sort((a,b)=>Number(b.starts)-Number(a.starts));
  const trending=clean.filter(r=>r.trend>0).sort((a,b)=>a.trend-b.trend);
  const picks=[],seen=new Set();
  function take(pool,num,reason){let count=0;for(const r of pool){if(count>=num||picks.length>=5)break;
   const key=r.family||'id:'+r.id;if(seen.has(key))continue;seen.add(key);picks.push({...r,reason});count++}}
  take(shuffle(latest,random),3,'recent');take(weekly,2,'weekly');take(trending,5-picks.length,'trending');take(shuffle(latest,random),5-picks.length,'recent');
  return picks
 }
 globalThis.chooseSpotlight=chooseSpotlight;
})();
