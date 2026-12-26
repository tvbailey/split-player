// Changing chords by hand on the mixer page: the edits themselves (keep.js keeps them).
// A chord list is [[seconds, name], ...] in time order; each chord lasts until the next one. No edit changes the list given.
'use strict';
const ChordEdit = (() => {
  const NONE = '–', NEAR = 0.05;                      // chord times are rounded, beat times less so
  const NAME = /^[A-G](#|b)?(maj|dim|aug|sus|add|alt|m|M|\+|°|ø|\(|\)|,|\d|[#b](?=\d))*(\/9)?(\/[A-G](#|b)?)?$/;

  // in time order, with a chord that repeats the one before it joined to it
  const tidy = list => [...list].sort((a, b) => a[0] - b[0]).filter((c, i, all) => !i || all[i - 1][1] !== c[1]);
  const starts = (list, t) => list.findIndex(c => Math.abs(c[0] - t) < NEAR);

  // the chord starting at t gets this name; with none starting there, a new one does
  function put(list, t, name) {
    const i = starts(list, t);
    return tidy(i < 0 ? [...list, [+t.toFixed(2), name]] : list.map((c, k) => k === i ? [c[0], name] : c));
  }
  function drop(list, t) {
    const i = starts(list, t);
    return i < 0 ? list : tidy(list.filter((c, k) => k !== i));
  }
  function move(list, t, to) {
    const i = starts(list, t);
    return i < 0 ? list : tidy(list.map((c, k) => k === i ? [+to.toFixed(2), c[1]] : c));
  }
  // where a start at t lands one beat later (dir 1) or earlier (-1); null when a chord or the song's end is in the way
  function step(list, t, dir, beats, end) {
    const lo = list.filter(c => c[0] <= t - NEAR).at(-1), hi = list.find(c => c[0] >= t + NEAR);
    const to = dir > 0 ? beats.find(b => b > t + NEAR) : beats.filter(b => b < t - NEAR).at(-1);
    return to !== undefined && (!lo || to > lo[0] + NEAR) && to < (hi ? hi[0] : end) - NEAR ? to : null;
  }
  const nearest = (beats, t) => beats.length ? beats.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a) : t;

  // where a new chord goes when asked for at t: the nearest beat, or the one after when a chord starts there; null when there is no room
  function room(list, t, beats, end) {
    const at = nearest(beats, t);
    return starts(list, at) < 0 ? at : step(list, at, 1, beats, end);
  }

  // a chord name as people type it, or '' when it is not one
  function read(typed) {
    let s = String(typed ?? '').trim();
    if (/^(n\.?\s?c\.?|no chord|–|-)$/i.test(s)) return NONE;
    s = s.replace(/♭|\s*flat\b/gi, 'b').replace(/♯|\s*sharp\b/gi, '#');
    s = s.replace(/\s*diminished/i, 'dim').replace(/\s*augmented/i, 'aug').replace(/\s*suspended/i, 'sus').replace(/^([a-g][#b]?)-/i, '$1m')
      .replace(/\s*maj?(or)?$/i, '').replace(/\s*ma(?!dd)j?(or)?/i, 'maj').replace(/\s*mi(n(or)?)?/i, 'm');
    if (/^\S+ [A-G]/.test(s)) return '';               // two chords, not one
    s = s.replace(/\s+/g, '').replace(/^[a-g]/, c => c.toUpperCase()).replace(/\/[a-g]/, c => c.toUpperCase());
    return s.length <= 12 && NAME.test(s) ? s : '';
  }
  // the names to pick from: the found chords, most used first, then any others now in the song
  function names(found, now) {
    const n = new Map();
    for (const [, c] of found) n.set(c, (n.get(c) || 0) + 1);
    return [...new Set([...[...n].sort((a, b) => b[1] - a[1]).map(x => x[0]), ...now.map(c => c[1])])].filter(c => c !== NONE);
  }
  // a list read back from storage, or null when it is not one; its names may be written as people type them
  function clean(kept) {
    if (!Array.isArray(kept) || !kept.every(c => c && Number.isFinite(c.t) && c.t >= 0 && typeof c.n === 'string' && read(c.n))) return null;
    return tidy(kept.map(c => [c.t, read(c.n)]));
  }

  const pack = list => list.map(([t, n]) => ({t, n}));     // for storage, which takes no lists inside lists

  return {NONE, NEAR, tidy, starts, put, drop, move, step, nearest, room, read, names, clean, pack};
})();
if (typeof module !== 'undefined') module.exports = ChordEdit;
