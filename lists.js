// His setlists on the app's first page: their names above the songs, one opened, its editing, and ticking songs into it. What they hold is kept by setlists.js.
// here(): the songs on this device. changed(): called after each change of his. done(): called when he is through with one.
'use strict';
function ListsPage({here, tag, clock, changed, done}) {
  const $ = i => document.getElementById(i), OPEN = 'split-player-setlist-open', ground = s => (here().find(h => h.slug === s) || {card: {}}).card.ground;
  const count = n => n === 1 ? '1 song' : n + ' songs', FEW = 15;                // with more songs than this there is a box to find one
  let id = null, mode = null, held = false; try { id = localStorage.getItem(OPEN); } catch (e) {}
  const now = () => id && Setlists.get(localStorage, id), known = s => here().some(h => h.slug === s);
  const button = (text, how, kind = '') => { const b = tag('button', text); b.type = 'button'; b.className = kind; b.onclick = how; return b; };
  function choose(k) { id = k; try { if (k) localStorage.setItem(OPEN, k); else localStorage.removeItem(OPEN); } catch (e) {} draw(); }
  // editing, ticking and naming a new one are a step of their own, so the phone's back button leads out of them and not out of the app
  function enter(m) { if (mode) history.replaceState({mode: m}, ''); else history.pushState({mode: m}, ''); mode = m; draw(); scrollTo(0, 0); }
  const leave = () => history.back();
  addEventListener('popstate', () => { if (!mode) return; mode = null; draw(); scrollTo(0, 0); done(); });
  if (history.state && history.state.mode) history.back();             // the page was loaded again in the middle of one: that step is over

  function head(title, line, ...buttons) { const d = tag('div'), t = tag('div'), p = tag('p', line); d.className = 'head'; t.append(tag('h2', title), p); d.append(t, ...buttons); return d; }
  function row(kind, s, first, last) {
    const r = tag(kind), d = tag('div'), g = ground(s.slug), on = known(s.slug), song = here().find(h => h.slug === s.slug); r.className = on ? 'row' : 'row gone'; if (on) r.dataset.ground = g || 0;
    d.append(tag('h3', song ? song.card.title : s.title), tag('p', [s.seconds && clock(s.seconds), on ? song.card.bpm && song.card.bpm + ' bpm' : 'not on this device'].filter(Boolean).join(' · '))); r.append(first, d, ...(last ? [last] : [])); return r;
  }
  const rows = (songs, make) => { const o = tag('ol'); o.className = 'rows'; o.append(...songs.map((s, i) => { const li = tag('li'); li.dataset.slug = s.slug; li.append(make(s, i)); return li; })); return o; };

  function look(l) {
    const long = l.songs.reduce((n, s) => n + s.seconds, 0), missing = l.songs.some(s => !known(s.slug)), out = [head(l.name, [count(l.songs.length), long && Math.max(1, Math.round(long / 60)) + ' min'].filter(Boolean).join(' · '), button('Edit', () => enter('edit')), button('Add songs', () => enter('pick'), 'strong'))];
    if (!l.songs.length) out.push(note('No songs in it yet. Tap "Add songs".'));
    out.push(rows(l.songs, (s, i) => { const on = known(s.slug), r = row(on ? 'a' : 'div', s, tag('b', i + 1)); if (on) r.href = `song/${s.slug}/?list=${l.id}`; return r; }));
    if (missing) out.push(note('A gray song is not on this device. If it is in your Drive, "Sync with Drive" offers it.'));
    return out;
  }
  const note = t => { const p = tag('p', t); p.className = 'note'; return p; };

  function edit(l) {
    const label = tag('label', 'Name'), name = tag('input'); name.type = 'text'; name.maxLength = 60; name.autocomplete = 'off'; name.value = l.name; label.append(name);
    name.onchange = () => { Setlists.rename(localStorage, l.id, name.value); name.value = now().name; names(); changed(); }; name.onkeydown = e => { if (e.key === 'Enter') name.blur(); };
    const list = rows(l.songs, s => { const g = button('', null, 'grip'), x = button('\u00d7', () => { Setlists.take(localStorage, l.id, s.slug); x.closest('li').remove(); changed(); }, 'x'); x.setAttribute('aria-label', 'Take out ' + s.title); g.setAttribute('aria-label', `Move ${s.title}. Drag it, or use the up and down arrows`); return row('div', s, g, x); });
    const keep = () => { Setlists.order(localStorage, l.id, [...list.children].map(li => li.dataset.slug)); changed(); };
    list.addEventListener('pointerdown', e => { const g = e.target.closest('.grip'); if (g && !e.button && !held) drag(e, g, keep); });
    list.addEventListener('keydown', e => { const g = e.target.closest('.grip'), li = g && g.closest('li'), up = e.key === 'ArrowUp'; if (!g || !up && e.key !== 'ArrowDown') return; e.preventDefault(); const to = up ? li.previousElementSibling : li.nextElementSibling; if (!to) return; if (up) li.after(to); else li.before(to); li.scrollIntoView({block: 'nearest'}); keep(); });
    const end = tag('div'); end.className = 'do';
    const first = () => end.replaceChildren(button('Delete this setlist', () => { end.replaceChildren(note(`Delete ${now().name}? The songs stay.`), button('Delete it', () => { Setlists.drop(localStorage, l.id); id = null; try { localStorage.removeItem(OPEN); } catch (e) {} changed(); leave(); }, 'strong'), button('Keep it', first)); }));
    first(); return [head('Edit setlist', l.songs.length > 1 ? 'Drag a song by its dots to move it' : '', button('Done', leave, 'strong')), label, list, end];
  }
  // the row under the finger stays where it is in the page and its neighbors step over it, so the finger never loses it
  function drag(e, grip, keep) {
    e.preventDefault(); held = true; const li = grip.closest('li'), r = li.firstChild; let y = e.clientY, moved = false, going = true; const by = y - li.getBoundingClientRect().top; grip.setPointerCapture(e.pointerId); li.classList.add('lift');
    const step = () => {
      if (!going) return; if (moved) { if (y < 90) scrollBy(0, -9); else if (y > innerHeight - 90) scrollBy(0, 9); }
      for (let i = 0; i < 99; i++) {
        const top = y - by, h = li.offsetHeight, p = li.previousElementSibling, n = li.nextElementSibling, a = p && p.getBoundingClientRect(), b = n && n.getBoundingClientRect();
        if (p && top < a.top + a.height / 2) li.after(p); else if (n && top + h > b.top + b.height / 2) li.before(n); else break;
      }
      r.style.transform = `translateY(${y - by - li.getBoundingClientRect().top}px)`; requestAnimationFrame(step);
    };
    const move = m => { if (m.pointerId === e.pointerId) { y = m.clientY; moved = true; } }, end = m => {
      if (m.pointerId !== e.pointerId || !going) return; going = held = false; for (const [k, f] of [['pointermove', move], ['pointerup', end], ['pointercancel', end], ['lostpointercapture', end]]) grip.removeEventListener(k, f);
      r.style.transform = ''; li.classList.remove('lift'); if (moved) keep();
    };
    grip.addEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) grip.addEventListener(k, end); step();
  }

  function pick(l) {
    const more = Setlists.all(localStorage).flatMap(x => x.songs).filter((s, i, a) => !known(s.slug) && a.findIndex(x => x.slug === s.slug) === i), all = [...here().map(h => ({slug: h.slug, title: h.card.title, seconds: h.card.seconds})), ...more];
    const top = head('Add to ' + l.name, count(l.songs.length), button('Done', leave, 'strong')), has = s => now().songs.some(x => x.slug === s.slug);
    const list = rows(all, s => { const t = tag('span'), r = row('button', s, t); t.className = 'tick'; const show = () => { t.textContent = has(s) ? '\u2713' : ''; r.setAttribute('aria-pressed', has(s)); }; r.type = 'button'; r.onclick = () => { if (has(s)) Setlists.take(localStorage, l.id, s.slug); else Setlists.add(localStorage, l.id, s); show(); top.querySelector('p').textContent = count(now().songs.length); changed(); }; show(); return r; });
    if (all.length <= FEW) return [top, list];
    const find = tag('input'), plain = t => t.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase(); find.type = 'search'; find.placeholder = 'Find a song'; find.setAttribute('aria-label', 'Find a song'); find.autocomplete = 'off';
    find.oninput = () => { const w = plain(find.value.trim()); [...list.children].forEach((li, i) => { li.hidden = !plain(all[i].title).includes(w); }); }; return [top, find, list];
  }
  function fresh() {
    const f = tag('form'), label = tag('label', 'Name'), name = tag('input'), d = tag('div'); name.type = 'text'; name.maxLength = 60; name.autocomplete = 'off'; label.append(name); d.className = 'do'; const go = button('Make it', null, 'strong'); go.type = 'submit'; d.append(go, button('Cancel', leave)); f.append(label, d);
    f.onsubmit = e => { e.preventDefault(); const k = Setlists.make(localStorage, name.value); if (!k) return name.focus(); changed(); id = k; try { localStorage.setItem(OPEN, k); } catch (x) {} enter('pick'); }; return [head('New setlist', ''), f];
  }

  // the open one is in sight, also with many of them
  function sight() {
    const row = $('names'), on = row.querySelector('[aria-pressed=true]'); if (!on) return; const a = on.getBoundingClientRect(), b = row.getBoundingClientRect(), over = a.right - b.right + 14, under = a.left - b.left - 14;
    if (under < 0) row.scrollLeft += under; else if (over > 0) row.scrollLeft += Math.min(over, under);
  }
  function names() {
    const lists = Setlists.all(localStorage), l = now(), row = $('names'), was = row.scrollLeft; $('lists').hidden = !here().length && !lists.length;
    row.replaceChildren(...[{id: null, name: 'All songs'}, ...lists].map(x => { const b = button(x.name, () => choose(x.id)); b.setAttribute('aria-pressed', (l ? l.id : null) === x.id); return b; }));
    row.scrollLeft = was; sight(); document.fonts.ready.then(sight);              // the lettering, once it is there, changes their widths
  }
  function draw() {
    if (held) return; const l = now(); if (!l && mode !== 'new') { id = null; if (mode) { mode = null; history.replaceState(null, ''); } } names();
    document.body.classList.toggle('only', !!mode); $('shelf').classList.toggle('in', !!l || mode === 'new');
    $('set').replaceChildren(...(mode === 'new' ? fresh() : !l ? [] : mode === 'edit' ? edit(l) : mode === 'pick' ? pick(l) : look(l)));
    for (const li of $('found').children) li.hidden = !!l && !l.songs.some(s => s.slug === li.dataset.slug);
    if (mode === 'new') $('set').querySelector('input').focus();
  }
  $('make').onclick = () => enter('new');
  return {draw, busy: () => !!mode || held};
}
