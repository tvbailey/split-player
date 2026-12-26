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

  let here = [], drive = null, busy = false, works = false, removing = false, offers = [];
  const names = list => { const n = list.map(s => (here.find(h => h.slug === s) || {card: {title: 'a song that is not on this device'}}).card.title); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
  function waits() { const w = Sync.waiting(localStorage); $('wait').hidden = !w.length; $('wait').textContent = w.length ? `Your changes to ${names(w)} are only on this device so far. Tap "Sync with Drive" to keep them in your Drive.` : ''; }
  async function show() {
    here = await Store.held({caches, base: BASE});
    // the edits that came with each song: put in every time, since the newest wins and a first try can be cut short
    for (const s of here) try { const r = await Store.serve({caches, base: BASE, slug: s.slug, file: 'edits.json'}); if (r) Store.seed(await r.json(), localStorage, s.slug); } catch (e) {}
    if (!here.length) removing = false;
    $('songs').replaceChildren(...here.map(s => {
      const [li, c] = card(s.card, removing ? 'div' : 'a'); if (s.card.lanes && s.card.lanes.length) c.append(picture(s.card.lanes));
      if (removing) { const b = tag('button', 'Remove from this device'); b.onclick = () => remove(s); c.append(b); } else c.href = `song/${s.slug}/`;
      return li;
    }));
    $('empty').hidden = here.length > 0; $('drop').hidden = !here.length; $('drop').textContent = removing ? 'Done' : 'Remove songs'; waits();
  }
  async function remove(s) {
    if (busy) return; busy = true;
    try { await Store.drop({caches, base: BASE, slug: s.slug}); await show(); say(`${s.card.title} is off this device. It is still in your Drive, and your changes to it are kept.`); } catch (e) { say('It could not be removed: ' + e.message, true); }
    busy = false;
  }
  $('drop').onclick = () => { if (busy) return; removing = !removing; show().catch(wrong); };

  // ---- Google: a tap each time, good for an hour. The pass is kept for this window only, since opening a song leaves this page
  const PASS = 'split-player-pass', pass = {
    get() { try { const p = JSON.parse(sessionStorage.getItem(PASS)); return p && p.until > Date.now() ? p.pass : null; } catch (e) { return null; } },
    set(r) { try { sessionStorage.setItem(PASS, JSON.stringify({pass: r.access_token, until: Date.now() + ((+r.expires_in || 3600) - 120) * 1000})); } catch (e) {} },
    drop() { drive = null; try { sessionStorage.removeItem(PASS); } catch (e) {} },
  };
  const open = p => { drive = Drive({fetch: (...a) => window.fetch(...a), pass: p}); };
  const google = () => window.google && google_() ? Promise.resolve() : new Promise((yes, no) => { const s = tag('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = yes; s.onerror = () => { s.remove(); no(new Error('Google did not load.')); }; document.head.append(s); });
  const google_ = () => window.google.accounts && window.google.accounts.oauth2;
  let client = null, told = null;
  function signIn() {
    client ||= google_().initTokenClient({client_id: CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.file', prompt: '', callback: r => told.yes(r), error_callback: e => told.no(e)});
    return new Promise((yes, no) => { told = {yes, no}; client.requestAccessToken(); }).then(r => { if (r.error) throw r; pass.set(r); return r.access_token; })
      .catch(e => { throw new Error(e && e.type === 'popup_closed' || e && e.error === 'access_denied' ? 'You closed the sign-in, so nothing was fetched.' : e && e.type === 'popup_failed_to_open' ? 'The sign-in window was blocked. Allow pop-ups for this page, then try again.' : 'The sign-in did not work. Try again.'); });
  }
  const mb = p => Math.round(p.files.reduce((n, f) => n + f.size, 0) / 1e6);
  const KINDS = {chords: 'chords', sections: 'section names', lyrics: 'lyrics', fixes: 'moves', notes: 'note changes', color: 'color'};
  // his changes, both ways; gives what there is to say about it
  async function changes() {
    const r = await Sync.run({storage: localStorage, drive, slugs: here.map(s => s.slug)}); waits();
    return [r.sent.length && `Your changes to ${names(r.sent)} are in your Drive.`, r.got.length && `Newer changes to ${names(r.got)} came from your Drive.`,
      ...r.clash.map(c => `The ${KINDS[c.field]} for ${names([c.slug])} changed on two devices. The newest is used, and the other is kept in your Drive.`),
      r.bad.length && `Your saved changes to ${names(r.bad)} could not be read in your Drive, so that file was left alone.`].filter(Boolean);
  }
  // the same, where trouble with it must not hide or stop the rest
  const gently = async () => { try { return await changes(); } catch (e) { if (e.again) throw e; waits(); return [`Your changes could not be synced (${e instanceof TypeError ? 'Google Drive could not be reached' : e.message}). They are safe on this device.`]; } };
  const all = () => { $('all').hidden = offers.length < 2; $('all').textContent = `Get all ${offers.length} songs · ${offers.reduce((n, o) => n + mb(o.song.pack), 0)} MB`; };
  async function look() {
    offers = []; $('found').replaceChildren(); all();
    const songs = await drive.songs(), fresh = songs.filter(s => !here.some(h => h.slug === s.pack.slug && h.made === s.pack.made));
    offers = fresh.map(song => {
      const old = here.some(h => h.slug === song.pack.slug), [li, c] = card(song.pack.card, 'div', `${old ? 'A newer copy is in your Drive' : 'In your Drive'} · ${mb(song.pack)} MB`), button = tag('button', old ? 'Get the newer copy' : 'Get this song');
      const o = {song, li, button}; button.onclick = () => fetchSongs([o]); c.append(button); return o;
    });
    $('found').replaceChildren(...offers.map(o => o.li)); all();
    return fresh.length ? '' : songs.length ? 'Every song in your Drive is on this device.' : 'There are no songs in your Drive yet.';
  }
  const off = on => { busy = on; $('get').disabled = on || !works; $('all').disabled = $('drop').disabled = on; document.querySelectorAll('#found button, #songs button').forEach(x => { x.disabled = on; }); };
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
      say('Looking in your Drive…'); const more = await gently(); say([...more, await look()].filter(Boolean).join(' '));
    } catch (e) { if (e.again) ranOut(); else wrong(e); }
    off(false);
  };
  // while the sign-in lasts, his changes go by themselves when the list comes up. Trouble is not worth a word here: the line about waiting changes stays
  async function quietly() {
    if (busy || !pass.get()) return; off(true); if (!drive) open(pass.get());
    try { const more = await changes(); if (more.length) say(more.join(' ')); } catch (e) { if (e.again) pass.drop(); }
    off(false);
  }
  // back from a song, the browser may show this page as it was left
  addEventListener('pageshow', e => { if (e.persisted && works) show().then(quietly).catch(wrong); });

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
    works = true; await show(); $('get').disabled = busy; google().catch(() => {}); quietly();          // ready before the tap, so the sign-in window is not blocked
  }
  begin().catch(e => say('The app could not get ready: ' + e.message, true));

  // Chrome offers to install it: a button, in place of a menu to hunt through
  let offer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; $('put').hidden = false; });
  addEventListener('appinstalled', () => { $('put').hidden = true; });
  $('put').onclick = async () => { if (!offer) return; offer.prompt(); await offer.userChoice; offer = null; $('put').hidden = true; };
}
