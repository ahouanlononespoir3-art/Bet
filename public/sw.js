const CACHE="money-offline-v1";
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(["/offline.html","/icon-192.png"])).then(()=>self.skipWaiting()));});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("money-offline-")&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",event=>{
  if(event.request.mode==="navigate") event.respondWith(fetch(event.request).catch(()=>caches.match("/offline.html")));
});
self.addEventListener("push",event=>{
  let data={title:"MONEY",body:"Une rencontre suivie a été actualisée.",url:"/favoris"};
  try {if(event.data) data={...data,...event.data.json()};} catch {}
  const url=typeof data.url==="string" && data.url.startsWith("/") && !data.url.startsWith("//")?data.url:"/favoris";
  event.waitUntil(self.registration.showNotification(data.title,{body:data.body,icon:"/icon-192.png",data:{url}}));
});
self.addEventListener("notificationclick",event=>{event.notification.close();event.waitUntil(self.clients.openWindow(event.notification.data.url));});
