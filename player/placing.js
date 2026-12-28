// Which word goes under which note of the printed sheet, and moving one by hand (design-printed-harmony-2026-12-27.md): the rules, no screen.
// words: [{text, t, code}] in the order sung, code as Lyrics.mark gives it; notes: [[start, end, pitch], ...]; a part: {id, notes}.
// Only the moves are kept, each {v: part, c, t, i: the word's code, time and place in the song, to: when the note it was put under starts}: never the word.
// So the notes can be mended and the lyrics pasted again, and a move whose word or note is gone waits, unused, until it is back. No function changes what it is given.
'use strict';
const Placing = (() => {
  const REACH = 1.2, SHARE = 0.6, SKIP = 3, TOGETHER = 0.25;            // seconds: how far a word may be from its note; what two words on one note cost, and a word left out; what counts as starting together
  const AGAIN = 1.5, STILL = 0.15;                                      // how far a moved word may be from where it was; the same when it is spelled another way

  // which note each word goes under, or -1: in order, the least distance in all
  function match(words, notes, reach = REACH) {
    const n = words.length, m = notes.length, W = m + 1, F = new Float64Array((n + 1) * W), G = new Float64Array((n + 1) * W).fill(Infinity), from = new Uint8Array((n + 1) * W);      // F: the best for these words on these notes; G: with the last word on the last note
    for (let i = 1; i <= n; i++) {
      F[i * W] = F[(i - 1) * W] + SKIP; from[i * W] = 2;
      for (let j = 1; j <= m; j++) {
        const at = i * W + j, off = Math.abs(words[i - 1].t - notes[j - 1][0]), new_ = F[at - W - 1], same = G[at - W] + SHARE;
        if (off <= reach) { G[at] = off + Math.min(new_, same); from[at] = same < new_ ? 4 : 0; }
        const left = F[at - 1], skip = F[at - W] + SKIP; F[at] = Math.min(G[at], left, skip);
        from[at] |= F[at] === G[at] ? 0 : F[at] === left ? 1 : 2;                    // 0: here; 1: an earlier note; 2: the word is left out; 4: this note has another word too
      }
    }
    const out = new Array(n).fill(-1); let i = n, j = m, must = false;
    while (i > 0) { const f = from[i * W + j], how = must ? 0 : f & 3; if (how === 1) j--; else if (how === 2) i--; else { out[i - 1] = j - 1; must = !!(f & 4); i--; if (!must) j--; } }
    return out;
  }
  const under = (at, words, notes) => { const out = notes.map(() => ''); at.forEach((j, i) => { if (j >= 0) out[j] += (out[j] && ' ') + words[i].text; }); return out; };

  // the place of the word a move is about, or -1: the nearest one with its code, or the one in its place at its time when only the spelling changed
  function about(words, m) {
    let best = -1, near = Infinity;
    words.forEach((w, i) => { const off = Math.abs(w.t - m.t), d = off + Math.abs(i - m.i) * 1e-4; if (w.code === m.c && off <= AGAIN && d < near) { near = d; best = i; } });
    return best >= 0 ? best : words[m.i] && Math.abs(words[m.i].t - m.t) <= STILL ? m.i : -1;
  }
  // the note that starts at this time, or as good as
  const starts = (notes, t) => { let best = -1, near = TOGETHER; notes.forEach((n, j) => { const d = Math.abs(n[0] - t); if (d <= near && (best < 0 || d < near)) { near = d; best = j; } }); return best; };
  const beside = (at, i, dir) => { let k = i + dir; while (at[k] === -1) k += dir; return at[k]; };                // the note of the next word that has one, or undefined
  const crosses = (at, i) => beside(at, i, -1) > at[i] || beside(at, i, 1) < at[i];
  // the words where they fall by themselves (auto), with his moves, and those taken along from the lead (along). A move that breaks the order gives way, his own last
  function settle(auto, own, along = new Map()) {
    const at = [...auto], put = new Map(); for (const [i, j] of along) if (!own.has(i)) put.set(i, 0); for (const i of own.keys()) put.set(i, 1);
    for (const i of put.keys()) at[i] = own.get(i) ?? along.get(i);
    for (;;) { const wrong = [...put.keys()].filter(i => crosses(at, i)), i = wrong.find(i => !put.get(i)) ?? wrong[0]; if (i === undefined) return at; at[i] = auto[i]; put.delete(i); }
  }
  // for each part, the note each word goes under, or -1. A harmony has the lead's word where the two start together, and the words heard where the
  // lead is silent; elsewhere nothing. Where the lead's word was moved to a note they sing together, the harmony's goes along unless it was moved itself
  function spread(words, parts, moves = []) {
    const lead = parts.find(p => p.id === 'melody'), auto = lead ? match(words, lead.notes) : words.map(() => -1), out = {};
    const his = p => new Map(moves.filter(m => m.v === p.id).map(m => [about(words, m), starts(p.notes, m.to)]).filter(([i, j]) => i >= 0 && j >= 0));
    if (lead) out.melody = settle(auto, his(lead));
    const heard = words.map((w, i) => ({t: auto[i] < 0 ? w.t : lead.notes[auto[i]][0]}));
    for (const p of parts) {
      if (p === lead) continue;
      const along = new Map(); if (lead) out.melody.forEach((j, i) => { if (j === auto[i]) return; const k = starts(p.notes, lead.notes[j][0]); if (k >= 0) along.set(i, k); });
      out[p.id] = settle(match(heard, p.notes, TOGETHER), his(p), along);
    }
    return out;
  }
  // the note after (dir 1) or before (-1) this word's, of so many; null when there is none, or when the word would pass another
  function step(at, i, dir, many) {
    const j = at[i] + dir, wall = beside(at, i, dir); return at[i] < 0 || j < 0 || j >= many || (wall !== undefined && (wall - j) * dir < 0) ? null : j;
  }
  // the moves with word i of part v under its note j; none is kept for a word that would be there anyway. No other word moves: one that would, because the
  // moves lean on one another, is held where it is by a move of its own. Only the same word on a harmony goes along with the lead's, where it can
  function change(words, parts, moves, v, i, j) {
    const tidy = x => +x.toFixed(3), without = (list, v, i) => list.filter(m => m.v !== v || about(words, m) !== i), put = (list, v, i, j) => [...without(list, v, i), {v, c: words[i].code, t: tidy(words[i].t), i, to: tidy(parts.find(p => p.id === v).notes[j][0])}];
    let next = without(moves, v, i), now = spread(words, parts, next); if (now[v][i] !== j) { next = put(next, v, i, j); now = spread(words, parts, next); }
    const want = spread(words, parts, moves); for (const p of parts) { const at = want[p.id], old = at[i]; at[i] = p.id === v ? j : now[p.id][i]; if (p.id !== v && at[i] >= 0 && crosses(at, i)) at[i] = old; }
    for (let k = 0; k < 9; k++) {
      const off = parts.flatMap(p => want[p.id].flatMap((j, i) => j >= 0 && now[p.id][i] !== j ? [[p.id, i, j]] : [])); if (!off.length) break;
      for (const [v, i, j] of off) next = put(next, v, i, j); now = spread(words, parts, next);
    }
    return next;
  }
  const read = kept => Array.isArray(kept) && kept.every(m => m && typeof m.v === 'string' && ['c', 't', 'i', 'to'].every(k => Number.isFinite(m[k]))) ? kept.map(({v, c, t, i, to}) => ({v, c, t, i, to})) : null;
  return {under, spread, step, change, read};
})();
if (typeof module !== 'undefined') module.exports = Placing;
