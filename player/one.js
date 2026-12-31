// The song page on one screen, on trial (design-one-screen-2026-12-25.md). Loaded in the page's head: it moves the page's own
// pieces, listeners and all, into a new layout, and adds what is new. The page still does the sound, the saving and the editing.
'use strict';
const One = (() => {
  // bar lines -> [[start, end], ...] covering the whole song; a short run-up before the first line belongs to the first bar, a sliver at the end to the last
  function bars(lines, end) {
    const at = lines.filter(t => t < end - 0.05); if (!at.length || !(end > 0)) return [];
    const usual = at.length > 1 ? at[1] - at[0] : end;
    if (at[0] > 0.6 * usual) at.unshift(0); else at[0] = 0;
    const last = at.length > 2 ? at.at(-1) - at.at(-2) : 0;
    if (at.length > 1 && end - at.at(-1) < 0.4 * last) at.pop();
    return at.map((t, i) => [t, at[i + 1] ?? end]);
  }
  const at = (all, t) => { let i = all.length ? 0 : -1; while (i + 1 < all.length && all[i + 1][0] <= t + 0.02) i++; return i; };

  // the beat a count-in at t leads to, -1 when there is none; from: the second the click starts at, in a song whose opening has no steady beat
  const lead = (beats, t, from = 0) => { const k = beats.findIndex(b => b >= t - 0.03); return k >= 0 && beats[k] >= from - 0.001 ? k : -1; };

  // the chords to write in one bar: the one sounding as it starts, then each change inside it; half a beat either side of a bar line counts as on it
  function cell(chords, a, b) {
    const near = (b - a) / 8, first = chords.findLast(c => c[0] <= a + near);
    return [...(first ? [first] : []), ...chords.filter(c => c[0] > a + near && c[0] < b - near)].map(c => c[1]);
  }
  // the bars of each section, so many to a line; a bar goes with the section that has started by its middle
  function chart(all, parts, wide) {
    const out = [];
    all.forEach(([a, b], i) => {
      const part = parts.findLastIndex(p => p[0] <= (a + b) / 2);
      if (!out.length || out.at(-1).part !== part) out.push({part, name: part < 0 ? '' : parts[part][2], rows: []});
      const rows = out.at(-1).rows; if (!rows.length || rows.at(-1).length === wide) rows.push([]);
      rows.at(-1).push(i);
    });
    return out;
  }
  // the longest run of a's codes found in b in the same order: for each of a its place in b, or -1; the earliest when several are as long
  function match(a, b) {
    const n = Array.from({length: a.length + 1}, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) n[i][j] = a[i] === b[j] ? n[i + 1][j + 1] + 1 : Math.max(n[i + 1][j], n[i][j + 1]);
    const out = a.map(() => -1); let i = 0, j = 0;
    while (i < a.length && j < b.length) if (a[i] === b[j]) out[i++] = j++; else if (n[i + 1][j] >= n[i][j + 1]) i++; else j++;
    return out;
  }
  // when each word of a line is sung, from when the song's words were heard ([time, code]); words nobody heard go between their
  // neighbors, or on after them at a singing pace; from and to: the start of this line and of the next
  function wordTimes(codes, heard, from, to) {
    const near = heard.filter(h => h[0] >= from - 0.3 && h[0] < Math.max(from + 0.3, to - 0.15)), at = match(codes, near.map(h => h[1])).map(j => j < 0 ? null : near[j][0]);
    let k = -1; at.forEach((t, i) => { if (t === null) return; if (t - (k < 0 ? from : at[k]) > 4 + i - k) at[i] = null; else k = i; });
    at[0] ??= from;
    for (let i = 1; i < at.length; i++) {
      if (at[i] !== null) continue; let j = i; while (j < at.length && at[j] === null) j++;
      const p = i - 1, step = j < at.length ? (at[j] - at[p]) / (j - p) : Math.min(0.5, Math.max(0, to - at[p]) / (j - p));
      for (; i < j; i++) at[i] = at[p] + step * (i - p);
    }
    return at;
  }
  // the song on one page: over, for each sung line, [word, chords] where the chords change (a word past the last: after the line; every
  // line opens with the chord it starts on), and breaks, the bars where nobody sings, each to go after one of the lines (-1: at the top)
  function sheet(lines, bars, chords, beats) {
    const sung = lines.map((l, i) => ({at: [l.t], ...l, i})).filter(l => l.kind === 'sung' && l.t !== null), all = bars.map((b, i) => i), over = {}, breaks = [];
    if (!sung.length) return {over, breaks: bars.length ? [{after: lines.length - 1, bars: all, named: false}] : []};
    const usual = bars.map(b => b[1] - b[0]).sort((a, b) => a - b)[bars.length >> 1] || 2, beat = usual / beats, slack = Math.min(0.2, beat * 0.3), tail = 0.6, near = i => (bars[i][1] - bars[i][0]) / 8;
    const gaps = Array.from({length: sung.length + 1}, (_, k) => {
      const prev = sung[k - 1], next = sung[k], a = prev ? Math.min(next ? next.t : Infinity, prev.at.at(-1) + tail) : -Infinity, b = next ? next.t : Infinity;
      const got = all.filter(i => bars[i][0] >= a - beat && bars[i][1] <= b + beat); if (got.length < 2) return null;
      const from = prev ? prev.i : -1, heads = lines.map((l, i) => i).filter(i => i > from && i < (next ? next.i : lines.length) && lines[i].kind === 'heading'), named = heads.length > (next ? 1 : 0);
      breaks.push({after: named ? heads[0] : from, bars: got, named}); return got;
    });
    const start = k => k >= sung.length ? Infinity : gaps[k] ? bars[gaps[k].at(-1)][1] - near(gaps[k].at(-1)) : k ? sung[k].t - beat / 2 : -Infinity;
    sung.forEach((l, k) => {
      const from = start(k), to = gaps[k + 1] ? bars[gaps[k + 1][0]][0] - near(gaps[k + 1][0]) : start(k + 1), put = new Map();
      for (const [t, n] of chords) if (t >= from && t < to) { const w = t <= l.t + slack ? 0 : t > l.at.at(-1) + tail ? l.at.length : Math.max(0, l.at.findLastIndex(x => x <= t + slack)); put.set(w, [...(put.get(w) || []), n]); }
      const first = chords.findLast(c => c[0] <= Math.max(l.t, k || gaps[0] ? from : -Infinity) + slack); if (!put.has(0) && first) put.set(0, [first[1]]);
      over[l.i] = [...put].sort((a, b) => a[0] - b[0]);
    });
    return {over, breaks};
  }
  // which voices the notes show: those soloed, or null for all of them; ids: the tracks a solo lets through; a voice without notes does not count
  function voices(ids, notes) { const on = Object.keys(notes).filter(k => notes[k]?.length && ids.some(id => id.replace(/_clean$/, '') === k)); return on.length ? on : null; }
  // which voices are drawn full and which faint: as they sound, but a solo that is no voice's does not make them all faint
  const drawn = (sounds, only, solo, muted) => only || !solo ? sounds : Object.fromEntries(Object.keys(sounds).map(k => [k, !muted.includes(k)]));
  // a voice alone gets the whole height: its own lowest and highest in the song, so nothing moves while it plays; null for the page's own range
  function range(only, notes) {
    if (only?.length !== 1) return null; const m = notes[only[0]].map(n => n[2]); let lo = Math.floor(Math.min(...m)) - 2, hi = Math.ceil(Math.max(...m)) + 2;
    while (hi - lo < 11) { lo--; hi++; } return [lo, hi];
  }
  const coming = (chords, t, n) => { const i = chords.findLastIndex(c => c[0] <= t + 0.02); return chords.slice(i + 1, i + 1 + n).map(c => c[1]); };

  const KINDS = [[/^pre/i, 'pre', 'Pre'], [/^(post-?)?chorus|^refrain|^hook/i, 'chorus', 'Ch'], [/^verse/i, 'verse', 'V'], [/^bridge/i, 'bridge', 'Br'], [/^instr/i, 'solo', 'Inst'], [/solo/i, 'solo', 'Solo'], [/^intro/i, 'ends', 'In'], [/^(outro|ending|coda)/i, 'ends', 'Out']];
  const known = name => KINDS.find(k => k[0].test(name)), kind = name => known(name)?.[1] || 'other';
  // the longest way to write a section's name that fits: whole, short, short without its number, or nothing
  function label(name, width, measure) {
    const k = known(name), num = (/\d+$/.exec(name) || [''])[0];
    return [name, ...(k && !/^coda/i.test(name) ? [k[2] + num, k[2]] : [])].find(s => measure(s) <= width) || '';
  }

  // one end of a loop (0 the start, 1 the end) slid to t: it goes to the nearest bar line that leaves some loop over
  function grab(loop, end, t, marks) {
    const ok = marks.filter(m => end ? m > loop[0] + 0.3 : m < loop[1] - 0.3); if (!ok.length) return loop;
    const to = ok.reduce((x, m) => Math.abs(m - t) < Math.abs(x - t) ? m : x);
    return end ? [loop[0], to] : [to, loop[1]];
  }
  const slid = (from, far, width) => Math.max(0, Math.min(100, Math.round(from + far / width * 100)));

  // loudness over the song, in dB -> how tall to draw it, 0 to 1; several parts on one row are as loud as the loudest
  const shape = (env, top, range) => env.map(v => Math.max(0, Math.min(1, (v - top + range) / range)));
  const loudest = all => all.length ? all[0].map((v, i) => Math.max(...all.map(e => e[i]))) : [];

  // what to call the key: as the song's file says, else the key its chords fit; minor when the song comes to rest on that key's minor chord
  const MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], MINOR = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];
  function keyName(chords, home, semis, key) {
    const wrap = n => ((n % 12) + 12) % 12, minor = p => MINOR[wrap(p + semis)] + 'm';
    if (key && Number.isInteger(key.tonic)) return key.minor ? minor(key.tonic) : MAJOR[wrap(key.tonic + semis)];
    const real = chords.map(c => /^([A-G])([#b]?)(m(?!aj))?/.exec(c[1])).filter(Boolean); if (!real.length) return '';
    const [, l, bend, m] = real.at(-1), p = [9, 11, 0, 2, 4, 5, 7]['ABCDEFG'.indexOf(l)] + (bend === '#' ? 1 : bend ? -1 : 0);
    return m && wrap(p) === wrap(home + 9) ? minor(p) : MAJOR[wrap(home + semis)];
  }

  // which of the page's colors a song has: the one picked for it, else the one in its file, else one from its name
  const ground = (picked, song, count) => [picked, song.ground].find(n => Number.isInteger(n) && n >= 0 && n < count) ?? [...String(song.slug)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % count;

  // ---- the Tracks view. A window is the stretch of the song in the picture, [from, to] in seconds
  const LEAST = 8, BLOCK = 0.02;                           // the closest look, in seconds; the shortest stretch whose loudness is told apart
  const fit = (from, len, dur) => { len = Math.min(dur, Math.max(LEAST, len)); from = Math.max(0, Math.min(dur - len, from)); return [from, from + len]; };
  const when = (x, width, win) => win[0] + Math.max(0, Math.min(1, x / width)) * (win[1] - win[0]);
  // what a finger is doing, from how far it has gone: nothing yet (a tap, if it lifts now), a slide or a scroll; once decided it stays so
  const hand = (so, [x, y]) => so || (Math.max(Math.abs(x), Math.abs(y)) < 8 ? '' : Math.abs(x) > Math.abs(y) ? 'slide' : 'scroll');
  // which part is open, and its window
  function lens(s, act, dur) {
    const win = s.win[1] > s.win[0] ? s.win : [0, dur];
    if (act.whole) return {part: s.part, win: [0, dur]};
    if (act.back || act.open) return {part: act.open || null, win};
    const [a, b] = s.win, len = Math.min(dur, Math.max(LEAST, (b - a) / act.zoom)), there = act.at >= a && act.at <= b ? (act.at - a) / (b - a) : 0.5;
    return {part: s.part, win: fit(act.at - there * len, len, dur)};
  }
  // two fingers, from [[x, y], [x, y]] to the same, on a picture so wide showing win: what was between them stays between them
  function pinch(from, to, win, width, dur) {
    const gap = p => Math.max(20, Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1])), mid = p => (p[0][0] + p[1][0]) / 2, len = Math.min(dur, Math.max(LEAST, (win[1] - win[0]) * gap(from) / gap(to)));
    return fit(win[0] + mid(from) / width * (win[1] - win[0]) - mid(to) / width * len, len, dur);
  }
  // the window for the place p: playing, p stays a third of the way in; stopped, nothing moves unless p is out of sight
  const keep = (win, p, dur, on) => { const len = win[1] - win[0]; return on ? fit(p - len / 3, len, dur) : p >= win[0] && p <= win[1] ? win : fit(p - len / 3, len, dur); };
  function ticks(win, width, gap) {
    const len = win[1] - win[0], step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s / len * width >= gap) || 600, out = [];
    if (len > 0) for (let t = Math.ceil(win[0] / step) * step; t <= win[1]; t += step) out.push(t);
    return out;
  }
  // loudness in dB of blocks from..to of the sound, into v; where v has a louder one already (a part folded in with this one), that stays
  function fine(data, rate, v, from, to) {
    for (let k = from; k < to; k++) {
      let e = 0, n = 0; for (let i = Math.round(k * BLOCK * rate), z = Math.min(data.length, Math.round((k + 1) * BLOCK * rate)); i < z; i += 2) { e += data[i] * data[i]; n++; }
      const db = 10 * Math.log10((n ? e / n : 0) + 1e-10); if (!(v[k] >= db)) v[k] = db;
    }
  }
  // the loudest in each column of the picture, [time, dB]; a column always starts on the same moments, wherever the window is
  function columns(v, win, width) {
    const step = Math.max(1, Math.ceil((win[1] - win[0]) / width / BLOCK - 1e-6)), out = [];
    for (let k = Math.max(0, Math.floor(win[0] / BLOCK / step + 1e-6) * step); k < v.length && k * BLOCK < win[1] - 1e-6; k += step) {
      let top = -Infinity; for (let i = k; i < k + step && i < v.length; i++) top = v[i] > top ? v[i] : v[i] === v[i] ? top : NaN;
      out.push([k * BLOCK, top]);
    }
    return out;
  }

  // which panes show, and which one the buttons picked: size 1 a phone, 2 a tablet, 3 a laptop, where the words stay in view and the middle has the parts or the notes
  const places = (view, beside, middle, size) => size === 3 ? {panes: ['mix', middle, 'lyrics'], main: middle} : size === 2 ? (k => ({panes: ['mix', k], main: k}))(view === 'mix' ? beside : view) : {panes: [view], main: view};
  // what a key does: the id of the button it stands for, 'none' to swallow it, null to leave it alone. After a click on a button the space bar still plays;
  // one reached with the Tab key it presses, as anywhere
  function key({key, tag, type, tabbed, repeat, ctrlKey, altKey, metaKey, defaultPrevented}) {
    const does = {' ': 'play', ArrowLeft: 'back', ArrowRight: 'fwd', l: 'oLoop', L: 'oLoop'}[key], arrow = does === 'back' || does === 'fwd', range = tag === 'INPUT' && type === 'range';
    if (!does || defaultPrevented || ctrlKey || altKey || metaKey || /^(TEXTAREA|SELECT)$/.test(tag) || (tag === 'INPUT' && (!range || arrow)) || (key === ' ' && tag === 'BUTTON' && tabbed)) return null;
    return repeat && !arrow ? 'none' : does;
  }

  return {places, key, ground, bars, at, lead, cell, chart, wordTimes, sheet, voices, drawn, range, coming, kind, label, grab, slid, shape, loudest, keyName, LEAST, BLOCK, fit, when, hand, lens, pinch, keep, ticks, fine, columns};
})();

