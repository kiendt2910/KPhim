// Pure metadata selection. No source fetching or playback changes.
(function(){
 function shuffle(list,random){const a=list.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
 function chooseSpotlight(rows,random=Math.random){
  const clean=rows.filter(r=>Number.isSafeInteger(r.id)&&r.id>0&&r.data?.name);
  const latest=clean.filter(r=>r.recent!==false).sort((a,b)=>Date.parse(b.modified||0)-Date.parse(a.modified||0)).slice(0,32);
  const weekly=clean.filter(r=>Number(r.weekly_views)>0).sort((a,b)=>Number(b.weekly_views)-Number(a.weekly_views)).slice(0,10);
  const picks=[],seen=new Set();
  function take(pool,num,reason){let count=0;for(const r of shuffle(pool,random)){if(count>=num||picks.length>=5)break;
   const key=r.family||'id:'+r.id;if(seen.has(key))continue;seen.add(key);picks.push({...r,reason});count++}}
  take(weekly,2,'weekly');take(latest,5-picks.length,'recent');take(weekly,5-picks.length,'weekly');
  return shuffle(picks,random)
 }
 globalThis.chooseSpotlight=chooseSpotlight;
})();
