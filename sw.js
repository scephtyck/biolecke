// A telepített app váza. Csak a saját, nyilvános fájlokat tárolja el; a tananyag és a Supabase-adat nem kerül ide.
const CACHE='biolecke-v1';
const SHELL=['./','index.html','boot.js','config.js','platform.js','pwa.js','manifest.webmanifest','icon-192.png','vendor/pdf.min.js','vendor/pdf.worker.min.js','vendor/supabase.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('biolecke-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
// mindig a hálózatról kérünk (így a frissítés azonnal látszik), a tárolt példány csak net nélkül jön
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const key=u.origin+u.pathname;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{
    if(r.ok){const copy=r.clone();e.waitUntil(caches.open(CACHE).then(c=>c.put(key,copy)))}
    return r;
  }).catch(async()=>(await caches.match(key))||Response.error()));
});
