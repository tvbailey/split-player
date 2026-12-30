// His setlists: named lists of songs in his order. Kept on this device, and the same on every device by way of one small file in his Drive:
// {format, lists: [{id, name, songs: [{slug, title, seconds}], at, gone}], kept}. Each list goes by itself and the newest wins; one changed on two
// devices also gets the songs the other one added. A deleted list stays as a mark, so that no other device brings it back.
// Used by the app's page and, in a song, by the player. No browser parts, so the tests run it in Node.
'use strict';
const Setlists = (() => {
  const HERE = 'split-player-setlists', BOTH = 'split-player-setlists-synced';
  const json = t => { try { return JSON.parse(t); } catch (e) { return null; } }, plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const song = s => plain(s) && /^[a-z0-9][a-z0-9-]*$/.test(s.slug) ? {slug: s.slug, title: typeof s.title === 'string' && s.title || s.slug, seconds: s.seconds > 0 ? Math.round(s.seconds) : 0} : null;
  const tidy = name => String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const sound = ls => (Array.isArray(ls) ? ls : []).filter(l => plain(l) && typeof l.id === 'string' && l.id && typeof l.name === 'string' && l.name && Number.isFinite(l.at) && Array.isArray(l.songs)).map(l => ({...l, songs: l.songs.map(song).filter(Boolean)}));
  const load = (storage, k) => new Map(sound(json(storage.getItem(k))?.lists).map(l => [l.id, l]));
  const keep = (storage, k, lists) => storage.setItem(k, JSON.stringify({format: 1, lists: [...lists.values()]}));
  const slugs = l => l.songs.map(s => s.slug), alike = (a, b) => a.name === b.name && !!a.gone === !!b.gone && slugs(a).join() === slugs(b).join();

  const by = l => l.name.toLowerCase(), all = storage => [...load(storage, HERE).values()].filter(l => !l.gone).sort((a, b) => by(a) < by(b) ? -1 : by(a) > by(b) ? 1 : 0);
  const get = (storage, id) => { const l = load(storage, HERE).get(id); return l && !l.gone ? l : null; };
  // every change is later than the one before it, also when this device's clock is behind another's
  function change(storage, id, how, now = Date.now()) {
    const lists = load(storage, HERE), l = lists.get(id); if (!l || l.gone) return; const next = {...l, ...how(l)};
    if (!alike(l, next)) { lists.set(id, {...next, at: Math.max(now, l.at + 1)}); keep(storage, HERE, lists); }
  }
  function make(storage, name, now = Date.now()) {
    const lists = load(storage, HERE), id = now.toString(36) + Math.random().toString(36).slice(2, 8); name = tidy(name); if (!name) return null;
    lists.set(id, {id, name, songs: [], at: now}); keep(storage, HERE, lists); return id;
  }
  const rename = (storage, id, name, now) => change(storage, id, l => ({name: tidy(name) || l.name}), now);
  const add = (storage, id, s, now) => change(storage, id, l => ({songs: slugs(l).includes(s.slug) || !song(s) ? l.songs : [...l.songs, song(s)]}), now);
  const take = (storage, id, slug, now) => change(storage, id, l => ({songs: l.songs.filter(s => s.slug !== slug)}), now);
  const drop = (storage, id, now) => change(storage, id, () => ({gone: true}), now);
  // a song the order does not name came in meanwhile: it goes to the end
  const order = (storage, id, want, now) => change(storage, id, l => ({songs: [...want.map(k => l.songs.find(s => s.slug === k)).filter(Boolean), ...l.songs.filter(s => !want.includes(s.slug))]}), now);
  // the titles and lengths of the songs on this device, kept for a device that does not have them
  function renew(storage, here) {
    const lists = load(storage, HERE), know = new Map(here.map(h => [h.slug, h.card])); let any = false;
    for (const l of lists.values()) l.songs = l.songs.map(s => { const c = know.get(s.slug), n = c ? song({slug: s.slug, title: c.title, seconds: c.seconds}) : s; any = any || n.title !== s.title || n.seconds !== s.seconds; return n; });
    if (any) keep(storage, HERE, lists);
  }

  const waiting = storage => { const both = load(storage, BOTH); return [...load(storage, HERE).values()].some(l => both.has(l.id) ? l.at > both.get(l.id).at : !l.gone); };
  // Drive is written before the device, so a try that breaks off loses nothing and can be done again
  async function sync({storage, drive}) {
    const out = {sent: [], got: [], gone: [], clash: [], bad: false}, docs = [], theirs = new Map(), kept = [], aside = l => { if (!kept.some(k => JSON.stringify(k) === JSON.stringify(l))) kept.push(l); };
    for (const f of await drive.setlists()) { const d = json(await f.read()); if (!plain(d) || d.format !== 1 || !Array.isArray(d.lists)) return {...out, bad: true}; docs.push({id: f.id, lists: sound(d.lists), kept: Array.isArray(d.kept) ? d.kept : []}); }
    for (const d of docs) d.kept.forEach(aside);
    for (const d of docs) for (const l of d.lists) { const o = theirs.get(l.id), up = !o || l.at > o.at; if (o && l.at !== o.at && !alike(l, o)) aside(up ? o : l); if (up) theirs.set(l.id, l); }
    const mine = load(storage, HERE), both = load(storage, BOTH), use = new Map();
    for (const id of new Set([...theirs.keys(), ...mine.keys()])) {
      const m = mine.get(id), t = theirs.get(id), b = both.get(id), his = l => l.at > (b ? b.at : 0);
      if (!t) { use.set(id, m); if (his(m) && !m.gone) out.sent.push(m.name); continue; }
      if (!m || m.at === t.at && alike(m, t)) { use.set(id, m || t); if (!m && !t.gone) out.got.push(t.name); continue; }
      const [last, old] = m.at > t.at ? [m, t] : [t, m];
      if (!his(old) || alike(m, t)) { use.set(id, last); if (!alike(m, t) && !(last === m && last.gone)) (last === m ? out.sent : last.gone ? out.gone : out.got).push(last.name); continue; }
      if (!old.gone) aside(old);
      const more = last.gone || old.gone ? [] : old.songs.filter(s => !slugs(last).includes(s.slug) && !(b && slugs(b).includes(s.slug)));
      use.set(id, more.length ? {...last, songs: [...last.songs, ...more], at: last.at + 1} : last); out.clash.push({name: last.name, ...(last.gone && {gone: true}), ...(old.gone && {back: true})});
    }
    const lists = [...use.values()], stale = d => d.kept.length !== kept.length || lists.some(l => !d.lists.some(x => x.id === l.id && x.at === l.at));
    if (docs.length ? docs.some(stale) : lists.length) for (const id of docs.length ? docs.map(d => d.id) : [null]) await drive.saveSetlists(id, {format: 1, lists, kept});
    // what he changed while this went on stays as it is, and the next sync takes it from the one it was made from
    const now = load(storage, HERE);
    for (const [id, l] of use) { const m = mine.get(id); if (now.get(id)?.at === m?.at) { now.set(id, l); both.set(id, l); } else if (m) both.set(id, m); }
    if (lists.length) { keep(storage, HERE, now); keep(storage, BOTH, both); }
    return out;
  }
  return {HERE, all, get, make, rename, add, take, drop, order, renew, waiting, sync};
})();
if (typeof module !== 'undefined') module.exports = Setlists;
