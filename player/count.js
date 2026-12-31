// The count at half or twice the speed found, for a song whose click runs at the wrong one. The beats themselves are changed, so the bars, the beats to
// the next chord and the sheet music all follow. The beats as found are never touched. No browser parts, so the tests run it in Node.
'use strict';
const Count = (() => {
  const SPEEDS = [0.5, 1, 2], mod = (a, n) => ((a % n) + n) % n, FOUND = {speed: 1, later: false};
  const read = v => v && SPEEDS.includes(v.speed) && typeof v.later === 'boolean' ? {speed: v.speed, later: v.later} : undefined;

  // the beats at his speed, and how many come before the first bar line. At half, two bars become one, so beat 1 can be on either's; later: the second's
  function at(beats, per, pickup, his) {
    const {speed, later} = his || FOUND; if (speed === 1 || beats.length < 3) return {beats, pickup};
    if (speed === 2) return {beats: beats.flatMap((b, i) => i ? [(beats[i - 1] + b) / 2, b] : [b]), pickup: pickup * 2};
    const one = mod(pickup + (later ? per : 0), 2 * per), first = one % 2;
    return {beats: beats.filter((_, k) => k % 2 === first), pickup: (one - first) / 2};
  }
  // which of the two it is at half: where more chords, and above all sections, start
  function later(beats, per, pickup, chords, sections) {
    let odd = 0; const lines = beats.map((t, k) => [t, (k - pickup) / per]).filter(x => Number.isInteger(x[1]));
    const near = (beats[beats.length - 1] - beats[0]) / (beats.length - 1) / 2;
    for (const [times, worth] of [[chords, 1], [sections, 4]]) for (const t of times) { const l = lines.find(x => Math.abs(x[0] - t) < near); if (l) odd += mod(l[1], 2) ? worth : -worth; }
    return odd > 0;
  }

  // [when, is it beat 1] for every click from the second it starts at
  const ticks = ({beats, pickup}, per, from) => beats.map((t, k) => [t, mod(k - pickup, per) === 0]).filter(x => x[0] >= from - 0.001);
  // one tick: a short tone that dies away
  function tick(f, ms, amp, rate) {
    return Float32Array.from({length: Math.round(rate * ms / 1000)}, (_, i) => { const s = i / rate; return amp * Math.exp(-s / (ms / 5000)) * Math.min(1, s / 0.0008) * (Math.sin(2 * Math.PI * f * s) + 0.35 * Math.sin(2 * Math.PI * f * 2.01 * s)); });
  }
  // the whole click track, n samples long, its loudest moment at peak: the same two tones and balance as beats.py's click_track
  function sound(list, n, rate, peak) {
    const one = tick(1760, 45, 1, rate), beat = tick(1175, 40, 0.6, rate), g = peak / one.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9), y = new Float32Array(n);
    for (const [t, first] of list) { const x = first ? one : beat, i = Math.round(t * rate); for (let k = 0; k < x.length && i + k < n; k++) if (i + k >= 0) y[i + k] += x[k] * g; }
    return y;
  }
  // beats a minute, by the middle beat
  function pace(beats) { if (beats.length < 3) return 0; const d = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b); return Math.round(60 / d[d.length >> 1]); }
  return {FOUND, read, at, later, ticks, tick, sound, pace};
})();
if (typeof module !== 'undefined') module.exports = Count;
