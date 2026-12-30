// One guitar or two: a song whose guitar was split into two tracks can show them as one, on one fader. The two tracks stay as they are, each with its
// own fader and levels out of sight, so going back brings them back. And the two can trade names, for a song where the lead is on the wrong one.
// No browser parts, so the tests run it in Node.
'use strict';
const Guitars = (() => {
  const PAIR = ['lead_guitar', 'rhythm_guitar'], ROW = 'guitars', NAME = 'Guitars', flag = v => typeof v === 'boolean';
  const read = v => v && flag(v.one) && flag(v.swapped) ? {one: v.one, swapped: v.swapped} : undefined;
  // song: whether the song comes as one guitar; his: what he chose on it, if anything
  function setup(tracks, song, his) {
    const both = PAIR.every(k => tracks.some(t => t.id === k));
    return {both, one: both && (his ? his.one : !!song), swapped: both && !!his?.swapped};
  }
  // the one row, beside the two it stands for
  function rows(tracks) {
    if (!setup(tracks).both) return tracks;
    const i = tracks.findIndex(t => PAIR.includes(t.id));
    return [...tracks.slice(0, i), {id: ROW, name: NAME, sub: '', c: tracks.find(t => t.id === PAIR[1]).c, def: 80}, ...tracks.slice(i)];
  }
  const row = (id, set) => set.one && PAIR.includes(id) ? ROW : id;                       // the row a track follows
  const gone = (id, set) => set.one ? PAIR.includes(id) : id === ROW;                     // a row not in use
  const other = id => PAIR.includes(id) ? PAIR[1 - PAIR.indexOf(id)] : id;
  const name = (id, tracks, set) => tracks.find(t => t.id === (set.swapped ? other(id) : id)).name;
  // the tracks to save one by one, each with the ids of the sounds in it
  const files = (tracks, set) => (set.one ? rows(tracks) : tracks).filter(t => !gone(t.id, set)).map(t => ({id: t.id, name: t.name, sub: t.sub, ids: t.id === ROW ? PAIR : [t.id]}));
  function sum(sounds) {
    if (sounds.length < 2) return sounds[0];
    const out = new Float32Array(Math.max(...sounds.map(s => s.length))); for (const s of sounds) for (let i = 0; i < s.length; i++) out[i] += s[i]; return out;
  }
  return {PAIR, ROW, read, setup, rows, row, gone, name, files, sum};
})();
if (typeof module !== 'undefined') module.exports = Guitars;
