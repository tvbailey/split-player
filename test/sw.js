// Keeps a copy of the page and its sound, so it opens with no internet. With internet, a newer page wins.
const NAME = 'split-test-3', FILES = ['./', 'index.html', 'test.js', 'config.js', 'slow.js', 'part.mp3', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('split-test-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const kept = () => caches.open(NAME).then(c => c.match(e.request, {ignoreSearch: true}));
  if (u.pathname.endsWith('part.mp3')) return e.respondWith(kept().then(r => r || fetch(e.request)));
  e.respondWith(fetch(e.request).then(async r => { if (r.ok) await caches.open(NAME).then(c => c.put(e.request, r.clone())); return r; }).catch(async () => (await kept()) || Response.error()));
});
