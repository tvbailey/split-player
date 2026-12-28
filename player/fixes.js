// Moving sound between the mixer page's tracks, and asking the laptop what should move ("Clean up the separation").
// A fix is {id, from: [track ids], to: track id, name, what, start, end}: that stretch leaves the from tracks and joins the
// to track, in the page's own copy of the sound, so taking it back is exact. cleanup.py on the laptop suggests them.
'use strict';
const Fixes = (() => {
  const SPARE = ['new1', 'new2', 'new3'];              // tracks a page has room to add
  const MOST = 200, FADE = 0.04, LATE = 30 * 60000;

  // Put the chosen fixes on data ({track id: [samples of each channel]}). done: what the last call returned, taken back
  // first, newest first, so fixes that overlap come apart cleanly. make(id) adds a silent track to data.
  function put(data, rate, list, done, make) {
    for (const p of [...done].reverse()) for (const [ch, at, piece] of p) {
      const into = data[ch.to][ch.c], out = data[ch.from][ch.c];
      for (let i = 0; i < piece.length; i++) { into[at + i] -= piece[i]; out[at + i] += piece[i]; }
    }
    const now = [];
    for (const f of list) {
      const from = f.from.filter(k => data[k] && k !== f.to);
      if (!from.length || !(data[f.to] || SPARE.includes(f.to))) continue;
      if (!data[f.to]) make(f.to);
      const moved = [];
      for (const k of from) data[k].forEach((src, c) => {
        const dst = data[f.to][Math.min(c, data[f.to].length - 1)], n = Math.min(src.length, dst.length);
        const at = Math.max(0, Math.floor((f.start - FADE) * rate)), piece = new Float32Array(Math.max(0, Math.min(n, Math.ceil((f.end + FADE) * rate)) - at));
        for (let i = 0; i < piece.length; i++) {
          const t = (at + i) / rate, up = f.start > 0 ? (t - f.start) / FADE + 0.5 : 1, down = (f.end - t) / FADE + 0.5;
          const v = src[at + i] * Math.max(0, Math.min(1, up)) * Math.max(0, Math.min(1, down));
          piece[i] = v; src[at + i] -= v; dst[at + i] += v;
        }
        moved.push([{from: k, to: f.to, c: Math.min(c, data[f.to].length - 1)}, at, piece]);
      });
      now.push(moved);
    }
    return now;
  }

  // the note view, with each moved stretch's notes on the track that has the sound now
  function notes(found, list) {
    const out = {...found};
    for (const f of list) for (const k of f.from) {
      if (!out[k] || k === f.to) continue;
      const goes = out[k].filter(n => n[0] >= f.start - 0.1 && n[0] < f.end);
      out[k] = out[k].filter(n => !goes.includes(n));
      const there = out[f.to];
      if (there) out[f.to] = [...there, ...goes.filter(n => !there.some(m => m[2] === n[2] && m[0] < n[1] && m[1] > n[0]))].sort((a, b) => a[0] - b[0]);
    }
    return out;
  }

  const alike = (a, b) => a.id === b.id || (a.from.join() === b.from.join() && (a.to === b.to || (SPARE.includes(a.to) && b.to === 'new'))
    && Math.min(a.end, b.end) - Math.max(a.start, b.start) > 0.7 * Math.max(a.end - a.start, b.end - b.start));

  // every suggestion and every fix in use, in song order: each with on, whether it is in use
  const all = (offered, chosen) => [...chosen.map(f => ({...f, on: true})), ...offered.filter(f => !chosen.some(c => alike(c, f))).map(f => ({...f, on: false}))]
    .sort((a, b) => a.start - b.start);

  // What to show. open: this round's suggestions, and the ones just taken; used: what Done has put away, in use or not;
  // inUse: how many of those are in use. seen is the list Done leaves behind.
  function view(offered, chosen, seen) {
    const old = f => seen.some(s => alike(f, s));
    return {open: all(offered.filter((f, i) => !old(f) && !offered.slice(0, i).some(o => alike(f, o))), chosen.filter(f => !old(f))), used: all(seen, chosen.filter(old)), inUse: chosen.filter(old).length};
  }
  // everything on the page now, as Done keeps it: the newest first, so the oldest go when there is no more room
  function settle(offered, chosen, seen) {
    const out = [];
    for (const f of [...chosen, ...offered, ...seen]) if (!out.some(o => alike(f, o))) {
      const {on, ...fix} = f;
      out.push(SPARE.includes(fix.to) ? {...fix, to: 'new'} : fix);
    }
    return out.slice(0, MOST);
  }

  // the fixes in use with one more, or null when there is no room for another new track
  function choose(chosen, f) {
    const {on, ...fix} = f;
    if (fix.to === 'new') {
      const free = SPARE.find(k => !chosen.some(c => c.to === k));
      if (!free) return null;
      fix.to = free;
    }
    return [...chosen, fix];
  }
  const drop = (chosen, id) => chosen.filter(f => f.id !== id);

  // fixes read back from storage: the list, null for none, undefined when they cannot be read
  function read(kept) {
    if (kept === null) return null;
    const word = x => typeof x === 'string' && x.length <= 120;
    const ok = Array.isArray(kept) && kept.length <= MOST && kept.every(f => f && word(f.id) && word(f.to) && word(f.name) && word(f.what)
      && Array.isArray(f.from) && f.from.length && f.from.every(word) && Number.isFinite(f.start) && Number.isFinite(f.end) && f.start >= 0 && f.end > f.start);
    return ok ? kept.map(({id, from, to, name, what, start, end}) => ({id, from: [...from], to, name, what, start, end})) : undefined;
  }

  // Asking the laptop. The page cannot reach it; a message to Claude can, when a session there is listening. The request and
  // the answer are in the page's database, cleanup/song: {at, state, sent, fixes, say, seen}, where
  // seen is what Done has put away. show gets what there is to tell:
  // state idle, asking, asked, working, late (no answer in half an hour), ready, done, failed, refused (he said no to the question
  // whether the page may write to Claude), or off (this copy of the page has no database).
  function desk({claude, text, show}) {
    let ref = null, comments = null, doc = null, state = 'off', timer = 0;
    const seen = () => (doc && read(doc.seen)) || [];
    const tell = (s = state) => { state = s; show({state, sent: !!(doc && doc.sent), fixes: (doc && read(doc.fixes)) || [], seen: seen(), say: doc && typeof doc.say === 'string' ? doc.say : ''}); };
    function judge() {
      clearTimeout(timer);
      if (!doc) return tell('idle');
      const open = doc.state === 'asked' || doc.state === 'working';
      if (!open && read(doc.fixes) === undefined) return tell('failed');
      if (open) {
        const left = (Number.isFinite(doc.at) ? doc.at : Date.now()) + LATE - Date.now();
        if (!(left > 0)) return tell('late');
        timer = setTimeout(judge, Math.min(left + 50, LATE)); if (timer.unref) timer.unref();
      }
      tell(['asked', 'working', 'ready', 'done'].includes(doc.state) ? doc.state : 'failed');
    }
    if (claude) (async () => {
      const db = await claude.use('db');
      if (!db) return tell('off');
      ref = db.doc('cleanup/song');
      ref.onSnapshot(s => { if (s.metadata.fromCache && !s.exists) return; doc = s.exists ? s.data() : null; if (state !== 'asking') judge(); }, () => tell('off'));
      comments = await claude.use('comments').catch(() => null);
    })().catch(() => tell('off'));
    tell('off');
    return {
      async ask(el) {
        if (!ref || state === 'asking') return;
        tell('asking');
        let sent = false;
        try {
          if (comments && await comments.canSendToClaude() === 'available') { await comments.sendToClaude({anchor: await comments.anchorFor(el), text}); sent = true; }
        } catch (e) { if (e && e.code === 'consent_required') return tell('refused'); }
        const next = {at: Date.now(), state: 'asked', sent, fixes: (doc && read(doc.fixes)) || [], say: '', seen: seen()};
        try { await ref.set(next); doc = next; judge(); } catch (e) { tell(sent ? 'asked' : 'failed'); }
      },
      // put the list away; false when that could not be saved
      async done(list) {
        if (!ref || state === 'asking') return false;
        const busy = doc && (doc.state === 'asked' || doc.state === 'working');
        const next = {at: Date.now(), sent: false, ...doc, state: busy ? doc.state : 'done', fixes: [], say: '', seen: list};
        try { await ref.set(next); doc = next; judge(); return true; } catch (e) { return false; }
      },
    };
  }
  return {SPARE, FADE, put, notes, all, view, settle, choose, drop, read, desk};
})();
if (typeof module !== 'undefined') module.exports = Fixes;
