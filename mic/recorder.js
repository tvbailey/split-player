// Two ears on one clock: what the microphone hears and what the page is playing, in pieces with their place on the sound clock.
registerProcessor('two-ears', class extends AudioWorkletProcessor {
  constructor() { super(); this.n = 0; this.on = true; this.fresh(); this.port.onmessage = () => { this.send(); this.on = false; this.port.postMessage({done: true}); }; }
  fresh() { this.mic = new Float32Array(4096); this.song = new Float32Array(4096); this.dry = 0; }
  send() { if (!this.n) return; const p = {at: this.at, mic: this.mic.slice(0, this.n), song: this.song.slice(0, this.n), dry: this.dry}; this.port.postMessage(p, [p.mic.buffer, p.song.buffer]); this.n = 0; this.fresh(); }
  mix(input, to) { const c = input.length; if (!c) return false; for (let i = 0; i < input[0].length; i++) { let v = 0; for (let k = 0; k < c; k++) v += input[k][i]; to[this.n + i] = v / c; } return true; }
  process(inputs) {
    if (!this.on) return false;
    if (this.n && this.at + this.n !== currentFrame) this.send();      // the clock jumped: a piece is missing
    if (!this.n) this.at = currentFrame;
    if (!this.mix(inputs[0], this.mic)) this.dry++;
    this.mix(inputs[1], this.song); this.n += 128; if (this.n === 4096) this.send();
    return true;
  }
});
