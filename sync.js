// His changes, kept the same on every device by way of one small file per song in his Drive: {format, song, edits: {kind: {at, kind}}, kept}.
// The newest of each kind wins. When both sides changed since they last agreed, the one not used goes under "kept". Drive is written before the
// device, so a try that breaks off loses nothing and can be done again.
'use strict';
const Sync = (() => {
  const {FIELDS, key, met, agreed, came, asides, cleared, json} = Store, NAME = new RegExp('^harmony-mixer-([a-z0-9][a-z0-9-]*)-(' + FIELDS.join('|') + ')$');
  const alike = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const plain = o => !!o && typeof o === 'object' && !Array.isArray(o), good = (e, f) => plain(e) && Number.isFinite(e.at) && e[f] !== undefined ? e : null;
  const mine = (storage, slug, f) => good(json(storage.getItem(key(slug, f))), f);
  const slugs = storage => { const all = new Set(); for (let i = 0; i < storage.length; i++) { const m = NAME.exec(storage.key(i)); if (m) all.add(m[1]); } return [...all].sort(); };
  // the songs with a change that is only on this device
  const waiting = storage => slugs(storage).filter(s => { const a = agreed(storage, s), c = came(storage, s); return asides(storage, s).length || FIELDS.some(f => { const e = mine(storage, s, f); return e && e.at > (a[f] || 0) && e.at !== c[f]; }); });

  const keep = (kept, k) => !kept.some(x => alike(x, k)) && !!kept.push(k);
  // the song's file, or its files read as one (fresh: the kinds where that set one aside); null: one of them cannot be read
  async function theirs(files) {
    const all = {edits: {}, kept: [], fresh: []}, lost = [];
    for (const f of files) {
      const d = json(await f.read()); if (!plain(d) || d.format !== 1 || !plain(d.edits)) return null;
      for (const [k, e] of Object.entries(d.edits)) {
        const o = all.edits[k], up = !o || e && e.at > o.at, old = up ? o : e; if (up) all.edits[k] = e;
        if (o && good(old, k) && !alike(o[k], e && e[k])) lost.push({field: k, at: old.at, value: old[k]});
      }
      for (const k of Array.isArray(d.kept) ? d.kept : []) keep(all.kept, k);
    }
    all.fresh = lost.filter(k => keep(all.kept, k)).map(k => k.field);
    return all;
  }
  async function one(storage, drive, slug, files, out) {
    const there = await theirs(files); if (!there) return out.bad.push(slug);
    const base = agreed(storage, slug), pack = came(storage, slug), apart = asides(storage, slug), take = [], same = [], clash = new Set(there.fresh); let give = false;
    for (const k of apart) if (keep(there.kept, k)) clash.add(k.field);
    let send = clash.size > 0;
    for (const f of FIELDS) {
      const m = mine(storage, slug, f), t = good(there.edits[f], f); if (!m && !t) continue;
      const use = !t || m && m.at > t.at ? m : t, lost = use === m ? t : m, his = e => e.at > (base[f] || 0) && e.at !== pack[f];      // his: a change the other side has not seen
      if (m && t && his(lost) && !alike(m[f], t[f]) && keep(there.kept, {field: f, at: lost.at, value: lost[f]})) { clash.add(f); send = true; }
      if (use === m) { there.edits[f] = m; send = true; give = give || his(m); } else if (!m || m.at !== t.at) take.push([f, t, m && m.at]);
      same.push([f, use.at]);
    }
    // to every file the song has, or an old one left beside would look like another device's change later on
    if (send) for (const id of files.length ? files.map(f => f.id) : [null]) await drive.save(slug, id, {format: 1, song: slug, edits: there.edits, kept: there.kept});
    for (const [f, e, was] of take) { const now = mine(storage, slug, f); if ((now && now.at) === was || !now && !was) storage.setItem(key(slug, f), JSON.stringify(e)); }
    for (const [f, at] of same) met(storage, slug, f, at);
    if (apart.length) cleared(storage, slug, apart);
    if (give) out.sent.push(slug); if (take.length) out.got.push(slug); out.clash.push(...[...clash].filter(f => FIELDS.includes(f)).map(field => ({slug, field})));
  }
  // here: the songs on this device; those with changes of his are added
  async function run({storage, drive, slugs: here}) {
    const files = await drive.edits(), out = {sent: [], got: [], clash: [], bad: []}; let wrong = null;
    await Promise.all([...new Set([...here, ...slugs(storage)])].map(s => one(storage, drive, s, files.filter(f => f.slug === s), out).catch(e => { wrong = wrong || e; })));
    if (wrong) throw wrong;
    return out;
  }
  return {run, waiting};
})();
if (typeof module !== 'undefined') module.exports = Sync;
