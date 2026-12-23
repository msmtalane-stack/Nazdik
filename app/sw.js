const CACHE='nazdik-pwa-v5';
const SHELL=[
 './','./manifest.webmanifest','./icons/nazdik.svg',
 '../styles.css?v=20261223-20','../features.css?v=20261223-3',
 '../nazdik-light-restore.css?v=20261223-1','../chat-layout.css?v=20261221-1',
 '../nazdik-immersive.css?v=20261223-2','../gold-controls.css?v=20261222-4',
 '../nazdik-polish.css?v=20261223-6','../config.js?v=20261222-4',
 '../app.js?v=20261223-18','../features.js?v=20261223-2'
];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
 event.respondWith(caches.match(request).then(cached=>{
   const fresh=fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy))}return response}).catch(()=>cached);
   return cached||fresh;
 }));
});