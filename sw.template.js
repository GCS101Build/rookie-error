// Made by build-sw.py. Keeps a full copy of the game on the device and serves it from there.
const V = 'rookie-error-__VERSION__', FILES = __FILES__;
const tell = async m => (await self.clients.matchAll({ includeUncontrolled: true })).forEach(c => c.postMessage(m));
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(V), first = !(await caches.keys()).some(k => k.startsWith('rookie-error-') && k !== V); let n = 0;
  try {
    for (let i = 0; i < FILES.length; i += 6) await Promise.all(FILES.slice(i, i + 6).map(async f => { // six at a time, so a weak signal copes
      if (!await c.match(f)) { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); await c.put(f, r); }
      n++; if (first) tell({ saving: Math.round(n / FILES.length * 100) });
    }));
  } catch (x) { if (first) tell({ failed: true }); throw x; }
  if (first) await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('rookie-error-') && k !== V) await caches.delete(k); // other games on this address keep theirs
  await self.clients.claim(); tell({ ready: true });
})()));
self.addEventListener('message', e => { if (e.data === 'check') e.waitUntil((async () => { const c = await caches.open(V), all = await c.keys(); if (all.length >= FILES.length) e.source.postMessage({ ready: true }); })()); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => { const c = await caches.open(V), hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('index.html')); return hit || fetch(e.request); })());
});
