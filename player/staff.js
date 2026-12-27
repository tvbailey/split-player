// One part written as music, on the page itself, so a fixed note shows at once (design-notes-view-2026-12-25.md). The rules are
// score.py's, step for step, and tests/test_staff.py holds the two together: change them there first. Time here is in twelfths
// of a beat, so every place a note can start is a whole number. What comes out is ABC, which abcjs draws.
'use strict';
const Staff = (() => {
  const NEVER = 60, SWING_NEEDS = 0.06, BREATH = 0.3, SIGMA = 0.11, BEAT = 12;
  const SLOTS = {
    straight: [[0, 0], [6, 0.35], [3, 1.3], [9, 1], [4, 1.7], [8, 1.7]],
    swing: [[0, 0], [8, 0.35], [4, 1], [6, 1.8], [3, 2.6], [9, 2.6]],
    compound: [[0, 0], [4, 0.3], [8, 0.3], [2, 1.6], [6, 1.4], [10, 1.4]],
  };
  const mod = (a, n) => ((a % n) + n) % n, triple = x => x % 3 !== 0, beatOf = x => Math.floor(x / BEAT), sum = l => l.reduce((a, b) => a + b, 0);
  const round = x => { const f = Math.floor(x), d = x - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 ? f + 1 : f; };      // halves to the even number, as Python does
  const least = l => l.reduce((b, x, i) => x < l[b] ? i : b, 0), median = l => { const s = [...l].sort((a, b) => a - b), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; };

  // ---- rhythm
  function toBeats(t, beats) {
    let lo = 0, hi = beats.length; while (lo < hi) { const m = (lo + hi) >> 1; if (beats[m] <= t) lo = m + 1; else hi = m; }
    const i = Math.max(0, Math.min(beats.length - 2, lo - 1)); return i + (t - beats[i]) / (beats[i + 1] - beats[i]);
  }
  const heard = (p, off) => p === 8 ? off : p === 4 ? off / 2 : p / BEAT;
  function fits(s, feel, late, off) {
    return sum(s.map(x => Math.min(6, ...SLOTS[feel].map(([p, w]) => (mod(x - late - heard(p, off) + 0.5, 1) - 0.5) ** 2 / (2 * SIGMA ** 2) + w)))) + s.length * 0.5 * (late / 0.15) ** 2;
  }
  // how the song is sung: straight or swung, where the off-beat falls, and how far behind the beat each part sits
  function manner(parts, beats, feel) {
    const lates = Array.from({length: 15}, (_, i) => -0.12 + i * 0.02), S = parts.map(p => p.map(n => toBeats(n[0], beats)));
    let tries = [['straight', 0.5], ...Array.from({length: 8}, (_, i) => ['swing', 0.57 + i * 0.02])], best = null;
    if (feel) tries = feel === 'compound' ? [['compound', 2 / 3]] : tries.filter(t => t[0] === feel);
    for (const [f, off] of tries) {
      let total = 0; const late = S.map(s => { if (!s.length) return 0; const v = lates.map(l => fits(s, f, l, off) + (f === 'swing' ? SWING_NEEDS * s.length : 0)), k = least(v); total += v[k]; return lates[k]; });
      if (!best || total < best.total) best = {total, feel: f, off, late};
    }
    return best;
  }
  function step(q, p, feel) {
    const f = mod(q, BEAT), g = mod(p, BEAT);
    if (p <= q || (beatOf(q) === beatOf(p) && f && g && triple(f) !== triple(g))) return NEVER;
    if (p - q < 3) return 2;
    return feel !== 'compound' && f === 4 ? (p - q === 4 ? -1.4 : 1) : 0;
  }
  // the likeliest written start for every note, chosen for the whole line at once
  function path(s, feel, off) {
    const cand = s.map(x => { const k = Math.floor(x); return [k - 1, k, k + 1].flatMap(b => SLOTS[feel].map(([p, w]) => [b * BEAT + p, ((x - b - heard(p, off)) / SIGMA) ** 2 / 2 + w])).sort((a, b) => a[1] - b[1]).slice(0, 7); });
    let cost = cand[0].map(c => c[1]); const back = [];
    for (let i = 1; i < cand.length; i++) {
      const arg = [], now = cand[i].map(([p, c]) => { const v = cand[i - 1].map(([q], j) => cost[j] + step(q, p, feel)), j = least(v); arg.push(j); return v[j] + c; });
      cost = now; back.push(arg);
    }
    let j = least(cost); const out = [j]; for (const arg of back.reverse()) out.push(j = arg[j]);
    return out.reverse().map((j, i) => cand[i][j][0]);
  }
  function ending(p, e, nxt, feel) {
    if (nxt !== null && nxt / BEAT - e < Math.max(BREATH, 0.22 * (nxt - p) / BEAT)) return nxt;
    let end;
    if (feel === 'compound') end = Math.max(round(e * 3 + 0.15) * 4, p + (p % 4 ? 2 : 4));
    else {
      const by = feel === 'straight' && !triple(p) ? 6 : 4;
      end = Math.max(round(e / (by / BEAT) + 0.15) * by, p + (triple(p) || (by === 4 && mod(p, BEAT) === 0) ? 4 : 3));
      const near = [p, nxt].filter(x => x !== null && beatOf(x) === beatOf(end) && mod(x, BEAT));
      if (mod(end, BEAT) && near.some(x => triple(x) !== triple(end))) { const g = near.some(triple) ? 2 : 3; end = Math.max(round(end / BEAT / (g / BEAT)) * g, p + g); }
    }
    return nxt === null ? end : Math.min(end, nxt);
  }
  // [[start, end, pitch, which note], ...]
  function quantize(notes, beats, how) {
    if (!notes.length) return [];
    const at = path(notes.map(n => toBeats(n[0], beats) - how.late), how.feel, how.off), out = [];
    at.forEach((p, i) => { if (out.length && p <= out.at(-1)[0]) return; const nxt = at.slice(i + 1).find(q => q > p) ?? null; out.push([p, ending(p, toBeats(notes[i][1], beats) - how.late, nxt, how.feel), notes[i][2], i]); });
    return out;
  }

  // ---- spelling
  const FIFTHS = {0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1}, STEP = {A: 9, B: 11, C: 0, D: 2, E: 4, F: 5, G: 7};
  const fifths = (tonic, minor) => FIFTHS[mod(tonic + (minor ? 3 : 0), 12)];
  const signature = fif => Object.fromEntries(Object.keys(STEP).map(s => [s, (fif > 0 ? 'FCGDAEB'.slice(0, fif) : 'BEADGCF'.slice(0, -fif)).includes(s) ? Math.sign(fif) : 0]));
  function spell(p, fif) {
    const sig = signature(fif); let best = null;
    for (const s in STEP) for (const al of [-1, 0, 1]) if (mod(STEP[s] + al - p, 12) === 0) { const c = al === sig[s] ? 0 : al && al > 0 !== fif >= 0 ? 1.5 : al ? 1.2 : 1; if (!best || c < best[0]) best = [c, s, al]; }
    const [, s, al] = best; return [s, al, Math.floor((p - al - STEP[s]) / 12) - 1];
  }

  // ---- written values: how long, and whether in a triplet
  const VALUES = [[72, 0], [48, 0], [36, 0], [24, 0], [18, 0], [12, 0], [9, 0], [6, 0], [3, 0], [8, 1], [4, 1], [2, 1]];
  function paper(q, feel) {
    if (feel === 'compound') return q.map(([a, b, ...r]) => [a * 1.5, b * 1.5, ...r]);
    if (feel !== 'swing') return q;
    const full = new Set(q.filter(n => mod(n[0], BEAT) === 4).map(n => beatOf(n[0]))), plain = x => full.has(beatOf(x)) || ![4, 8].includes(mod(x, BEAT)) ? x : beatOf(x) * BEAT + 6;
    const out = q.map(([a, b, ...r]) => [plain(a), Math.max(plain(b), plain(a) + 2), ...r]);
    for (let i = 1; i < out.length; i++) out[i - 1][1] = Math.min(out[i - 1][1], out[i][0]);
    return out.filter(x => x[1] > x[0]);
  }
  function pieces(a, b, bar, beat) {
    const out = [];
    while (a < b) {
      const into = a % beat; let lim = Math.min(b - a, bar - a % bar);
      if (into) { if (!(beat === 12 && into === 6 && lim === 12 && a % bar + 12 <= bar)) lim = Math.min(lim, beat - into); }
      else if (lim > beat && (triple(lim) || beat !== 12)) lim = Math.floor(lim / beat) * beat;
      const trip = triple(a) || triple(lim) ? 1 : 0; let ok = VALUES.filter(v => v[0] <= lim && v[1] === trip && (beat === 12 || v[0] !== 24));
      if (beat !== 12 && !into && lim >= beat) ok = ok.filter(v => v[0] % beat === 0);
      const v = ok[0] || [lim, trip]; out.push([a, v]); a += v[0];
    }
    return out;
  }
  // each bar's notes and rests: {len, trip, pitch or null, note: which, on: tied to the next}
  function fill(q, bar, count, beat) {
    const bars = Array.from({length: count}, () => []), seq = []; let t = 0;
    for (const [a, b, p, i] of q) { if (a > t) seq.push([t, a, null, -1]); seq.push([a, b, p, i]); t = b; }
    if (t < count * bar) seq.push([t, count * bar, null, -1]);
    for (const [a, b, p, i] of seq) { const ps = pieces(a, b, bar, beat); ps.forEach(([s, v], k) => bars[Math.floor(s / bar)].push({len: v[0], trip: v[1], pitch: p, note: i, on: p !== null && k < ps.length - 1})); }
    return bars;
  }
  function tuplets(row) {
    const out = new Map(); let start = null, total = 0;
    row.forEach((v, i) => { if (!v.trip) return; if (start === null) { start = i; total = 0; } total += v.len; if (!triple(total)) { out.set(start, i - start + 1); start = null; } });
    if (start !== null) out.set(start, row.length - start);
    return out;
  }
  const clef = q => { const m = q.length ? median(q.map(n => n[2])) : 67; return m < 54 ? 'bass' : m < 62 ? 'treble-8' : 'treble'; };

  // ---- the text
  const gcd = (a, b) => b ? gcd(b, a % b) : a;
  function long(x) { let n = x * 2, d = 12; const g = gcd(n, d); n /= g; d /= g; return n === d ? '' : d === 1 ? String(n) : (n > 1 ? n : '') + '/' + d; }
  function pitch(p, fif, used, up) {
    const [s, al, o_] = spell(p, fif), o = o_ + up, k = s + o; let mark = '';
    if ((used[k] ?? signature(fif)[s]) !== al) { mark = {1: '^', [-1]: '_', 0: '='}[al]; used[k] = al; }
    return mark + (o <= 4 ? s + ','.repeat(4 - o) : s.toLowerCase() + "'".repeat(o - 5));
  }
  const silent = bar => bar.every(v => v.pitch === null);
  // one bar as text, where in it each note stands: [place, which note], and the same for its rests too: [place, how far into the bar, which note or -1]; up: 1 under a clef with an 8 below it, where ABC
  // writes a note an octave above where it sounds
  function write1(bar, fif, beat, up) {
    if (silent(bar)) return ['z' + long(sum(bar.map(v => v.len))), [], [[0, 0, -1]]];
    const used = {}, tup = tuplets(bar), spots = [], all = []; let text = '', t = 0;
    bar.forEach((v, j) => {
      if (t % beat === 0 && text) text += ' ';
      if (tup.has(j)) text += `(3:2:${tup.get(j)}`;
      if (v.pitch !== null) spots.push([text.length, v.note]); all.push([text.length, t, v.pitch === null ? -1 : v.note]);
      text += (v.pitch === null ? 'z' : pitch(v.pitch, fif, used, up)) + long(v.trip ? v.len * 1.5 : v.len) + (v.on ? '-' : ''); t += v.len;
    });
    return [text, spots, all];
  }

  // when a beat, or a place between two, comes in the song; past either end at the usual pace
  function moment(x, beats) {
    const last = beats.length - 1, gap = median(beats.slice(1).map((b, i) => b - beats[i]));
    return x < 0 ? beats[0] + x * gap : x >= last ? beats[last] + (x - last) * gap : beats[Math.floor(x)] + (x % 1) * (beats[Math.floor(x) + 1] - beats[Math.floor(x)]);
  }
  // a part in bars. how: from manner(), late for this part; pickup: the beat the bar lines start on; semis: the key change
  function part(notes, beats, {per, pickup, how, key, semis = 0}) {
    const q = quantize(notes, beats, how); if (!q.length) return null;
    const beat = how.feel === 'compound' ? 18 : 12, zero = pickup + Math.floor((q[0][0] / BEAT - pickup) / per) * per, z = zero * BEAT, bar = per * beat;
    const p = paper(q.map(([a, b, m, i]) => [a - z, b - z, m + semis, i]), how.feel), bars = fill(p, bar, Math.ceil(Math.max(...p.map(n => n[1])) / bar), beat);
    return {bars, fif: fifths(key.tonic + semis, key.minor), key: [mod(key.tonic + semis, 12), !!key.minor], clef: clef(p), beat, meter: how.feel === 'compound' ? per * 3 + '/8' : per + '/4', swing: how.feel === 'swing', first: (zero - pickup) / per, at: bars.map((_, k) => moment(zero + k * per, beats))};
  }
  // one bar of a part: {text, all: as in write1, quiet}
  const bar = (w, k) => { const [text, , all] = write1(w.bars[k], w.fif, w.beat, w.clef === 'treble-8' ? 1 : 0); return {text, all, quiet: silent(w.bars[k])}; };
  const named = w => { const [s, al] = spell(w.key[0] + 60, w.fif); return s + {0: '', 1: '#', [-1]: 'b'}[al] + (w.key[1] ? 'm' : ''); };
  // bars gathered for the page: silent ones in a run are one long rest; {bars: [first, how many], text, spots, wide: about how much room it needs}
  function items(w) {
    const out = [];
    w.bars.forEach((bar, k) => {
      const quiet = silent(bar), last = out.at(-1); if (quiet && last?.quiet) { last.bars[1]++; last.text = `Z${last.bars[1]}`; return; }
      const [text, spots] = write1(bar, w.fif, w.beat, w.clef === 'treble-8' ? 1 : 0); out.push({bars: [k, 1], quiet, text, spots, wide: quiet ? 2.5 : Math.max(3, bar.length + 0.6 * (text.match(/[\^_=]/g) || []).length)});
    });
    return out;
  }
  // items to a line, no more than fit in room; a new section starts a new line once someone sings in it. part(k): the section of bar k
  function lines(all, room, part = () => 0) {
    const out = []; let used = 0, here = null;
    for (const x of all) {
      const s = x.quiet ? here : part(x.bars[0]); if (!out.length || used + x.wide > room || (here !== null && s !== here)) { out.push([]); used = 0; }
      out.at(-1).push(x); used += x.wide; if (s !== null) here = s;
    }
    return out;
  }
  // the text to draw, and where each note stands in it: [place, which note]. name(k): what to write over a line that starts with bar k
  function abc(w, rows, name) {
    const spots = [];
    let text = `X:1\nM:${w.meter}\nL:1/8\n${w.swing ? 'Q:"Swing"\n' : ''}K:${named(w)} clef=${w.clef}\n`;
    rows.forEach((row, r) => {
      const over = name(row[0].bars[0]).replace(/["\n]/g, ''); if (over) text += `"^${over}"`;
      row.forEach((x, i) => { if (i) text += ' | '; for (const [at, n] of x.spots) spots.push([text.length + at, n]); text += x.text; });
      text += r === rows.length - 1 ? ' |]\n' : ' |\n';
    });
    return {text, spots};
  }
  return {toBeats, moment, manner, quantize, spell, fifths, part, bar, named, items, lines, abc};
})();
if (typeof module !== 'undefined') module.exports = Staff;
