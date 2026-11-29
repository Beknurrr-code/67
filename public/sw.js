// Service Worker v5.5: офлайн-броня для демонстрации в зале финала (кэш статики, контуров и просмотренных тайлов карты).
const CACHE = 'kun-shatyr-v55';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/index.html', '/favicon.svg'])).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.pathname.startsWith('/api/')) return;

  const isStatic = u.origin === self.location.origin && (
    u.pathname.startsWith('/assets/') || u.pathname.startsWith('/data/') || u.pathname.startsWith('/media/') || u.pathname === '/favicon.svg'
  );
  if (isStatic) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const cl = res.clone(); caches.open(CACHE).then((c) => c.put(req, cl)); }
        return res;
      }))
    );
    return;
  }

  const isTile = u.hostname.includes('openfreemap.org') || u.hostname.includes('amazonaws.com');
  if (isTile) {
    e.respondWith(
      fetch(req).then((res) => {
        if (res.ok) { const cl = res.clone(); caches.open(CACHE).then((c) => c.put(req, cl)); }
        return res;
      }).catch(() => caches.match(req).then((hit) => hit || Response.error()))
    );
  }
});
