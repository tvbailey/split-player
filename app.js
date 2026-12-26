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

  let here = [], drive = null, busy = false, works = false;
  async function show() {
    here = await Store.held({caches, base: BASE});
    // the edits that came with each song: put in every time, since the newest wins and a first try can be cut short
    for (const s of here) try { const r = await Store.serve({caches, base: BASE, slug: s.slug, file: 'edits.json'}); if (r) Store.seed(await r.json(), localStorage, s.slug); } catch (e) {}
    $('songs').replaceChildren(...here.map(s => { const [li, a] = card(s.card, 'a'); a.href = `song/${s.slug}/`; if (s.card.lanes && s.card.lanes.length) a.append(picture(s.card.lanes)); return li; }));
    $('empty').hidden = here.length > 0;
  }

  // ---- Google: a tap each time, good for an hour, and the pass stays in this open page
  const google = () => window.google && google_() ? Promise.resolve() : new Promise((yes, no) => { const s = tag('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = yes; s.onerror = () => { s.remove(); no(new Error('Google did not load.')); }; document.head.append(s); });
  const google_ = () => window.google.accounts && window.google.accounts.oauth2;
  let client = null, told = null;
  function signIn() {
    client ||= google_().initTokenClient({client_id: CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.file', prompt: '', callback: r => told.yes(r), error_callback: e => told.no(e)});
    return new Promise((yes, no) => { told = {yes, no}; client.requestAccessToken(); }).then(r => { if (r.error) throw r; return r.access_token; })
      .catch(e => { throw new Error(e && e.type === 'popup_closed' || e && e.error === 'access_denied' ? 'You closed the sign-in, so nothing was fetched.' : e && e.type === 'popup_failed_to_open' ? 'The sign-in window was blocked. Allow pop-ups for this page, then try again.' : 'The sign-in did not work. Try again.'); });
  }
  const mb = p => Math.round(p.files.reduce((n, f) => n + f.size, 0) / 1e6);
  async function look() {
    say('Looking in your Drive…'); $('found').replaceChildren();
    const songs = await drive.songs(), fresh = songs.filter(s => !here.some(h => h.slug === s.pack.slug && h.made === s.pack.made));
    $('found').replaceChildren(...fresh.map(s => {
      const old = here.some(h => h.slug === s.pack.slug), [li, c] = card(s.pack.card, 'div', `${old ? 'A newer copy is in your Drive' : 'In your Drive'} · ${mb(s.pack)} MB`), b = tag('button', old ? 'Get the newer copy' : 'Get this song');
      b.onclick = () => fetchSong(s, b); c.append(b); return li;
    }));
    say(fresh.length ? '' : songs.length ? 'Every song in your Drive is on this device.' : 'There are no songs in your Drive yet.');
  }
  async function fetchSong(s, b) {
    if (busy) return; busy = true; $('get').disabled = true; document.querySelectorAll('#found button').forEach(x => { x.disabled = true; });
    let lock = null; try { lock = await navigator.wakeLock.request('screen'); } catch (e) {}
    try {
      if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
      await Store.take({caches, base: BASE, crypto, pack: s.pack, get: s.get, say: (n, of) => { b.textContent = `Getting it… ${n} of ${of}`; }});
      const sure = navigator.storage && navigator.storage.persisted && await navigator.storage.persisted();
      await show(); b.closest('li').remove();
      say(`${s.pack.card.title} is on this device and plays with no internet.` + (sure ? '' : ' The device may clear it if it runs low on space. Installing the app makes that less likely.'));
    } catch (e) { b.textContent = 'Try again'; if (e.again) { drive = null; $('found').replaceChildren(); say('The Google sign-in ran out. Tap "Get songs from Drive" to go on; what already came is kept.', true); } else wrong(e); }
    if (lock) lock.release().catch(() => {});
    busy = false; $('get').disabled = !works; document.querySelectorAll('#found button').forEach(x => { x.disabled = false; });
  }
  $('get').onclick = async () => {
    if (busy) return; busy = true; $('get').disabled = true;
    try {
      if (!(window.google && google_())) { await google(); }
      if (!drive) { say('Waiting for Google…'); drive = Drive({fetch: (...a) => window.fetch(...a), pass: await signIn()}); }
      await look();
    } catch (e) { if (e.again) { drive = null; say('The Google sign-in ran out. Tap "Get songs from Drive" again.', true); } else wrong(e); }
    busy = false; $('get').disabled = !works;
  };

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
    works = true; await show(); $('get').disabled = busy; google().catch(() => {});          // ready before the tap, so the sign-in window is not blocked
  }
  begin().catch(e => say('The app could not get ready: ' + e.message, true));

  // Chrome offers to install it: a button, in place of a menu to hunt through
  let offer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; $('put').hidden = false; });
  addEventListener('appinstalled', () => { $('put').hidden = true; });
  $('put').onclick = async () => { if (!offer) return; offer.prompt(); await offer.userChoice; offer = null; $('put').hidden = true; };
}
