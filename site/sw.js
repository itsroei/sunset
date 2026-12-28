// Service worker: the app opens without a connection (with the last forecast), and always prefers the newest files.
const V = 'sunset-v2';
const SHELL = ['./', 'assets/style.css', 'assets/app.js', 'assets/engine.js', 'assets/sky.js', 'assets/source.js', 'assets/places.js', 'assets/places.json', 'assets/sources.json', 'assets/track.js', 'assets/me.js', 'assets/spots.js', 'assets/spots.json', 'assets/leaflet/leaflet.js', 'assets/leaflet/leaflet.css',
  'assets/fonts/suez-hebrew.woff2', 'assets/fonts/suez-latin.woff2', 'assets/fonts/assistant-hebrew.woff2', 'assets/fonts/assistant-latin.woff2', ...[1, 2, 3, 4, 5].map(n => `assets/img/l${n}.jpg`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('sunset-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || /\/(api|reviews)\.php$/.test(u.pathname)) return;
  const page = e.request.mode === 'navigate', key = page ? './' : e.request;
  if (/\.(woff2|jpg|png)$/.test(u.pathname)) return e.respondWith(caches.match(e.request).then(h => h ?? fetch(e.request)));
  e.respondWith((async () => {
    const c = await caches.open(V);
    try { const r = await fetch(e.request); if (r.ok && (!page || !u.search)) c.put(key, r.clone()); return r; }
    catch (x) { const h = await c.match(key); if (h) return h; throw x; }
  })());
});
