// Opens the app and its songs with no internet, and plays the part of the server for a stored song: an address under song/<name>/ is
// answered with the player's files from the app and the song's files from the device. build_app.py fills in the version and the files.
'use strict';
importScripts('store.js?v=fc3627e850f5');
const CODE = 'split-app-fc3627e850f5', FILES = ["add.js", "app.css", "app.js", "config.js", "drive.js", "icon-192.png", "icon-512.png", "icon.svg", "index.html", "lists.js", "manifest.webmanifest", "player/chords.js", "player/count.js", "player/export.js", "player/fixes.js", "player/fullmix.js", "player/guitars.js", "player/inapp.js", "player/index.html", "player/keep.js", "player/keys.js", "player/lyrics.js", "player/notefix.js", "player/one.css", "player/one.js", "player/placing.js", "player/printing.js", "player/sections.js", "player/slow.js", "player/staff.js", "player/wav.js", "setlists.js", "signin.js", "store.js", "sync.js"], ALSO = ["https://cdnjs.cloudflare.com/ajax/libs/abcjs/6.4.4/abcjs-basic-min.js"];
const BASE = self.registration.scope, PARTS = 'split-parts', AWAY = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
const code = async file => (await (await caches.open(CODE)).match(BASE + file)) || fetch(BASE + file);
async function song(slug, file) {
  if (FILES.includes('player/' + file)) return file !== 'index.html' || await Store.has({caches, base: BASE, slug}) ? code('player/' + file) : Response.redirect(BASE, 302);
  return await Store.serve({caches, base: BASE, slug, file}) || new Response('', {status: 404});
}
// the lettering and the sheet-music drawing come from other sites: fetched once, then kept
async function part(url) {
  const c = await caches.open(PARTS), kept = await c.match(url); if (kept) return kept;
  const r = await fetch(new Request(url, {mode: 'cors', credentials: 'omit'})); if (r.ok) await c.put(url, r.clone()); return r;
}
self.addEventListener('install', e => e.waitUntil(caches.open(CODE).then(c => c.addAll(FILES.map(f => new Request(BASE + f, {cache: 'reload'})))).then(() => Promise.all(ALSO.map(u => part(u).catch(() => {}))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('split-app-') && k !== CODE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'now') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (AWAY.includes(u.hostname)) return e.respondWith(part(u.href));
  if (!u.href.startsWith(BASE)) return;
  const path = u.href.slice(BASE.length).split(/[?#]/)[0], m = /^song\/([a-z0-9-]+)(?:\/(.*))?$/.exec(path);
  if (m) return e.respondWith(m[2] === undefined ? Response.redirect(`${BASE}song/${m[1]}/`, 302) : song(m[1], m[2] || 'index.html'));
  if (FILES.includes(path || 'index.html')) e.respondWith(code(path || 'index.html'));
});
