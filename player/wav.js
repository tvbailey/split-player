// A sound as a file any player opens: WAV, 16 bits. chans is one Float32Array per channel, all the same length.
// Turned down as a whole when its loudest moment would not fit, or with asIs left as loud as it is, for tracks that belong together.
'use strict';
function wavFile(chans, rate, asIs) {
  const n = chans[0].length, c = chans.length, bytes = n * c * 2, v = new DataView(new ArrayBuffer(44 + bytes));
  const text = (at, s) => [...s].forEach((x, i) => v.setUint8(at + i, x.charCodeAt(0)));
  let top = 0; for (const d of chans) for (let i = 0; i < n; i++) { const a = Math.abs(d[i]); if (a > top) top = a; }
  const g = (top > 0.98 && !asIs ? 0.98 / top : 1) * 32767;
  text(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, bytes, true);
  for (let i = 0, at = 44; i < n; i++) for (const d of chans) { v.setInt16(at, Math.max(-32768, Math.min(32767, Math.round(d[i] * g))), true); at += 2; }
  return v.buffer;
}
// a name a phone or a car can show: letters, numbers and plain punctuation only
wavFile.named = (title, ...more) => [title, ...more].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) + '.wav';
if (typeof module !== 'undefined') module.exports = wavFile;