if (typeof module !== 'undefined') module.exports = One;
else (() => {
  const root = document.documentElement, $ = id => document.getElementById(id), L = window.LOOK = {wait: 5000, small: 13, lanes() {}};
  const el = (tag, id, props = {}, ...kids) => { const e = document.createElement(tag); if (id) e.id = id; for (const k in props) k in e ? e[k] = props[k] : e.setAttribute(k, props[k]); e.append(...kids); return e; };
  const clock = s => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
  // a laptop's three areas want a mouse too: a tablet held sideways can be as wide, and keeps its two. The same words are in one.css
  const WIDE = matchMedia('(min-width:760px) and (min-height:520px)'), THREE = matchMedia('(min-width:1200px) and (min-height:580px) and (hover:hover) and (pointer:fine)'), still = matchMedia('(prefers-reduced-motion:reduce)');
  const VOICES = ['melody', 'harmony', 'female', 'male', 'high', 'middle', 'low'], VIEWS = ['mix', 'tracks', 'lyrics', 'notes'], cap = s => s[0].toUpperCase() + s.slice(1);
  root.classList.add('one'); try { root.classList.toggle('light', localStorage.getItem('split-player-light') === '1'); } catch (e) {}
  let S = null, live = false, dur = 0, parts = [], bars = [], view = 'mix', beside = 'lyrics', middle = 'tracks';
  const store = v => { try { const k = 'split-player-view-' + S.song.slug; if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };

  // ---- the colors: dark or light, kept on this device; and the song's own, kept with the song
  const GROUNDS = [['Red', '#8c2c26'], ['Teal', '#14747a'], ['Blue', '#2f59ab'], ['Amber', '#a35a14'], ['Plum', '#7d3872'], ['Slate', '#5b6b82'], ['Green', '#2f7040']], SKIN = 'split-player-light';
  let hue = null, hues = null;
  const css = k => getComputedStyle(root).getPropertyValue(k).trim();
  function skin(on) {
    if (on === undefined) { try { on = localStorage.getItem(SKIN) === '1'; } catch (e) { on = false; } } else try { localStorage.setItem(SKIN, on ? '1' : '0'); } catch (e) {}
    root.classList.toggle('light', on); painted();
  }
  function painted() {
    if (!laid) return; const on = root.classList.contains('light'); $('oDark').setAttribute('aria-pressed', !on); $('oLight').setAttribute('aria-pressed', on);
    if (!S) return; const n = One.ground(hue, S.song, GROUNDS.length); root.dataset.ground = n; [...$('oColor').querySelectorAll('button')].forEach((b, i) => b.setAttribute('aria-pressed', i === n));
    lines(); was.lens = null; if (live) { moved(); L.redraw(); }
  }
  function songColor() {
    const key = 'harmony-mixer-' + S.song.slug + '-color';
    hues = saver({claude: window.claude, field: 'color', read: n => GROUNDS[n] ? n : undefined, write: n => n, say: t => { $('oKept').textContent = /^(Saving|Saved|Kept on this device\.$)/.test(t) ? '' : t; },
      local: {get: () => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }, set: v => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }}, show: n => { hue = n ?? null; painted(); }});
  }

  // ---- the page's pieces in their new places
  let laid = false;
  function lay() {
    if (laid) return; laid = true; const clean = $('clean');           // held on to now: it sits inside a piece that moves first
    const pane = (k, ...kids) => el('section', 'o-' + k, {className: 'pane', 'aria-label': cap(k)}, ...kids);
    const sheet = (k, title, ...kids) => { const s = el('section', 's-' + k, {className: 'sheet', hidden: true, role: 'dialog', 'aria-label': title}, el('h2', '', {}, title), el('button', '', {className: 'shut', textContent: k === 'clean' ? 'Close' : 'Done', onclick: () => shut(true)}), ...kids); return s; };
    const words = (...a) => el('button', '', {className: 'item', textContent: a[0], onclick: () => open(a[1])});
    document.body.prepend(el('div', 'one', {},
      el('div', 'oTop', {}, ...(window.INAPP ? [el('button', 'oHome', {textContent: '\u2039', 'aria-label': 'All songs', onclick: () => window.INAPP.home()})] : []), document.querySelector('header h1'), el('small', 'oWhere', {}, el('span'), el('b')), el('button', 'oMenu', {textContent: '•••', 'aria-label': 'More', 'aria-haspopup': 'dialog', onclick: () => open('menu')})),
      el('div', 'oStrip', {role: 'slider', tabIndex: 0, 'aria-label': 'Place in the song', 'aria-valuemin': 0}, el('div', 'oParts', {'aria-hidden': 'true'}), el('div', 'oRing', {hidden: true, 'aria-hidden': 'true'}, el('b'), el('b')), el('i', 'oLook', {hidden: true}), el('i', 'oHead')),
      el('div', 'oNow', {}, $('chNowWrap'), el('div', 'oNext', {}, $('chNextWrap'), el('span', 'oThen')), el('button', 'oTune', {'aria-haspopup': 'dialog', onclick: () => open('tune')})),
      el('main', 'oStage', {},
        pane('mix', el('div', 'oTools', {}, $('levels'), $('choose')), $('pick'), $('tracks')),
        pane('tracks', el('div', 'tAll', {}, el('div', 'tOver', {'aria-hidden': 'true'}, el('div', 'tLong'))), el('div', 'tBar', {hidden: true}, el('span', 'tAround'), el('button', 'tWhole', {textContent: 'Whole song', onclick: () => look({whole: true})})), el('div', 'tOne', {hidden: true},
          el('div', 'tHead', {}, el('button', 'tBack', {textContent: 'All parts', onclick: () => look({back: true})}), el('h2', 'tName'), el('button', 'tSolo', {textContent: 'Solo', onclick: () => $('s-' + lens.part).click()})),
          el('div', 'tWave', {}, el('canvas', 'tPic', {role: 'img'}), el('i', 'tNow')),
          el('div', 'tZoom', {}, el('button', 'tOut', {textContent: '\u2212', 'aria-label': 'Show more of the song', onclick: () => look({zoom: 0.5})}), el('span', 'tSpan'), el('button', 'tIn', {textContent: '+', 'aria-label': 'Look closer', onclick: () => look({zoom: 2})})))),
        pane('lyrics', el('div', 'oChart'), el('div', 'oWords', {}, el('button', 'oFind', {textContent: 'Find lyrics', hidden: true, onclick: () => { wants = true; chart(); if (!S.reworked()) $('wFind').click(); }}), el('button', 'oPaste', {textContent: 'Paste the lyrics in', onclick: () => { wants = true; chart(); $('wText').focus(); }})), $('wordsBox')), pane('notes',
          el('div', 'nTop', {}, el('div', 'nHow', {role: 'group', 'aria-label': 'Show the notes as'}, ...[['lines', 'Pitch lines'], ['staff', 'Sheet music']].map(([k, t]) => el('button', 'n-to-' + k, {textContent: t, onclick: () => { how = k; keepHow(); picked = spot = null; gone = ''; notes(); }}))),
            el('button', 'nUndo', {textContent: 'Undo', onclick: undo}), el('button', 'nPrint', {textContent: 'Print', 'aria-haspopup': 'dialog', onclick: () => paper_(true)}), el('button', 'nFix', {textContent: 'Fix notes', 'aria-pressed': 'false', onclick: () => { fixingNotes = !fixingNotes; picked = spot = null; gone = ''; notes(); draw_(); }})),
          el('div', 'nPic', {}, $('roll'), el('div', 'nStaff', {hidden: true}, el('div', 'nPaper'))),
          el('p', 'nSay', {role: 'status'}),
          el('div', 'oSingers', {role: 'group'}),
          el('div', 'nDo', {role: 'group', 'aria-label': 'Fix this note', hidden: true}, ...DO.map(([k, t]) => el('button', 'n-' + k, {textContent: t, onclick: () => fix(k)})))),
        $('status')),
      el('div', 'oShade', {hidden: true, onclick: () => shut(true)}),
      sheet('tune', 'Speed, key and loop', $('speed'), $('key'), $('fret'), $('noslow'), $('setA').parentNode, $('loopTxt'), $('climb'), $('clk').parentNode, $('count'),
        el('button', 'oOrig', {className: 'item', textContent: 'Speed and key as recorded', onclick: () => { if (S.semis()) $('kNow').click(); if (S.rate() < 1) $('rate').click(); }})),
      sheet('menu', 'More', words('Change a chord', 'chord'), words('Edit sections', 'parts'), words('Clean up the separation', 'clean'), words('Export', 'save'), ...(SETS ? [words('Add to a setlist', 'sets')] : []),
        el('div', 'oSkin', {role: 'group', 'aria-label': 'The page'}, el('button', 'oDark', {textContent: 'Dark', onclick: () => skin(false)}), el('button', 'oLight', {textContent: 'Light', onclick: () => skin(true)})),
        el('div', 'oColor', {role: 'group', 'aria-label': 'This song\'s color'}, el('span', '', {textContent: 'This song\'s color'}), ...GROUNDS.map(([name, c], i) => { const b = el('button', '', {title: name, 'aria-label': name, onclick: () => { if (hues?.save(i)) { hue = i; painted(); } }}); b.style.setProperty('--sw', c); return b; })), el('p', 'oKept', {role: 'status'}), $('note')),
      sheet('chord', 'Change a chord', $('editor')), sheet('parts', 'Edit sections', $('pEdit')), sheet('clean', 'Clean up the separation', clean), sheet('save', 'Export', $('export')), ...(SETS ? [sheet('set', 'Setlist', el('ol', 'oSongs')), sheet('sets', 'Add to a setlist', el('div', 'oSets'), el('form', 'oNew', {onsubmit: newSet}, el('input', 'oName', {type: 'text', maxLength: 60, autocomplete: 'off', placeholder: 'A new setlist', 'aria-label': 'Name of a new setlist'}), el('button', '', {type: 'submit', textContent: 'Make it'})))] : []),
      el('nav', 'oViews', {'aria-label': 'What the middle shows'}, ...VIEWS.map(k => el('button', 'v-to-' + k, {textContent: cap(k), onclick: () => show(k)}))),
      el('div', 'oGo', {role: 'group', 'aria-label': 'Play'}, $('top'), $('back'), $('play'), $('fwd'), el('button', 'oLoop', {textContent: 'Loop', 'aria-pressed': 'false', onclick: loop})),
      el('p', 'oKeys', {'aria-hidden': 'true'}, ...[['Space', 'play'], ['\u2190 \u2192', '5 s'], ['L', 'loop']].map(([k, t]) => el('span', '', {}, el('b', '', {textContent: k}), t)))));
    document.body.append(el('div', 'oPaper', {hidden: true, role: 'dialog', 'aria-label': 'The page to print'},
      el('div', 'pBar', {}, el('button', 'pShut', {textContent: 'Close', onclick: () => paper_(false)}), el('div', 'pHow', {role: 'group', 'aria-label': 'What to print'}, ...[['together', 'All parts'], ['each', 'Each singer']].map(([k, t]) => el('button', 'p-' + k, {textContent: t, onclick: () => { print_.how = k; sheets(); }}))),
        ...[['words', 'Words'], ['chords', 'Chords']].map(([k, t]) => el('button', 'p-' + k, {className: 'tick', textContent: t, onclick: () => { print_[k] = !print_[k]; sheets(); }})), el('button', 'pMove', {className: 'tick', textContent: 'Move words', 'aria-pressed': 'false', onclick: () => moving_(!moving)}), el('button', 'pGo', {textContent: 'Print', onclick: () => { settle(); window.print(); }})),
      el('p', 'pSay', {role: 'status'}), el('div', 'pView', {}, el('div', 'pPages', {onclick: tapWord})),
      el('div', 'pTools', {hidden: true}, el('p', 'mSay', {role: 'status'}), el('button', 'mLeft', {textContent: '\u2190', 'aria-label': 'To the note before', onclick: () => shift(-1)}), el('button', 'mRight', {textContent: '\u2192', 'aria-label': 'To the note after', onclick: () => shift(1)}),
        el('button', 'mUndo', {textContent: 'Undo', onclick: unshift_}), el('button', 'mDone', {textContent: 'Done', onclick: () => moving_(false)}))));
    // nothing to say once it is ready
    const tell = () => $('status').classList.toggle('quiet', /^Ready/.test($('status').textContent)); new MutationObserver(tell).observe($('status'), {childList: true, characterData: true, subtree: true}); tell();
    $('wCancel').after(el('button', 'oNoPaste', {textContent: 'Back to the chords', onclick: () => { wants = false; if (!S.reworked()) $('wCancel').click(); chart(); }}));
    strip(); panes(); painted();
  }

  // ---- his setlists, in the app only (inapp.js): the one this song was opened from, behind the title, and the ones this song is in
  const SETS = window.INAPP && window.INAPP.setlists, about = () => ({title: S.song.title, seconds: dur});
  function titled() {
    if (!SETS || !SETS.now()) return; const h = document.querySelector('#oTop h1');
    h.replaceChildren(el('button', 'oSet', {title: 'The setlist ' + SETS.now().name, 'aria-haspopup': 'dialog', onclick: () => open('set')}, el('span', '', {}, S.song.title), el('i', '', {'aria-hidden': 'true'})));
  }
  async function songs_() {
    const l = SETS.now(); if (!l) return shut(true); $('s-set').querySelector('h2').textContent = l.name; $('s-set').setAttribute('aria-label', 'The setlist ' + l.name);
    const here = await SETS.here(l.songs.map(s => s.slug));
    $('oSongs').replaceChildren(...l.songs.map((s, i) => { const at = s.slug === S.song.slug, there = at || here.includes(s.slug), b = el('button', '', {className: at ? 'item on' : 'item', disabled: !there, onclick: () => at ? shut(true) : SETS.go(s.slug)}, el('b', '', {}, String(i + 1)), el('span', '', {}, at ? S.song.title : s.title), el('small', '', {}, there ? s.seconds ? clock(s.seconds) : '' : 'not on this device')); if (at) b.setAttribute('aria-current', 'true'); return el('li', '', {}, b); }));
    const on = $('oSongs').querySelector('.on'); if (on) on.scrollIntoView({block: 'center'});
  }
  function sets_() { $('oSets').replaceChildren(...SETS.all().map(l => el('button', '', {className: 'item', 'aria-pressed': String(l.has), onclick: () => { SETS.tick(l.id, !l.has, about()); sets_(); }}, el('span', '', {}, l.name), el('small', '', {}, l.has ? '\u2713' : '')))); }
  function newSet(e) { e.preventDefault(); const box = $('oName'); if (SETS.make(box.value, about())) { box.value = ''; box.blur(); sets_(); } else box.focus(); }

  // ---- panels: over the middle only, so the strip, the chord and Play stay in reach
  let shown = null, from = null;
  function open(k) {
    if (shown) shut(false); else from = document.activeElement;
    shown = k; $('oShade').hidden = $('s-' + k).hidden = false; $('s-' + k).scrollTop = 0;
    if (k === 'menu') { const [chord, sect, , out] = document.querySelectorAll('#s-menu .item'); chord.hidden = $('edit').hidden; sect.hidden = $('parts').hidden; out.hidden = $('keepMix').hidden; }
    if (k === 'set') songs_(); if (k === 'sets') sets_();
    if (k === 'save') S.untry();                                             // a stretch being tried out is not the mix he has set
    if (k === 'chord' && $('editor').hidden) $('edit').click();              // the page opens its editor at the chord playing now
    if (k === 'parts' && $('pEdit').hidden) $('pOpen').click();
    document.querySelector(`#s-${k} .shut`).focus({preventScroll: true});
  }
  function shut(back) {
    if (!shown) return; const k = shown; shown = null;
    if (k === 'chord' && !$('editor').hidden) $('edit').click(); if (k === 'parts' && !$('pEdit').hidden) $('pOpen').click();
    $('oShade').hidden = $('s-' + k).hidden = true; if (back && from) from.focus({preventScroll: true});
  }
  document.addEventListener('keydown', e => { if (moving && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && target && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); shift(e.key === 'ArrowLeft' ? -1 : 1); } if (e.key === 'Escape') { if (moving) moving_(false); else if (laid && !$('oPaper').hidden) paper_(false); else if (shown) shut(true); else if (lens.part && $('tOne').offsetParent) look({back: true}); } });

  // ---- the middle
  const now_ = () => One.places(view, beside, middle, THREE.matches ? 3 : WIDE.matches ? 2 : 1);
  function show(k) {
    view = k; if (k !== 'mix') beside = k; if (k === 'tracks' || k === 'notes') middle = k; const {panes, main} = now_();
    for (const v of VIEWS) { $('o-' + v).classList.toggle('on', panes.includes(v)); $('v-to-' + v).setAttribute('aria-pressed', v === main); }
    if (!live) return;
    store(k); $(main === 'notes' ? 'seeNotes' : main === 'lyrics' ? 'seeWords' : 'seeTracks').click();
    if (panes.includes('notes')) notes(); if (panes.includes('lyrics')) follow(true); if (panes.includes('tracks')) { was.lens = null; moved(); even(); }
  }
  for (const q of [WIDE, THREE]) q.addEventListener('change', () => { if (laid) show(view); });
  L.words = () => laid && now_().panes.includes('lyrics');               // the page keeps the words going whenever they are in view
  // on a laptop each part's sound is in line with its fader, so when there are too many to fit the two scroll as one
  function even(from = $('o-mix')) { const to = $(from.id === 'o-mix' ? 'o-tracks' : 'o-mix'); if (THREE.matches && !lens.part && to.scrollTop !== from.scrollTop) to.scrollTop = from.scrollTop; }

  // ---- the keys
  let tabbed = false; document.addEventListener('pointerdown', () => { tabbed = false; }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Tab') tabbed = true; if (!laid || !$('oPaper').hidden) return;
    const {key, repeat, ctrlKey, altKey, metaKey, defaultPrevented, target: t} = e, does = One.key({key, repeat, ctrlKey, altKey, metaKey, defaultPrevented, tag: t.tagName, type: t.type, tabbed}); if (!does) return;
    e.preventDefault(); if (key === ' ' && t.tagName === 'BUTTON') t.blur(); if (does !== 'none' && !$(does).disabled) $(does).click();
  });

  // ---- the strip
  const X = {w: 0, drag: null, loop: null, sent: 0};      // drag, loop: what a finger is moving, before the song hears of it
  const length = () => dur || (S ? S.end() : 0);
  const pen = document.createElement('canvas').getContext('2d');
  function blocks() {
    const all = length(); if (!all) return;
    const list = parts.length ? parts : [[0, all, '']]; pen.font = '600 13px ' + css('--body');
    $('oParts').replaceChildren(...list.map(([a, b, name]) => {
      const i = el('i', '', {className: One.kind(name), textContent: One.label(name, (b - a) / all * X.w - 4, s => pen.measureText(s).width)});
      i.style.left = a / all * 100 + '%'; i.style.width = `calc(${(b - a) / all * 100}% - 2px)`; return i;
    }));
    was.part = was.place = null;
  }
  function strip() {
    const bar = $('oStrip'), ring = [...$('oRing').children];
    new ResizeObserver(() => { X.w = bar.clientWidth; if (S) { blocks(); moved(); } }).observe(bar);
    document.fonts?.addEventListener?.('loadingdone', () => { if (live) { blocks(); moved(); } });
    bar.addEventListener('pointerdown', e => {
      if (!dur || e.button > 0 || !e.isPrimary) return;
      const box = bar.getBoundingClientRect(), spot = e => Math.max(0, Math.min(dur, (e.clientX - box.left) / box.width * dur)), end = ring.indexOf(e.target), x0 = e.clientX, was_ = S.loop();
      let slid = false; bar.setPointerCapture(e.pointerId); free = 0;
      const place = (e, now) => { X.drag = spot(e); if (now || performance.now() - X.sent > 120) { X.sent = performance.now(); S.go(X.drag); } else moved(); };
      const move = e => {
        if (!slid && Math.abs(e.clientX - x0) < 6) return; slid = true;
        if (end < 0 || !was_) return place(e);
        X.loop = One.grab(was_, end, was_[end] + (e.clientX - x0) / box.width * dur, [0, ...bars.slice(1).map(b => b[0]), dur]); moved();
      };
      const up = e => {
        for (const [n, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) bar.removeEventListener(n, f);
        const to = X.loop, at = X.drag; X.drag = X.loop = null; bar.blur();      // else the next key would draw a frame around it
        if (to) return S.loopTo(...to);
        if (e.type === 'pointercancel') return at === null ? undefined : S.go(at);
        S.go(spot(e));                                     // a tap on a handle goes through it
      };
      if (end < 0) place(e, true);
      for (const [n, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) bar.addEventListener(n, f);
    });
    bar.addEventListener('keydown', e => {
      const p = S?.pos(), to = {ArrowRight: p + 5, ArrowUp: p + 5, ArrowLeft: p - 5, ArrowDown: p - 5, Home: 0, End: dur - 5}[e.key];
      if (to !== undefined && dur) { e.preventDefault(); free = 0; S.go(to); }
    });
    for (const k of ['top', 'back', 'fwd']) $(k).addEventListener('click', () => { free = 0; if (S && dur) follow(true); });
  }
  // the section being played; with a loop on, of any kind, it takes the loop off
  function loop() { if (!dur) return; if (S.loop()) $('clr').click(); else if (parts.length) $('pLoop').click(); else S.loopTo(0, dur); }

  // ---- the words with their chords; where nobody sings, or no words were pasted in, the chords four bars to a line
  let cells = [], free = 0, held = false, charted = '', dressed = null, wants = false;      // cells: the button of each bar drawn; wants: the box for pasting is open though the song has no words
  const fixing = () => $('words').classList.contains('fixing');
  // these bars, by section; bare: without the first section's name
  function grid(ids, bare) {
    return One.chart(ids.map(i => bars[i]), parts, 4).flatMap(({part, name, rows}, k) => [
      ...(name && !(bare && !k) ? [el('h2', '', {}, el('button', '', {textContent: name, onclick: () => $('pChips').children[part].click()}))] : []),
      ...rows.map(r => el('div', '', {className: 'line'}, el('small', '', {textContent: ids[r[0]] + 1}), ...r.map(j => {
        const i = ids[j], names = One.cell(S.chords(), ...bars[i]).map(S.named);
        return cells[i] = el('button', '', {textContent: names.join(' '), className: names.join('').length > 5 ? 'many' : '', 'aria-label': `Bar ${i + 1}${names.length ? ', ' + names.join(', ') : ''}`, onclick: () => S.go(bars[i][0])});
      })))]);
  }
  function chart() {
    const lines = S.lines(), none = !lines.length, els = S.lineEls(), box = $(none ? 'oChart' : 'lines'); if (!none) wants = false;
    $('o-lyrics').classList.toggle('bare', none && !wants); $('oNoPaste').hidden = !none; $('oFind').hidden = !S.finds();
    const key = JSON.stringify([bars, parts, lines, S.sung().length, S.chords().map(c => [c[0], S.named(c[1])])]), same = dressed === (els[0] || null);
    if (same && (key === charted || (!none && fixing()))) return;         // while the timing is being fixed nothing moves under the finger
    charted = key; dressed = els[0] || null; cells = []; was.bar = null; const top = box.scrollTop;
    if (none) box.replaceChildren(...(bars.length ? grid(bars.map((b, i) => i)) : [el('p', '', {className: 'none', textContent: 'No beats were found in this song, so its bars cannot be drawn.'})]));
    else { $('oChart').replaceChildren(); dress(lines, els); }
    box.scrollTop = top;                                    // drawn again under someone reading: stay where they were
  }
  function dress(lines, els) {
    const words = lines.map(l => l.kind === 'sung' ? l.text.split(/([\s\u2013\u2014]+)/).map(w => ({w, code: /^[\s\u2013\u2014]*$/.test(w) ? null : Lyrics.mark(w)})) : []), next = lines.map((_, i) => lines.find((l, j) => j > i && l.t !== null)?.t ?? length());
    const got = One.sheet(lines.map((l, i) => l.t === null ? l : {...l, at: One.wordTimes(words[i].filter(x => x.code !== null).map(x => x.code), S.sung(), l.t, next[i])}), bars, S.chords(), S.perBar());
    $('lines').querySelectorAll('.gap').forEach(g => g.remove());
    const above = names => el('i', '', {textContent: names.map(S.named).join(' ')});
    lines.forEach((l, i) => {
      if (l.kind !== 'sung') return; const over = new Map(got.over[i] || []); let k = 0;
      const out = words[i].map(({w, code}) => { if (code === null) return w; const n = over.get(k++); return el('span', '', {className: 'w'}, ...(n ? [above(n)] : []), w); });
      if (over.has(k)) out.push(' ', el('span', '', {className: 'w'}, above(over.get(k))));
      els[i].replaceChildren(...out); els[i].setAttribute('aria-label', l.text);
    });
    for (const b of got.breaks) { const g = el('div', '', {className: 'gap'}, ...grid(b.bars, b.named || parts.findLast(s => s[0] <= bars[b.bars[0]][1])?.[0] < bars[b.bars[0]][0] - 1)); if (b.after < 0) $('lines').prepend(g); else els[b.after].after(g); }
    if (got.breaks.length && lines.every(l => l.t === null)) $('lines').prepend(el('div', '', {className: 'gap'}, el('p', '', {className: 'none', textContent: 'The chords are below the words until the lines have times.'})));
  }
  function follow(now) {
    const lines = S.lines(), box = $(lines.length ? 'lines' : 'oChart'), c = cells[was.bar]; if (!c || !box.clientHeight) return;
    if (lines.length && (fixing() || lines.every(l => l.t === null))) return;      // words still to be timed stay where they are
    const y = Math.max(0, c.offsetTop - box.clientHeight * 0.3);
    if (now || Math.abs(box.scrollTop - y) > box.clientHeight * 0.25) box.scrollTo({top: y, behavior: now || still.matches ? 'auto' : 'smooth'});
  }
  function panes() {
    waves(); staffTaps();
    for (const id of ['oChart', 'lines']) for (const n of ['pointerdown', 'touchmove', 'wheel']) $(id).addEventListener(n, () => { free = performance.now() + L.wait; held = true; }, {passive: true});
  }

  // ---- what moves with the song; only what changed is written
  const was = {}, marks = [];                              // marks: where the song is, on each row; moved one by one, since a shared value would restyle every row
  const set = (k, v, f) => { if (was[k] !== v) { was[k] = v; f(v); } };
  function moved(p = S.pos()) {
    const all = length(); if (!all) return; if (X.drag !== null) p = X.drag;
    const x = Math.round(p / all * X.w * 2) / 2, part = parts.findLastIndex(s => s[0] <= p + 0.02), ring = X.loop || S.loop();
    set('x', x, () => { $('oHead').style.transform = `translateX(${x}px)`; for (const m of marks) m.style.transform = `translateX(${(p / all * 100).toFixed(2)}%)`; });
    wayBack(); set('look', close() && now_().panes.includes('tracks'), on => { $('oLook').hidden = !on; }); near(p, all); sing(p);
    set('part', part, () => [...$('oParts').children].forEach((b, i) => b.classList.toggle('on', i === part || !parts.length)));
    set('place', part + '|' + Math.floor(p) + '|' + Math.floor(all), () => {
      const name = part < 0 ? '' : parts[part][2], time = clock(p) + ' of ' + clock(all), [a, b] = $('oWhere').children; a.textContent = name; b.textContent = (name ? ', ' : '') + time;
      const s = $('oStrip'); s.setAttribute('aria-valuemax', Math.floor(all)); s.setAttribute('aria-valuenow', Math.floor(p)); s.setAttribute('aria-valuetext', (name ? name + ', ' : '') + time);
    });
    set('ring', ring ? ring.join() : '', () => {
      const r = $('oRing'); r.hidden = !ring; $('oLoop').setAttribute('aria-pressed', !!ring);
      const l = $('tLoop'); if (l) l.hidden = !ring; was.lens = null;
      if (ring) for (const x of [r, l]) if (x) { x.style.left = ring[0] / all * 100 + '%'; x.style.width = (ring[1] - ring[0]) / all * 100 + '%'; }
    });
    const list = S.chords(), next = list.findLastIndex(c => c[0] <= p + 0.02);
    set('then', next, () => $('oThen').replaceChildren(...One.coming(list, p, 4).slice(1).map(n => el('span', '', {textContent: S.named(n)}))));
    const bar = One.at(bars, p);
    if (was.bar !== bar) { cells[was.bar]?.classList.remove('on'); cells[bar]?.classList.add('on'); const first = was.bar == null; was.bar = bar; if (first) { if (performance.now() > free) follow(true); } else if (performance.now() > free) follow(); }
    if (held && performance.now() > free) { held = false; follow(); }
  }
  L.meters = (_, p, on) => { going = on; if (dur !== S.dur()) { if (!close()) lens.win = [0, 0]; dur = S.dur(); L.changed(); picture(); } moved(p); };

  // the notes: a soloed voice without the others, on the whole height
  let ranged = [];
  const pressed = k => S.rows.filter(t => $(k + t.id)?.getAttribute('aria-pressed') === 'true').flatMap(t => owners(t.id));
  L.only = () => fixingNotes ? (part && S.notes()[part]?.length ? [part] : null) : One.voices(pressed('s-'), S.notes());
  L.show = (sounds, only) => fixingNotes ? {...sounds, [part]: true} : One.drawn(sounds, only, pressed('s-').length > 0, pressed('m-'));
  L.range = only => { const k = only ? only.join() : ''; if (ranged[0] !== k || ranged[1] !== S.notes()) ranged = [k, S.notes(), One.range(only, S.notes())]; return ranged[2]; };

  // ---- sheet music, and fixing notes: one part at a time, in either picture
  const DO = [['up', 'Up'], ['down', 'Down'], ['longer', 'Longer'], ['shorter', 'Shorter'], ['after', 'Add after'], ['delete', 'Delete'], ['done', 'Leave it']];
  let how = 'lines', fixingNotes = false, part = null, picked = null, spot = null;      // picked: the note being fixed; spot: an empty place tapped, as the note that would go there
  let read_ = false, fixes = [], past = [], keeper = null, told = '', gone = '', soloed = '', grid_ = [], sung = null, counted = null;      // sung: how the song is sung, from the found notes, so one fix does not rewrite the rest; counted: the beats it was worked out from
  const keepHow = () => { try { localStorage.setItem('split-player-notes-' + S.song.slug, how); } catch (e) {} };
  const holder = k => S.rows.find(t => S.shown(t.id) && owners(t.id).some(id => id.replace(/_clean$/, '') === k))?.id ?? k;      // the row that plays this voice
  const named = k => { const t = S.rows.find(t => t.id === k); return t ? t.name : cap(k); };
  const singers = () => VOICES.filter(k => (S.notes()[k]?.length || S.found()[k]?.length) && S.rows.some(t => t.id === k));
  const lineup = () => S.notes()[part] || [];
  L.mend = found => NoteFix.apply(found, fixes);
  L.foundNotes = () => {
    read_ = true; grid_ = []; sung = null; try { if (localStorage.getItem('split-player-notes-' + S.song.slug) === 'staff') how = 'staff'; } catch (e) {}
    const key = 'harmony-mixer-' + S.song.slug + '-notes';
    keeper = saver({claude: window.claude, field: 'notes', read: NoteFix.read, write: NoteFix.pack, wait: 10000,
      local: {get: () => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }, set: v => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }},
      show: v => { fixes = v || []; past = []; picked = spot = null; ranged = []; S.renote(); notes(); }, say: t => { told = t; if (keeper) notes(); }});
    keepMoves();
  };
  function put(next, now) {
    if (!keeper?.ready()) return notes();
    past.push(fixes); fixes = next; keeper.save(fixes.length ? fixes : null); spot = null; S.renote();
    picked = now ? lineup().find(n => n === now) || lineup().find(n => n[0] === now[0] && n[2] === now[2]) || null : null; ranged = []; notes(); draw_();
  }
  function undo() { if (!past.length || !keeper?.ready()) return; fixes = past.pop(); keeper.save(fixes.length ? fixes : null); picked = spot = null; ranged = []; S.renote(); notes(); }
  const partOf = f => NoteFix.seen(S.found(), S.cleaned, f), home = n => NoteFix.home(S.found(), S.cleaned, part, n);      // with the clean-up's moves
  function asFound() { const next = NoteFix.without(fixes, part, partOf); if (next.length !== fixes.length) put(next, null); }
  const draw_ = () => { if (!S.playing()) L.redraw(); };
  const lines_ = () => grid_.length ? grid_ : (grid_ = NoteFix.grid(S.beats(), length()));
  // what each button would make of the picked note; null when it cannot
  function would(k) {
    if (!picked) return null; const l = lineup();
    return k === 'up' ? NoteFix.bend(picked, 1) : k === 'down' ? NoteFix.bend(picked, -1) : k === 'longer' ? NoteFix.stretch(l, picked, 1, lines_()) : k === 'shorter' ? NoteFix.stretch(l, picked, -1, lines_()) : k === 'after' ? (n => n && home(n) ? n : null)(NoteFix.after(l, picked, lines_())) : k === 'add' ? null : picked;
  }
  function fix(k) {
    if (k === 'done') { picked = spot = null; notes(); return draw_(); }
    if (k === 'add') { if (spot) { const n = spot; put(NoteFix.change(S.found(), fixes, home(n), null, n), n); S.hear(n[0], n[2]); } return; }
    const n = would(k); if (!n) return; const v = k === 'after' ? home(n) : NoteFix.owner(L.mend(S.found()), part, picked);
    put(NoteFix.change(S.found(), fixes, v, k === 'after' ? null : picked, k === 'delete' ? null : n), k === 'delete' ? null : n);
    if (k !== 'delete' && k !== 'longer' && k !== 'shorter') S.hear(n[0], n[2]);
  }
  // a tap in either picture: on a note, or on nothing at time t and pitch m; true when the page has nothing left to do
  L.tapped = (k, note, t, m) => {
    if (!fixingNotes) return false; if (S.playing()) $('play').click(); free = performance.now() + L.wait; gone = '';
    if (note) { picked = note; spot = null; S.hear(Math.max(note[0], Math.min(note[1], t ?? note[0])), note[2]); }
    else { picked = null; spot = m === undefined ? null : NoteFix.at(lineup(), t, m, lines_());
      if (spot && !home(spot)) { const k = NoteFix.place(S.found(), S.cleaned, part, spot); gone = `The clean-up moved this stretch${k ? ' to the ' + named(holder(k)).toLowerCase() : ''}. ${k ? 'Add the note there.' : 'No note can be added here.'}`; spot = null; }
      if (spot) S.hear(spot[0], spot[2]); }
    notes(); L.redraw(); return true;
  };
  L.over = (c, xx, yy) => {
    const n = picked || spot; if (!fixingNotes || !n) return; const y = yy(n[2]), x = xx(n[0]), w = Math.max(6, xx(n[1]) - x);
    c.globalAlpha = 1; c.strokeStyle = css('--edge'); c.lineWidth = 3; c.setLineDash(spot ? [5, 4] : []); c.beginPath(); c.roundRect(x - 4, y - 10, w + 8, 20, 10); c.stroke(); c.setLineDash([]); c.lineWidth = 1;
  };
  function pick(k) {
    gone = '';
    if (how === 'lines' && !fixingNotes) return $('s-' + k).click();
    if (k === part) return; const from = $('s-' + holder(part)), on = from?.getAttribute('aria-pressed') === 'true'; part = k; picked = spot = null; ranged = [];
    if (on) { const to = $('s-' + holder(k)); soloed = k; if (to !== from) { from.click(); if (to.getAttribute('aria-pressed') !== 'true') to.click(); } }
    notes(); draw_();
  }
  // the buttons and words of the view as things stand now
  function notes() {
    if (!read_ || !$('nSolo')) return; const all = singers(), solo = One.voices(pressed('s-'), S.notes()), one = solo?.length === 1 ? solo[0] : '';
    if (one !== soloed) { soloed = one; if (one && one !== part) { part = one; picked = spot = null; } }
    if (!all.includes(part)) part = all[0] ?? null;
    if (picked && !lineup().includes(picked)) picked = null;
    const plain = how === 'lines' && !fixingNotes, ok = !!keeper?.ready(), T = (id, k, v) => { if ($(id)[k] !== v) $(id)[k] = v; };
    T('nHow', 'hidden', !all.length); T('nFix', 'hidden', !all.length); T('nPrint', 'hidden', !all.length || how !== 'staff' || fixingNotes); for (const k of ['lines', 'staff']) $('n-to-' + k).setAttribute('aria-pressed', k === how);
    T('nFix', 'textContent', fixingNotes ? 'Done' : 'Fix notes'); $('nFix').setAttribute('aria-pressed', fixingNotes); T('nUndo', 'hidden', !fixingNotes); T('nUndo', 'disabled', !past.length || !ok);
    T('roll', 'hidden', how !== 'lines'); T('nStaff', 'hidden', how !== 'staff');
    $('oSingers').classList.toggle('one', !plain); $('oSingers').setAttribute('aria-label', plain ? 'Solo a voice' : 'Which part');
    for (const b of $('oSingers').querySelectorAll('[id^=solo-]')) { const id = b.id.slice(5), t = named(id); T(b.id, 'textContent', plain ? 'Solo ' + t.toLowerCase() : t); T(b.id, 'hidden', !plain && !all.includes(id)); b.setAttribute('aria-pressed', plain ? $('s-' + id).getAttribute('aria-pressed') : id === part); }
    T('nSolo', 'hidden', plain); $('nSolo').setAttribute('aria-pressed', part && $('s-' + holder(part))?.getAttribute('aria-pressed') === 'true');
    T('nFound', 'hidden', !fixingNotes); T('nFound', 'disabled', !ok || !fixes.some(f => partOf(f) === part));
    T('oSingers', 'hidden', !!(picked || spot)); T('nDo', 'hidden', !(picked || spot));
    for (const [k] of DO) { const b = $('n-' + k); if (k === 'after') { T('n-after', 'textContent', spot ? 'Add a note here' : 'Add after'); b.onclick = () => fix(spot ? 'add' : 'after'); } T('n-' + k, 'hidden', !!spot && !['after', 'done'].includes(k)); b.disabled = k !== 'done' && (!ok || (!spot && !would(k))); }
    const n = picked || spot, name = part ? named(part) : ''; T('nSay', 'hidden', !fixingNotes && how === 'lines');
    T('nSay', 'textContent', (how === 'staff' && staffSay) || (!fixingNotes ? '' : [gone && !n ? gone : n ? `${S.noteName(n[2])}, ${name.toLowerCase()}, at ${clock(n[0])}.` : how === 'lines' ? `Tap a note of the ${name.toLowerCase()} to fix it, or an empty place to add one.` : `Tap a note of the ${name.toLowerCase()} to fix it.`, told].filter(Boolean).join(' ')));
    if (how === 'staff') staff();
  }

  // the part as sheet music, drawn again when anything in it changes and only while it is looked at
  const ABC = 'https://cdnjs.cloudflare.com/ajax/libs/abcjs/6.4.4/abcjs-basic-min.js';
  let loading = null, staffed = '', staffSay = '', heads = [], bars_ = [], lit = [], litKey = '';      // heads: [note, its drawn pieces]; bars_: [start, line]
  function library() {
    return loading ||= new Promise((ok, no) => { const s = el('script', '', {src: ABC, crossOrigin: 'anonymous', integrity: 'sha512-hx3dWycidsM9DGlvzbYPs1FzMBkYp6OFyfSvQNdMNNKeXstRI1/geDx+jbzIU58qf7nmHyqByMSlcND92gQwBg==', onload: () => window.ABCJS ? ok() : no(), onerror: no}); document.head.append(s); setTimeout(no, 20000); });
  }
  function staff() {
    const box = $('nStaff'), w = box.clientWidth - 16; if (w < 100 || !part) return;
    if (!window.ABCJS) { const tell = t => { staffSay = t; $('nSay').textContent = t; }; tell('Loading the sheet music…'); library().then(() => { staffSay = ''; staffed = ''; notes(); }, () => { loading = null; tell('The sheet music could not load. Check the connection, then tap Sheet music again.'); }); return; }
    const beats = S.beats(), l = lineup(), key = S.song.key && Number.isInteger(S.song.key.tonic) ? S.song.key : {tonic: S.home(), minor: false};
    const now = JSON.stringify([part, w, S.semis(), key, parts, bars, beats.length, l]); if (now === staffed) return light();
    staffed = now; const same = box.dataset.part === part, top = same ? box.scrollTop : 0; box.dataset.part = part; heads = []; bars_ = []; lit = []; litKey = '';
    const all = VOICES.filter(k => S.found()[k]?.length); if (beats.length > 2) sung ||= Staff.manner(all.map(k => S.found()[k]), beats);
    const m = sung && Staff.part(l, beats, {per: S.perBar(), pickup: S.pickup(), how: {...sung, late: sung.late[all.indexOf(part)] ?? 0}, key, semis: S.semis()});
    if (!m) { $('nPaper').replaceChildren(el('p', '', {className: 'none', textContent: beats.length > 2 ? 'No notes in this part.' : 'No beat was found in this song, so it cannot be written as sheet music.'})); return; }
    const where = k => parts.findLastIndex(p => p[0] <= m.at[k] + 0.3), rows = Staff.lines(Staff.items(m), Math.max(9, (w - 60) / 20), where); let last = null;
    const a = Staff.abc(m, rows, k => { const s = where(k), t = `${One.at(bars, m.at[k] + 0.1) + 1}${s >= 0 && s !== last ? '  ' + parts[s][2] : ''}`; last = s; return t; });
    const [tune] = ABCJS.renderAbc($('nPaper'), a.text, {staffwidth: w - 8, paddingleft: 4, paddingright: 4, paddingtop: 4, paddingbottom: 60, add_classes: true, selectTypes: false, format: {annotationfont: 'Figtree 14', tempofont: 'Figtree 14', voicefont: 'Figtree 14'}});
    // each drawn note, by its place in the text
    const at = new Map(l.map(n => [n, []])); let r = 0;
    for (const line of tune.lines) for (const st of line.staff || []) {
      const from = rows[r]?.[0].bars[0]; let y = null;
      for (const v of st.voices) for (const e of v) { if (e.el_type !== 'note' || !e.abselem) continue; const els = (e.abselem.elemset || []).filter(x => x?.getBoundingClientRect); if (y === null && els[0]) y = els[0]; for (const [p, i] of a.spots) if (p >= e.startChar && p < e.endChar) at.get(l[i])?.push(...els); }
      if (from !== undefined && y) bars_.push([m.at[from], y]); r++;
    }
    heads = [...at].filter(x => x[1].length); box.scrollTop = top; light(); if (!same) sing(S.pos(), true);
  }
  // the note being sung and the one being fixed
  let singing = null, line_ = -1;
  function light() {
    const key = heads.findIndex(h => h[0] === singing) + '|' + heads.findIndex(h => h[0] === picked); if (key === litKey) return; litKey = key;
    for (const e of lit) e.classList.remove('sung', 'picked'); lit = [];
    for (const [n, els] of heads) for (const [c, on] of [['sung', n === singing], ['picked', n === picked]]) if (on) for (const e of els) { e.classList.add(c); lit.push(e); }
  }
  function sing(p, now) {
    if (how !== 'staff' || !heads.length || !$('nStaff').clientHeight) return;
    singing = heads.findLast(h => h[0][0] <= p + 0.02 && h[0][1] > p)?.[0] ?? null; light();
    const k = bars_.findLastIndex(b => b[0] <= p + 0.05); if ((k === line_ && !now) || picked || performance.now() < free) return; line_ = k;
    const box = $('nStaff'), e = bars_[Math.max(0, k)]?.[1]; if (!e) return; const y = e.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - box.clientHeight * 0.3;
    box.scrollTo({top: Math.max(0, y), behavior: now || still.matches ? 'auto' : 'smooth'});
  }
  function staffTaps() {
    const box = $('nStaff'); for (const n of ['pointerdown', 'touchmove', 'wheel']) box.addEventListener(n, () => { free = performance.now() + L.wait; line_ = -2; }, {passive: true});
    box.addEventListener('click', e => {
      let best = null, near = 24; for (const [n, els] of heads) for (const x of els) { const b = x.getBoundingClientRect(), d = Math.hypot(Math.max(0, b.left - e.clientX, e.clientX - b.right), Math.max(0, b.top - e.clientY, e.clientY - b.bottom)); if (d < near) { near = d; best = n; } }
      if (best && (fixingNotes || !S.playing())) { if (S.playing()) $('play').click(); S.go(Math.max(0, best[0] - 0.5)); }      // Play then starts just before it
      if (!L.tapped(part, best, best?.[0]) && best) S.hear(best[0], best[2]);
    });
    new ResizeObserver(() => { if (S && how === 'staff') notes(); }).observe(box);
  }

  // ---- the page to print, on the screen first: his notes as fixed and in his key, with the words and chords he sees
  const print_ = {how: 'together', words: true, chords: true}; let named_ = '';
  // the saved lyrics, word by word, each with when it is sung
  function wordsSung() {
    const l = S.lines(); return l.flatMap((x, i) => {
      if (x.kind !== 'sung' || x.t === null) return []; const w = x.text.split(/[\s\u2013\u2014]+/).map(text => ({text, code: Lyrics.mark(text)})).filter(x => x.code !== null);
      const at = One.wordTimes(w.map(x => x.code), S.sung(), x.t, l.find((y, j) => j > i && y.t !== null)?.t ?? length()); return w.map((x, k) => ({text: x.text, t: at[k], code: x.code}));
    });
  }
  let page_ = null;                                         // what the page was made from, and what Printing.draw says is where on it, with parts, sung: the words of the song, and at: the note each is under
  // still: the same page with a word moved, drawn at once and in place
  function sheets(still) {
    const all = singers().filter(k => S.notes()[k]?.length), beats = S.beats(), words = wordsSung(), say = t => { $('pSay').textContent = t; }, found = VOICES.filter(k => S.found()[k]?.length);
    if (!words.length || !print_.words) moving = false;
    for (const k of ['together', 'each']) $('p-' + k).setAttribute('aria-pressed', print_.how === k); for (const k of ['words', 'chords']) $('p-' + k).setAttribute('aria-pressed', print_[k] && !(k === 'words' && !words.length)); $('p-words').disabled = $('pMove').disabled = !words.length;
    $('pHow').hidden = all.length < 2;
    const draw = () => {
      if ($('oPaper').hidden) return; if (beats.length > 2) sung ||= Staff.manner(found.map(k => S.found()[k]), beats);
      const key = S.song.key && Number.isInteger(S.song.key.tonic) ? S.song.key : {tonic: S.home(), minor: false}, keyed = One.keyName(S.chords(), S.home(), S.semis(), S.song.key), moved = S.semis(), given = all.map(k => ({id: k, name: named(k), notes: S.notes()[k], late: sung?.late[found.indexOf(k)] ?? 0}));
      const pages = !sung ? [] : Printing.pages({how: print_.how, sung, beats, key, semis: moved, per: S.perBar(), pickup: S.pickup(), sections: parts, number: t => One.at(bars, t) + 1, words: print_.words ? words : [], moves,
        chords: print_.chords ? S.chords().map(c => [c[0], S.named(c[1])]) : null, parts: given});
      const about = [...(keyed ? ['Key of ' + keyed] : []), ...(moved ? [`${Math.abs(moved)} half step${Math.abs(moved) === 1 ? '' : 's'} ${moved > 0 ? 'up' : 'down'} from the recording`] : []), ...(print_.chords && S.capo() ? ['Chord shapes for capo ' + S.capo()] : [])];
      if (!still) fitPaper(); page_ = Object.assign(Printing.draw($('pPages'), pages, {title: S.song.title, about}), {parts: given, sung: words}); loose = false; $('pGo').disabled = !pages.length;
      say(pages.length ? (words.length ? '' : 'No lyrics are saved for this song, so the page has no words.') : 'There is nothing to write as sheet music in this song.'); aim();
    };
    if (still) return draw();
    $('pGo').disabled = true; $('pPages').replaceChildren(); page_ = null; aim(); say('Drawing the page\u2026');
    library().then(() => new Promise(r => setTimeout(r, 30))).then(draw).catch(e => { loading = window.ABCJS ? loading : null; say(window.ABCJS ? 'The page could not be drawn.' : 'The sheet music could not load. Check the connection, then try again.'); if (window.ABCJS) throw e; });
  }
  const fitPaper = () => { const fit = ($('pView').clientWidth - 16) / (Printing.PAPER + 56); $('pPages').style.zoom = Math.min(1.25, moving ? Math.max(0.9, fit) : fit); };      // moving words, large enough to tap: a phone then shows part of a line
  function paper_(on) {
    if (on === !$('oPaper').hidden) return; $('oPaper').hidden = !on; $('one').inert = on; moving = false; target = null;
    if (on) { named_ = document.title; document.title = S.song.title + ' - vocal parts'; if (S.playing()) $('play').click(); sheets(); $('pShut').focus({preventScroll: true}); } else { document.title = named_; $('pPages').replaceChildren(); page_ = null; $('nPrint').focus({preventScroll: true}); }      // the title is what a saved PDF is called
  }
  addEventListener('resize', () => { if (laid && !$('oPaper').hidden) fitPaper(); });

  // ---- moving the words on the page: tap one, then the arrows. The moves are kept with the song (placing.js)
  let moves = [], before = [], mover = null, said = '', moving = false, target = null, lit_ = [], loose = false;      // target: the word tapped, {v, i}; loose: words were moved and the lines not laid out again yet
  function keepMoves() {
    const key = 'harmony-mixer-' + S.song.slug + '-words';
    mover = saver({claude: window.claude, field: 'words', name: 'word places', read: Placing.read, write: Placing.read,
      local: {get: () => { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }, set: v => { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }},
      show: v => { moves = v || []; before = []; if (page_) steady(() => sheets(true)); }, say: t => { said = /^(Saving|Saved|Kept on this device\.$)/.test(t) ? '' : t; if (laid) aim(); }});
  }
  const spot_ = () => page_ && target ? page_.at[target.v]?.[target.i] ?? -1 : -1;
  // the note an arrow would take the word to, or null: one that is on the page, and not past another word
  function next_(dir) { if (spot_() < 0) return null; const {v, i} = target, j = Placing.step(page_.at[v], i, dir, page_.parts.find(p => p.id === v).notes.length); return j !== null && page_.notes[v]?.has(j) ? j : null; }
  // the word tapped, its note, and what can be done with it
  function aim() {
    for (const e of lit_) e.classList.remove('aimed'); lit_ = []; if (page_) page_.at = Placing.spread(page_.sung, page_.parts, moves);
    const at = page_?.words.find(w => target && w.v === target.v && w.i === target.i), on = moving && at; if (page_ && !at) target = null;
    $('oPaper').classList.toggle('moving', moving); $('pMove').setAttribute('aria-pressed', moving); $('pTools').hidden = !moving; $('mUndo').disabled = !before.length || !mover?.ready();
    for (const [k, dir] of [['mLeft', -1], ['mRight', 1]]) $(k).disabled = !on || !mover?.ready() || next_(dir) === null; if (!moving) return;
    if (on) { const {v, i} = target, note = page_.at[v][i]; lit_ = [at.el, ...(page_.notes[v].get(note) || [])]; for (const e of lit_) e.classList.add('aimed'); }
    const p = on && page_.parts.find(p => p.id === target.v), wall = on && [-1, 1].find(d => next_(d) === null && page_.at[target.v].some((j, k) => j === spot_() && (k - target.i) * d > 0));
    $('mSay').textContent = said || (on ? `\u201c${page_.sung[target.i].text}\u201d, ${p.name}, bar ${One.at(bars, p.notes[spot_()][0] + 0.1) + 1}${wall ? `. To go ${wall > 0 ? 'right' : 'left'}, move the word ${wall > 0 ? 'after' : 'before'} it first.` : ''}` : 'Tap a word, then move it with the arrows.');
  }
  // the word jumps to its note at once; the lines are laid out again when he is done, or before printing, which on a phone takes a second or more
  function place_(next) {
    moves = next; mover.save(moves.length ? moves : null); if (page_.move(Placing.spread(page_.sung, page_.parts, moves))) { loose = true; aim(); } else steady(() => sheets(true)); inView();
  }
  const settle = () => { if (loose && page_) sheets(true); };
  addEventListener('beforeprint', settle);
  function shift(dir) { const j = next_(dir); if (j === null || !mover?.ready()) return; before.push(moves); place_(Placing.change(page_.sung, page_.parts, moves, target.v, target.i, j)); }
  function unshift_() { if (before.length && mover?.ready()) place_(before.pop()); }
  function inView() {
    const e = lit_[0]; if (!e) return; const b = e.getBoundingClientRect(), box = $('pView'), v = box.getBoundingClientRect(), off = (a, z, lo, hi) => a < lo + 48 ? a - lo - 48 : z > hi - 48 ? z - hi + 48 : 0;
    box.scrollBy(off(b.left, b.right, v.left, v.right), off(b.top, b.bottom, v.top, v.bottom));
  }
  // whatever changes, the line he was looking at stays where it is
  function steady(change) {
    const box = $('pView'), top = box.getBoundingClientRect().top, x = box.scrollLeft, lines = () => [...$('pPages').querySelectorAll('.page')].map(p => [...p.querySelectorAll('.line')]);
    let page = -1, line = null; lines().some((l, i) => { line = l.find(e => e.getBoundingClientRect().bottom > top + 20); page = i; return line; }); const was = line?.getBoundingClientRect().top, t = line?.start;
    change(); if (!line) return; const now = lines()[page]?.findLast(e => e.start <= t + 0.01); if (now) box.scrollTop += now.getBoundingClientRect().top - was; box.scrollLeft = moving ? x : 0;
  }
  function moving_(on) {
    if (on && !print_.words) { print_.words = true; moving = true; return sheets(); }
    steady(() => { moving = on; if (!on) settle(); aim(); fitPaper(); });
  }
  function tapWord(e) {
    if (!moving || !page_) return; let best = null, near = 28;
    for (const w of page_.words) { const b = w.el.getBoundingClientRect(), d = Math.hypot(Math.max(0, b.left - e.clientX, e.clientX - b.right), Math.max(0, b.top - e.clientY, e.clientY - b.bottom)); if (d < near) { near = d; best = w; } }
    target = best && {v: best.v, i: best.i}; aim();
  }

  // the chords, the sections, the words, the key or the speed are not what they were
  L.changed = () => {
    if (!S) return;
    if (counted !== S.beats()) { counted = S.beats(); grid_ = []; sung = null; }
    parts = S.parts(); bars = One.bars(S.bars(), length()); was.then = was.x = was.ring = was.lens = null; blocks(); edges(); chart();
    const key = One.keyName(S.chords(), S.home(), S.semis(), S.song.key), speed = Math.round(S.rate() * 100) + '%', t = $('oTune');
    const moved_ = S.semis() ? (S.semis() > 0 ? '+' : '−') + Math.abs(S.semis()) : '';
    t.replaceChildren(el('span', '', {textContent: speed + (key || moved_ ? ', ' + (key || 'key ' + moved_) : '')}), ...(S.capo() ? [el('span', '', {textContent: 'capo ' + S.capo()})] : []));
    notes(); t.setAttribute('aria-label', `Speed ${speed}${key ? ', key ' + key : ''}${S.capo() ? ', capo ' + S.capo() : ''}. Change these, or set a loop`);
    if (!live) { live = true; const v = store(); show(VIEWS.includes(v) ? v : 'mix'); }
    moved();
  };

  // ---- every part, or one part large, over the whole song or a stretch of it
  let lens = {part: null, win: [0, 0]}, going = false, digging = 0, touched = false; const sharp = {};      // sharp: each part's loudness, block by block, worked out only where it is looked at
  const seen = id => $(id).clientWidth > 0;
  function look(act) {
    if (!dur) return; const last = lens.part; if (act.zoom) act.at = S.pos(); lens = One.lens(lens, act, dur); was.lens = null; if (act.whole) free = 0;
    $('tAll').hidden = !!lens.part; $('tOne').hidden = !lens.part; wayBack(); rows(); moved(); even();
    if (act.open) { free = 0; $('tBack').focus({preventScroll: true}); }
    if (act.back) { $('t-' + last)?.firstChild.focus({preventScroll: true}); }
  }
  const close = () => dur > 0 && lens.win[1] - lens.win[0] < dur - 0.01;
  // the way back to the whole song, under all the parts; it comes and goes only when no finger is down, since the lines make room for it
  function wayBack() { const on = close() && !lens.part; if (!touched && $('tBar').hidden === on) { $('tBar').hidden = !on; $('o-tracks').classList.toggle('close', on); was.lens = null; } }
  // where the sections meet, down through every line
  function edges() {
    const all = length(); if (!all) return; const now = el('i', '', {className: 'mark'}), old = marks.findIndex(m => m.parentNode === $('tLong')); if (old >= 0) marks.splice(old, 1); marks.push(now);
    $('tLong').replaceChildren(el('i', 'tLoop', {hidden: true}), ...parts.filter(p => p[0] > 0).map(p => { const i = el('i', '', {className: 'edge'}); i.style.left = p[0] / all * 100 + '%'; return i; }), now);
  }
  function paper(c) { const w = c.clientWidth, h = c.clientHeight, d = Math.min(3, devicePixelRatio || 1), g = c.getContext('2d'), W = Math.round(w * d), H = Math.round(h * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); return [g, w, h]; }
  function lines() {
    if (!seen('tAll')) return; const all = length(), near_ = close();
    for (const r of $('tAll').querySelectorAll('.trow')) {
      const d = drawn[r.dataset.id], [g, w, h] = paper(r.lastChild); if (!d) continue; g.fillStyle = getComputedStyle(r).getPropertyValue('--c'); const half = h / 2 - 2;
      if (near_) { bars_of(d, r.dataset.id, w, all).forEach(([x, wide, v]) => { if (v > 0.05) g.fillRect(x, h / 2 - v * half, wide, 2 * v * half); }); continue; }
      const n = d.h.length;
      d.h.forEach((v, i) => { if (v > 0.05) g.fillRect(i * w / n, h / 2 - v * half, Math.max(1, w / n - 0.4), 2 * v * half); });
    }
  }
  // a part's loudness over the window, on a picture so wide: [x, width, height 0 to 1]; rough where the sound has not been gone through yet
  function bars_of(d, id, w, all) {
    if (sharp[id]?.of !== d) sharp[id] = {of: d, v: new Float32Array(Math.ceil(all / One.BLOCK)).fill(NaN)};
    const [a, b] = lens.win, len = b - a, cols = One.columns(sharp[id].v, lens.win, w / 1.5), rough = d.rough ||= One.loudest(d.own), step = cols.length > 1 ? (cols[1][0] - cols[0][0]) / len * w : w;
    const tall = One.shape(cols.map(([t, v]) => v === v ? v : rough[Math.min(rough.length - 1, Math.floor(t / all * rough.length))]), d.top, 46);
    if (!digging) digging = setTimeout(dig, 0);
    return cols.map(([t], i) => [(t - a) / len * w, Math.max(0.75, step - (step > 3 ? 0.5 : 0)), tall[i]]);
  }
  // the window goes with the song, but not under a finger, nor for five seconds after it
  function near(p, all) {
    const one = lens.part; if (!seen(one ? 'tOne' : 'tAll')) return; const w = one ? $('tWave').clientWidth : $('tOver').clientWidth; if (!(lens.win[1] > lens.win[0]) || lens.win[1] > all + 0.01) lens.win = [0, all]; const play = going && X.drag === null;
    if (play ? performance.now() > free : was.near !== p) lens.win = One.keep(lens.win, p, all, play); was.near = p;
    const [a, b] = lens.win, x = Math.round((p - a) / (b - a) * w * 2) / 2;
    set('lens', lens.part + '|' + Math.round(a / (b - a) * w * 2) + '|' + (b - a) + '|' + w, () => {
      if (one) closeup(); else { const l = $('tLong').style; l.width = all / (b - a) * 100 + '%'; l.transform = `translateX(${-a / all * 100}%)`; $('tAround').textContent = clock(a) + ' to ' + clock(b); lines(); }
      const k = $('oLook'); k.style.left = a / all * 100 + '%'; k.style.width = (b - a) / all * 100 + '%';
    });
    if (!one) return;
    set('tx', x < -1 || x > w + 1 ? null : x, x => { $('tNow').hidden = x === null; $('tNow').style.transform = `translateX(${x || 0}px)`; });
  }
  function closeup() {
    const d = drawn[lens.part], [g, w, h] = paper($('tPic')); if (!d || !w) return;
    const all = length(), [a, b] = lens.win, len = b - a, at = t => (t - a) / len * w, st = getComputedStyle($('tOne')), col = k => st.getPropertyValue(k).trim(), foot = h - 24, mid = 24 + (foot - 24) / 2, half = (foot - 24) / 2 - 2;
    const ring = X.loop || S.loop(); if (ring) { g.fillStyle = `rgba(${col('--mark')},.2)`; g.fillRect(at(ring[0]), 0, at(ring[1]) - at(ring[0]), foot); }
    g.fillStyle = col('--c'); bars_of(d, lens.part, w, all).forEach(([x, wide, v]) => { if (v > 0.02) g.fillRect(x, mid - v * half, wide, 2 * v * half); });
    g.font = '600 13px ' + css('--body'); g.textBaseline = 'middle';
    for (const [s, e, name] of parts) {
      if (e <= a || s >= b) continue; const x = Math.max(0, at(s));
      if (s > a) { g.fillStyle = `rgba(${col('--rule')},.4)`; g.fillRect(Math.round(x), 0, 1, foot); }
      g.fillStyle = col('--dim'); g.fillText(One.label(name, Math.min(w, at(e)) - x - 10, t => g.measureText(t).width), x + 6, 12);
    }
    g.font = '500 13px ' + css('--body'); g.fillStyle = col('--dim');
    for (const t of One.ticks(lens.win, w, 58)) { const x = at(t), s = clock(t), wide = g.measureText(s).width; g.fillRect(Math.round(x), foot, 1, 5); g.fillText(s, Math.max(0, Math.min(w - wide, x - wide / 2)), h - 8); }
    $('tSpan').textContent = clock(a) + ' to ' + clock(b); $('tOut').disabled = len >= all - 0.01; $('tIn').disabled = len <= One.LEAST + 0.01;
  }
  // the loudness still missing from the picture, a second of sound at a time, a few thousandths of a second at a go
  function dig() {
    digging = 0; if (!lens.part && !close()) return;
    const SEC = 50, t = performance.now(); let did = false, more = false;
    for (const id of lens.part ? [lens.part] : [...$('tAll').querySelectorAll('.trow')].map(r => r.dataset.id)) {
      const v = sharp[id]?.of === drawn[id] && sharp[id]?.v; if (!v) continue; const end = Math.min(v.length, Math.ceil(lens.win[1] / One.BLOCK)); let own = null;
      for (let k = Math.floor(lens.win[0] / One.BLOCK / SEC) * SEC; k < end; k += SEC) if (v[k] !== v[k]) {
        if (performance.now() - t >= 6) { more = true; break; }
        own ||= owners(id).map(o => S.buf(o)).filter(Boolean); if (!own.length) break; for (const b of own) One.fine(b.getChannelData(0), b.sampleRate, v, k, Math.min(v.length, k + SEC)); did = true;
      }
      if (more) break;
    }
    if (did) { if (lens.part) { if (seen('tOne')) closeup(); } else lines(); } if (more && !digging) digging = setTimeout(dig, 0);
  }
  function waves() {
    new ResizeObserver(() => { if (!S) return; lines(); was.lens = null; moved(); even(); }).observe($('o-tracks'));
    for (const k of ['o-mix', 'o-tracks']) $(k).addEventListener('scroll', () => { if ($('o-tracks').clientHeight) even($(k)); }, {passive: true});
    // a tap goes there, a slide moves along a picture that shows a stretch of the song, two fingers zoom it. Over all the parts the browser
    // keeps one finger up or down for itself, and a tap on a name is the name's
    const hands = (box, wide, own) => {
      const down = new Map(); let so = '', from = null, tap = false, left = -1e9;
      const spots = () => { const r = wide.getBoundingClientRect(); return [...down.values()].map(p => [p[0] - r.left, p[1]]); }, start = () => { from = {at: spots(), win: lens.win}; };
      box.addEventListener('pointerdown', e => {
        if (e.button > 0 || !dur || down.size > 1) return; if (!down.size) { so = ''; tap = own || e.target.tagName === 'CANVAS'; }
        down.set(e.pointerId, [e.clientX, e.clientY]); if (down.size > 1) so = 'pinch'; if (own || so) for (const id of down.keys()) box.setPointerCapture(id); touched = true; start(); if (own || so) free = Infinity;
      });
      box.addEventListener('pointermove', e => {
        if (!down.has(e.pointerId)) return; if (e.pointerType === 'mouse' && !e.buttons) return up(e);      // the mouse was let go of somewhere else
        down.set(e.pointerId, [e.clientX, e.clientY]); const p = spots(), w = wide.clientWidth, [a, b] = from.win;
        if (so === 'pinch') { if (p.length < 2) return; lens.win = One.pinch(from.at, p, from.win, w, dur); }
        else {
          const was_ = so; so = One.hand(so, [p[0][0] - from.at[0][0], p[0][1] - from.at[0][1]]); if (so !== 'slide') return;
          if (!was_) box.setPointerCapture(e.pointerId); if (!own && !close()) return; free = Infinity; lens.win = One.fit(a - (p[0][0] - from.at[0][0]) / w * (b - a), b - a, dur);
        }
        moved();
      });
      const up = e => {
        if (!down.has(e.pointerId)) return; const x = spots()[0][0]; down.delete(e.pointerId); left = performance.now();
        if (down.size) { so = 'slide'; start(); return; }                   // one finger of two is up: the other goes on moving the picture
        touched = false; if (free === Infinity) free = performance.now() + L.wait;
        if (e.type === 'pointerup' && !so && tap) { if (!own) free = 0; S.go(One.when(x, wide.clientWidth, lens.win)); } moved();
      };
      box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
      box.addEventListener('click', e => { if (so && performance.now() - left < 400) { e.stopPropagation(); e.preventDefault(); } so = ''; }, true);       // a slide or a pinch that began on a name does not open it
      for (const n of ['touchstart', 'touchmove']) box.addEventListener(n, e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, {passive: false});
      box.addEventListener('wheel', e => {                                  // two fingers on a laptop's touch pad
        if (!e.ctrlKey || !dur) return; e.preventDefault(); const w = wide.clientWidth, x = e.clientX - wide.getBoundingClientRect().left, k = Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.01), at = d => [[x - d, 0], [x + d, 0]];
        lens.win = One.pinch(at(100), at(100 * k), lens.win, w, dur); free = performance.now() + L.wait; moved();
      }, {passive: false});
    };
    hands($('tAll'), $('tOver'), false); hands($('tWave'), $('tWave'), true);
  }

  // ---- the mix: slide anywhere along a row, from the level it has; a tap, or a swipe up or down, changes nothing
  function slide(lev, input) {
    let from = null;
    lev.addEventListener('pointerdown', e => { if (e.button > 0 || !e.isPrimary) return; from = {x: e.clientX, y: e.clientY, v: +input.value, on: false}; });
    lev.addEventListener('pointermove', e => {
      if (!from) return; const far = e.clientX - from.x;
      if (!from.on) { if (Math.abs(far) < 6 || Math.abs(far) < Math.abs(e.clientY - from.y)) return; from.on = true; from.x = e.clientX; lev.setPointerCapture(e.pointerId); return; }
      const v = One.slid(from.v, far, lev.clientWidth); if (+input.value !== v) { input.value = v; input.dispatchEvent(new Event('input', {bubbles: true})); }
    });
    for (const n of ['pointerup', 'pointercancel']) lev.addEventListener(n, () => { from = null; });
  }
  // faintly along the foot of each row, where in the song it sounds; the last row stands for every part folded into it
  const drawn = {}; let drawing = 0;
  const owners = id => S.tracks().map(t => t.id).filter(t => S.row(t) === id);
  function picture() {
    clearTimeout(drawing); if (!dur) return;
    const rows = S.rows.filter(t => t.id !== 'click' && S.shown(t.id)), tracks = S.tracks(), got = new Map(), todo = [...tracks];
    const step = () => { const t = todo.shift(); if (t) { const e = S.env(t.id); if (e) got.set(t.id, e); drawing = setTimeout(step, 10); return; }
      const top = Math.max(-90, ...[...got.values()].flat());
      for (const r of rows) {
        const own = owners(r.id).filter(id => got.has(id)).map(id => got.get(id)), old = drawn[r.id];
        if (!own.length || (old && old.top === top && old.own.length === own.length && old.own.every((e, i) => e === own[i]))) continue;
        const h = One.shape(One.loudest(own), top, 46); drawn[r.id] = {top, own, h}; const c = el('canvas', '', {width: h.length * 2, height: 28}), g = c.getContext('2d');
        h.forEach((v, i) => { if (v > 0.05) g.fillRect(i * 2, 28 * (1 - v), 2, 28 * v); });
        $('trk-' + r.id).querySelector('.sound').style.setProperty('--shape', `url(${c.toDataURL()})`);
      }
      lines(); was.lens = null; moved(); };
    step();
  }
  function rows() {
    const shown_ = S.rows.filter(t => S.shown(t.id)); $('oStage').style.setProperty('--rows', shown_.length);
    const voices = shown_.filter(t => VOICES.includes(t.id)), box = $('oSingers'), key = voices.map(t => t.id).join();
    if (box.dataset.for !== key) { box.dataset.for = key; box.replaceChildren(...voices.map(t => { const b = el('button', 'solo-' + t.id, {onclick: () => pick(t.id)}); b.style.setProperty('--c', `var(${t.c})`); return b; }), el('button', 'nSolo', {textContent: 'Solo', onclick: () => $('s-' + holder(part)).click()}), el('button', 'nFound', {textContent: 'As found', onclick: asFound})); }
    notes();
    // the Tracks view has the same parts, but for the click
    const all = shown_.filter(t => t.id !== 'click'), list = $('tAll'), ids = all.map(t => t.id).join(), name = id => $('n-' + id).querySelector('b').textContent + (/_clean$/.test(id) ? ', clean' : ''), quiet = id => $('trk-' + id).classList.contains('muted');
    if (list.dataset.for !== ids) {
      list.dataset.for = ids; list.style.setProperty('--n', all.length); list.querySelectorAll('.trow').forEach(r => r.remove());
      list.prepend(...all.map(t => { const r = el('div', 't-' + t.id, {className: 'trow'}, el('button', '', {onclick: () => look({open: t.id})}), el('canvas', '', {role: 'img'})); r.dataset.id = t.id; r.style.setProperty('--c', `var(${t.c})`); return r; })); lines();
    }
    for (const t of all) { const r = $('t-' + t.id), n = name(t.id), [b, c] = r.children; r.classList.toggle('muted', quiet(t.id)); if (b.textContent !== n) { b.textContent = n; b.setAttribute('aria-label', n + ', alone and larger'); b.title = 'A closer look at ' + n; c.setAttribute('aria-label', 'Where ' + n + ' sounds'); } }
    if (!lens.part) return; const t = all.find(t => t.id === lens.part), o = $('tOne'); if (!t) return look({back: true});
    o.style.setProperty('--c', `var(${t.c})`); o.classList.toggle('muted', quiet(t.id)); $('tName').textContent = name(t.id); $('tPic').setAttribute('aria-label', 'Where ' + name(t.id) + ' sounds'); $('tSolo').setAttribute('aria-pressed', $('s-' + t.id).getAttribute('aria-pressed'));
  }
  L.begin = s => {
    S = s; lay(); titled(); songColor(); painted();
    for (const t of S.rows) {
      const row = $('trk-' + t.id), input = $('v-' + t.id), mark = el('i', '', {className: 'mark'}), lev = el('div', '', {className: 'lev'}, el('u'), el('i', '', {className: 'sound'}), mark, $('n-' + t.id), $('o-' + t.id), input);
      row.prepend(lev); marks.push(mark); slide(lev, input);
    }
    let shape = ''; const check = () => { rows(); const now = S.rows.map(t => S.shown(t.id) ? 1 : 0).join('') + S.tracks().length; if (dur && (now !== shape || S.tracks().some(t => S.env(t.id) && !Object.values(drawn).some(d => d.own.includes(S.env(t.id)))))) { shape = now; picture(); } };
    new MutationObserver(check).observe($('tracks'), {subtree: true, attributeFilter: ['aria-pressed', 'hidden', 'class']}); rows(); show('mix');
  };
  document.addEventListener('DOMContentLoaded', lay);
})();
