// The sheet to print (design-printed-harmony-2026-12-27.md): which bars of the song it shows, which word goes under which note, and the
// page itself. staff.js writes each bar; abcjs draws them. One stretch of bars that run on is a block, drawn as one piece of music.
'use strict';
const Printing = (() => {
  const Staff_ = typeof Staff !== 'undefined' ? Staff : require('./staff.js');
  const REACH = 1.2, SHARE = 0.6, SKIP = 3, TOGETHER = 0.25, FOUR = 4;            // seconds: how far a word may be from its note; what two words on one note cost, and a word left out

  // ---- words. words: [{text, t}] in the order sung; notes: [[start, end, pitch], ...]
  // which note each word goes under, or -1: in order, the least distance in all
  function match(words, notes, reach = REACH) {
    const n = words.length, m = notes.length, W = m + 1, F = new Float64Array((n + 1) * W), G = new Float64Array((n + 1) * W).fill(Infinity), from = new Uint8Array((n + 1) * W);      // F: the best for these words on these notes; G: with the last word on the last note
    for (let i = 1; i <= n; i++) {
      F[i * W] = F[(i - 1) * W] + SKIP; from[i * W] = 2;
      for (let j = 1; j <= m; j++) {
        const at = i * W + j, off = Math.abs(words[i - 1].t - notes[j - 1][0]), new_ = F[at - W - 1], same = G[at - W] + SHARE;
        if (off <= reach) { G[at] = off + Math.min(new_, same); from[at] = same < new_ ? 4 : 0; }
        const left = F[at - 1], skip = F[at - W] + SKIP; F[at] = Math.min(G[at], left, skip);
        from[at] |= F[at] === G[at] ? 0 : F[at] === left ? 1 : 2;                    // 0: here; 1: an earlier note; 2: the word is left out; 4: this note has another word too
      }
    }
    const out = new Array(n).fill(-1); let i = n, j = m, must = false;
    while (i > 0) { const f = from[i * W + j], how = must ? 0 : f & 3; if (how === 1) j--; else if (how === 2) i--; else { out[i - 1] = j - 1; must = !!(f & 4); i--; if (!must) j--; } }
    return out;
  }
  const under = (at, words, notes) => { const out = notes.map(() => ''); at.forEach((j, i) => { if (j >= 0) out[j] += (out[j] && ' ') + words[i].text; }); return out; };
  const place = (words, notes) => under(match(words, notes), words, notes);
  // a harmony has the lead's word where the two start together, and the words heard where the lead is silent; elsewhere nothing
  function lend(words, lead, notes) {
    const at = match(words, lead), moved = words.map((w, i) => ({text: w.text, t: at[i] < 0 ? w.t : lead[at[i]][0]}));
    return under(match(moved, notes, TOGETHER), moved, notes);
  }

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

  // the pages: [{name, blocks: [{gap: what to say before it, cue: the words sung just before, abc, rows: [{section, bar, at, bars}]}]}]
  // o: {how: 'together' or 'each', parts: [{id, name, notes, late}], sung: the manner of singing, words, chords: [[time, name]] or null, beats, per, pickup, key, semis, sections, number: time -> bar number}
  function pages(o) {
    const {beats, per, pickup, words = [], sections = []} = o, given = o.parts.filter(p => p.notes.length); if (!given.length || beats.length < 3) return [];
    const how = o.sung || Staff_.manner(given.map(p => p.notes), beats), leadNotes = given.find(p => p.id === 'melody')?.notes || [];
    const written = given.map((p, i) => Staff_.part(p.notes, beats, {per, pickup, how: {...how, late: p.late ?? how.late[i] ?? 0}, key: o.key, semis: o.semis}));
    // all together, a part over a low lead is written under the lead's clef, or the higher voice would look the lower; not one so high that it would leave the lines
    const mid = p => { const s = p.notes.map(n => n[2]).sort((a, b) => a - b); return s[s.length >> 1] + o.semis; }, low = o.how !== 'each' && written.some(w => w?.clef === 'treble-8');
    const parts = given.map((p, i) => {
      const w = written[i] && {...written[i], clef: low && written[i].clef === 'treble' && mid(p) < 72 ? 'treble-8' : written[i].clef}, bars = new Map();
      if (w) w.bars.forEach((_, k) => { const b = Staff_.bar(w, k); if (!b.quiet) bars.set(w.first + k, b); });
      return {...p, w, bars, words: !words.length ? p.notes.map(() => '') : p.id === 'melody' ? place(words, p.notes) : lend(words, leadNotes, p.notes)};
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
        // the words under each bar, a held note's only at its start
        const lines = show.map((p, v) => new Map(run.map(b => [b, of(p, b).all.filter(x => x[2] >= 0).map(([, , i]) => { const fresh = !notesDone[v].has(i); notesDone[v].add(i); return (fresh && safe(p.words[i])) || '*'; })])));
        const wide = b => Math.max(4, ...show.map((p, v) => Math.max(of(p, b).all.length + 0.6 * (of(p, b).text.match(/[\^_=]/g) || []).length, lines[v].get(b).reduce((s, x) => s + 0.4 + x.length * 0.4, 0))));
        const rows = []; let used = 0;
        for (const b of run) { const w = wide(b); if (!rows.length || rows.at(-1).length === FOUR || used + w > room || section(b) !== section(rows.at(-1)[0])) { rows.push([]); used = 0; } rows.at(-1).push(b); used += w; }
        // a bar left over at the start or the end goes with the line beside it
        const joins = (a, b) => a && b && a.length + b.length <= FOUR + 1 && [...a, ...b].reduce((s, x) => s + wide(x), 0) <= room * 1.15;
        if (rows.length > 1 && rows.at(-1).length === 1 && joins(rows.at(-2), rows.at(-1))) rows.push([...rows.splice(-2, 1)[0], ...rows.pop()]);
        if (rows.length > 1 && rows[0].length === 1 && section(rows[0][0]) === section(rows[1][0]) && joins(rows[0], rows[1])) rows.unshift([...rows.shift(), ...rows.shift()]);
        const body = rows.flatMap((row, i) => show.flatMap((p, v) => {
          const end = r === runs.length - 1 && i === rows.length - 1 ? ' |]' : ' |', text = row.map((b, k) => v ? of(p, b).text : chorded(of(p, b), b, !k)).join(' | ').replace(i === rows.length - 1 ? /-\s*$/ : /$^/, ''), under_ = row.map(b => lines[v].get(b).join(' '));
          return [`[V:${v + 1}] ${text}${end}`, ...(under_.some(l => /[^* ]/.test(l)) ? [`w: ${under_.join(' | ')} |`] : [])];
        }));
        const head = ['X:1', `M:${blocks.length ? 'none' : w0.meter}`, 'L:1/8', ...(show.length > 1 ? [`%%score [${show.map((_, i) => i + 1).join(' ')}]`] : []),
          ...show.map((p, i) => `V:${i + 1} clef=${p.w.clef}${show.length > 1 ? ` name="${clean(p.name)}"` : ''}`), `K:${Staff_.named(w0)}`];
        blocks.push({gap, cue, abc: [...head, ...body].join('\n') + '\n', rows: rows.map(row => { const s = section(row[0]), t = at(row[0]), x = {section: s === was ? '' : s, bar: o.number(at(Math.max(0, row[0])) + 0.1) + Math.min(0, row[0]), at: Math.max(0, t), bars: row}; was = s; return x; })});
      });
      return {name, blocks, swing: w0.swing};
    }
    if (o.how === 'each') return parts.map(p => sheet(p.name, [p], [p], 34, true)).filter(p => p.blocks.length);
    const all = sheet(parts.length > 1 ? 'All parts' : parts[0].name, parts, lead && harmonies.length ? harmonies : parts, 40, false); return all.blocks.length ? [all] : [];
  }

  // ---- the page. info: {title, about: small facts under the title}; ABCJS must be there, and box laid out, since the letters are measured
  const PAPER = 720, NOTE = 'Written out from the recording by computer: a first draft. Where the page and the recording disagree, go with the recording.';
  const el = (tag, name, ...kids) => { const e = document.createElement(tag); if (name) e.className = name; e.append(...kids); return e; };
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  function draw(box, all, info) {
    box.replaceChildren(...all.map(p => {
      const s = el('section', 'page', el('div', 'top', el('h1', '', info.title), el('h2', '', p.name), el('p', '', [...(p.swing ? ['Swing'] : []), ...info.about].join('.  ') + '.'), el('p', 'draft', NOTE)));
      p.blocks.forEach(b => { if (b.gap) s.append(el('p', 'gap', b.gap + '.', ...(b.cue ? [' Listen for: ', el('b', '', `\u201c${b.cue}\u201d`)] : []))); s.append(el('div', 'music')); }); return s;
    }));
    all.forEach((p, i) => p.blocks.forEach((b, k) => {
      const at = box.children[i].querySelectorAll('.music')[k], big = /^V:2/m.test(b.abc) ? 0.8 : 0.95;
      ABCJS.renderAbc(at, b.abc, {staffwidth: PAPER / big - 12, scale: big, oneSvgPerLine: true, paddingleft: 0, paddingright: 0, paddingtop: 2, paddingbottom: 4, add_classes: true, format: {vocalfont: 'Georgia 17', gchordfont: 'Arial 14 bold', voicefont: 'Georgia 13'}});
      // two words may stand edge to edge, so room is made for larger letters than are shown (.line .abcjs-lyric in one.css, so only once it is drawn)
      // abcjs gives its box a height of its own and leaves room around a line; the page wants the line as tall as what is drawn
      at.removeAttribute('style'); [...at.children].forEach((line, r) => {
        const row = b.rows[r], svg = line.matches('svg') ? line : line.querySelector('svg'), ink = svg.getBBox(), w = Math.max(parseFloat(svg.getAttribute('width')), ink.x + ink.width + 1);
        svg.setAttribute('viewBox', `0 ${ink.y - 3} ${w} ${ink.height + 6}`); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.cssText = `width:${Math.min(1, w / PAPER) * 100}%;height:auto`;
        const wrap = el('div', 'line', ...(row ? [el('p', 'where', ...(row.section ? [el('b', '', row.section), ' '] : []), row.bar > 0 ? `bar ${row.bar} ` : 'before bar 1 ', el('span', '', clock(row.at)))] : [])); line.replaceWith(wrap); wrap.append(svg);
      });
    }));
  }

  return {place, lend, pages, draw, PAPER};
})();
if (typeof module !== 'undefined') module.exports = Printing;
