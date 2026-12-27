// Adding a song: what the picked file says about itself, and what the laptop says about a request. Sending it is in drive.js, the laptop's side in add_song.py.
'use strict';
const Add = (() => {
  const KINDS = {mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg'}, MOST = 200e6, MIN = 60e3;
  const ending = name => (/\.([a-z0-9]+)$/i.exec(name || '') || ['', ''])[1].toLowerCase(), kind = name => KINDS[ending(name)];
  // the reason a file cannot be used, or nothing
  const wrong = f => !kind(f.name) ? 'That is not a kind of recording this can use. MP3, M4A, WAV and FLAC files work.' : !f.size ? 'That file is empty.' : f.size > MOST ? 'That file is too big (over 200 MB).' : '';

  // title and artist from an MP3's own labels (ID3, versions 2.2 to 2.4), else the file's name as the title
  function labels(buffer, name) {
    const b = new Uint8Array(buffer), out = {title: '', artist: ''}, text = (a, z) => String.fromCharCode(...b.slice(a, z));
    const seven = i => b[i] << 21 | b[i + 1] << 14 | b[i + 2] << 7 | b[i + 3], eight = (i, n) => { let x = 0; for (let k = 0; k < n; k++) x = x * 256 + b[i + k]; return x; };
    const v = b[3]; if (b.length > 10 && text(0, 3) === 'ID3' && v >= 2 && v <= 4) {
      const two = v === 2, head = two ? 6 : 10, end = Math.min(b.length, 10 + seven(6)); let i = 10;
      if (!two && b[5] & 64) i += v === 4 ? seven(10) : eight(10, 4) + 4;                                         // an extra header nobody needs
      while (i + head < end && b[i]) {
        const id = text(i, i + (two ? 3 : 4)), n = two ? eight(i + 3, 3) : v === 4 ? seven(i + 4) : eight(i + 4, 4), a = i + head, z = a + n; if (n < 1 || z > end) break;
        const which = {TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist'}[id];
        if (which && !out[which]) out[which] = new TextDecoder(['windows-1252', b[a + 1] === 254 ? 'utf-16be' : 'utf-16le', 'utf-16be', 'utf-8'][b[a]] || 'utf-8').decode(b.slice(a + 1, z)).split('\0').map(s => s.trim()).filter(Boolean).join(', ');
        i = z;
      }
    }
    out.title ||= (name || '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').trim();
    return out;
  }

  // the title he already has or has asked for, if this is the same one
  const plain = s => (s || '').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const twin = (title, songs, asked) => { const t = plain(title), hit = t && [...songs, ...asked].find(s => plain(s.title) === t); return hit ? hit.title : ''; };
  const number = (d = new Date(), luck = Math.random) => { const two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}-` + Array.from({length: 4}, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(luck() * 36)]).join(''); };

  // what a request's card says, and what he can do with it. The laptop's word counts only for the try it was about
  const said = r => r.state && r.state.try === r.try ? r.state : null, busy = (r, now) => { const s = said(r); return !!s && s.step === 'working' && now - s.at < 45 * MIN; };
  function line(r, all, now) {
    const s = said(r), quiet = 'Check that it is on, plugged in, online, and its lid is open.';
    if (s && s.step === 'failed') return {text: 'It did not work. ' + s.why, bad: true, again: true, drop: true};
    if (busy(r, now)) return {text: `Step ${s.n} of ${s.of}: ${s.what}`, drop: false};
    if (s && s.step === 'working') return {text: 'The laptop stopped partway. It goes on by itself once it is back. ' + quiet, drop: true};
    if (all.some(o => o.id !== r.id && busy(o, now))) return {text: 'Waiting behind another song', drop: true};
    if (s && s.step === 'waiting') return {text: 'Waiting: ' + s.why, drop: true};
    return {text: now - r.at > 5 * MIN ? 'The laptop has not answered yet. ' + quiet : 'Waiting for the laptop', drop: true};
  }

  // the bytes, sent the one way a browser can tell how far it has got; the address itself is the permission, so a long send outlives the sign-in
  const put = (url, body, type, say) => new Promise((yes, no) => {
    const x = new XMLHttpRequest(); x.open('PUT', url); x.setRequestHeader('Content-Type', type);
    x.upload.onprogress = e => { if (e.lengthComputable) say(e.loaded / e.total); };
    x.onload = () => x.status === 200 || x.status === 201 ? yes() : no(new Error(`Google Drive said no (${x.status}).`)); x.onerror = () => no(new TypeError('The connection was lost.')); x.send(body);
  });
  return {ending, kind, wrong, labels, twin, number, line, put};
})();
if (typeof module !== 'undefined') module.exports = Add;
