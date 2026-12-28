// The sheet to print (design-printed-harmony-2026-12-27.md): which bars of the song it shows, and the page itself.
// staff.js writes each bar and placing.js puts the words under the notes; abcjs draws them. One stretch of bars that run on is a block, drawn as one piece of music.
'use strict';
const Printing = (() => {
  const Staff_ = typeof Staff !== 'undefined' ? Staff : require('./staff.js'), Placing_ = typeof Placing !== 'undefined' ? Placing : require('./placing.js'), FOUR = 4;

  // ---- which bars
  // the bars these parts sing in; one silent bar between them stays, and a stretch that is only one short note is left out
  function stretches(parts, half, each) {
    const all = [...new Set(parts.flatMap(p => [...p.bars.keys()]))].sort((a, b) => a - b), out = [];
    for (const b of all) { const last = out.at(-1); if (last && b - last.at(-1) <= 2) { while (last.at(-1) < b) last.push(last.at(-1) + 1); } else out.push([b]); }
    return each ? out : out.filter(run => {
      const notes = parts.flatMap(p => [...new Set(run.flatMap(b => (p.bars.get(b)?.all || []).map(x => x[2]).filter(i => i >= 0)))].map(i => p.notes[i]));
      return notes.length > 1 || notes.some(n => n[1] - n[0] > half);
    });
  }
  const clean = s => String(s).replace(/["\n\r]/g, '');
  const safe = s => s.replace(/[|*_~%\\]/g, '').trim().replace(/-/g, '\u2011').replace(/"/g, '\u201d').replace(/'/g, '\u2019').replace(/\s+/g, '~');      // what would mean something else in a line of words
  const count = (n, what) => `${what} ${n} bar${n === 1 ? '' : 's'}`;

  // the pages: [{name, singers: [{id, name, at: the note each word is under}], says: the words as they are written, blocks: [{gap: what to say before it, cue: the words sung just before, abc,
  // rows: [{section, bar, at, bars, notes: for each singer the notes drawn in it, a held one more than once}]}]}]
  // o: {how: 'together' or 'each', parts: [{id, name, notes, late}], sung: the manner of singing, words, moves: his, for placing.js, chords: [[time, name]] or null, beats, per, pickup, key, semis, sections, number: time -> bar number}
  function pages(o) {
    const {beats, per, pickup, words = [], sections = []} = o, given = o.parts.filter(p => p.notes.length); if (!given.length || beats.length < 3) return [];
    const how = o.sung || Staff_.manner(given.map(p => p.notes), beats), places = Placing_.spread(words, given, o.moves);
    const written = given.map((p, i) => Staff_.part(p.notes, beats, {per, pickup, how: {...how, late: p.late ?? how.late[i] ?? 0}, key: o.key, semis: o.semis}));
    // all together, a part over a low lead is written under the lead's clef, or the higher voice would look the lower; not one so high that it would leave the lines
    const mid = p => { const s = p.notes.map(n => n[2]).sort((a, b) => a - b); return s[s.length >> 1] + o.semis; }, low = o.how !== 'each' && written.some(w => w?.clef === 'treble-8');
    const parts = given.map((p, i) => {
      const w = written[i] && {...written[i], clef: low && written[i].clef === 'treble' && mid(p) < 72 ? 'treble-8' : written[i].clef}, bars = new Map();
      if (w) w.bars.forEach((_, k) => { const b = Staff_.bar(w, k); if (!b.quiet) bars.set(w.first + k, b); });
      return {...p, w, bars, at: places[p.id], words: Placing_.under(places[p.id], words, p.notes)};
    }).filter(p => p.w);
    if (!parts.length) return [];
    const lead = parts.find(p => p.id === 'melody'), harmonies = parts.filter(p => p !== lead), at = b => Staff_.moment(pickup + b * per, beats), half = (at(1) - at(0)) / 2;
    const section = b => sections.findLast(s => s[0] <= at(b) + 0.3)?.[2] || '';
    const w0 = parts[0].w, chordsIn = new Map();
    for (const [t, name] of o.chords || []) { const x = Staff_.toBeats(t, beats) - pickup, b = Math.floor((x + 0.5) / per); if (!chordsIn.has(b)) chordsIn.set(b, []); chordsIn.get(b).push([Math.max(0, x - b * per) * w0.beat, /[A-G]/.test(name) ? clean(name) : '']); }
    const sounding = b => { let best = null; for (const [k, l] of chordsIn) if (k < b && (best === null || k > best)) best = k; return best === null ? null : chordsIn.get(best).at(-1)[1]; };
    // a bar of the top line with its chords over it; opens: the first of its line, which always says the chord
    function chorded({text, all}, b, opens) {
      const over = [...(chordsIn.get(b) || [])]; if (opens && o.chords && !over.some(c => c[0] < 1)) { const n = sounding(b); if (n) over.unshift([0, n]); }
      const put = new Map(); for (const [x, name] of over) { if (!name) continue; const spot = all.reduce((a, e) => Math.abs(e[1] - x) < Math.abs(a[1] - x) ? e : a)[0]; put.set(spot, [...(put.get(spot) || []), name]); }
      return [...put].sort((a, b) => b[0] - a[0]).reduce((s, [i, names]) => `${s.slice(0, i)}"${names.join('  ')}"${s.slice(i)}`, text);
    }
    function sheet(name, show, who, room, each) {
      const runs = stretches(who, half, each), blocks = []; let prev = -1, was = null, notesDone = show.map(() => new Set());
      const silent = {text: 'z' + per * w0.beat / 6, all: [[0, 0, -1]], quiet: true}, of = (p, b) => p.bars.get(b) || silent;
      runs.forEach((run, r) => {
        const skipped = run[0] - Math.max(0, prev + 1), other = lead && !each && [...lead.bars.keys()].some(b => b > prev && b < run[0]);
        const gap = skipped < 1 ? '' : each ? count(skipped, 'Rest') : count(skipped, other ? clean(lead.name) + ' alone,' : 'No singing,');
        const first = Math.min(...who.flatMap(p => { const b = run.find(b => p.bars.has(b)), i = b === undefined ? -1 : p.bars.get(b).all.find(x => x[2] >= 0)[2]; return i < 0 ? [] : [p.notes[i][0]]; }));
        const cue = gap && each && lead && who[0] !== lead ? words.filter(x => x.t < first - 0.05 && x.t > first - 8).slice(-FOUR).map(x => x.text).join(' ') : ''; prev = run.at(-1);
        // the words under each bar, a held note's only at its start. ~ is a note without one: abcjs would use a * up on a rest
        const lines = show.map((p, v) => new Map(run.map(b => [b, of(p, b).all.filter(x => x[2] >= 0).map(([, , i]) => { const fresh = !notesDone[v].has(i); notesDone[v].add(i); return (fresh && safe(p.words[i])) || '~'; })])));
        const wide = b => Math.max(4, ...show.map((p, v) => Math.max(of(p, b).all.length + 0.6 * (of(p, b).text.match(/[\^_=]/g) || []).length, lines[v].get(b).reduce((s, x) => s + 0.4 + x.length * 0.4, 0))));
        const rows = []; let used = 0;
        for (const b of run) { const w = wide(b); if (!rows.length || rows.at(-1).length === FOUR || used + w > room || section(b) !== section(rows.at(-1)[0])) { rows.push([]); used = 0; } rows.at(-1).push(b); used += w; }
        // a bar left over at the start or the end goes with the line beside it
        const joins = (a, b) => a && b && a.length + b.length <= FOUR + 1 && [...a, ...b].reduce((s, x) => s + wide(x), 0) <= room * 1.15;
        if (rows.length > 1 && rows.at(-1).length === 1 && joins(rows.at(-2), rows.at(-1))) rows.push([...rows.splice(-2, 1)[0], ...rows.pop()]);
        if (rows.length > 1 && rows[0].length === 1 && section(rows[0][0]) === section(rows[1][0]) && joins(rows[0], rows[1])) rows.unshift([...rows.shift(), ...rows.shift()]);
        const body = rows.flatMap((row, i) => show.flatMap((p, v) => {
          const end = r === runs.length - 1 && i === rows.length - 1 ? ' |]' : ' |', text = row.map((b, k) => v ? of(p, b).text : chorded(of(p, b), b, !k)).join(' | ').replace(i === rows.length - 1 ? /-\s*$/ : /$^/, ''), under_ = row.map(b => lines[v].get(b).join(' '));
          return [`[V:${v + 1}] ${text}${end}`, ...(under_.some(l => /[^~ ]/.test(l)) ? [`w: ${under_.join(' | ')} |`] : [])];
        }));
        const head = ['X:1', `M:${blocks.length ? 'none' : w0.meter}`, 'L:1/8', ...(show.length > 1 ? [`%%score [${show.map((_, i) => i + 1).join(' ')}]`] : []),
          ...show.map((p, i) => `V:${i + 1} clef=${p.w.clef}${show.length > 1 ? ` name="${clean(p.name)}"` : ''}`), `K:${Staff_.named(w0)}`];
        blocks.push({gap, cue, abc: [...head, ...body].join('\n') + '\n', rows: rows.map(row => { const s = section(row[0]), t = at(row[0]), x = {section: s === was ? '' : s, bar: o.number(at(Math.max(0, row[0])) + 0.1) + Math.min(0, row[0]), at: Math.max(0, t), bars: row, notes: show.map(p => row.flatMap(b => of(p, b).all.map(e => e[2]).filter(i => i >= 0)))}; was = s; return x; })});
      });
      return {name, singers: show.map(({id, name, at}) => ({id, name, at})), says: words.map(w => safe(w.text).replace(/~/g, ' ')), blocks, swing: w0.swing};
    }
    if (o.how === 'each') return parts.map(p => sheet(p.name, [p], [p], 34, true)).filter(p => p.blocks.length);
    const all = sheet(parts.length > 1 ? 'All parts' : parts[0].name, parts, lead && harmonies.length ? harmonies : parts, 40, false); return all.blocks.length ? [all] : [];
  }

  // ---- the page. info: {title, about: small facts under the title}; ABCJS must be there, and box laid out, since the letters are measured
  const PAPER = 720, NOTE = 'Written out from the recording by computer: a first draft. Where the page and the recording disagree, go with the recording.';
  const el = (tag, name, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...kids); return e; };
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  // Drawn again after a word is moved, only the music that changed is drawn anew. Gives what is where: words: [{v, i, el}], v the singer and i the word's place
  // in the song; notes: {singer: Map of note to its drawing}; move: see below
  function draw(box, all, info) {
    const shape = JSON.stringify([info, all.map(p => [p.name, p.swing, p.blocks.map(b => [b.gap, b.cue])])]), out = {words: [], notes: {}}, slots = [];
    if (box.shape !== shape || box.children.length !== all.length) box.replaceChildren(...all.map(p => {
      const s = el('section', 'page', el('div', 'top', el('h1', '', info.title), el('h2', '', p.name), el('p', '', [...(p.swing ? ['Swing'] : []), ...info.about].join('.  ') + '.'), el('p', 'draft', NOTE)));
      p.blocks.forEach(b => { if (b.gap) s.append(el('p', 'gap', b.gap + '.', ...(b.cue ? [' Listen for: ', el('b', '', `\u201c${b.cue}\u201d`)] : []))); s.append(el('div', 'music')); }); return s;
    }));
    box.shape = shape;
    all.forEach((p, i) => p.blocks.forEach((b, k) => {
      const at = box.children[i].querySelectorAll('.music')[k], text = JSON.stringify([b.abc, b.rows]); if (at.text !== text) { at.heads = music(at, b); at.text = text; }
      for (const [v, note, els, said] of at.heads) {
        const {id, at: under} = p.singers[v], notes = out.notes[id] ||= new Map(), first = !notes.has(note); notes.set(note, [...(notes.get(note) || []), ...els]);
        if (first) { const slot = {id, note, said, says: p.says, has: under.flatMap((j, w) => j === note ? [w] : [])}; slots.push(slot); if (said && slot.has.length) letter(slot); }
      }
    }));
    const gather = () => { out.words = slots.flatMap(s => (s.els || []).map((el, k) => ({v: s.id, i: s.has[k], el}))); }; gather();
    // the words put under other notes at once, in the lines as they stand; places as placing.js gives them. False when a word has nowhere to go without drawing again
    out.move = places => {
      const now = slots.map(s => places[s.id].flatMap((j, w) => j === s.note ? [w] : [])), changed = slots.flatMap((s, k) => now[k].join() === s.has.join() ? [] : [k]); if (changed.some(k => !slots[k].said)) return false;
      for (const k of changed) { slots[k].has = now[k]; letter(slots[k]); } gather(); return true;
    };
    return out;
  }
  // one piece of music drawn into its place. For each note drawn: [singer, note, its drawing, the lettering under it or null]
  function music(at, b) {
    const big = /^V:2/m.test(b.abc) ? 0.8 : 0.95, heads = [];
    const [tune] = ABCJS.renderAbc(at, b.abc, {staffwidth: PAPER / big - 12, scale: big, oneSvgPerLine: true, paddingleft: 0, paddingright: 0, paddingtop: 2, paddingbottom: 4, add_classes: true, selectTypes: false, format: {vocalfont: 'Georgia 17', gchordfont: 'Arial 14 bold', voicefont: 'Georgia 13'}});
    // two words may stand edge to edge, so room is made for larger letters than are shown (.line .abcjs-lyric in one.css, so only once it is drawn)
    // abcjs gives its box a height of its own and leaves room around a line; the page wants the line as tall as what is drawn
    at.removeAttribute('style'); [...at.children].forEach((line, r) => {
      const row = b.rows[r], svg = line.matches('svg') ? line : line.querySelector('svg'), ink = svg.getBBox(), w = Math.max(parseFloat(svg.getAttribute('width')), ink.x + ink.width + 1);
      svg.setAttribute('viewBox', `0 ${ink.y - 3} ${w} ${ink.height + 6}`); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.cssText = `width:${Math.min(1, w / PAPER) * 100}%;height:auto`;
      const wrap = el('div', 'line', ...(row ? [el('p', 'where', ...(row.section ? [el('b', '', row.section), ' '] : []), row.bar > 0 ? `bar ${row.bar} ` : 'before bar 1 ', el('span', '', clock(row.at)))] : [])); wrap.start = row?.at ?? 0; line.replaceWith(wrap); wrap.append(svg);
    });
    tune.lines.forEach((line, r) => (line.staff || []).forEach((st, v) => {
      let n = 0; for (const e of st.voices[0] || []) {
        if (e.el_type !== 'note' || e.rest) continue; const note = b.rows[r]?.notes[v]?.[n++], els = (e.abselem?.elemset || []).filter(x => x?.getBoundingClientRect); if (note === undefined) continue;
        const said = els.flatMap(x => x.matches('.abcjs-lyric') ? [x] : [...x.querySelectorAll('.abcjs-lyric')])[0] || null; heads.push([v, note, els.filter(x => x !== said), said]);
      }
    }));
    return heads;
  }
  // the words of one note as lettering: abcjs draws those that share a note as one, and here each is a piece of its own, to be tapped and lit
  function letter(s) {
    const bits = s.has.flatMap((w, k) => [...(k ? ['\u00a0'] : []), s.says[w]]).map(t => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'tspan'); e.textContent = t; return e; });
    (s.said.querySelector('tspan') || s.said).replaceChildren(...(bits.length ? bits : ['\u00a0'])); s.els = bits.filter((_, k) => k % 2 === 0);
  }

  return {pages, draw, PAPER};
})();
if (typeof module !== 'undefined') module.exports = Printing;
