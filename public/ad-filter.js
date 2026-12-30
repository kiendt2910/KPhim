// Popup and ad domains from Lá Chắn 1.0.1. Only requests from controlled pages.
const blocked=new Set(`popads.net popcash.net popmyads.com popunder.net poptm.com propellerads.com propu.sh monetag.com
onclickads.net onclkds.com onclickperformance.com adsterra.com highperformanceformat.com
highperformancedisplayformat.com profitabledisplaynetwork.com effectivegatecpm.com profitableratecpm.com
profitablecpmrate.com highrevenuenetwork.com cpmrevenuegate.com toprevenuegate.com displaycontentnetwork.com
hilltopads.com hilltopads.net clickadu.com clickaine.com ad-maven.com adcash.com galaksion.com
dolohen.com deloplen.com onmarshtompor.com betteradsystem.com alwingulla.com rtmark.net
exoclick.com exosrv.com exdynsrv.com realsrv.com magsrv.com pemsrv.com juicyads.com
trafficjunky.net trafficstars.com tsyndicate.com adspyglass.com
doubleclick.net googlesyndication.com googleadservices.com googletagservices.com adservice.google.com
adnxs.com adsrvr.org amazon-adsystem.com criteo.com criteo.net taboola.com outbrain.com
rubiconproject.com pubmatic.com openx.net casalemedia.com indexww.com smartadserver.com adform.net
advertising.com bidswitch.net contextweb.com lijit.com sovrn.com sharethrough.com teads.tv 3lift.com
yieldmo.com gumgum.com media.net mgid.com revcontent.com adroll.com zedo.com undertone.com
spotxchange.com spotx.tv springserve.com tremorhub.com adcolony.com smaato.net inmobi.com mopub.com
adtelligent.com adkernel.com richaudience.com onetag-sys.com seedtag.com 360yield.com stickyadstv.com
yieldlab.net adition.com ligatus.com plista.com postrelease.com buysellads.com carbonads.com
carbonads.net adsafeprotected.com moatads.com doubleverify.com a-ads.com bidvertiser.com infolinks.com
admicro.vn adtima.vn eclick.vn ants.vn novanet.vn blueseed.tv yomedia.vn lavanetwork.net`.split(/\s+/))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url)
 if(url.origin===self.location.origin||event.request.mode==='navigate')return
 let host=url.hostname.replace(/\.$/,'')
 while(host.includes('.')){
  if(blocked.has(host)){
   event.respondWith(Response.error())
   return
  }
  host=host.slice(host.indexOf('.')+1)
 }
})
