// Accept time updates only from the currently displayed KPhim player.
const positions=new Map()
const allowed=/^https:\/\/(?:player\.phimapi\.com|playembed\.vip|[vs]\d+\.streamvsmov\.com|embed\d*\.streamc\.xyz)$/
let lastWrite=0
window.addEventListener('message',event=>{
 const msg=event.data
 if(!allowed.test(event.origin)||msg?.channel!=='kphim-time-1')return
 const frame=document.querySelector('dialog[open] article iframe')
 if(!frame||frame.contentWindow!==event.source||new URL(frame.src).origin!==event.origin)return
 const params=new URLSearchParams(location.hash.split('?')[1])
 const film=params.get('phim')
 const name=frame.nextElementSibling?.querySelector('strong')?.textContent?.split(' · ').at(-1)?.trim()
 if(!/^m\d+$/.test(film)||!name)return
 const episode=name.replace(/^(?:tập\s*|ep\s*)?0*(\d+)$/i,'ep-$1')
 const key='kphim:time:'+film+':'+episode
 const {duration,time,type}=msg
 if(!Number.isFinite(duration)||duration<60||duration>86400)return
 if(type==='ready'){
  let saved=positions.get(key)
  try{saved??=JSON.parse(localStorage.getItem(key))}catch{}
  const compatible=saved&&Math.abs(saved.duration-duration)<=Math.max(15,duration*.05)
  const target=compatible&&saved.time>0&&saved.time<duration-3?saved.time:0
  if(saved?.time>0&&!compatible){
   const status=frame.nextElementSibling.querySelector('[role=status]')
   if(status)status.textContent+=' Hai bản có thời lượng khác nhau. Mốc cũ '+new Date(saved.time*1000).toISOString().slice(11,19)+'.'
  }
  frame.contentWindow.postMessage({channel:'kphim-resume-1',target},event.origin)
  return
 }
 if(type==='restored'){
  if(!Number.isFinite(time))return
  const status=frame.nextElementSibling.querySelector('[role=status]')
  if(status)status.textContent+=' Tiếp tục từ '+new Date(time*1000).toISOString().slice(11,19)+'.'
  return
 }
 if(!['tick','pause','seeked','ended'].includes(type)||!Number.isFinite(time)||time<0||time>duration)return
 const point={time:type==='ended'?0:time,duration}
 positions.set(key,point)
 if(type==='tick'&&Date.now()-lastWrite<1000)return
 lastWrite=Date.now()
 try{localStorage.setItem(key,JSON.stringify(point))}catch{}
})
