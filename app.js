// The app's first page: the songs on this device, and getting more of them from his Google Drive.
'use strict';
{
  const $ = i => document.getElementById(i), NS = 'http://www.w3.org/2000/svg', BASE = new URL('./', location).href;
  const tag = (n, text) => { const e = document.createElement(n); if (text != null) e.textContent = text; return e; };
  const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const clock = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const say = (t, bad) => { $('say').textContent = t; $('say').className = bad ? 'bad' : ''; };
  const wrong = e => say(e instanceof TypeError || !navigator.onLine ? 'Google Drive could not be reached. Check the internet, then try again.' : e.message, true);

  // dark or light, kept on this device, the same choice as on a song's page
  const root = document.documentElement, skin = on => { root.classList.toggle('light', on); $('dark').setAttribute('aria-pressed', !on); $('light').setAttribute('aria-pressed', on); };
  for (const [k, on] of [['dark', false], ['light', true]]) $(k).onclick = () => { skin(on); try { localStorage.setItem('split-player-light', on ? '1' : '0'); } catch (e) {} };
  skin(root.classList.contains('light'));

  // a band for each voice, as tall as it is loud there (as in pages/library)
  function picture(lanes) {
    const H = 14, n = lanes[0].level.length, s = el('svg', {viewBox: `0 0 ${n} ${lanes.length * H}`, height: lanes.length * H + 8, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'When each voice sings: ' + lanes.map(v => v.name).join(', ')});
    lanes.forEach((v, k) => { const mid = k * H + H / 2; s.append(el('path', {d: v.level.map((x, i) => x ? `M${i} ${mid - x * 0.6}h.75v${x * 1.2}h-.75z` : '').join(''), fill: /^--[a-z]+$/.test(v.color) ? `var(${v.color})` : 'currentColor'})); });
    return s;
  }
  function card(s, kind, line) {
    const li = tag('li'), c = tag(kind); c.className = 'card'; c.dataset.ground = s.ground || 0;
    c.append(tag('h2', s.title), tag('p', line || [s.voices, clock(s.seconds), s.bpm && s.bpm + ' bpm'].filter(Boolean).join(' · ')));
    li.append(c); return [li, c];
  }

  let here = [], drive = null, busy = false, works = false, removing = false, offers = [], asked = [], picked = null, turn = 0, drawn = '';
  const line_ = n => n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1], names = list => line_(list.map(s => (here.find(h => h.slug === s) || {card: {title: 'a song that is not on this device'}}).card.title));
  function waits() { const w = Sync.waiting(localStorage), what = [w.length && names(w), Setlists.waiting(localStorage) && 'your setlists'].filter(Boolean).join(', and to '); $('wait').hidden = !what; $('wait').textContent = what ? `Your changes to ${what} are only on this device so far. Tap "Sync with Drive" to keep them in your Drive.` : ''; }
  const page = ListsPage({here: () => here, tag, clock, changed: () => { waits(); if (!busy) say(''); }, done: () => quietly()});
  async function show() {
    here = await Store.held({caches, base: BASE});
    // the edits that came with each song: put in every time, since the newest wins and a first try can be cut short
    for (const s of here) try { const r = await Store.serve({caches, base: BASE, slug: s.slug, file: 'edits.json'}); if (r) Store.seed(await r.json(), localStorage, s.slug); } catch (e) {}
    if (!here.length) removing = false; Setlists.renew(localStorage, here);
    $('songs').replaceChildren(...here.map(s => {
      const [li, c] = card(s.card, removing ? 'div' : 'a'); if (s.card.lanes && s.card.lanes.length) c.append(picture(s.card.lanes));
      if (removing) { const b = tag('button', 'Remove from this device'); b.onclick = () => remove(s); c.append(b); } else c.href = `song/${s.slug}/`;
      return li;
    }));
    $('empty').hidden = here.length > 0; $('drop').hidden = !here.length; $('drop').textContent = removing ? 'Done' : 'Remove songs'; waits(); if (!page.busy()) page.draw();
  }
  async function remove(s) {
    if (busy) return; busy = true;
    try { await Store.drop({caches, base: BASE, slug: s.slug}); await show(); say(`${s.card.title} is off this device. It is still in your Drive, and your changes to it are kept.`); } catch (e) { say('It could not be removed: ' + e.message, true); }
    busy = false;
  }
  $('drop').onclick = () => { if (busy) return; removing = !removing; show().catch(wrong); };

  // ---- Google (signin.js). The pass is kept for this window only, since opening a song leaves this page
  const pass = {get: SignIn.get, drop() { drive = null; SignIn.drop(); }}, google = SignIn.load, google_ = SignIn.ready, signIn = SignIn.ask;
  const open = p => { drive = Drive({fetch: (...a) => window.fetch(...a), pass: p, put: Add.put}); };
  const mb = p => Math.round(p.files.reduce((n, f) => n + f.size, 0) / 1e6);
  const KINDS = {chords: 'chords', sections: 'section names', lyrics: 'lyrics', fixes: 'moves', notes: 'note changes', words: 'words moved on the page', color: 'color', guitars: 'guitar choices', count: 'click speed'};
  // his changes, both ways; gives what there is to say about it
  const why = e => e instanceof TypeError ? 'Google Drive could not be reached' : e.message;
  async function changes(quiet) {
    const [r, l] = await Promise.all([Sync.run({storage: localStorage, drive, slugs: here.map(s => s.slug)}), Setlists.sync({storage: localStorage, drive}).catch(e => { if (e.again) throw e; return {sent: [], got: [], gone: [], clash: [], trouble: e}; })]); waits(); if (!page.busy()) page.draw();
    const lists = n => (n.length > 1 ? 'setlists ' : 'setlist ') + line_(n);
    return [r.sent.length && `Your changes to ${names(r.sent)} are in your Drive.`, r.got.length && `Newer changes to ${names(r.got)} came from your Drive.`,
      ...r.clash.map(c => `The ${KINDS[c.field]} for ${names([c.slug])} changed on two devices. The newest is used, and the other is kept in your Drive.`),
      r.bad.length && `Your saved changes to ${names(r.bad)} could not be read in your Drive, so that file was left alone.`,
      l.sent.length && `Your ${lists(l.sent)} ${l.sent.length > 1 ? 'are' : 'is'} in your Drive.`, l.got.length && `Newer ${lists(l.got)} came from your Drive.`,
      l.gone.length && `Your ${lists(l.gone)} ${l.gone.length > 1 ? 'were' : 'was'} deleted on another device.`, l.trouble && !quiet && `Your setlists could not be synced (${why(l.trouble)}). They are safe on this device.`,
      ...l.clash.map(c => c.back ? `The setlist ${c.name} was deleted on one device and changed later on another, so it is back.` : c.gone ? `The setlist ${c.name} was changed on one device and deleted later on another, so it is gone. What it held is kept in your Drive.`
        : `The setlist ${c.name} changed on two devices. The newest is used, with any songs the other one added.`),
      l.bad && 'Your setlists could not be read in your Drive, so that file was left alone.'].filter(Boolean);
  }
  // the same, where trouble with it must not hide or stop the rest
  const gently = async () => { try { return await changes(); } catch (e) { if (e.again) throw e; waits(); return [`Your changes could not be synced (${why(e)}). They are safe on this device.`]; } };
  const all = () => { $('all').hidden = offers.length < 2; $('all').textContent = `Get all ${offers.length} songs · ${offers.reduce((n, o) => n + mb(o.song.pack), 0)} MB`; };
  async function look() {
    offers = []; $('found').replaceChildren(); all();
    const songs = await drive.songs(), fresh = songs.filter(s => !here.some(h => h.slug === s.pack.slug && h.made === s.pack.made));
    offers = fresh.map(song => {
      const old = here.some(h => h.slug === song.pack.slug), [li, c] = card(song.pack.card, 'div', `${old ? 'A newer copy is in your Drive' : 'In your Drive'} · ${mb(song.pack)} MB`), button = tag('button', old ? 'Get the newer copy' : 'Get this song');
      li.dataset.slug = song.pack.slug; const o = {song, li, button}; button.onclick = () => fetchSongs([o]); c.append(button); return o;
    });
    $('found').replaceChildren(...offers.map(o => o.li)); all(); if (!page.busy()) page.draw();
    return fresh.length ? '' : songs.length ? 'Every song in your Drive is on this device.' : 'There are no songs in your Drive yet.';
  }
  const off = on => { busy = on; if (on) turn++; $('get').disabled = $('add').disabled = on || !works; $('all').disabled = $('drop').disabled = on; document.querySelectorAll('#found button, #songs button, #asked button, #new button, #new input').forEach(x => { x.disabled = on; }); };
  // ---- adding a song: a recording goes to Drive as a request, and the laptop makes the song (add.js, drive.js, add_song.py)
  // what this device last knew of the requests, so it can say so before a sync
  const SENT = 'split-player-asked', sent = () => { try { return JSON.parse(localStorage.getItem(SENT)) || []; } catch (e) { return []; } };
  function requests(all) {
    if (all) { asked = all; try { localStorage.setItem(SENT, JSON.stringify(all.map(r => r.title))); } catch (e) {} }
    const lines = asked.map(r => Add.line(r, asked, Date.now())), now = JSON.stringify(asked.map((r, i) => [r.id, r.title, r.try, r.folder, lines[i]]));
    if (now !== drawn) $('asked').replaceChildren(...asked.map((r, i) => {              // left alone when nothing changed, so a tap is never lost
      const l = lines[i], [li, c] = card({title: r.title, ground: 5}, 'div', l.text), row = tag('div'); row.className = 'do';
      for (const [on, text, how, kind] of [[l.again, 'Try again', () => drive.askAgain(r, Date.now()), ''], [l.drop, 'Remove', () => drive.unask(r), l.again ? 'plain' : '']])
        if (on) { const b = tag('button', text); b.className = kind; b.disabled = busy; b.onclick = () => tell(how); row.append(b); }
      if (row.children.length) c.append(row); return li;
    }));
    drawn = now;
    const n = asked.length || drive ? 0 : sent().length; $('with').hidden = !n; $('with').textContent = n ? `${n === 1 ? sent()[0] + ' is' : n + ' songs are'} with the laptop. Tap "Sync with Drive" to see how far along.` : '';
  }
  // the requests as they are now; one that is gone has become a song, so the songs are looked at too
  async function how() { const before = asked.length, all = await drive.asked(); requests(all); if (all.length < before) return look(); }
  async function tell(what) { if (busy) return; off(true); try { if (!drive) open(pass.get()); await what(); await how(); say(''); } catch (e) { if (e.again) ranOut(); else wrong(e); } off(false); }
  // every half minute by itself, behind whatever he is doing: anything he starts meanwhile counts, and this look is dropped
  setInterval(async () => {
    if (busy || !drive || !pass.get() || !asked.length || document.hidden || picked) return; const t = turn;
    try { const all = await drive.asked(); if (t !== turn || picked) return; const fewer = all.length < asked.length; requests(all); if (fewer) { off(true); try { await look(); } finally { off(false); } } } catch (e) {}
  }, 30000);
  $('add').onclick = () => { if (!busy) { $('file').value = ''; $('file').click(); } };
  const put_away = () => { picked = null; $('new').hidden = true; $('send').textContent = 'Send it'; };
  $('cancel').onclick = () => { put_away(); say(''); };
  $('title').oninput = () => { $('send').textContent = 'Send it'; };
  $('file').onchange = async () => {
    const f = $('file').files[0]; if (!f || busy) return; put_away(); const no = Add.wrong(f); if (no) return say(no, true);
    say('Reading the file…');
    try {
      const bytes = await f.arrayBuffer(), l = Add.labels(bytes, f.name); picked = {name: f.name, type: Add.kind(f.name), bytes};       // at once: a file from Drive or a card may not be there later
      $('title').value = l.title; $('artist').value = l.artist; $('new').hidden = false; say('Check the title and artist. The words are looked up by them.'); $('new').scrollIntoView({block: 'nearest'});
    } catch (e) { say('That file could not be read. If it is in Google Drive, download it to this device first.', true); }
  };
  $('new').onsubmit = async e => {
    e.preventDefault(); if (busy || !picked) return; const title = $('title').value.trim(), artist = $('artist').value.trim(), sure = $('send').textContent !== 'Send it'; if (!title) return say('It needs a title.', true);
    off(true); let lock = null;
    try {
      if (!pass.get(15 * 60e3)) { drive = null; if (!(window.google && google_())) await google(); say('Waiting for Google…'); open(await signIn()); } else if (!drive) open(pass.get());
      try { lock = await navigator.wakeLock.request('screen'); } catch (x) {}
      if (!sure) {
        say('Looking in your Drive…'); const same = Add.twin(title, [...here.map(h => h.card), ...(await drive.songs()).map(s => s.pack.card)], await drive.asked());
        if (same) { $('send').textContent = 'Send it anyway'; say(`You already have ${same}, or it is on its way. If this is a different one, tap "Send it anyway". The one you have stays as it is.`, true); lock && lock.release().catch(() => {}); return off(false); }
      }
      say('Sending… Keep the app open.'); await drive.ask({id: Add.number(), title, artist, at: Date.now(), file: picked}, x => say(`Sending… ${Math.round(x * 100)}%. Keep the app open.`));
      put_away(); say(`Sent. The laptop makes ${title} now. That takes 10 to 25 minutes, more for a long song. You can close the app.`); requests([...asked, {id: '', title, at: Date.now(), try: 1, state: null}]); await how().catch(() => {});
    } catch (x) { if (x.again) ranOut(); else wrong(x); }
    if (lock) lock.release().catch(() => {});
    off(false);
  };
  const ranOut = () => { pass.drop(); offers = []; $('found').replaceChildren(); all(); say('The Google sign-in ran out. Tap "Sync with Drive" to go on; what already came is kept.', true); };
  async function fetchSongs(list) {
    if (busy) return; off(true); say('');
    let lock = null, now = null; try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
    try {
      if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
      for (now of list) {
        const {song, li, button} = now; await Store.take({caches, base: BASE, crypto, pack: song.pack, get: song.get, say: (n, of) => { button.textContent = `Getting it… ${n} of ${of}`; }});
        offers = offers.filter(o => o !== now); li.remove(); all(); await show();
      }
      now = null; const sure = navigator.storage && navigator.storage.persisted && await navigator.storage.persisted(), more = await gently();
      say([list.length > 1 ? `${list.length} songs are on this device and play with no internet.` : `${list[0].song.pack.card.title} is on this device and plays with no internet.`, ...more,
        sure ? '' : 'The device may clear songs if it runs low on space. Installing the app makes that less likely.'].filter(Boolean).join(' '));
    } catch (e) { if (now) now.button.textContent = 'Try again'; if (e.again) ranOut(); else wrong(e); }
    if (lock) lock.release().catch(() => {});
    off(false);
  }
  $('all').onclick = () => fetchSongs([...offers]);
  $('get').onclick = async () => {
    if (busy) return; off(true);
    try {
      if (!pass.get()) { drive = null; if (!(window.google && google_())) await google(); say('Waiting for Google…'); open(await signIn()); } else if (!drive) open(pass.get());
      say('Looking in your Drive…'); const more = await gently(); requests(await drive.asked()); say([...more, await look()].filter(Boolean).join(' '));
    } catch (e) { if (e.again) ranOut(); else wrong(e); }
    off(false);
  };
  // while the sign-in lasts, his changes go by themselves when the list comes up. Trouble is not worth a word here: the line about waiting changes stays
  async function quietly() {
    if (busy || !pass.get()) return; off(true); if (!drive) open(pass.get());
    try { const more = await changes(true); if (more.length) say(more.join(' ')); requests(await drive.asked()); } catch (e) { if (e.again) pass.drop(); }
    off(false);
  }
  // back from a song the browser may show this page as it was left; and the list of songs is now the page he is on, not one behind (inapp.js)
  addEventListener('pageshow', e => { try { sessionStorage.removeItem('split-player-from'); } catch (x) {} if (e.persisted && works) show().then(quietly).catch(wrong); });
  addEventListener('storage', e => { if (e.key === Setlists.HERE && works && !page.busy()) { waits(); page.draw(); } });

  // ---- the service worker answers for the songs, so nothing can open before it is in charge; a newer one takes over
  // when this page is opened, and what it brings shows from the next opening on: nothing is ever reloaded under his finger
  async function begin() {
    if (!('serviceWorker' in navigator)) return say('This browser cannot run the app. Open it in Chrome.', true);
    const sw = navigator.serviceWorker;
    const reg = await sw.register('sw.js'), now = w => { if (w && w.state === 'installed' && sw.controller && !busy) w.postMessage('now'); };
    now(reg.waiting); reg.addEventListener('updatefound', () => { const w = reg.installing; if (w) w.addEventListener('statechange', () => now(w)); });
    const late = setTimeout(() => say('Still getting ready. Check the internet, then close the app and open it again.', true), 20000);
    await sw.ready; if (!sw.controller) await new Promise(r => sw.addEventListener('controllerchange', r, {once: true}));
    clearTimeout(late); if (/^Still/.test($('say').textContent)) say('');
    works = true; await show(); requests(); $('get').disabled = $('add').disabled = busy; google().catch(() => {}); quietly();          // ready before the tap, so the sign-in window is not blocked
  }
  begin().catch(e => say('The app could not get ready: ' + e.message, true));

  // Chrome offers to install it: a button, in place of a menu to hunt through
  let offer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; $('put').hidden = false; });
  addEventListener('appinstalled', () => { $('put').hidden = true; });
  $('put').onclick = async () => { if (!offer) return; offer.prompt(); await offer.userChoice; offer = null; $('put').hidden = true; };
}
