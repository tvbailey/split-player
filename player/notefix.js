// Fixing notes by hand (design-notes-view-2026-12-25.md): the changes themselves, no screen. A note is [start, end, pitch].
// Only the changes are kept, each {v: voice, was: the found note it replaces or null, now: the note or null}, so the found
// notes can be found again, better, without losing his work, and what the finder wrote stands beside what he made of it. No function changes what it is given.
'use strict';
const NoteFix = (() => {
  const LOW = 30, HIGH = 96, LEAST = 0.12, NEAR = 0.02;       // the pitches a voice can have; the shortest note, and as good as equal, in seconds
  const tidy = x => +x.toFixed(3), sort = l => l.sort((a, b) => a[0] - b[0]), mid = n => (n[0] + n[1]) / 2;
  const alike = (a, b) => a[2] === b[2] && Math.abs(a[0] - b[0]) < NEAR && Math.abs(a[1] - b[1]) < NEAR;

  // the notes with the changes in them
  function apply(found, fixes) {
    const out = {...found};
    for (const v of new Set(fixes.map(f => f.v))) {
      const own = fixes.filter(f => f.v === v);
      out[v] = sort([...(found[v] || []).filter(n => !own.some(f => f.was && mid(n) >= f.was[0] && mid(n) <= f.was[1])), ...own.filter(f => f.now).map(f => f.now)]);
    }
    return out;
  }
  // this note of this voice becomes now; note null adds one, now null deletes it
  function change(found, fixes, v, note, now) {
    const old = note && fixes.find(f => f.v === v && f.now === note), rest = fixes.filter(f => f !== old), was = old ? old.was : note ? [...note] : null;
    if (!was && !now) return rest;
    if (was && now && (found[v] || []).some(n => alike(n, now) && mid(n) >= was[0] && mid(n) <= was[1])) return rest;
    return [...rest, {v, was, now}];
  }
  const without = (fixes, v, seen = f => f.v) => fixes.filter(f => seen(f) !== v);
  // the voice a note shown on v was found on: the clean-up may have moved it
  const owner = (mended, v, note) => [v, ...Object.keys(mended)].find(k => mended[k]?.includes(note)) ?? v;
  // Where the clean-up has moved a stretch, a note is kept under the voice it was found on and shows on another. show: the clean-up's
  // moves on a set of notes. place: the part a note kept under v shows in, or null; seen: the same for a change; home: the voice to keep
  // an added note under so that it shows in this part, the moved stretch's own first, or null when that part has no sound there now.
  function place(voices, show, v, note) {
    const keys = [...new Set([v, ...Object.keys(voices)])], out = show(Object.fromEntries(keys.map(k => [k, k === v ? [note] : []])));
    return keys.find(k => out[k]?.includes(note)) ?? null;
  }
  const seen = (voices, show, f) => place(voices, show, f.v, f.now || f.was) ?? f.v;
  const home = (voices, show, part, note) => [...Object.keys(voices).filter(k => k !== part), part].find(v => place(voices, show, v, note) === part) ?? null;

  // the beats and the places halfway between them, over the whole song
  function grid(beats, end) {
    if (beats.length < 2) return [];
    const all = [...beats], first = beats[1] - beats[0], last = beats.at(-1) - beats.at(-2);
    while (all[0] - first >= -0.001) all.unshift(all[0] - first);
    while (all.at(-1) + last <= end + 0.001) all.push(all.at(-1) + last);
    return all.flatMap((b, i) => i + 1 < all.length ? [b, (b + all[i + 1]) / 2] : [b]).map(tidy);
  }
  const next = (list, t, not) => list.find(n => n !== not && n[0] > t - 0.001)?.[0] ?? Infinity;

  const bend = ([s, e, m], by) => m + by < LOW || m + by > HIGH ? null : [s, e, m + by];
  // the end goes to the next line of the grid (dir 1), as far as the next note, or to the one before (-1); null when it cannot
  function stretch(list, note, dir, lines) {
    const [s, e, m] = note;
    if (dir > 0) { const line = lines.find(t => t > e + 0.05); if (line === undefined) return null; const to = Math.min(line, next(list, s + 0.002, note)); return to > e + NEAR ? [s, to, m] : null; }
    const to = lines.findLast(t => t < e - 0.05 && t > s + LEAST); return to === undefined ? null : [s, to, m];
  }
  // a new note from s, a beat long or as much as there is room for
  function fresh(list, s, m, lines) {
    const line = lines.filter(t => t > s + 0.1)[1] ?? s + 0.5, e = Math.min(line, next(list, s));
    return e - s < LEAST ? null : [tidy(s), tidy(e), m];
  }
  function after(list, note, lines) {
    const line = lines.find(t => t >= note[1] - 0.001 && t < note[1] + 0.12); let s = line ?? note[1];
    if (next(list, note[1] - 0.001, note) - s < LEAST) s = note[1];
    return fresh(list.filter(n => n !== note), s, note[2], lines);
  }
  function at(list, t, m, lines) {
    if (list.some(n => n[0] <= t && t < n[1])) return null;
    const free = Math.max(0, ...list.filter(n => n[0] <= t).map(n => n[1])), line = lines.length ? lines.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a) : t;
    return fresh(list.filter(n => n[0] > t), Math.max(free, line), m, lines);
  }

  // for storage, which takes no list inside a list
  const pack = fixes => fixes.map(({v, was, now}) => ({v, was: was && {s: was[0], e: was[1], ...(was.length > 2 && {m: was[2]})}, now: now && {s: now[0], e: now[1], m: now[2]}}));
  function read(kept) {
    const span = x => x && Number.isFinite(x.s) && Number.isFinite(x.e) && x.s >= 0 && x.e > x.s;
    if (!Array.isArray(kept) || !kept.every(f => f && typeof f.v === 'string' && (f.was || f.now) && (!f.was || (span(f.was) && (f.was.m === undefined || Number.isInteger(f.was.m)))) && (!f.now || (span(f.now) && Number.isInteger(f.now.m))))) return null;
    return kept.map(({v, was, now}) => ({v, was: was ? [was.s, was.e, ...(was.m === undefined ? [] : [was.m])] : null, now: now ? [now.s, now.e, now.m] : null}));
  }
  return {apply, change, without, owner, place, seen, home, grid, bend, stretch, after, at, pack, read};
})();
if (typeof module !== 'undefined') module.exports = NoteFix;
