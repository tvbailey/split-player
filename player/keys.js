// Chord names in another key, or with a capo: the same chords, named so many half steps higher or lower.
'use strict';
const KeyChange = (() => {
  const LETTERS = 'CDEFGAB', PLAIN = [0, 2, 4, 5, 7, 9, 11];
  const TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];      // half steps above a note -> letters above it (3 and 4 are both a third)
  const wrap = n => ((n % 12) + 12) % 12;
  const pitch = name => wrap(PLAIN[LETTERS.indexOf(name[0])] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0));

  // a note named by its distance from another: C to 10 half steps up is Bb, not A#
  function spell(p, from) {
    const k = (LETTERS.indexOf(from[0]) + STEPS[wrap(p - pitch(from))]) % 7, off = wrap(p - PLAIN[k] + 6) - 6;
    const name = LETTERS[k] + (off === 1 ? '#' : off === -1 ? 'b' : '');
    return Math.abs(off) > 1 || /E#|B#|Cb|Fb/.test(name) ? TONICS[p] : name;
  }
  const parts = name => /^([A-G][#b]?)(.*?)(?:\/([A-G][#b]?))?$/.exec(name);

  // the major key (0 is C) whose own chords cover the most of the song, leaning to the chord it starts and ends on; a minor song gives its relative major, which is spelled the same
  function home(chords, end) {
    const FITS = {0: ['M', 1.3], 2: ['m', 1], 4: ['m', 1], 5: ['M', 1], 7: ['M', 1.1], 9: ['m', 1.1]};
    const named = chords.map(c => parts(c[1])).filter(Boolean), ends = named.length ? [named[0], named.at(-1)] : [];
    let best = 0, top = -Infinity;
    for (let key = 0; key < 12; key++) {
      let sum = 0;
      for (const p of ends) if (pitch(p[1]) === key && !/^m(?!aj)/.test(p[2])) sum += 0.1 * end;
      chords.forEach(([t, name], i) => {
        const p = parts(name); if (!p) return;
        const fit = FITS[wrap(pitch(p[1]) - key)], kind = /^(m(?!aj)|dim|°)/.test(p[2]) ? 'm' : 'M';
        sum += Math.max(0, (chords[i + 1] ? chords[i + 1][0] : end) - t) * (fit ? (fit[0] === kind ? fit[1] : 0) : -0.5);
      });
      if (sum > top + 1e-9) { top = sum; best = key; }
    }
    return best;
  }
  // the name of a chord moved by so many half steps, in a song whose home key was `key`
  function shift(name, by, key) {
    const p = parts(name);
    if (!by || !p) return name;
    const root = spell(wrap(pitch(p[1]) + by), TONICS[wrap(key + by)]);
    return root + p[2] + (p[3] ? '/' + spell(wrap(pitch(p[3]) + by), root) : '');
  }
  const said = n => n ? `${n > 0 ? 'Up' : 'Down'} ${Math.abs(n)}` : 'As recorded';

  return {MOST: 6, home, shift, said};
})();
if (typeof module !== 'undefined') module.exports = KeyChange;
