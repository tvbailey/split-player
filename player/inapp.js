// The player, inside the app: the way back to the songs, and how a file is saved here. The player looks for this and does without it elsewhere.
'use strict';
{
const ROOT = new URL('../../', location.href).href, SLUG = (/song\/([^/]+)/.exec(location.pathname) || [])[1], LEFT = 10 * 60e3;      // LEFT: time enough to fetch a long song
const add = f => new Promise((yes, no) => { const s = document.createElement('script'); s.src = ROOT + f; s.onload = yes; s.onerror = () => { s.remove(); no(new Error('The app is not complete here. Open it once with the internet on.')); }; document.head.append(s); });
let parts = null;
// whether the list of songs is the page behind this one: it stays so when he goes from song to song in a setlist, since each takes the other's place. The list takes the mark off
const FROM = 'split-player-from'; try { if ((document.referrer || '').split(/[?#]/)[0] === ROOT) sessionStorage.setItem(FROM, '1'); } catch (e) {}
const LIST = new URL(location.href).searchParams.get('list');
window.INAPP = {
  // full quality: what it needs is loaded when he chooses it, so that Google's window can open right at the tap that saves
  async fullReady() { await (parts ||= (async () => { for (const f of ['config.js', 'signin.js', 'drive.js']) await add(f); })().catch(e => { parts = null; throw e; })); await SignIn.load(); },
  // whether his Drive has them for this song: true, false, or null when that cannot be told without signing in
  async fullThere() { await this.fullReady(); const pass = SignIn.get(LEFT); if (!pass) return null; try { return !!await Drive({fetch: (...a) => window.fetch(...a), pass}).full(SLUG); } catch (e) { return null; } },
  // the song's full-quality tracks in his Drive: {rate, files, get(file)}
  async full() {
    await this.fullReady(); const drive = Drive({fetch: (...a) => window.fetch(...a), pass: SignIn.get(LEFT) || await SignIn.ask()});
    const there = async f => { try { return await f(); } catch (e) { if (e.again) { SignIn.drop(); throw new Error('The Google sign-in ran out. Press the button again.'); } throw e instanceof TypeError ? new Error('Google Drive could not be reached. Check the internet, then try again.') : e; } };
    const got = await there(() => drive.full(SLUG)); if (!got) throw new Error('This song has no full-quality tracks in your Drive yet.');
    const here = await (await (await caches.open('split-songs')).match(`${ROOT}stored/${SLUG}/entry`)).json();
    if (got.list.files.some(f => here.files[`audio/${f.id}.mp3`] !== f.of)) throw new Error('The full-quality tracks are from another copy of this song. Go back to your songs, tap "Sync with Drive", then try again.');
    return {rate: got.list.rate, files: got.list.files, get: f => there(async () => {
      const b = await got.get(f.path), sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (sum !== f.sha256) throw new Error('A track did not arrive whole. Try again.'); return b;
    })};
  },
  home() { let near = null; try { near = sessionStorage.getItem(FROM); } catch (e) {} if (near && history.length > 1) history.back(); else location.replace(ROOT); },
  // his setlists (setlists.js), as far as a song needs them
  setlists: {
    now: () => LIST ? Setlists.get(localStorage, LIST) : null,             // the one this song was opened from
    all: () => Setlists.all(localStorage).map(l => ({id: l.id, name: l.name, has: l.songs.some(s => s.slug === SLUG)})),
    tick(id, on, about) { if (on) Setlists.add(localStorage, id, {slug: SLUG, ...about}); else Setlists.take(localStorage, id, SLUG); },
    make(name, about) { const id = Setlists.make(localStorage, name); if (id) this.tick(id, true, about); return id; },
    async here(slugs) { const c = await caches.open('split-songs'), on = await Promise.all(slugs.map(s => c.match(`${ROOT}stored/${s}/entry`))); return slugs.filter((s, i) => on[i]); },
    go(slug) { location.replace(`${ROOT}song/${slug}/?list=${LIST}`); },
  },
  // another window changed the same thing and this one had not seen it: put where the next sync finds it (Store.aside)
  aside(field, e) { const k = 'split-player-kept-' + /song\/([^/]+)/.exec(location.pathname)[1]; let l = []; try { l = JSON.parse(localStorage.getItem(k)) || []; } catch (x) {} localStorage.setItem(k, JSON.stringify([...l, {field, at: e.at, value: e[field]}])); },
  async save({filename, data}) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); },
};
}
