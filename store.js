// The songs kept on this device. A song is stored whole or not at all: its files first, each checked against its fingerprint, and last
// its entry, which says which files it has. Files are kept under their fingerprint, so a newer copy fetches only what changed.
// Used by the app's page and by its service worker (sw.js).
'use strict';
const Store = (() => {
  const SONGS = 'split-songs', FIELDS = ['chords', 'sections', 'lyrics', 'fixes', 'notes', 'words', 'color', 'guitars', 'count'];
  const at = (base, slug) => `${base}stored/${slug}/`, kind = p => p.endsWith('.mp3') ? 'audio/mpeg' : 'application/json';
  function sound(pack) {
    const file = f => f && /^(audio\/[a-z0-9_-]+\.mp3|[a-z0-9_-]+\.json)$/i.test(f.path) && Number.isInteger(f.size) && f.size >= 0 && /^[0-9a-f]{64}$/.test(f.sha256);
    const ok = pack && pack.format === 1 && /^[a-z0-9][a-z0-9-]*$/.test(pack.slug) && typeof pack.made === 'string' && pack.made && pack.card && typeof pack.card.title === 'string'
      && Array.isArray(pack.files) && pack.files.every(file) && pack.files.some(f => f.path === 'song.json');
    if (!ok) throw new Error('This song is not complete in Drive.');
    return pack;
  }
  async function entry(shelf, base, slug) { const r = await shelf.match(at(base, slug) + 'entry'); return r ? r.json() : null; }
  // get(path): the file's bytes. say(done, of) after each one.
  async function take({caches, base, crypto, pack, get, say}) {
    sound(pack);
    const shelf = await caches.open(SONGS), room = at(base, pack.slug), put = async (u, body, type) => {
      try { await shelf.put(u, new Response(body, {headers: {'Content-Type': type}})); } catch (e) { throw e && e.name === 'QuotaExceededError' ? new Error('There is no room left on this device for the song.') : e; }
    };
    let done = 0; const left = [...pack.files], some = async () => {
      for (let f; (f = left.shift());) {
        if (!await shelf.match(room + f.sha256)) {
          const bytes = await get(f.path), sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
          if (bytes.byteLength !== f.size || sum !== f.sha256) throw new Error('A part of the song did not arrive whole. Try again.');
          await put(room + f.sha256, bytes, kind(f.path));
        }
        if (say) say(++done, pack.files.length);
      }
    };
    let bad = null; await Promise.all([some(), some(), some()].map(p => p.catch(e => { left.length = 0; bad = bad || e; }))); if (bad) throw bad;      // what is on its way still lands, so the next try fetches less
    const files = Object.fromEntries(pack.files.map(f => [f.path, f.sha256]));
    await put(room + 'entry', JSON.stringify({slug: pack.slug, made: pack.made, card: pack.card, files}), 'application/json');
    const keep = new Set([room + 'entry', ...Object.values(files).map(h => room + h)]);
    for (const k of await shelf.keys()) if (k.url.startsWith(room) && !keep.has(k.url)) await shelf.delete(k.url);
  }
  async function held({caches, base}) {
    const shelf = await caches.open(SONGS), all = [];
    for (const k of await shelf.keys()) if (k.url.startsWith(base + 'stored/') && k.url.endsWith('/entry')) all.push(await (await shelf.match(k.url)).json());
    const by = s => s.card.title.toLowerCase().replace(/^(the|an|a) /, '');
    return all.sort((a, b) => by(a) < by(b) ? -1 : 1);
  }
  async function serve({caches, base, slug, file}) {
    const shelf = await caches.open(SONGS), e = await entry(shelf, base, slug);
    return (e && Object.hasOwn(e.files, file) && await shelf.match(at(base, slug) + e.files[file])) || null;
  }
  const has = async ({caches, base, slug}) => !!await entry(await caches.open(SONGS), base, slug);
  async function drop({caches, base, slug}) { const shelf = await caches.open(SONGS), room = at(base, slug); await shelf.delete(room + 'entry'); for (const k of await shelf.keys()) if (k.url.startsWith(room)) await shelf.delete(k.url); }
  // where a song's page keeps a kind of change, and the time of the last one that both this device and Drive had (sync.js)
  const key = (slug, f) => `harmony-mixer-${slug}-${f}`, json = t => { try { return JSON.parse(t); } catch (e) { return null; } }, both = slug => `split-player-synced-${slug}`, pack = slug => `split-player-came-${slug}`, off = slug => `split-player-kept-${slug}`;
  const agreed = (storage, slug) => json(storage.getItem(both(slug))) || {};
  function met(storage, slug, f, at) { const a = agreed(storage, slug); if (!(a[f] >= at)) storage.setItem(both(slug), JSON.stringify({...a, [f]: at})); }
  // the time of the edits that came with the song: on this device, but not something he did here
  const came = (storage, slug) => json(storage.getItem(pack(slug))) || {};
  // an edit about to be replaced here that Drive never had waits in this list, and the next sync puts it in Drive (also written by inapp.js)
  const asides = (storage, slug) => json(storage.getItem(off(slug))) || [];
  function aside(storage, slug, f, e) { storage.setItem(off(slug), JSON.stringify([...asides(storage, slug), {field: f, at: e.at, value: e[f]}])); }
  function cleared(storage, slug, sent) { const gone = sent.map(k => JSON.stringify(k)), left = asides(storage, slug).filter(k => !gone.includes(JSON.stringify(k))); if (left.length) storage.setItem(off(slug), JSON.stringify(left)); else storage.removeItem(off(slug)); }
  // the edits that came with a song, put where its page looks for them (saver, in the player's keep.js). The newest wins.
  function seed(edits, storage, slug) {
    for (const f of FIELDS) {
      const theirs = edits && edits[f]; if (!theirs || !Number.isFinite(theirs.at) || theirs[f] === undefined) continue;
      const mine = json(storage.getItem(key(slug, f))), was = came(storage, slug)[f];
      if (!mine || !(mine.at >= theirs.at)) {
        if (mine && mine.at > (agreed(storage, slug)[f] || 0) && mine.at !== was && JSON.stringify(mine[f]) !== JSON.stringify(theirs[f])) aside(storage, slug, f, mine);
        storage.setItem(key(slug, f), JSON.stringify(theirs));
      }
      if (was !== theirs.at) storage.setItem(pack(slug), JSON.stringify({...came(storage, slug), [f]: theirs.at}));
    }
  }
  return {SONGS, FIELDS, take, held, serve, has, drop, seed, key, json, agreed, met, came, aside, asides, cleared};
})();
if (typeof module !== 'undefined') module.exports = Store;
