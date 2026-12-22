const OFFLINE_CACHE="money-offline-v2";
const STATIC_CACHE="money-static-v1";
const OFFLINE_ASSETS=["/offline.html","/icon-192.png"];

self.addEventListener("install",event=>{
  event.waitUntil(caches.open(OFFLINE_CACHE)
    .then(cache=>cache.addAll(OFFLINE_ASSETS))
    .then(()=>self.skipWaiting()));
});

self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys()
    .then(keys=>Promise.all(keys
      .filter(key=>key.startsWith("money-")&&![OFFLINE_CACHE,STATIC_CACHE].includes(key))
      .map(key=>caches.delete(key))))
    .then(()=>self.clients.claim()));
});

function isCacheableAsset(request,url){
  if(url.origin!==self.location.origin||request.method!=="GET") return false;
  return url.pathname.startsWith("/_next/static/")
    || url.pathname.startsWith("/icon-")
    || url.pathname==="/icon.svg"
    || url.pathname==="/favicon.ico"
    || (request.destination==="image"&&!url.pathname.startsWith("/api/"));
}

self.addEventListener("fetch",event=>{
  const request=event.request;
  const url=new URL(request.url);
  if(request.mode==="navigate"){
    event.respondWith(fetch(request).catch(()=>caches.match("/offline.html")));
    return;
  }
  if(!isCacheableAsset(request,url)) return;
  event.respondWith(caches.open(STATIC_CACHE).then(async cache=>{
    const cached=await cache.match(request);
    if(cached) return cached;
    const response=await fetch(request);
    if(response.ok&&(response.type==="basic"||response.type==="default")){
      await cache.put(request,response.clone());
      if(request.destination==="image"){
        const keys=await cache.keys();
        const imageKeys=keys.filter(key=>new URL(key.url).pathname.startsWith("/icon-")||key.destination==="image");
        for(const key of imageKeys.slice(0,Math.max(0,imageKeys.length-60))) await cache.delete(key);
      }
    }
    return response;
  }).catch(()=>caches.match(request)));
});

self.addEventListener("push",event=>{
  let data={title:"MONEY",body:"Une rencontre suivie a été actualisée.",url:"/favoris"};
  try {if(event.data) data={...data,...event.data.json()};} catch {}
  const url=typeof data.url==="string"&&data.url.startsWith("/")&&!data.url.startsWith("//")?data.url:"/favoris";
  event.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:"/icon-192.png",data:{url}}));
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
