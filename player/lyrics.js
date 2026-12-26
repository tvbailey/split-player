// Placing pasted lyrics on the mixer page. words.json (made by words.py) says when each word was heard and a short code for
// it, never the word; the pasted words are given the same codes and lined up with it, in order. Lines a person has tapped
// into place (pins: [{line, t}]) are kept, and the lines between them are placed around them.
'use strict';
const Lyrics = (() => {
  const MOST = 20000;                                  // characters in one song
  const PART = /^[(*]*((repeat|final|last|first|second|third)\s+)?(intro|verse|(pre|post)?[-\s]?chorus|bridge|hook|refrain|interlude|instrumental(\s+break)?|(\w+\s+)?solo|break|breakdown|tag|coda|outro|ending)(\s+(\d+|one|two|three|four|five))?[\s:–-]*(\(?(x\s?\d+|\d+\s?x|repeat|twice)\)?)?[\s:)*]*$/i;
  const SUNG = /verse|chorus|bridge|hook|refrain/i;
  const CHORD = /^[A-G](#|b|♯|♭)?(maj|min|dim|aug|sus|add|m|M|\+|°|ø|\(|\)|\d|[#b](?=\d))*(\/[A-G](#|b|♯|♭)?)?$/;

  // the short code for a word, or null when it has no letters; words.py must give the same
  function mark(word) {
    const w = word.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/ing$/, 'in');
    if (!w) return null;
    let h = 2166136261;
    for (let i = 0; i < w.length; i++) h = Math.imul(h ^ w.charCodeAt(i), 16777619) >>> 0;
    return ((h ^ h >>> 12 ^ h >>> 24) >>> 0) % 4096;
  }

  // a pasted block to its lines: {kind: 'sung' | 'heading' | 'space', text, words: codes}. Lines of chords, and chords in
  // brackets among the words, are left out.
  function lines(text) {
    const out = [];
    for (let s of text.split(/\r\n|\r|\n/)) {
      s = s.replace(/\[([^\]]*)\]/g, (all, c) => CHORD.test(c.trim()) ? '' : all).trim();
      const bits = s.split(/\s+/).filter(Boolean);
      if (bits.some(b => CHORD.test(b)) && bits.every(b => CHORD.test(b) || /^([|/:.\-–()]+|\(?x\d+\)?|N\.?C\.?)$/i.test(b))) continue;
      const label = /^([^:]+):\s*(.+)$/.exec(s);          // "Intro: G D Em"
      if (label && PART.test(label[1]) && label[2].split(/[\s|]+/).filter(Boolean).every(b => CHORD.test(b))) s = label[1];
      const boxed = /^\[(.*)\]:?$/.exec(s), words = s.split(/[\s–—]+/).map(mark).filter(w => w !== null);
      if (boxed || PART.test(s)) out.push({kind: 'heading', text: (boxed ? boxed[1] : s).replace(/^[*\s]+|[:*\s]+$/g, '').replace(/^\((.*)\)$/, '$1'), words: []});
      else if (words.length) out.push({kind: 'sung', text: s, words});
      else if (out.length && out.at(-1).kind !== 'space') out.push({kind: 'space', text: '', words: []});
    }
    while (out.length && out.at(-1).kind === 'space') out.pop();
    return out;
  }

  // Line up two lists of codes in order. For each of a: {j: its place in b, or -1; same: whether the codes agree}.
  // Agreeing words that run on together count for more, so a line lands on its own words and not on a stray one.
  // When two places are as good, the earlier one is taken.
  function align(a, b) {
    const n = a.length, m = b.length, W = m + 1, D = new Float32Array((n + 1) * W), M = new Float32Array((n + 1) * W).fill(-1e9);
    const from = new Uint8Array((n + 1) * W);          // 0 agree, 1 stand in, 2 not heard, 3 not pasted
    for (let j = 1; j <= m; j++) { D[j] = -j; from[j] = 3; }
    for (let i = 1; i <= n; i++) {
      D[i * W] = -i; from[i * W] = 2;
      for (let j = 1; j <= m; j++) {
        const at = i * W + j, d = at - W - 1;
        if (a[i - 1] === b[j - 1]) M[at] = 3 + Math.max(D[d], M[d] + 1);
        let best = M[at], how = 0;
        if (D[d] - 1 > best) { best = D[d] - 1; how = 1; }
        if (D[at - W] - 1 > best) { best = D[at - W] - 1; how = 2; }
        if (D[at - 1] - 1 >= best) { best = D[at - 1] - 1; how = 3; }
        D[at] = best; from[at] = how;
      }
    }
    const out = Array.from({length: n}, () => ({j: -1, same: false}));
    for (let i = n, j = m, run = false; i > 0 || j > 0;) {
      const at = i * W + j, how = run ? 0 : from[at];
      if (how === 0) { out[i - 1] = {j: j - 1, same: true}; run = M[at - W - 1] + 1 > D[at - W - 1]; i--; j--; }
      else if (how === 1) { out[i - 1] = {j: j - 1, same: false}; i--; j--; }
      else if (how === 2) i--;
      else j--;
    }
    return out;
  }

  // the lines from one tap (or the start) to the next: set t, last (when its last word was heard) and sure where they were heard
  function hearPart(part, heard, lo, hi) {
    const got = align(part.flatMap(l => l.words), heard.map(h => h[1]));
    let k = 0, floor = lo;
    for (const l of part) {
      const w = got.slice(k, k += l.words.length);
      let hits = w.map((x, i) => x.same ? i : -1).filter(i => i >= 0);
      const time = i => heard[w[i].j][0];
      while (hits.length > 1 && time(hits[1]) - time(hits[0]) > 4 + hits[1] - hits[0]) hits = hits.slice(1);   // a stray early word
      if (!hits.length || hits.length * 3 < w.length) continue;
      let i = hits[0], t = time(i);
      while (i > 0 && w[i - 1].j >= 0 && t - heard[w[i - 1].j][0] < 1.5) t = time(--i);      // misheard words still have a time
      l.t = Math.min(hi, Math.max(floor, t - 0.3 * i));
      l.last = Math.min(hi, Math.max(l.t, time(hits.at(-1)) + 0.5));
      l.sure = true; floor = l.last - 0.5 > l.t ? l.last - 0.5 : l.t;
    }
  }

  // where each line starts: [{t: seconds or null, sure}], one for each of lines
  // sings: when each note of the lead vocal starts, for lines nobody heard
  function place(all, heard, pins, end, sings = []) {
    const sung = all.map((l, i) => ({...l, i, t: null, last: null, sure: false})).filter(l => l.kind === 'sung');
    const fixed = pins.filter(p => sung.some(l => l.i === p.line)).sort((a, b) => a.line - b.line).filter((p, k, a) => !k || p.t >= a[k - 1].t);
    const edges = [{line: -1, t: 0}, ...fixed, {line: Infinity, t: end}];
    for (let k = 0; k + 1 < edges.length; k++) {
      const [a, b] = [edges[k], edges[k + 1]], part = sung.filter(l => l.i >= a.line && l.i < b.line);
      if (!part.length) continue;
      hearPart(part, heard.filter(h => h[0] >= (k ? a.t - 0.3 : 0) && h[0] < (b.line === Infinity ? Infinity : b.t - 0.3)), a.t, b.t);
      if (k) { part[0].t = a.t; part[0].sure = true; if (!(part[0].last >= a.t)) part[0].last = null; }
    }
    // lines nobody heard go between their neighbors: shared out over the notes sung there; without notes, at a singing pace when there was something to hear, else evenly
    for (let i = 0; i < sung.length; i++) {
      if (sung[i].t !== null) continue;
      let j = i; while (j < sung.length && sung[j].t === null) j++;
      const run = sung.slice(i, j), prev = sung[i - 1], next = sung[j], count = l => l.words.length;
      let words = run.reduce((s, l) => s + count(l), 0), t = null, pace = 0.5;
      if (!heard.length) {
        if (prev && next) { words += count(prev); pace = (next.t - prev.t) / words; t = prev.t + pace * count(prev); }
      } else if (prev) { t = prev.last ?? prev.t + 0.5 * count(prev); if (next) { t = Math.min(t, next.t); pace = Math.min(pace, (next.t - t) / words); } }
      else if (next) { pace = Math.min(pace, next.t / words); t = next.t - pace * words; }
      const notes = heard.length && (prev || next) ? sings.filter(s => s > (prev ? prev.last ?? prev.t + 0.5 * count(prev) : 0) - 0.1 && s < (next ? next.t : end) - 0.3) : [];
      while (notes.length > run.length + 1 && notes.slice(0, 3).some((s, k) => notes[k + 1] - s > 4)) notes.shift();   // a stray note or two before a long break
      if (notes.length >= run.length) {
        const of = run.reduce((s, l) => s + count(l), 0); let done = 0;
        for (const l of run) { l.t = notes[Math.floor(done / of * notes.length)]; done += count(l); }
      } else if (t !== null) for (const l of run) { l.t = Math.min(end, t); t += pace * count(l); }
      i = j;
    }
    let low = 0;
    for (const l of sung) if (l.t !== null) low = l.t = Math.max(low, l.t);
    const out = all.map(() => ({t: null, sure: false}));
    for (const l of sung) out[l.i] = {t: l.t === null ? null : +l.t.toFixed(2), sure: l.sure};
    return out;
  }

  // A collection's own line times (find_lyrics.py), one for each row of the text or null, may be of another recording. When they
  // keep step with the lines that were heard here, they are lent, as taps, to the lines nobody heard, going by the heard lines
  // on each side. Heard lines count as misplaced only when the ones around them agree with each other and not with them (a
  // repeated line taken for another); a longer break here than there moves every line after it, and those stay. placed: what place gave with no taps.
  function lend(text, placed, times) {
    const rows = text.split('\n'), sung = [];
    if (!Array.isArray(times) || times.length !== rows.length || !times.every(t => t === null || Number.isFinite(t))) return [];
    rows.forEach((r, i) => { if (lines(r).some(l => l.kind === 'sung')) sung.push(times[i]); });
    const both = lines(text).map((l, line) => ({kind: l.kind, line})).filter(l => l.kind === 'sung').map((l, k) => ({line: l.line, ...placed[l.line], theirs: sung[k]})).filter(l => l.theirs !== null);
    const gap = l => l.t - l.theirs, apart = both.filter(l => l.sure).map(gap).sort((a, b) => a - b), off = apart[apart.length >> 1];
    if (apart.length < 5 || apart.filter(d => Math.abs(d - off) <= 1).length < 0.8 * apart.length) return [];
    const runs = [];                                          // heard lines, in stretches that keep the same distance from the other recording
    for (const l of both.filter(l => l.sure)) { const run = runs[runs.length - 1]; if (run && Math.abs(gap(l) - gap(run[run.length - 1])) <= 3) run.push(l); else runs.push([l]); }
    const agree = (a, b) => Math.abs(gap(a) - gap(b)) <= 1.5;
    const lost = new Set(runs.filter((run, i) => { const a = runs[i - 1], b = runs[i + 1]; return a && b && agree(a[a.length - 1], b[0]) && run.length < a.length + b.length; }).flat());
    const firm = both.map(l => l.sure && !lost.has(l));
    return both.flatMap((l, i) => {
      if (firm[i]) return [];
      const a = both[firm.lastIndexOf(true, i)], b = both[firm.indexOf(true, i)]; if (a && b && !agree(a, b)) return [];
      const t = l.theirs + (a && b ? (gap(a) + gap(b)) / 2 : gap(a || b));
      return t >= 0 ? [{line: l.line, t: +t.toFixed(2)}] : [];
    });
  }

  // what was found for this song (found.json), leaving out anything that cannot be shown
  function finds(kept) {
    const all = kept && Array.isArray(kept.found) ? kept.found : [];
    return all.filter(f => f && typeof f.text === 'string' && f.text.length <= MOST && lines(f.text).some(l => l.kind === 'sung'))
      .map(f => ({from: String(f.from), text: f.text, times: Array.isArray(f.times) ? f.times : null, fit: Number.isFinite(f.fit) ? f.fit : null}));
  }

  // a line tapped into place at t; earlier taps it contradicts go
  const pin = (pins, line, t) => [...pins.filter(p => p.line < line ? p.t < t : p.line > line && p.t > t), {line, t: +t.toFixed(2)}].sort((a, b) => a.line - b.line);

  // the taps, after the words were edited: each follows its line, and goes when that line is gone
  function repin(was, pins, now) {
    const name = (all, i) => all[i].text + '\n' + all.slice(0, i).filter(l => l.text === all[i].text).length;
    const old = lines(was), next = lines(now), where = new Map(next.map((l, i) => [name(next, i), i]));
    const sung = all => all.map((l, i) => l.kind === 'sung' ? i : -1).filter(i => i >= 0), a = sung(old), b = sung(next);
    let out = [];
    for (const p of pins) {
      if (!old[p.line]) continue;
      // a line reworded in place: as many lines as before, so the one in the same position
      const to = where.get(name(old, p.line)) ?? (a.length === b.length ? b[a.indexOf(p.line)] : undefined);
      if (to !== undefined) out = pin(out, to, p.t);
    }
    return out;
  }

  // whether a sung part is only named, as in a second "[Chorus]" with no words under it
  function short(all) {
    const rest = all.filter(l => l.kind !== 'space');
    return rest.some((l, i) => l.kind === 'heading' && SUNG.test(l.text) && (!rest[i + 1] || rest[i + 1].kind === 'heading' || /^repeat/i.test(l.text)));
  }

  // the line being sung at t, or -1
  function at(placed, t) {
    let k = -1;
    placed.forEach((p, i) => { if (p.t !== null && p.t <= t + 0.05) k = i; });
    return k;
  }

  // lyrics read back from storage: {text, pins}, null for none, undefined when they cannot be read
  function read(kept) {
    if (kept === null) return null;
    const ok = kept && typeof kept.text === 'string' && kept.text.length <= MOST && Array.isArray(kept.pins)
      && kept.pins.every(p => p && Number.isInteger(p.line) && p.line >= 0 && Number.isFinite(p.t) && p.t >= 0);
    return ok ? {text: kept.text, pins: kept.pins.map(({line, t}) => ({line, t}))} : undefined;
  }
  return {MOST, mark, lines, place, lend, finds, pin, repin, short, at, read};
})();
if (typeof module !== 'undefined') module.exports = Lyrics;
