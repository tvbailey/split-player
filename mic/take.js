// Lining up a recording of him with the song. The sound leaves the phone late (most of all over Bluetooth) and comes back in through the microphone
// later still, by an amount no browser reports rightly. But a microphone near a speaker overhears the song itself, so what was played and what was
// heard are laid over each other, and the shift where they agree is how late he is. No browser parts, so the tests run it in Node.
'use strict';
const Take = (() => {
  const LONG = 8, MOST = 0.8, ENOUGH = 1.6;      // seconds compared; the latest it looks, seconds; how far the best shift must stand above every other to be believed

  // a Fourier transform in place, both parts, a power of two long
  function turn(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = -2 * Math.PI / len, c = new Float64Array(half), s = new Float64Array(half); for (let k = 0; k < half; k++) { c[k] = Math.cos(step * k); s[k] = Math.sin(step * k); }
      for (let i = 0; i < n; i += len) for (let k = 0, a = i, b = i + half; k < half; k++, a++, b++) { const x = re[b] * c[k] - im[b] * s[k], y = re[b] * s[k] + im[b] * c[k]; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; }
    }
  }
  // where the stretch with the most of the song begins
  function loudest(x, long) {
    if (x.length <= long) return 0;
    const hop = Math.max(1, long >> 3); let sum = 0, best = -1, at = 0; const e = [];
    for (let i = 0; i + hop <= x.length; i += hop) { let v = 0; for (let k = i; k < i + hop; k += 4) v += x[k] * x[k]; e.push(v); }
    for (let i = 0; i < e.length; i++) { sum += e[i]; if (i >= 8) sum -= e[i - 8]; if (i >= 7 && sum > best * 1.000001) { best = sum; at = (i - 7) * hop; } }
    return at;
  }
  // how many seconds late the song is in what the microphone heard, and how sure that is. Every pitch counts alike, so his voice, however loud, is only a few of them
  function late(played, heard, rate) {
    const none = {late: 0, sure: 0}, all = Math.min(played.length, heard.length); if (all < rate / 2) return none;
    const long = Math.min(all, Math.round(LONG * rate)), from = loudest(played.subarray(0, all), long), most = Math.round(MOST * rate);
    let n = 1; while (n < long + most) n <<= 1;
    const a = new Float64Array(n), b = new Float64Array(n); a.set(heard.subarray(from, from + long)); b.set(played.subarray(from, from + long));
    if (!a.some(v => Math.abs(v) > 1e-6) || !b.some(v => Math.abs(v) > 1e-6)) return none;
    turn(a, b);      // both real sounds in one go: they are pulled apart below
    const re = new Float64Array(n), im = new Float64Array(n), low = Math.ceil(200 * n / rate), high = Math.min(n / 2 - 1, Math.floor(7000 * n / rate));
    for (let k = low; k <= high; k++) {
      const m = n - k, xr = (a[k] + a[m]) / 2, xi = (b[k] - b[m]) / 2, yr = (b[k] + b[m]) / 2, yi = (a[m] - a[k]) / 2;      // x: heard, y: played
      const r = xr * yr + xi * yi, i = xi * yr - xr * yi, size = Math.hypot(r, i); if (size < 1e-12) continue;
      re[k] = r / size; im[k] = -i / size;      // turned over, so the same transform brings it back
    }
    turn(re, im);
    let at = 0; for (let k = 1; k < most; k++) if (re[k] > re[at]) at = k;
    let next = 0; const clear = 0.02 * rate; for (let k = 0; k < most; k++) if (Math.abs(k - at) > clear && re[k] > next) next = re[k];
    return re[at] > 0 && next > 0 ? {late: at / rate, sure: re[at] / next} : none;
  }
  // how many decibels quieter the song in a recording gets when it is worked out, pitch by pitch, how it reached the microphone, and that is taken off:
  // learned on the first half and tried on the second. mic: already lined up with the song, and nothing in it but the song
  function ghost(played, mic, rate) {
    const n = 8192, hop = n / 4, all = Math.min(played.length, mic.length), count = Math.floor((all - n) / hop) + 1; if (count < 8) return 0;
    const win = Float64Array.from({length: n}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)), half = count >> 1, low = Math.ceil(150 * n / rate), high = Math.min(n / 2 - 1, Math.floor(10000 * n / rate));
    const up = new Float64Array(n), side = new Float64Array(n), size = new Float64Array(n); let was = 0, left = 0;
    for (let f = 0; f < count; f++) {
      const a = new Float64Array(n), b = new Float64Array(n); for (let i = 0; i < n; i++) { a[i] = mic[f * hop + i] * win[i]; b[i] = played[f * hop + i] * win[i]; }
      turn(a, b);
      for (let k = low; k <= high; k++) {
        const m = n - k, xr = (a[k] + a[m]) / 2, xi = (b[k] - b[m]) / 2, yr = (b[k] + b[m]) / 2, yi = (a[m] - a[k]) / 2;      // x: heard, y: played
        if (f < half) { up[k] += xr * yr + xi * yi; side[k] += xi * yr - xr * yi; size[k] += yr * yr + yi * yi; continue; }
        const hr = size[k] ? up[k] / size[k] : 0, hi = size[k] ? side[k] / size[k] : 0, er = xr - hr * yr + hi * yi, ei = xi - hr * yi - hi * yr; was += xr * xr + xi * xi; left += er * er + ei * ei;
      }
    }
    return was > 1e-9 && left > 0 ? 10 * Math.log10(was / left) : 0;
  }
  // the recording moved earlier by so many seconds (or later, below nought), as long as before
  function moved(x, by, rate) { const y = new Float32Array(x.length), d = Math.round(by * rate); if (d >= 0) y.set(x.subarray(Math.min(d, x.length))); else y.set(x.subarray(0, Math.max(0, x.length + d)), Math.min(-d, x.length)); return y; }
  // the pieces as they came, each with its place on the sound clock, made into one; a missing piece stays silent and is counted
  function joined(pieces) {
    if (!pieces.length) return {mic: new Float32Array(0), song: new Float32Array(0), at: 0, holes: 0, lost: 0};
    const at = pieces[0].at, end = pieces[pieces.length - 1], n = end.at + end.mic.length - at, mic = new Float32Array(n), song = new Float32Array(n); let holes = 0, lost = 0, due = at;
    for (const p of pieces) { if (p.at > due) { holes++; lost += p.at - due; } mic.set(p.mic, p.at - at); song.set(p.song, p.at - at); due = p.at + p.mic.length; }
    return {mic, song, at, holes, lost};
  }
  return {ENOUGH, late, ghost, moved, joined};
})();
if (typeof module !== 'undefined') module.exports = Take;
