/* CoinCall service worker: caches the app shell for fast / offline-ish start; data/*.json is NEVER cached. */
const V = 'coincall-shell-019bf35f04', IMG = 'coincall-img-v1';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'manifest.json', 'favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  const p = url.pathname;
  if (p.includes('/data/')) { e.respondWith(fetch(req, { cache: 'no-store' })); return; }          // always fresh numbers
  if (p.includes('/img/')) {                                                                         // logos never change for a mint: cache first
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      const r = await fetch(req); if (r.ok) { c.put(req, r.clone()); c.keys().then(ks => { if (ks.length > 400) c.delete(ks[0]); }); } return r;
    }));
    return;
  }
  e.respondWith(fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(req, cp)); } return r; })   // shell: network first, cache fallback
    .catch(() => caches.match(req).then(h => h || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
