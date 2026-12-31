// The full-quality mix: the song's tracks in stereo, fetched one at a time and added up at the faders, so a phone never holds them all.
// His moves (fixes.js) take sound from one track to another. Here nothing is moved: each track is followed through the moves, which gives how
// loud it is from moment to moment, wherever its sound ends up. The result is the same as moving it all first. No browser parts, so the tests run it in Node.
'use strict';
const FullMix = (() => {
  const {SPARE, FADE} = typeof module !== 'undefined' ? require('./fixes.js') : Fixes;
  const PEAK = 0.98, APART = 0.9;                              // as loud as a mix may be; as loud as tracks saved one by one may be, a little less since a move can add up
  const there = (f, t) => Math.max(0, Math.min(1, f.start > 0 ? (t - f.start) / FADE + 0.5 : 1)) * Math.max(0, Math.min(1, (f.end - t) / FADE + 0.5));

  // how track id is heard over n samples: [first, past the last, how loud] stretches. A stretch where a move fades gives a function of time instead of a number
  function heard(id, ids, moves, gain, rate, n) {
    const known = new Set([...ids, ...SPARE]), can = new Set([id]), list = [];
    for (const f of moves) if (known.has(f.to) && f.from.some(k => k !== f.to && can.has(k))) { can.add(f.to); list.push(f); }
    if (![...can].some(k => gain(k))) return [[0, n, 0]];
    const loud = t => {
      const has = new Map([[id, 1]]);
      for (const f of list) { const w = there(f, t); if (w) for (const k of f.from) if (k !== f.to && has.get(k)) { const v = has.get(k) * w; has.set(k, has.get(k) - v); has.set(f.to, (has.get(f.to) || 0) + v); } }
      let sum = 0; for (const [k, v] of has) sum += v * gain(k); return sum;
    };
    const fades = list.flatMap(f => [...(f.start > 0 ? [f.start] : []), f.end]).map(t => [Math.floor((t - FADE / 2) * rate) - 1, Math.ceil((t + FADE / 2) * rate) + 1]);
    const cuts = [...new Set([0, n, ...fades.flat().map(i => Math.max(0, Math.min(n, i)))])].sort((a, b) => a - b);
    return cuts.slice(1).map((b, i) => { const a = cuts[i], mid = (a + b) / 2; return [a, b, fades.some(([x, y]) => mid > x && mid < y) ? loud : loud(mid / rate)]; });
  }
  // the files a mix needs: not those of tracks that are off
  const wanted = (files, ids, moves, gain) => files.filter(f => heard(f.id, ids, moves, gain, 1000, 1e9).some(s => s[2] !== 0));

  // files: from the list the laptop made (full.py). get(file): its bytes. decode(bytes, file): a list of channels. room(n): two empty channels to add up in. say(which, of how many, bytes in all)
  async function mix({files, ids, moves, gain, rate, get, decode, room, say}) {
    const need = wanted(files, ids, moves, gain), total = need.reduce((s, f) => s + f.size, 0); let out = null, n = 0;
    for (const [i, f] of need.entries()) {
      if (say) say(i + 1, need.length, total);
      const x = await decode(await get(f), f); if (!out) { n = x[0].length; out = room(n); } else if (x[0].length !== n) throw new Error('The song\u2019s full-quality tracks are not the same length.');
      for (const [a, b, loud] of heard(f.id, ids, moves, gain, rate, n)) for (const c of [0, 1]) {
        const from = x[c % x.length], to = out[c], g = loud * f.level;
        if (typeof loud === 'function') for (let k = a; k < b; k++) to[k] += from[k] * loud(k / rate) * f.level; else if (g) for (let k = a; k < b; k++) to[k] += from[k] * g;
      }
    }
    return out;
  }
  function fit(chans) {
    let top = 0; for (const d of chans) for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > top) top = a; }
    if (top > 1e-4) for (const d of chans) for (let i = 0, g = PEAK / top; i < d.length; i++) d[i] *= g;
  }
  // what tracks saved one by one are all turned by, so they keep the balance of the song. groups: the ids that go into one file together, whose peaks may meet
  const together = (files, groups = []) => Math.min(...files.map(f => [f]).concat(groups.map(g => files.filter(f => g.includes(f.id)))).map(l => APART / (l.reduce((s, f) => s + f.peak * f.level, 0) || APART)));
  // what went wrong, for him: a browser with no room left says so in several ways
  const why = e => ['RangeError', 'EncodingError', 'NotSupportedError'].includes(e.name) ? 'this device ran out of memory for a song this long. Close other apps and try again, or save it on the laptop.' : e.message;
  return {wanted, mix, fit, together, why};
})();
if (typeof module !== 'undefined') module.exports = FullMix;
