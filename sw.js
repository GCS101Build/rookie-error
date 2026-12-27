// Made by build-sw.py. Keeps a full copy of the game on the device and serves it from there.
const V = 'rookie-error-488fac8711', FILES = ["./", "index.html", "game.js", "offline.js", "stage.js", "coach.js", "three.js", "chess.js", "pieces.json", "heroes.json", "puzzles.json", "manifest.webmanifest", "stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm", "fonts/caprasimo.woff2", "fonts/figtree.woff2", "icons/pawn-180.png", "icons/pawn-192.png", "icons/pawn-512.png", "img/club_bB.webp", "img/club_bK.webp", "img/club_bN.webp", "img/club_bP.webp", "img/club_bQ.webp", "img/club_bR.webp", "img/club_board.webp", "img/club_wB.webp", "img/club_wK.webp", "img/club_wN.webp", "img/club_wP.webp", "img/club_wQ.webp", "img/club_wR.webp", "img/marble_bB.webp", "img/marble_bK.webp", "img/marble_bN.webp", "img/marble_bP.webp", "img/marble_bQ.webp", "img/marble_bR.webp", "img/marble_board.webp", "img/marble_wB.webp", "img/marble_wK.webp", "img/marble_wN.webp", "img/marble_wP.webp", "img/marble_wQ.webp", "img/marble_wR.webp", "img/park_bB.webp", "img/park_bK.webp", "img/park_bN.webp", "img/park_bP.webp", "img/park_bQ.webp", "img/park_bR.webp", "img/park_board.webp", "img/park_wB.webp", "img/park_wK.webp", "img/park_wN.webp", "img/park_wP.webp", "img/park_wQ.webp", "img/park_wR.webp", "img/royal_bB.webp", "img/royal_bK.webp", "img/royal_bN.webp", "img/royal_bP.webp", "img/royal_bQ.webp", "img/royal_bR.webp", "img/royal_board.webp", "img/royal_wB.webp", "img/royal_wK.webp", "img/royal_wN.webp", "img/royal_wP.webp", "img/royal_wQ.webp", "img/royal_wR.webp"];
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
