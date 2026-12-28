// Keeps the key when the song is slowed down, or moves it to another key at any speed.
//
// The page plays every track slower on one clock, which keeps them together but drops the
// pitch. This sits after the mix and puts the pitch back: it reads the slowed sound faster
// than it arrives (by 1/rate), and whenever it is about to catch up it steps back a little,
// to the spot nearby whose waveform matches best, and crossfades. It puts off a step that
// would replay a drum hit, as far as its small reserve allows.
//
// A new key is the same reading at another pace: s = 2^(half steps / 12) / rate. When that is
// slower than the sound arrives (a lower key near full speed) it falls behind instead, and steps
// forward the same way, putting off a step that would skip a drum hit.
//
// KeyKeeper is plain code with no browser parts, so the tests can run it in Node.
class KeyKeeper {
  constructor(sampleRate, channels = 2) {
    const ms = m => Math.round(sampleRate * m / 1000);
    this.fs = sampleRate; this.ch = channels;
    this.N = 1; while (this.N < sampleRate) this.N *= 2;      // about a second of sound
    this.mask = this.N - 1;
    this.buf = Array.from({length: channels}, () => new Float32Array(this.N));
    this.mono = new Float32Array(this.N);
    this.fade = ms(12); this.reach = ms(13); this.step = ms(80); this.rest = ms(35);
    this.hop = 64;                                            // loudness is noted every 64 samples
    this.sieve = [-5.85, -4.42, -0.91, 8.17].map(db => ({q: 10 ** (db / 20), z: Array.from({length: channels}, () => [0, 0])}));     // together one steep, flat low-pass
    this.env = new Float32Array(this.N / this.hop); this.acc = 0;
    this.hits = new Uint8Array(this.N / this.hop); this.usual = 0;
    this.setRate(1);
    this.reset();
  }
  setRate(rate, semis = 0) {
    const ms = m => Math.round(this.fs * m / 1000);
    this.s = 2 ** (Math.min(6, Math.max(-6, semis)) / 12) / Math.min(1, Math.max(0.4, rate));
    // a higher key pushes the highest sounds past what can be played, where they would fold back as a whistle: take them off as they arrive
    const top = 0.84 / this.s; this.sift = semis > 0 && top < 1;
    if (this.sift) for (const f of this.sieve) {
      const g = Math.tan(Math.PI * top / 2);
      f.a = 1 / (1 + g * (g + 1 / f.q)); f.b = g * f.a; f.c = g * f.b;
    }
    this.back = Math.max(Math.round(Math.abs(this.s - 1) * this.step), this.reach + ms(7));        // how far a step goes, either way, and never less than 7 ms: nearer than that, the sound best matches itself, and it would step on the spot
    this.low = Math.ceil(this.fade * this.s) + 2 * this.hop;             // the least it may trail by
    // room to wait until a drum hit is out of reach of the step
    this.spare = Math.round((this.back + this.reach + this.fade * this.s) * Math.abs(this.s - 1) / this.s) + 4 * this.hop;
    this.high = this.low + this.back + this.spare + (this.s < 1 ? this.reach : 0);
  }
  // the sound arriving from now on was played at another speed (a loop that speeds up): what arrived before is still read at the old pace
  change(rate, semis) { this.was = this.s; this.turn = this.w; this.setRate(rate, semis); }
  // the middle of how far the output trails the input, in samples
  get delay() { return Math.round((this.low + this.high) / 2); }
  reset() {
    this.sieve.forEach(f => f.z.forEach(z => z.fill(0))); this.buf.forEach(b => b.fill(0)); this.mono.fill(0); this.env.fill(0); this.hits.fill(0); this.acc = this.usual = 0;
    this.w = this.N * 4; this.r = this.w - (this.s < 1 ? this.low : this.high); this.r2 = 0; this.xf = 0; this.since = 0; this.turn = 0;
  }
  // a drum hit is a sudden jump in loudness that also stands out from the last tenth of a second
  note() {
    const E = this.env, M = E.length - 1, k = this.w / this.hop - 1, now = this.acc / this.hop;
    const before = (E[(k - 1) & M] + E[(k - 2) & M] + E[(k - 3) & M] + E[(k - 4) & M]) / 4;
    this.hits[k & M] = now > 4 * before + 1e-5 && now > 3 * this.usual ? 1 : 0;
    E[k & M] = now; this.acc = 0; this.usual += (now - this.usual) * this.hop / (0.1 * this.fs);
  }
  hit(from, to) {
    for (let k = Math.floor(from / this.hop); k <= Math.floor(to / this.hop); k++) if (this.hits[k & (this.hits.length - 1)]) return true;
    return false;
  }
  // is it time to step? Back when it has nearly caught up, forward when it has fallen far behind; until then, only clear of a hit
  due() {
    const gap = this.w - this.r, far = this.back + this.reach, len = this.fade * this.s;
    if (this.s < 1) return gap >= this.high || (gap >= this.low + far && this.since > this.rest && !this.hit(this.r - this.hop, this.r + far + len));
    return gap <= this.low + 4 || (gap < this.high - this.back && this.since > this.rest && !this.hit(this.r - far, this.r + len));
  }
  match() {                                                   // the best place to step to
    const m = this.mono, K = this.mask, r0 = Math.floor(this.r), len = Math.ceil(this.fade * this.s);
    const score = (c, inc) => {
      let xy = 0, yy = 1e-9;
      for (let i = 0; i < len; i += inc) { const y = m[(c + i) & K]; xy += m[(r0 + i) & K] * y; yy += y * y; }
      return xy / Math.sqrt(yy);
    };
    const mid = r0 + (this.s < 1 ? this.back : -this.back);
    let best = mid, top = -Infinity;
    for (let c = mid - this.reach; c <= mid + this.reach; c += 4) { const v = score(c, 4); if (v > top) { top = v; best = c; } }
    const near = best; top = -Infinity;
    for (let c = near - 4; c <= near + 4; c++) { const v = score(c, 1); if (v > top) { top = v; best = c; } }
    return best + (this.r - r0);
  }
  at(b, p) { const i = Math.floor(p), f = p - i, K = this.mask;  // four-point curve between samples
    const a = b[(i - 1) & K], c = b[i & K], d = b[(i + 1) & K], e = b[(i + 2) & K];
    return c + f * (0.5 * (d - a) + f * (a - 2.5 * c + 2 * d - 0.5 * e + f * (1.5 * (c - d) + 0.5 * (e - a))));
  }
  low_pass(x, c) {
    for (const f of this.sieve) {                 // what it remembers is the sound itself, not its own settings, so moving it mid-song does not click
      const z = f.z[c], d = x - z[1], band = f.a * z[0] + f.b * d, low = z[1] + f.b * z[0] + f.c * d;
      z[0] = 2 * band - z[0]; z[1] = 2 * low - z[1]; x = low;
    }
    return x;
  }
  process(input, output, n) {
    const {buf, mono, mask: K, ch, hop} = this;
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let c = 0; c < ch; c++) { let x = input[c] ? input[c][i] : (input[0] ? input[0][i] : 0); if (this.sift) x = this.low_pass(x, c); buf[c][this.w & K] = x; v += x; }
      mono[this.w & K] = v; this.acc += v * v; this.w++;
      if (this.w % hop === 0) this.note();
      // decide on a step
      if (!this.xf && this.s !== 1 && this.due()) { this.r2 = this.r; this.r = this.match(); this.xf = this.fade; this.since = 0; }
      const g = this.xf ? 0.5 + 0.5 * Math.cos(Math.PI * this.xf / this.fade) : 1;
      for (let c = 0; c < ch; c++) {
        if (!output[c]) continue;
        let y = g * this.at(buf[c], this.r);
        if (this.xf) y += (1 - g) * this.at(buf[c], this.r2);
        output[c][i] = y;
      }
      this.r += this.r < this.turn ? this.was : this.s; this.since++;
      if (this.xf) { this.r2 += this.r2 < this.turn ? this.was : this.s; this.xf--; }
    }
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('key-keeper', class extends AudioWorkletProcessor {
    constructor(options) {
      super(); this.k = new KeyKeeper(sampleRate, 2);
      const how = options && options.processorOptions; if (how && how.rate) { this.k.setRate(how.rate, how.semis); this.k.reset(); }      // for a mix being saved
      const told = () => this.port.postMessage({delay: this.k.delay / sampleRate});
      // at: do it when the clock gets there, so the change meets the sound that was sped up
      this.port.onmessage = e => { if (e.data.at) { this.next = e.data; return; } this.next = null; if (e.data.rate) this.k.setRate(e.data.rate, e.data.semis); if (e.data.reset) this.k.reset(); told(); };
      this.turn = () => { this.k.change(this.next.rate, this.next.semis); this.next = null; told(); };
    }
    process(inputs, outputs) { if (this.next && currentTime >= this.next.at) this.turn(); this.k.process(inputs[0], outputs[0], outputs[0][0].length); return true; }
  });
}
if (typeof module !== 'undefined') module.exports = {KeyKeeper};
