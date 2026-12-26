// The song's sections (intro, verse, chorus) on the mixer page: which one is playing, and changing them by hand (keep.js keeps them).
// A list is [[seconds, name], ...] in time order, the first at 0; each lasts until the next one. No edit changes the list given.
'use strict';
const SongParts = (() => {
  const NEAR = 0.05, USUAL = ['Intro', 'Verse', 'Pre-chorus', 'Chorus', 'Bridge', 'Solo', 'Instrumental', 'Outro'];
  const sorted = list => [...list].sort((a, b) => a[0] - b[0]);
  const find = (list, t) => list.findIndex(s => Math.abs(s[0] - t) < NEAR);

  function labels(list) {
    const many = new Map(), so_far = new Map();
    for (const [, n] of list) many.set(n, (many.get(n) || 0) + 1);
    return list.map(([, n]) => { so_far.set(n, (so_far.get(n) || 0) + 1); return many.get(n) > 1 && !/\d$/.test(n) ? `${n} ${so_far.get(n)}` : n; });
  }
  const at = (list, t) => list.findLastIndex(s => s[0] <= t + 0.02);
  const span = (list, i, end) => [list[i][0], list[i + 1] ? list[i + 1][0] : end];
  // which section the loop covers, or -1 for a loop set by hand, or none
  const looped = (list, a, b, end) => a === null || b === null ? -1 : list.findIndex((s, i) => { const [x, y] = span(list, i, end); return Math.abs(x - a) < NEAR && Math.abs(y - b) < NEAR; });

  function put(list, t, name) {
    const i = find(list, t);
    if (i >= 0) return list.map((s, k) => k === i ? [s[0], name] : s);
    return list.length ? sorted([...list, [+t.toFixed(2), name]]) : [[0, name]];
  }
  function drop(list, t) {
    const i = find(list, t);
    return i < 0 ? list : list.filter((s, k) => k !== i).map((s, k) => k ? s : [0, s[1]]);
  }
  function move(list, t, to) {
    const i = find(list, t);
    return i < 1 ? list : list.map((s, k) => k === i ? [+to.toFixed(2), s[1]] : s);
  }
  // where a start at t lands one bar later (dir 1) or earlier (-1); null when a neighbor, the end or the song's beginning is in the way
  function step(list, t, dir, bars, end) {
    const i = find(list, t);
    if (i < 1) return null;
    const to = dir > 0 ? bars.find(b => b > t + NEAR) : bars.findLast(b => b < t - NEAR), next = list[i + 1] ? list[i + 1][0] : end - 1;
    return to !== undefined && to > list[i - 1][0] + NEAR && to < next - NEAR ? to : null;
  }
  // where a new section goes when asked for at t: the nearest bar line; null when one starts there already
  function room(list, t, bars, end) {
    if (!list.length) return 0;
    const to = bars.length ? bars.reduce((a, b) => Math.abs(b - t) < Math.abs(a - t) ? b : a) : t;
    return find(list, to) < 0 && to > NEAR && to < end - 1 ? to : null;
  }
  const read = typed => { const s = String(typed ?? '').replace(/\s+/g, ' ').trim().slice(0, 24).trim(); return s && s[0].toUpperCase() + s.slice(1); };
  const names = list => [...new Set([...USUAL, ...list.map(s => s[1])])];
  // a list read back from storage, or null when it is not one
  function clean(kept) {
    if (!Array.isArray(kept) || !kept.every(s => s && Number.isFinite(s.t) && s.t >= 0 && typeof s.n === 'string' && read(s.n))) return null;
    const list = sorted(kept.map(s => [s.t, read(s.n)]));
    return (list.length && list[0][0] !== 0) || list.some((s, i) => i && s[0] - list[i - 1][0] < NEAR) ? null : list;
  }
  const pack = list => list.map(([t, n]) => ({t, n}));     // for storage, which takes no lists inside lists

  return {NEAR, labels, at, span, looped, put, drop, move, step, room, read, names, clean, pack};
})();
if (typeof module !== 'undefined') module.exports = SongParts;
