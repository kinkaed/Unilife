const cacheName = 'unilife-shell-v1'
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName)
  const shell = await fetch('/', {cache:'reload'})
  if (!shell.ok) throw new Error('UniLife shell unavailable')
  const html = await shell.clone().text()
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
  await cache.addAll(['/manifest.webmanifest','/icon-192.png','/icon-512.png',...assets])
  await cache.put('/', shell)
  await self.skipWaiting()
})()))
self.addEventListener('activate', event => event.waitUntil((async()=>{
  for (const key of await caches.keys()) if (key.startsWith('unilife-shell-') && key!==cacheName) await caches.delete(key)
  await self.clients.claim()
})()))
self.addEventListener('fetch', event => {
  const {request}=event
  const url=new URL(request.url)
  if (request.method!=='GET'||url.origin!==location.origin) return
  if (request.mode==='navigate') event.respondWith(fetch(request).catch(()=>caches.match('/')))
  else if(url.pathname.startsWith('/assets/')||url.pathname.startsWith('/icon-')||url.pathname==='/manifest.webmanifest') event.respondWith(caches.match(request).then(value=>value||fetch(request)))
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>list[0]?.focus()||self.clients.openWindow('/')))
})