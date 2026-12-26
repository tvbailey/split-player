// Export: what a saved mix holds, in words, and every track as a file of its own, together in one zip. No browser parts, so the tests run it in Node.
'use strict';
const Export = (() => {
  const plain = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  // the page's order, by number, so they sort the same everywhere and two parts of one name stay apart
  const names = tracks => tracks.map((t, i) => `${String(i + 1).padStart(2, '0')} ${plain(t.name) || 'Track'}${/_clean$/.test(t.id || '') ? ` (${plain(t.sub)})` : ''}.wav`);
  const list = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' and ' + l.at(-1);
  // on, off: the names of the parts; key: in the page's words, empty as recorded
  function says({on, off, rate, key}) {
    if (!on.length) return 'Every part is off, so there is no mix to save.';
    const what = !off.length ? 'The whole song with every part on.' : on.length < off.length ? `Only ${list(on)}.` : `The whole song without ${list(off)}.`;
    const how = [rate < 1 ? `speed ${Math.round(rate * 100)}%` : '', key ? `key ${key}` : ''].filter(Boolean).join(', ');
    return what + (how ? ` ${how[0].toUpperCase()}${how.slice(1)}.` : '');
  }
  // the same for a file's name, so a backing track is not called what the whole song is
  const tag = ({on, off}) => !off.length ? '' : on.length < 3 && on.length < off.length ? 'only ' + list(on) : off.length < 3 ? 'no ' + list(off) : 'some parts off';
  const size = (tracks, seconds, rate) => Math.max(1, Math.round(tracks * seconds * rate * 2 / 1e6)) + ' MB';

  const TABLE = Uint32Array.from({length: 256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  function crc(b) { let c = -1; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }

  // a zip with nothing squeezed (sound hardly shrinks). Each file goes into a Blob at once, which the browser can put on disk, so a long song's tracks are never all in memory together.
  function zip(when) {
    const parts = [], index = []; let at = 0;
    const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, day = when.getFullYear() - 1980 << 9 | when.getMonth() + 1 << 5 | when.getDate();
    const put = (list, total) => { const v = new DataView(new ArrayBuffer(total)); let i = 0; for (const [n, x] of list) { n === 4 ? v.setUint32(i, x, true) : v.setUint16(i, x, true); i += n; } return new Uint8Array(v.buffer); };
    return {
      add(name, data) {
        const b = new Uint8Array(data), n = new TextEncoder().encode(name), sum = crc(b);
        const same = [[2, 20], [2, 0x800], [2, 0], [2, time], [2, day], [4, sum], [4, b.length], [4, b.length], [2, n.length], [2, 0]];      // 0x800: the name is UTF-8
        parts.push(put([[4, 0x04034b50], ...same], 30), n, new Blob([b]));
        index.push(put([[4, 0x02014b50], [2, 20], ...same, [2, 0], [2, 0], [2, 0], [4, 0], [4, at]], 46), n);
        at += 30 + n.length + b.length;
      },
      done() {
        const long = index.reduce((s, x) => s + x.length, 0), many = index.length / 2;
        return [...parts, ...index, put([[4, 0x06054b50], [2, 0], [2, 0], [2, many], [2, many], [4, long], [4, at], [2, 0]], 22)];
      },
    };
  }
  return {plain, names, says, tag, size, crc, zip};
})();
if (typeof module !== 'undefined') module.exports = Export;
